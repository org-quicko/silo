import type { Context } from "hono";
import type { LogBuffer } from "../../logging/log-buffer";
import type { LogLevel } from "../../logging/log-level";

/** What a log stream's first line says about the log it follows. */
export interface LogStreamOpening {
  boot: string;
  capacity: number;
  level: string;
  requests: boolean;
  heartbeat_ms: number;
}

/** How one log stream starts and what it reports when it ends. */
export interface LogStreamOptions {
  buffer: LogBuffer;
  /** The `seq` to resume after; 0 sends the whole buffer. */
  after: number;
  minimum?: LogLevel;
  opening: LogStreamOpening;
  onClose: () => void;
}

/**
 * `GET /api/logs` answered as NDJSON that stays open: a `hello` line, the
 * backlog after the cursor, each new line as it is logged, and a heartbeat in
 * the quiet. See D118 and resources/design/http-api.md.
 *
 * Pull-based: the next batch is read from the buffer only once the previous one
 * was taken, so a slow reader costs one batch rather than a growing queue, and
 * one that falls a whole buffer behind gets a `gap` line.
 */
export class LogStream {
  static readonly ContentType = "application/x-ndjson";
  static readonly HeartbeatMs = 15_000;
  static readonly BatchSize = 200;

  static respond(c: Context, options: LogStreamOptions): Response {
    LogStream.keepOpen(c);
    const encoder = new TextEncoder();
    const stop = new AbortController();
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      stop.abort();
      options.onClose();
    };
    // Either end can go first: the client disconnecting aborts the request,
    // and the runtime giving up on the body cancels the stream.
    const request = c.req.raw.signal;
    if (request.aborted) finish();
    else request.addEventListener("abort", finish, { once: true });

    let cursor = options.after;
    let lastSent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull: async (controller) => {
        const send = (text: string) => {
          lastSent = Date.now();
          controller.enqueue(encoder.encode(text));
        };
        if (lastSent === 0) return send(LogStream.line({ type: "hello", ...options.opening }));
        for (;;) {
          const slice = options.buffer.since(cursor, LogStream.BatchSize, options.minimum);
          cursor = slice.cursor;
          let text = slice.dropped > 0 ? LogStream.line({ type: "gap", dropped: slice.dropped }) : "";
          for (const record of slice.records) text += LogStream.line({ type: "record", ...record });
          if (text) return send(text);

          // Measured from the last line sent, so traffic the level filter hides
          // cannot keep postponing the heartbeat a reader is waiting for.
          const quiet = options.opening.heartbeat_ms - (Date.now() - lastSent);
          if (quiet <= 0) return send(LogStream.line({ type: "heartbeat" }));
          await LogStream.wake(options.buffer, quiet, stop.signal);
          if (stop.signal.aborted) {
            finish();
            LogStream.close(controller);
            return;
          }
        }
      },
      cancel: finish,
    });

    c.header("Content-Type", LogStream.ContentType);
    c.header("Cache-Control", "no-store");
    c.header("X-Accel-Buffering", "no");
    return c.body(body);
  }

  /**
   * Lifts the listener's idle timeout for this one request. Bun 1.4.5 cuts a
   * streaming response at `idle_timeout` even while it writes, so a heartbeat
   * alone cannot keep a follow open (measured; D118).
   */
  private static keepOpen(c: Context): void {
    const server = c.env as { timeout?: (request: Request, seconds: number) => void } | undefined;
    try {
      server?.timeout?.(c.req.raw, 0);
    } catch {
      // Not served by Bun (a test's `app.request`, a plugin's `ctx.fetch`): nothing to lift.
    }
  }

  /** Resolves on the next append, after `ms`, or when `signal` aborts, whichever is first. */
  private static wake(buffer: LogBuffer, ms: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      let unsubscribe = () => {};
      const done = () => {
        clearTimeout(timer);
        unsubscribe();
        signal.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      unsubscribe = buffer.subscribe(done);
      signal.addEventListener("abort", done, { once: true });
    });
  }

  private static close(controller: ReadableStreamDefaultController<Uint8Array>): void {
    try {
      controller.close();
    } catch {
      // Already cancelled by the reader.
    }
  }

  private static line(value: unknown): string {
    return `${JSON.stringify(value)}\n`;
  }
}
