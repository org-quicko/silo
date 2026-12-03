import { Claims } from "@silo/shared/claims";
import { ValidationError } from "@silo/shared/validation-error";
import type { Context } from "hono";
import type { LogLevel } from "../../logging/log-level";
import { LogLevels } from "../../logging/log-level";
import type { Logger } from "../../logging/logger";
import { RouteAuth } from "../auth/route-auth";
import type { LogStreamOpening } from "./log-stream";
import { LogStream } from "./log-stream";

/**
 * `GET /api/logs` — the server's recent log lines, behind `logs:read` (D118).
 *
 * Plain JSON is one page of the in-memory buffer. `Accept:
 * application/x-ndjson` follows it live instead (`LogStream`). Either way the
 * buffer is the source: the console or file is the record, and this is a
 * window onto its last `LogBuffer.Capacity` lines.
 */
export class LogsRoutes {
  /** Live follows allowed at once; past it a follow is refused with 429. */
  static readonly MaxStreams = 8;

  static register(app: any, logger: Logger): void {
    let streams = 0;

    app.get("/api/logs", (c: Context) => {
      RouteAuth.requireClaim(c, Claims.LogsRead);
      const buffer = logger.buffer;
      const minimum = LogsRoutes.level(c.req.query("level"));
      const limit = LogsRoutes.count(c.req.query("limit"), "limit", buffer.capacity) || buffer.capacity;
      // A cursor from another boot counts from nothing: its numbers belong to a log that is gone.
      const boot = c.req.query("boot");
      const after = boot && boot !== buffer.boot ? 0 : LogsRoutes.count(c.req.query("after"), "after");
      const opening: LogStreamOpening = {
        boot: buffer.boot,
        capacity: buffer.capacity,
        level: logger.level,
        requests: logger.requests,
        heartbeat_ms: LogStream.HeartbeatMs,
      };

      if (!(c.req.header("Accept") || "").includes(LogStream.ContentType)) {
        const { records, dropped, cursor } = buffer.since(after, Math.min(limit, buffer.capacity), minimum);
        const { heartbeat_ms: _heartbeat, ...about } = opening;
        return c.json({ ...about, latest: buffer.latest, records, dropped, cursor });
      }

      if (streams >= LogsRoutes.MaxStreams) {
        return c.json(
          {
            error: {
              code: "too_many_streams",
              message: `${LogsRoutes.MaxStreams} log streams are already open on this server; close one and retry`,
            },
          },
          429
        );
      }
      streams += 1;
      return LogStream.respond(c, {
        buffer,
        after,
        minimum,
        opening,
        onClose: () => {
          streams -= 1;
        },
      });
    });
  }

  private static level(raw: string | undefined): LogLevel | undefined {
    if (!raw) return undefined;
    if (!LogLevels.isLevel(raw)) throw new ValidationError(`invalid level "${raw}"; expected debug, info, warn or error`);
    return raw;
  }

  /** A non-negative whole number, at most `max` when one is given; 0 when absent. */
  private static count(raw: string | undefined, name: string, max = Number.MAX_SAFE_INTEGER): number {
    if (raw === undefined || raw === "") return 0;
    if (!/^\d+$/.test(raw)) throw new ValidationError(`invalid ${name} "${raw}"`);
    return Math.min(Number(raw), max);
  }
}
