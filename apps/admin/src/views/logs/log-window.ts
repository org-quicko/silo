/** The rows to render: `start` inclusive, `end` exclusive. */
export interface LogWindowRange {
  start: number
  end: number
}

/**
 * The arithmetic behind rendering only the rows in view.
 *
 * Every row is one line of fixed height, which is what makes the visible range
 * a division rather than a measurement.
 */
export class LogWindow {
  static readonly RowHeight = 24
  /** Rows rendered past each edge, so a fast scroll does not show blank space. */
  static readonly Overscan = 12

  static range(scrollTop: number, viewportHeight: number, count: number): LogWindowRange {
    const first = Math.floor(Math.max(0, scrollTop) / LogWindow.RowHeight)
    const visible = Math.ceil(Math.max(0, viewportHeight) / LogWindow.RowHeight) + 1
    return {
      start: Math.max(0, first - LogWindow.Overscan),
      end: Math.min(count, first + visible + LogWindow.Overscan),
    }
  }

  /** Whether the view is at the newest row, within one row's slack. */
  static atBottom(scrollTop: number, viewportHeight: number, scrollHeight: number): boolean {
    return scrollHeight - scrollTop - viewportHeight <= LogWindow.RowHeight
  }

  /** The index of the first row whose key is at least `key`; `lines` is in key order. */
  static indexOfKey(lines: readonly { key: number }[], key: number): number {
    let low = 0
    let high = lines.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (lines[middle].key < key) low = middle + 1
      else high = middle
    }
    return low
  }
}
