import { describe, expect, test } from "bun:test";
import { LogBuffer } from "../../src/logging/log-buffer";

/**
 * The buffer behind `GET /api/logs` (D118). What matters is that it stays the
 * size it was given, that a reader always learns what it missed, and that a
 * line cannot be changed or bloated after it was logged.
 */
describe("LogBuffer", () => {
  const ts = "2026-12-03T00:00:00.000Z";

  test("answers records after a cursor, oldest first, and where to resume", () => {
    const buffer = new LogBuffer(10);
    for (const message of ["a", "b", "c"]) buffer.append("info", message, undefined, ts);

    const all = buffer.since(0, 100);
    expect(all.records.map((record) => record.msg)).toEqual(["a", "b", "c"]);
    expect(all.records.map((record) => record.seq)).toEqual([1, 2, 3]);
    expect(all).toMatchObject({ dropped: 0, cursor: 3 });

    expect(buffer.since(2, 100).records.map((record) => record.msg)).toEqual(["c"]);
    expect(buffer.since(3, 100)).toEqual({ records: [], dropped: 0, cursor: 3 });
  });

  test("keeps only its capacity and tells a reader that fell behind how much it missed", () => {
    const buffer = new LogBuffer(3);
    for (let index = 1; index <= 7; index++) buffer.append("info", `line ${index}`, undefined, ts);

    expect(buffer.latest).toBe(7);
    expect(buffer.oldest).toBe(5);
    const slice = buffer.since(1, 100);
    expect(slice.dropped).toBe(3);
    expect(slice.records.map((record) => record.seq)).toEqual([5, 6, 7]);
    expect(slice.cursor).toBe(7);
  });

  test("filters by level while still moving the cursor past what it skipped", () => {
    const buffer = new LogBuffer(10);
    buffer.append("info", "quiet", undefined, ts);
    buffer.append("warn", "loud", undefined, ts);
    buffer.append("debug", "quieter", undefined, ts);

    const slice = buffer.since(0, 100, "warn");
    expect(slice.records.map((record) => record.msg)).toEqual(["loud"]);
    expect(slice.cursor).toBe(3);
  });

  test("stops at the limit, with the cursor on the last record it returned", () => {
    const buffer = new LogBuffer(10);
    for (let index = 1; index <= 5; index++) buffer.append("info", `line ${index}`, undefined, ts);
    const slice = buffer.since(0, 2);
    expect(slice.records.map((record) => record.seq)).toEqual([1, 2]);
    expect(slice.cursor).toBe(2);
  });

  test("a cursor past the newest record reads as caught up", () => {
    const buffer = new LogBuffer(10);
    buffer.append("info", "only", undefined, ts);
    expect(buffer.since(99, 10)).toEqual({ records: [], dropped: 0, cursor: 1 });
  });

  test("keeps a copy of the fields, not the caller's object", () => {
    const buffer = new LogBuffer(10);
    const fields: Record<string, unknown> = { path: "/api/a" };
    buffer.append("info", "request", fields, ts);
    fields.path = "/api/changed";
    expect(buffer.since(0, 1).records[0].fields).toEqual({ path: "/api/a" });
  });

  test("cuts an oversized message and oversized fields down to a preview", () => {
    const buffer = new LogBuffer(10);
    buffer.append("error", "x".repeat(LogBuffer.MaxMessage + 50), { stack: "y".repeat(LogBuffer.MaxFields * 2) }, ts);
    const record = buffer.since(0, 1).records[0];
    expect(record.msg.length).toBe(LogBuffer.MaxMessage + 1);
    expect(Object.keys(record.fields!)).toEqual(["truncated"]);
    expect((record.fields!.truncated as string).length).toBe(LogBuffer.MaxFields + 1);
  });

  test("a field JSON cannot encode does not make logging throw", () => {
    const buffer = new LogBuffer(10);
    expect(() => buffer.append("info", "odd", { count: BigInt(1) }, ts)).not.toThrow();
    expect(buffer.since(0, 1).records[0].fields).toEqual({ unserializable: true });
  });

  test("tells subscribers about each append until they unsubscribe, and survives one that throws", () => {
    const buffer = new LogBuffer(10);
    let calls = 0;
    buffer.subscribe(() => {
      throw new Error("broken watcher");
    });
    const unsubscribe = buffer.subscribe(() => {
      calls += 1;
    });
    buffer.append("info", "one", undefined, ts);
    unsubscribe();
    buffer.append("info", "two", undefined, ts);
    expect(calls).toBe(1);
  });
});
