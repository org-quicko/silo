import { memo } from 'react'
import { LogFormat } from './log-format'
import type { LogLine } from './log-line'
import { LogWindow } from './log-window'
import styles from './Logs.module.css'

/**
 * One fixed-height row of the log, placed absolutely at `index` by
 * `LogViewer`. Memoised: a new line arriving must not re-render the rows
 * already on screen.
 */
export const LogRow = memo(function LogRow({
  line,
  index,
  selected,
  onSelect,
}: {
  line: LogLine
  index: number
  selected: boolean
  onSelect: (key: number) => void
}) {
  const style = { top: index * LogWindow.RowHeight, height: LogWindow.RowHeight }

  if (line.kind === 'gap') {
    return (
      <div className={`${styles.row} ${styles.marker}`} style={style}>
        {line.dropped.toLocaleString()} {line.dropped === 1 ? 'line' : 'lines'} left the server’s buffer before this
        page read them
      </div>
    )
  }
  if (line.kind === 'restart') {
    return (
      <div className={`${styles.row} ${styles.marker}`} style={style}>
        The server restarted. Lines below are from the new process.
      </div>
    )
  }

  const { record } = line
  return (
    <button
      type="button"
      className={`${styles.row} ${styles[`row_${record.level}`] ?? ''} ${selected ? styles.selected : ''}`}
      style={style}
      aria-pressed={selected}
      onClick={() => onSelect(line.key)}
    >
      <span className={styles.time}>{LogFormat.time(record.ts)}</span>
      <span className={`${styles.level} ${styles[record.level]}`}>{record.level}</span>
      <span className={styles.text}>
        {record.msg}
        {record.fields && <span className={styles.fields}>{LogFormat.fields(record.fields)}</span>}
      </span>
    </button>
  )
})
