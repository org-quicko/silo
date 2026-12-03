import type { LogRecord } from '../types/log-record'
import { HttpTransport } from '../transport/http-transport'
import { NdjsonLines } from '../transport/ndjson-lines'
import { QueryParams } from '../transport/query-params'

/** Where a follow resumes and what it leaves out. */
export interface LogFollowQuery {
  /** The last `seq` already read; 0 for the whole buffer. */
  after: number
  /** The `boot` that `after` belongs to, so a restarted server starts over. */
  boot: string
  level?: LogRecord['level']
}

/** The server's recent log (D118), behind `logs:read`. */
export class LogsApi {
  private readonly transport: HttpTransport

  constructor(transport: HttpTransport) {
    this.transport = transport
  }

  /**
   * Opens a live follow and answers the response for `NdjsonLines` to read.
   * The key rides in the header, never the URL — the URL is what a request
   * log line records.
   */
  async follow(url: string, key: string, query: LogFollowQuery, signal: AbortSignal): Promise<Response> {
    const authEpochAtStart = this.transport.currentAuthEpoch()
    const search = new QueryParams()
      .set('after', query.after > 0 ? query.after : undefined)
      .set('boot', query.boot)
      .set('level', query.level)
      .toString()
    const response = await this.transport.fetchRaw(url, `/api/logs${search}`, {
      headers: HttpTransport.authHeaders(key, { Accept: NdjsonLines.ContentType }),
      cache: 'no-store',
      signal,
    })
    if (!response.ok) throw await this.transport.fail(response, authEpochAtStart)
    return response
  }
}
