import { LogLines } from './log-lines'
import type { LogLine } from './log-line'

/** Saves what the Logs page holds as an `.ndjson` file. */
export class LogDownload {
  static save(lines: readonly LogLine[], serverName: string): void {
    const blob = new Blob([LogLines.ndjson(lines)], { type: 'application/x-ndjson' })
    const objectUrl = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = LogDownload.fileName(serverName, new Date())
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(objectUrl)
  }

  /** `silo-logs-<server>-<yyyymmdd-hhmmss>.ndjson`, the server name cut to safe characters. */
  static fileName(serverName: string, at: Date): string {
    const server = serverName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'server'
    const pad = (value: number) => String(value).padStart(2, '0')
    const date = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}`
    const time = `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
    return `silo-logs-${server}-${date}-${time}.ndjson`
  }
}
