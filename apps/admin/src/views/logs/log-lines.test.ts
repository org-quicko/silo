import { describe, expect, test } from 'bun:test'
import type { LogRecord } from '../../api/types/log-record'
import { LogDownload } from './log-download'
import { LogFormat } from './log-format'
import type { LogLine } from './log-line'
import { LogLines } from './log-lines'

const record = (seq: number, msg: string, fields?: Record<string, unknown>, level: LogRecord['level'] = 'info'): LogRecord => ({
  seq,
  ts: '2026-12-03T10:11:12.345Z',
  level,
  msg,
  ...(fields ? { fields } : {}),
})

describe('LogLines', () => {
  test('keeps the newest rows past the cap', () => {
    const previous = [1, 2, 3].map((seq) => LogLines.record(record(seq, `line ${seq}`), seq))
    const incoming = [4, 5].map((seq) => LogLines.record(record(seq, `line ${seq}`), seq))
    expect(LogLines.append(previous, incoming, 4).map((line) => line.key)).toEqual([2, 3, 4, 5])
  })

  test('searches message, fields and level, every word, ignoring case', () => {
    const lines: LogLine[] = [
      LogLines.record(record(1, 'request', { method: 'GET', path: '/api/keys', status: 200 }), 1),
      LogLines.record(record(2, 'request', { method: 'POST', path: '/api/keys', status: 403 }), 2),
      LogLines.record(record(3, 'Trash sweep failed', undefined, 'warn'), 3),
      { kind: 'gap', key: 4, dropped: 10 },
    ]
    expect(LogLines.filter(lines, 'post KEYS').map((line) => line.key)).toEqual([2])
    expect(LogLines.filter(lines, 'warn').map((line) => line.key)).toEqual([3])
    expect(LogLines.filter(lines, '  ')).toBe(lines)
  })

  test('saves the records alone as NDJSON, leaving the page notes out', () => {
    const lines: LogLine[] = [LogLines.record(record(1, 'a'), 1), { kind: 'restart', key: 2 }, LogLines.record(record(2, 'b'), 3)]
    const saved = LogLines.ndjson(lines).trim().split('\n').map((line) => JSON.parse(line) as LogRecord)
    expect(saved.map((entry) => entry.msg)).toEqual(['a', 'b'])
  })
})

describe('LogFormat', () => {
  test('quotes a field only when it would break key=value reading, as the server text log does', () => {
    expect(LogFormat.fields({ path: '/api/keys', key: 'ops team', count: 2, list: [1, 2], nested: { a: 1 } })).toBe(
      'path=/api/keys key="ops team" count=2 list=[1,2] nested="{\\"a\\":1}"',
    )
  })

  test('an unreadable timestamp is shown as sent', () => {
    expect(LogFormat.time('not a time')).toBe('not a time')
    expect(LogFormat.time('2026-12-03T10:11:12.345Z')).toMatch(/^\d{2}:\d{2}:\d{2}\.345$/)
  })
})

describe('LogDownload', () => {
  test('names the file after the server and the moment, in safe characters', () => {
    expect(LogDownload.fileName('Prod / EU #1', new Date(2026, 11, 3, 9, 5, 7))).toBe(
      'silo-logs-prod-eu-1-20261203-090507.ndjson',
    )
    expect(LogDownload.fileName('***', new Date(2026, 0, 1, 0, 0, 0))).toBe('silo-logs-server-20260101-000000.ndjson')
  })
})
