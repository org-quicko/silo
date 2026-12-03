import type { LogConfig } from "../config/log-config";
import { ConsoleSink } from "./console-sink";
import { FileSink } from "./file-sink";
import { LogBuffer } from "./log-buffer";
import type { LogLevel } from "./log-level";
import { LogLevels } from "./log-level";
import type { LogSink } from "./log-sink";

/**
 * The server's log: a level threshold, a format, and one or more destinations.
 *
 * Only the long-running server logs through this. CLI subcommands keep writing
 * to stdout with `console.log`, because `silo keys list` emits *program
 * output* — data a caller pipes into something else — and routing that into a
 * log file would take the answer away from the person who asked for it.
 *
 * Destination rule, stated once:
 *
 * - No `[log] file` — the console, always. `silo serve > out.txt` must keep
 *   working, so this does not depend on a TTY.
 * - A `[log] file` — that file, plus the console **only when stdout is a
 *   terminal**. Someone watching a foreground server should still see it come
 *   up; a detached run has nobody watching, so the file is the only copy and
 *   there is no double write.
 */
export class Logger {
  private readonly sinks: LogSink[];
  /** Mutable since D47: the level, the format and the access-log switch are
   *  read at each line, so the settings API changes them without a restart.
   *  The **sinks** are not — a file is opened once at boot — which is why
   *  `[log] file` and the rotation settings are marked `restart` and these are
   *  not. */
  private threshold: number;
  private levelName: string;
  private json: boolean;
  private logRequests = false;
  private readonly interactive: boolean;
  readonly file?: string;
  /** The last lines logged, for `GET /api/logs` (D118). Holds only what passed the threshold. */
  readonly buffer = new LogBuffer();

  private constructor(sinks: LogSink[], level: string, json: boolean, interactive: boolean, file?: string) {
    this.sinks = sinks;
    this.threshold = LogLevels.threshold(level);
    this.levelName = Logger.levelName(level);
    this.json = json;
    this.interactive = interactive;
    this.file = file;
  }

  static create(config: LogConfig, file?: string): Logger {
    const target = file ?? config.file;
    const sinks: LogSink[] = [];
    if (target) {
      sinks.push(FileSink.open(target, config.max_size_mb, config.max_files));
      if (process.stdout.isTTY) sinks.push(new ConsoleSink());
    } else {
      sinks.push(new ConsoleSink());
    }
    const logger = new Logger(
      sinks,
      config.level,
      config.format === "json",
      !target && process.stdout.isTTY === true,
      target
    );
    logger.logRequests = config.requests === true;
    return logger;
  }

  /** A logger that drops everything — the default for tests and for embedders
   *  that only want the Hono app. */
  static silent(): Logger {
    return new Logger([], LogLevels.Silent, false, false, undefined);
  }

  /** A logger with no console or file, keeping lines at `level` and above in
   *  its buffer only — for tests and embedders that read the log over the API. */
  static buffered(level = "debug"): Logger {
    return new Logger([], level, false, false, undefined);
  }

  /** The threshold in force, by name: what the buffer, and so the Logs page, can hold. */
  get level(): string {
    return this.levelName;
  }

  /**
   * Whether output is going to a terminal and nowhere else. The one caller is
   * the bootstrap banner: escape codes are right for a person watching and
   * wrong for a file, and when a file is in play the plain rendering is the
   * only one that suits every destination.
   */
  isInteractive(): boolean {
    return this.interactive;
  }

  /** Whether a line is written per HTTP request. Read by `LoggingMiddleware` on
   *  every request rather than once at build, so it can be switched live. */
  get requests(): boolean {
    return this.logRequests;
  }

  useRequests(on: boolean): void {
    this.logRequests = on;
  }

  /**
   * Adopt a new `[log]` configuration, as far as one can be adopted without
   * restarting (D47).
   *
   * Level, format and the access-log switch take effect on the next line. The
   * destination does not: a sink holds an open file handle and a rotation
   * policy fixed when it was opened, and quietly reopening one under a running
   * server is how half a log ends up in each of two files.
   */
  apply(config: LogConfig): void {
    this.threshold = LogLevels.threshold(config.level);
    this.levelName = Logger.levelName(config.level);
    this.json = config.format === "json";
    this.logRequests = config.requests === true;
  }

  debug(message: string, fields?: Record<string, unknown>): void {
    this.emit("debug", message, fields);
  }

  info(message: string, fields?: Record<string, unknown>): void {
    this.emit("info", message, fields);
  }

  warn(message: string, fields?: Record<string, unknown>): void {
    this.emit("warn", message, fields);
  }

  error(message: string, fields?: Record<string, unknown>): void {
    this.emit("error", message, fields);
  }

  /** Writes a pre-rendered block (the bootstrap banner) verbatim, past the
   *  level threshold — a credential shown exactly once is not a log line and
   *  must not be filtered away by `[log] level`. It never reaches `buffer`:
   *  the banner holds the root key, and the buffer is served over HTTP. */
  raw(text: string): void {
    for (const sink of this.sinks) sink.writeRaw(text);
  }

  private emit(level: LogLevel, message: string, fields?: Record<string, unknown>): void {
    if (LogLevels.rank(level) < this.threshold) return;
    const ts = new Date().toISOString();
    const line = this.json ? Logger.jsonLine(ts, level, message, fields) : Logger.textLine(ts, level, message, fields);
    for (const sink of this.sinks) sink.write(line, level);
    this.buffer.append(level, message, fields, ts);
  }

  /** The configured level as the buffer reports it; an unknown name means `info`, as the threshold does. */
  private static levelName(level: string): string {
    return level === LogLevels.Silent || LogLevels.isLevel(level) ? level : "info";
  }

  private static jsonLine(ts: string, level: LogLevel, message: string, fields?: Record<string, unknown>): string {
    return JSON.stringify({ ts, level, msg: message, ...(fields ?? {}) });
  }

  private static textLine(ts: string, level: LogLevel, message: string, fields?: Record<string, unknown>): string {
    const tail = fields
      ? Object.entries(fields)
          .map(([key, value]) => ` ${key}=${Logger.textValue(value)}`)
          .join("")
      : "";
    return `${ts} ${level.toUpperCase().padEnd(5)} ${message}${tail}`;
  }

  /** Quotes only what would otherwise break `key=value` scanning, so the common
   *  case stays readable and a value with a space stays one field. */
  private static textValue(value: unknown): string {
    const text = typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
    return /[\s"]/.test(text) ? JSON.stringify(text) : text;
  }

  async close(): Promise<void> {
    for (const sink of this.sinks) await sink.close();
  }
}
