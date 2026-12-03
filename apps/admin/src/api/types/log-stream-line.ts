import type { LogRecord } from './log-record'
import type { LogStreamHello } from './log-stream-hello'

/** One line of `GET /api/logs` followed as NDJSON (D118). */
export type LogStreamLine =
  | LogStreamHello
  | ({ type: 'record' } & LogRecord)
  /** Lines that left the server's buffer before this reader got to them. */
  | { type: 'gap'; dropped: number }
  | { type: 'heartbeat' }
