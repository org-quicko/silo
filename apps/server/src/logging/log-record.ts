import type { LogLevel } from "./log-level";

/** One line the server logged, as `LogBuffer` keeps it and `GET /api/logs` sends it (D118). */
export interface LogRecord {
  /** Position in this process's log, from 1. A gap in it is lines a reader missed. */
  seq: number;
  /** ISO-8601, the same instant the console or file line carries. */
  ts: string;
  level: LogLevel;
  msg: string;
  /** A detached copy, cut to a preview when too large to keep (`LogBuffer.MaxFields`). */
  fields?: Record<string, unknown>;
}
