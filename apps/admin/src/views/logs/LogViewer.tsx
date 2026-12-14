import { useMobileLayout } from '../../utils/use-mobile-layout'
import { ArrowDown } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { LogLine } from './log-line'
import { LogRow } from './LogRow'
import { LogWindow } from './log-window'
import styles from './Logs.module.css'

/**
 * The log itself: only the rows in view are rendered, so five thousand lines
 * cost what forty do.
 *
 * It follows the newest line while scrolled to the bottom. Scrolling up stops
 * following and holds the row at the top in place while lines arrive and old
 * ones are trimmed; a pill counts what arrived since and jumps back down.
 */
export function LogViewer({
  lines,
  selected,
  empty,
  onSelect,
}: {
  lines: LogLine[]
  selected: number | null
  /** Shown when there are no rows. */
  empty: string
  onSelect: (key: number) => void
}) {
  const rowHeight = useMobileLayout() ? LogWindow.TouchRowHeight : LogWindow.RowHeight
  const scroller = useRef<HTMLDivElement>(null)
  const anchor = useRef<{ key: number; offset: number } | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(0)
  const [following, setFollowing] = useState(true)

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const observer = new ResizeObserver(() => setHeight(element.clientHeight))
    observer.observe(element)
    setHeight(element.clientHeight)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    if (following) {
      element.scrollTop = element.scrollHeight
    } else if (anchor.current) {
      const index = LogWindow.indexOfKey(lines, anchor.current.key)
      // Resizing from touch to desktop can shrink the row below the old offset.
      element.scrollTop = index * rowHeight + Math.min(anchor.current.offset, rowHeight - 1)
    }
    setScrollTop(element.scrollTop)
  }, [lines, following, rowHeight])

  const onScroll = () => {
    const element = scroller.current
    if (!element) return
    setScrollTop(element.scrollTop)
    setFollowing(LogWindow.atBottom(element.scrollTop, element.clientHeight, element.scrollHeight, rowHeight))
    const top = Math.floor(element.scrollTop / rowHeight)
    anchor.current = lines[top]
      ? { key: lines[top].key, offset: element.scrollTop - top * rowHeight }
      : null
  }

  const range = LogWindow.range(scrollTop, height, lines.length, rowHeight)
  const lastInView = Math.min(lines.length, Math.ceil((scrollTop + height) / rowHeight))
  const newer = following ? 0 : lines.length - lastInView

  return (
    <div className={styles.viewer}>
      <div
        ref={scroller}
        className={styles.scroller}
        onScroll={onScroll}
        // Stop following on the first upward wheel tick, before a line arriving
        // in the same frame can pull the view back down.
        onWheel={(event) => event.deltaY < 0 && setFollowing(false)}
        role="log"
        aria-label="Server log"
        tabIndex={0}
      >
        <div className={styles.rows} style={{ height: lines.length * rowHeight }}>
          {lines.slice(range.start, range.end).map((line, offset) => (
            <LogRow
              key={line.key}
              line={line}
              rowHeight={rowHeight}
              index={range.start + offset}
              selected={line.key === selected}
              onSelect={onSelect}
            />
          ))}
        </div>
        {lines.length === 0 && <div className={styles.empty}>{empty}</div>}
      </div>
      {newer > 0 && (
        <button type="button" className={styles.newer} onClick={() => setFollowing(true)}>
          <ArrowDown size={13} />
          {newer.toLocaleString()} newer {newer === 1 ? 'line' : 'lines'}
        </button>
      )}
    </div>
  )
}
