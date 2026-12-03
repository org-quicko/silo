import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../api/silo-api'
import type { LogRecord } from '../../api/types/log-record'
import type { LogStreamHello } from '../../api/types/log-stream-hello'
import type { LogStreamLine } from '../../api/types/log-stream-line'
import { usePageVisible } from '../../utils/use-page-visible'
import { LogFollower, type LogFollowStatus } from './log-follower'
import type { LogLine } from './log-line'
import { LogLines } from './log-lines'

/** What the Logs page asks of its stream. */
export interface LogStreamOptions {
  enabled: boolean
  /** The quietest level to show; absent shows everything the server keeps. */
  level?: LogRecord['level']
  paused: boolean
}

/**
 * Follows the server's log for the Logs page (D118).
 *
 * Lines are gathered off the stream and committed at most once per animation
 * frame, so a burst costs one render, and the list keeps the newest
 * `LogLines.Max`. Pausing or hiding the tab closes the connection; resuming
 * reconnects after the last line read, so the server's buffer fills the gap.
 * A new level starts over from the top of that buffer.
 */
export function useLogStream(url: string, apiKey: string, { enabled, level, paused }: LogStreamOptions) {
  const [lines, setLines] = useState<LogLine[]>([])
  const [status, setStatus] = useState<LogFollowStatus>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [hello, setHello] = useState<LogStreamHello | null>(null)
  const visible = usePageVisible()
  const cursor = useRef({ boot: '', seq: 0 })
  const pending = useRef<LogLine[]>([])
  const frame = useRef(0)
  const nextKey = useRef(1)

  const flush = useCallback(() => {
    frame.current = 0
    const incoming = pending.current
    if (incoming.length === 0) return
    pending.current = []
    setLines((previous) => LogLines.append(previous, incoming))
  }, [])

  const queue = useCallback(
    (line: LogLine) => {
      pending.current.push(line)
      if (pending.current.length > LogLines.Max) pending.current.splice(0, pending.current.length - LogLines.Max)
      if (!frame.current) frame.current = requestAnimationFrame(flush)
    },
    [flush],
  )

  const clear = useCallback(() => {
    pending.current = []
    setLines([])
  }, [])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  useEffect(() => {
    cursor.current = { boot: '', seq: 0 }
    clear()
  }, [url, apiKey, level, clear])

  const live = enabled && visible && !paused
  useEffect(() => {
    if (!live) {
      setStatus('paused')
      return
    }
    const take = (line: LogStreamLine) => {
      if (line.type === 'hello') {
        if (cursor.current.boot && cursor.current.boot !== line.boot) {
          cursor.current = { boot: line.boot, seq: 0 }
          queue({ kind: 'restart', key: nextKey.current++ })
        }
        cursor.current.boot = line.boot
        setHello(line)
      } else if (line.type === 'record') {
        const { type: _type, ...record } = line
        cursor.current.seq = record.seq
        queue(LogLines.record(record, nextKey.current++))
      } else if (line.type === 'gap') {
        queue({ kind: 'gap', key: nextKey.current++, dropped: line.dropped })
      }
    }
    const stop = new AbortController()
    const follower = new LogFollower({
      open: (signal) =>
        api.logs.follow(url, apiKey, { after: cursor.current.seq, boot: cursor.current.boot, level }, signal),
      onLine: take,
      onStatus: (next, message) => {
        setStatus(next)
        if (next === 'live') setError(null)
        else if (message !== undefined) setError(message)
      },
    })
    void follower.run(stop.signal)
    return () => stop.abort()
  }, [live, url, apiKey, level, queue])

  return { lines, status, error, hello, clear }
}
