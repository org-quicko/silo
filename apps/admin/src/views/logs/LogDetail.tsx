import { X } from 'lucide-react'
import type { LogRecord } from '../../api/types/log-record'
import { CopyButton } from '../../components/buttons/CopyButton'
import styles from './Logs.module.css'

/** One record in full — the row shows a single line of it. */
export function LogDetail({ record, onClose }: { record: LogRecord; onClose: () => void }) {
  const json = JSON.stringify(record, null, 2)
  return (
    <section className={styles.detail} aria-label="Log line">
      <div className={styles.detailHead}>
        <span className={`${styles.level} ${styles[record.level]}`}>{record.level}</span>
        <span>{record.ts}</span>
        <span className={styles.detailSeq}>#{record.seq}</span>
        <span className={styles.grow} />
        <CopyButton text={json} label="Copy JSON" />
        <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close" title="Close">
          <X size={14} />
        </button>
      </div>
      <pre className={styles.detailBody}>{json}</pre>
    </section>
  )
}
