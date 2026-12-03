import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { Button } from '../../components/buttons/Button'
import { Modal } from '../../components/modal/Modal'
import { ModalActions } from '../../components/modal/ModalActions'
import { ModalBody } from '../../components/modal/ModalBody'
import { ModalCopy } from '../../components/modal/ModalCopy'
import { ModalHeader } from '../../components/modal/ModalHeader'
import { ModalIcon } from '../../components/modal/ModalIcon'
import { FolderTreeRow } from './FolderTreeRow'
import { MediaFolderTree } from './media-folder-tree'
import styles from './MediaLibrary.module.css'

interface Props {
  title: string
  description: string
  /** Every folder in the library, as `GET /api/media/folders` lists them. */
  folders: string[]
  /** The folder to open on and select, when it is in the tree. */
  initialFolder?: string
  /** Why a folder cannot be chosen, or `undefined` when it can. */
  blockedReason: (path: string) => string | undefined
  confirmLabel: string
  onChoose: (path: string) => void
  onClose: () => void
}

/**
 * Choosing one folder of the library from its tree — the same tree the move
 * dialog browses, for a caller that wants a path rather than a move.
 */
export function FolderPickerDialog({
  title,
  description,
  folders,
  initialFolder,
  blockedReason,
  confirmLabel,
  onChoose,
  onClose,
}: Props) {
  const tree = MediaFolderTree.build(folders)
  const known = initialFolder !== undefined && folders.includes(initialFolder)
  const [selected, setSelected] = useState<string | null>(
    known && blockedReason(initialFolder) === undefined ? initialFolder : null,
  )
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(['', ...(known ? MediaFolderTree.ancestors(initialFolder) : [])]),
  )

  const toggle = (path: string) => {
    setExpanded((open) => {
      const next = new Set(open)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  return (
    <Modal onClose={onClose}>
      <ModalHeader>
        <ModalIcon tone="accent">
          <FolderOpen size={20} />
        </ModalIcon>
        <ModalCopy>
          <h3>{title}</h3>
          <ModalBody>{description}</ModalBody>
        </ModalCopy>
      </ModalHeader>

      <div className={styles.tree}>
        <FolderTreeRow
          node={tree}
          depth={0}
          selected={selected}
          expanded={expanded}
          blockedReason={blockedReason}
          onSelect={setSelected}
          onToggle={toggle}
        />
      </div>

      <p className={styles.treeDestination}>
        {folders.length === 0 ? (
          'The library has no folders yet. Close this and type a path instead.'
        ) : selected === null ? (
          'Pick a folder.'
        ) : (
          <>
            Selected <strong>{selected || MediaFolderTree.RootName}</strong>
          </>
        )}
      </p>

      <ModalActions>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={selected === null} onClick={() => selected !== null && onChoose(selected)}>
          {confirmLabel}
        </Button>
      </ModalActions>
    </Modal>
  )
}
