import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type { Hono } from "hono";
import { Claims } from "@silo/shared/claims";
import { SqliteStore } from "../../src/adapters/storage/sqlite/sqlite-store";
import { SiloService } from "../../src/core/services/silo-service";
import { SiloServer } from "../../src/http/server";
import { LogsRoutes } from "../../src/http/routes/logs-routes";
import { Logger } from "../../src/logging/logger";
import type { LogRecord } from "../../src/logging/log-record";

/** The plain-JSON answer, as far as these cases read it. */
interface LogPage {
  boot: string;
  capacity: number;
  level: string;
  latest: number;
  records: LogRecord[];
  dropped: number;
  cursor: number;
}

/** What these cases need of a follow's body reader. */
interface Reader {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(): Promise<void>;
}

/** One line of the follow, as far as these cases read it. */
interface StreamLine {
  type: "hello" | "record" | "gap" | "heartbeat";
  boot?: string;
  seq?: number;
  msg?: string;
}

/** `GET /api/logs` (D118): a window onto the server's own log, behind a root-only claim. */
describe("the logs API", () => {
  let directory: string;
  let store: SqliteStore;
  let service: SiloService;
  let logger: Logger;
  let app: Hono;
  let secret: string;

  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "silo-logs-api-"));
    store = await SqliteStore.open(path.join(directory, "silo.db"));
    service = new SiloService(store);
    logger = Logger.buffered("debug");
    app = new SiloServer(service, { version: "test", authDisabled: false, logger }).build();
    secret = (await service.keys.create("operator", [Claims.LogsRead])).secret;
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(directory, { recursive: true, force: true });
  });

  const auth = (key = secret) => ({ Authorization: `Bearer ${key}` });
  const follow = (query = "") =>
    app.request(`/api/logs${query}`, { headers: { ...auth(), Accept: "application/x-ndjson" } });

  /** Reads whole lines off a follow until `count` have arrived. */
  const take = async (reader: Reader, count: number): Promise<StreamLine[]> => {
    const decoder = new TextDecoder();
    const lines: StreamLine[] = [];
    let buffered = "";
    while (lines.length < count) {
      const { done, value } = await reader.read();
      if (done) break;
      buffered += decoder.decode(value, { stream: true });
      const parts = buffered.split("\n");
      buffered = parts.pop() ?? "";
      for (const part of parts) if (part) lines.push(JSON.parse(part) as StreamLine);
    }
    return lines;
  };

  test("needs logs:read, which observability:read does not carry", async () => {
    const other = (await service.keys.create("metrics", [Claims.ObservabilityRead])).secret;
    const response = await app.request("/api/logs", { headers: auth(other) });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { message: string } }).error.message).toContain("logs:read");
    expect(Claims.presetFixedClaims("manage")).not.toContain(Claims.LogsRead);
  });

  test("answers a page of the buffer, filtered by level and cursor", async () => {
    logger.info("first");
    logger.warn("second", { reason: "test" });
    logger.debug("third");

    const all = (await (await app.request("/api/logs", { headers: auth() })).json()) as LogPage;
    expect(all.records.map((record) => record.msg)).toEqual(["first", "second", "third"]);
    expect(all).toMatchObject({ capacity: 2000, level: "debug", latest: 3, cursor: 3, dropped: 0 });

    const warnings = (await (await app.request("/api/logs?level=warn", { headers: auth() })).json()) as LogPage;
    expect(warnings.records).toEqual([expect.objectContaining({ msg: "second", fields: { reason: "test" } })]);

    const later = (await (await app.request(`/api/logs?after=1&boot=${all.boot}`, { headers: auth() })).json()) as LogPage;
    expect(later.records.map((record) => record.msg)).toEqual(["second", "third"]);
  });

  test("reads a cursor from another boot from the start", async () => {
    logger.info("only");
    const page = (await (await app.request("/api/logs?after=1&boot=gone", { headers: auth() })).json()) as LogPage;
    expect(page.records.map((record) => record.msg)).toEqual(["only"]);
  });

  test("refuses a level or cursor it cannot read", async () => {
    expect((await app.request("/api/logs?level=loud", { headers: auth() })).status).toBe(400);
    expect((await app.request("/api/logs?after=-1", { headers: auth() })).status).toBe(400);
  });

  test("follows: hello, then the backlog, then lines as they are logged", async () => {
    logger.info("before");
    const response = await follow();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    const reader = response.body!.getReader();

    const [hello, backlog] = await take(reader, 2);
    expect(hello).toMatchObject({ type: "hello", boot: logger.buffer.boot });
    expect(backlog).toMatchObject({ type: "record", seq: 1, msg: "before" });

    logger.warn("after");
    expect(await take(reader, 1)).toEqual([expect.objectContaining({ type: "record", seq: 2, msg: "after" })]);
    await reader.cancel();
  });

  test("a follow resumes after its cursor and skips lines below its level", async () => {
    logger.info("seen already");
    logger.debug("too quiet");
    logger.error("wanted");
    const reader = (await follow(`?after=1&boot=${logger.buffer.boot}&level=warn`)).body!.getReader();
    const [, record] = await take(reader, 2);
    expect(record).toMatchObject({ type: "record", msg: "wanted" });
    await reader.cancel();
  });

  test("caps open follows, and a closed one frees its place", async () => {
    const readers: Reader[] = [];
    for (let index = 0; index < LogsRoutes.MaxStreams; index++) {
      const reader = (await follow()).body!.getReader();
      await take(reader, 1);
      readers.push(reader);
    }
    const refused = await follow();
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("too_many_streams");

    await readers.pop()!.cancel();
    const admitted = await follow();
    expect(admitted.status).toBe(200);
    await admitted.body!.cancel();
    for (const reader of readers) await reader.cancel();
  });
});
