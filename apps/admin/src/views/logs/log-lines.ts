import type { LogRecord } from '../../api/types/log-record'
import { LogFormat } from './log-format'
import type { LogLine } from './log-line'

/** The Logs page's list of rows: building, capping, searching and saving it. */
export class LogLines {
  /** Rows the page keeps; older ones are dropped from the top. */
  static readonly Max = 5000

  static record(record: LogRecord, key: number): LogLine {
    const fields = record.fields ? ` ${LogFormat.fields(record.fields)}` : ''
    return { kind: 'record', key, record, text: `${record.level} ${record.msg}${fields}`.toLowerCase() }
  }

  /** `previous` then `incoming`, keeping the newest `max`. */
  static append(previous: readonly LogLine[], incoming: readonly LogLine[], max = LogLines.Max): LogLine[] {
    const joined = previous.concat(incoming)
    return joined.length > max ? joined.slice(joined.length - max) : joined
  }

  /** The rows whose text holds every word of `query`. Notes are kept only while nothing is searched. */
  static filter(lines: LogLine[], query: string): LogLine[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0) return lines
    return lines.filter((line) => line.kind === 'record' && words.every((word) => line.text.includes(word)))
  }

  /** The records as NDJSON, one per line, as the server sent them. */
  static ndjson(lines: readonly LogLine[]): string {
    return lines
      .flatMap((line) => (line.kind === 'record' ? [`${JSON.stringify(line.record)}\n`] : []))
      .join('')
  }
}
