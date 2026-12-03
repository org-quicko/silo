import { ApiError } from '../../api/api-error'
import type { LogStreamLine } from '../../api/types/log-stream-line'
import { NdjsonLines } from '../../api/transport/ndjson-lines'

/** Where a follow stands, as the page shows it. */
export type LogFollowStatus = 'connecting' | 'live' | 'reconnecting' | 'paused' | 'refused'

/** How a `LogFollower` reaches the server and reports back. */
export interface LogFollowerOptions {
  /** Opens one follow from wherever the caller's cursor now is. */
  open: (signal: AbortSignal) => Promise<Response>
  onLine: (line: LogStreamLine) => void
  onStatus: (status: LogFollowStatus, message?: string) => void
  /** Waits before each reconnect, the last repeated. */
  retryMs?: readonly number[]
}

/**
 * Keeps one follow of `GET /api/logs` open until stopped (D118).
 *
 * A dropped connection reconnects with backoff, and `open` resumes from the
 * caller's cursor, so nothing in the server's buffer is missed. A connection
 * silent for three heartbeats is treated as dropped. A refusal of the key
 * (401, 403) ends the follow; anything else is retried.
 */
export class LogFollower {
  static readonly RetryMs: readonly number[] = [1000, 2000, 5000, 10_000, 15_000]
  /** Until the first line says how often the server beats. */
  static readonly DefaultSilenceMs = 45_000

  private readonly options: LogFollowerOptions

  constructor(options: LogFollowerOptions) {
    this.options = options
  }

  async run(signal: AbortSignal): Promise<void> {
    const retryMs = this.options.retryMs ?? LogFollower.RetryMs
    let attempt = 0
    while (!signal.aborted) {
      this.options.onStatus(attempt === 0 ? 'connecting' : 'reconnecting')
      let message: string | undefined
      try {
        await this.connect(signal, () => {
          attempt = 0
        })
        message = 'the server closed the stream'
      } catch (caught) {
        if (signal.aborted) return
        if (caught instanceof ApiError && (caught.status === 401 || caught.status === 403)) {
          this.options.onStatus('refused', caught.message)
          return
        }
        message = caught instanceof Error ? caught.message : String(caught)
      }
      if (signal.aborted) return
      this.options.onStatus('reconnecting', message)
      await LogFollower.sleep(retryMs[Math.min(attempt, retryMs.length - 1)], signal)
      attempt += 1
    }
  }

  /** One connection, until it ends, fails or goes quiet for too long. */
  private async connect(signal: AbortSignal, onOpen: () => void): Promise<void> {
    const connection = new AbortController()
    const stop = () => connection.abort()
    signal.addEventListener('abort', stop, { once: true })
    let silenceMs = LogFollower.DefaultSilenceMs
    let watchdog: ReturnType<typeof setTimeout> | undefined
    let quiet = false
    const arm = () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => {
        quiet = true
        stop()
      }, silenceMs)
    }
    try {
      arm()
      const response = await this.options.open(connection.signal)
      await NdjsonLines.read(response, (text) => {
        arm()
        let line: LogStreamLine
        try {
          line = JSON.parse(text) as LogStreamLine
        } catch {
          return
        }
        if (line.type === 'hello') {
          silenceMs = line.heartbeat_ms * 3
          arm()
          onOpen()
          this.options.onStatus('live')
        }
        this.options.onLine(line)
      })
    } catch (caught) {
      if (quiet) throw new Error(`no word from the server for ${Math.round(silenceMs / 1000)}s`)
      throw caught
    } finally {
      clearTimeout(watchdog)
      signal.removeEventListener('abort', stop)
    }
  }

  private static sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', done)
        resolve()
      }
      const timer = setTimeout(done, ms)
      signal.addEventListener('abort', done, { once: true })
    })
  }
}
