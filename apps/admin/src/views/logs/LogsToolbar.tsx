import { Download, Eraser, Pause, Play } from 'lucide-react'
import { Button } from '../../components/buttons/Button'
import { ColumnSearch } from '../../components/browser/ColumnSearch'
import { Segmented } from '../../components/controls/Segmented'
import type { LogLevelFilter } from './log-level-filter'
import styles from './Logs.module.css'

const LEVELS: { value: LogLevelFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'info', label: 'Info+' },
  { value: 'warn', label: 'Warn+' },
  { value: 'error', label: 'Error' },
]

/** Level, search, and what to do with the lines: pause, clear, save. */
export function LogsToolbar({
  level,
  query,
  paused,
  canSave,
  onLevel,
  onQuery,
  onTogglePause,
  onClear,
  onSave,
}: {
  level: LogLevelFilter
  query: string
  paused: boolean
  canSave: boolean
  onLevel: (level: LogLevelFilter) => void
  onQuery: (query: string) => void
  onTogglePause: () => void
  onClear: () => void
  onSave: () => void
}) {
  return (
    <div className={styles.toolbar}>
      <Segmented variant="compact" value={level} options={LEVELS} onChange={onLevel} />
      <ColumnSearch label="Search logs" value={query} onChange={onQuery} className={styles.search} />
      <span className={styles.grow} />
      <Button size="sm" onClick={onTogglePause} title={paused ? 'Resume from where it paused' : 'Stop following'}>
        {paused ? <Play size={13} /> : <Pause size={13} />}
        <span>{paused ? 'Resume' : 'Pause'}</span>
      </Button>
      <Button size="sm" onClick={onClear} title="Clear this page; the server keeps its lines">
        <Eraser size={13} />
        <span>Clear</span>
      </Button>
      <Button size="sm" onClick={onSave} disabled={!canSave} title="Save these lines as NDJSON">
        <Download size={13} />
        <span>Download</span>
      </Button>
    </div>
  )
}
