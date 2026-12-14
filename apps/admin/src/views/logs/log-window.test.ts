import { describe, expect, test } from 'bun:test'
import { LogWindow } from './log-window'

describe('LogWindow', () => {
  const row = LogWindow.RowHeight

  test('renders the rows in view plus the overscan, clamped to the list', () => {
    expect(LogWindow.range(0, row * 10, 5000)).toEqual({ start: 0, end: 11 + LogWindow.Overscan })
    const middle = LogWindow.range(row * 1000, row * 10, 5000)
    expect(middle.start).toBe(1000 - LogWindow.Overscan)
    expect(middle.end).toBe(1000 + 11 + LogWindow.Overscan)
    expect(LogWindow.range(row * 4990, row * 10, 5000).end).toBe(5000)
    expect(LogWindow.range(0, 0, 0)).toEqual({ start: 0, end: 0 })
  })

  test('counts the bottom within one row of slack', () => {
    expect(LogWindow.atBottom(900, 100, 1000)).toBe(true)
    expect(LogWindow.atBottom(900 - row, 100, 1000)).toBe(true)
    expect(LogWindow.atBottom(900 - row - 1, 100, 1000)).toBe(false)
  })

  test('finds the first row at or after a key, so a trimmed anchor lands on what follows it', () => {
    const lines = [3, 5, 8, 13].map((key) => ({ key }))
    expect(LogWindow.indexOfKey(lines, 8)).toBe(2)
    expect(LogWindow.indexOfKey(lines, 6)).toBe(2)
    expect(LogWindow.indexOfKey(lines, 1)).toBe(0)
    expect(LogWindow.indexOfKey(lines, 99)).toBe(4)
  })
})

test('touch rows use the same height for the rendered range and live tail', () => {
  const height = LogWindow.TouchRowHeight
  expect(LogWindow.range(height * 40, height * 6, 100, height)).toEqual({
    start: 40 - LogWindow.Overscan,
    end: 47 + LogWindow.Overscan,
  })
  expect(LogWindow.atBottom(0, 200, 200 + height, height)).toBe(true)
  expect(LogWindow.atBottom(0, 200, 201 + height, height)).toBe(false)
})
