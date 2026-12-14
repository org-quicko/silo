import { ResponsivePopover } from '../../components/modal/ResponsivePopover'
import { Pencil, Trash2 } from 'lucide-react'
import styles from './RowMenu.module.css'

export function RowMenu({
  onClose,
  onEdit,
  onDelete,
  canEdit,
  canDelete,
}: {
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  canEdit: boolean
  canDelete: boolean
}) {
  return (
    <ResponsivePopover title="Entry actions" className={styles.menu} onClose={onClose}>
      <button className={styles.item} onClick={onEdit}>
        <Pencil size={14} /> <span className={styles.label}>{canEdit ? 'Edit' : 'View'}</span>
      </button>
      {canDelete && (
        <button className={`${styles.item} ${styles.danger}`} onClick={onDelete}>
          <Trash2 size={14} /> <span className={styles.label}>Delete</span>
        </button>
      )}
    </ResponsivePopover>
  )
}
