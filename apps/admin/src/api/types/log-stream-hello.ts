/** The first line of a log follow: which log it is and what that log keeps. */
export interface LogStreamHello {
  type: 'hello'
  /** Names the server process; a different one means it restarted. */
  boot: string
  /** How many lines the server keeps. */
  capacity: number
  /** `[log] level` in force: quieter lines never reach the buffer. */
  level: string
  /** `[log] requests`: whether there is a line per HTTP request. */
  requests: boolean
  heartbeat_ms: number
}
