/** How a log record's parts read on the page. */
export class LogFormat {
  /** `HH:MM:SS.mmm` in the viewer's time zone; the full timestamp is in the detail. */
  static time(ts: string): string {
    const date = new Date(ts)
    if (Number.isNaN(date.getTime())) return ts
    const pad = (value: number, width = 2) => String(value).padStart(width, '0')
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
  }

  /** `key=value` pairs, quoted the way the server's text log quotes them. */
  static fields(fields: Record<string, unknown>): string {
    return Object.entries(fields)
      .map(([key, value]) => `${key}=${LogFormat.value(value)}`)
      .join(' ')
  }

  private static value(value: unknown): string {
    const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value))
    return /[\s"]/.test(text) ? JSON.stringify(text) : text
  }
}
