import type { LogLevel } from "./log-level";
import { LogLevels } from "./log-level";
import type { LogRecord } from "./log-record";

/** What `LogBuffer.since` answers: the records, how many were lost before them, and where to resume. */
export interface LogSlice {
  records: LogRecord[];
  /** Lines after the cursor that had already left the buffer: the reader fell behind. */
  dropped: number;
  /** The `after` to pass next time. */
  cursor: number;
}

/**
 * The last lines this process logged, kept in memory for `GET /api/logs` (D118).
 *
 * Fixed in size and free of I/O, so appending is O(1) however many people are
 * watching. A reader is only a cursor into it; one that falls a whole buffer
 * behind is told how much it missed rather than queued for.
 */
export class LogBuffer {
  static readonly Capacity = 2000;
  /** Longest message kept, in characters. */
  static readonly MaxMessage = 1024;
  /** Longest serialised `fields` kept, in characters. */
  static readonly MaxFields = 4096;

  /** Names this process's log, so a cursor from before a restart is not read against it. */
  readonly boot = crypto.randomUUID();
  readonly capacity: number;
  private readonly slots: (LogRecord | undefined)[];
  private written = 0;
  private readonly listeners = new Set<() => void>();

  constructor(capacity = LogBuffer.Capacity) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.slots = new Array(this.capacity);
  }

  /** The newest record's `seq`, or 0 before the first. */
  get latest(): number {
    return this.written;
  }

  /** The oldest `seq` still held. */
  get oldest(): number {
    return Math.max(1, this.written - this.capacity + 1);
  }

  append(level: LogLevel, message: string, fields: Record<string, unknown> | undefined, ts: string): void {
    const seq = this.written + 1;
    this.slots[(seq - 1) % this.capacity] = LogBuffer.record(seq, ts, level, message, fields);
    this.written = seq;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // A watcher that broke must not make logging throw.
      }
    }
  }

  /** Up to `limit` records after `after`, oldest first, at or above `minimum` when one is given. */
  since(after: number, limit: number, minimum?: LogLevel): LogSlice {
    const start = Math.max(0, Math.min(after, this.written));
    const from = Math.max(start + 1, this.oldest);
    const floor = minimum ? LogLevels.rank(minimum) : 0;
    const records: LogRecord[] = [];
    let cursor = from - 1;
    for (let seq = from; seq <= this.written && records.length < limit; seq++) {
      const record = this.slots[(seq - 1) % this.capacity]!;
      cursor = seq;
      if (LogLevels.rank(record.level) >= floor) records.push(record);
    }
    return { records, dropped: from - (start + 1), cursor };
  }

  /** Calls `listener` after every append until the returned function is called. It must not block. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private static record(
    seq: number,
    ts: string,
    level: LogLevel,
    message: string,
    fields: Record<string, unknown> | undefined
  ): LogRecord {
    const msg = message.length > LogBuffer.MaxMessage ? `${message.slice(0, LogBuffer.MaxMessage)}…` : message;
    const kept = LogBuffer.detach(fields);
    return kept ? { seq, ts, level, msg, fields: kept } : { seq, ts, level, msg };
  }

  /**
   * A copy of `fields` the caller cannot change afterwards, cut to a preview
   * when its JSON is longer than `MaxFields`, so one huge value cannot hold
   * the buffer's memory.
   */
  private static detach(fields: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (!fields || Object.keys(fields).length === 0) return undefined;
    let json: string | undefined;
    try {
      json = JSON.stringify(fields);
    } catch {
      return { unserializable: true };
    }
    if (json === undefined) return undefined;
    if (json.length > LogBuffer.MaxFields) return { truncated: `${json.slice(0, LogBuffer.MaxFields)}…` };
    return JSON.parse(json) as Record<string, unknown>;
  }
}
