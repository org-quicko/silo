/** One line the server logged, as `GET /api/logs` sends it (D118). */
export interface LogRecord {
  /** Position in the server process's log, from 1. */
  seq: number
  ts: string
  level: 'debug' | 'info' | 'warn' | 'error'
  msg: string
  fields?: Record<string, unknown>
}
