import { describe, expect, test } from 'bun:test'
import { ApiError } from '../../api/api-error'
import type { LogStreamLine } from '../../api/types/log-stream-line'
import { LogFollower, type LogFollowStatus } from './log-follower'

const hello = (heartbeatMs = 15_000) =>
  JSON.stringify({ type: 'hello', boot: 'b1', capacity: 2000, level: 'info', requests: true, heartbeat_ms: heartbeatMs })
const record = (seq: number) => JSON.stringify({ type: 'record', seq, ts: '2026-12-03T00:00:00Z', level: 'info', msg: `line ${seq}` })

/** A follow that sends `lines`, then either ends or stays open until aborted, as a real fetch body does. */
const response = (lines: string[], signal: AbortSignal, stayOpen = false) => {
  const encoder = new TextEncoder()
  return new Response(
    new ReadableStream({
      start(controller) {
        const abort = () => controller.error(new DOMException('aborted', 'AbortError'))
        if (signal.aborted) return abort()
        for (const line of lines) controller.enqueue(encoder.encode(`${line}\n`))
        if (!stayOpen) return controller.close()
        signal.addEventListener('abort', abort)
      },
    }),
  )
}

describe('LogFollower', () => {
  test('reconnects after a drop, asking from where the caller says it got to', async () => {
    const stop = new AbortController()
    const seen: number[] = []
    let cursor = 0
    const asked: number[] = []
    const follower = new LogFollower({
      retryMs: [0],
      open: async (signal) => {
        asked.push(cursor)
        return asked.length === 1 ? response([hello(), record(1)], signal) : response([hello(), record(2)], signal, true)
      },
      onLine: (line: LogStreamLine) => {
        if (line.type !== 'record') return
        cursor = line.seq
        seen.push(line.seq)
        if (line.seq === 2) stop.abort()
      },
      onStatus: () => {},
    })
    await follower.run(stop.signal)
    expect(seen).toEqual([1, 2])
    expect(asked).toEqual([0, 1])
  })

  test('a refused key ends the follow instead of retrying it', async () => {
    const statuses: LogFollowStatus[] = []
    let opened = 0
    await new LogFollower({
      retryMs: [0],
      open: async () => {
        opened += 1
        throw new ApiError(403, 'forbidden', 'this key is missing claim "logs:read"')
      },
      onLine: () => {},
      onStatus: (status) => statuses.push(status),
    }).run(new AbortController().signal)
    expect(opened).toBe(1)
    expect(statuses.at(-1)).toBe('refused')
  })

  test('a connection silent for three heartbeats is dropped and reopened', async () => {
    const stop = new AbortController()
    const messages: string[] = []
    let opened = 0
    await new LogFollower({
      retryMs: [0],
      open: async (signal) => {
        opened += 1
        if (opened === 2) stop.abort()
        return response([hello(5)], signal, true)
      },
      onLine: () => {},
      onStatus: (status, message) => {
        if (status === 'reconnecting' && message) messages.push(message)
      },
    }).run(stop.signal)
    expect(opened).toBe(2)
    expect(messages[0]).toContain('no word from the server')
  })
})
