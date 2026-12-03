import { useState } from 'react'
import { FolderOpen, Plus, Trash2 } from 'lucide-react'
import { Claims } from '@silo/shared/claims'
import { MediaFolderName } from '@silo/shared/media-folder-name'
import type { MediaFolderPermission } from '@silo/shared/media-folder-permission'
import { Button } from '../../components/buttons/Button'
import { ClaimWords } from '../../claims/claim-words'
import { FolderPickerDialog } from '../media/FolderPickerDialog'
import { KeyMediaFolder } from './key-media-folder'
import type { MediaFolderRow } from './media-folder-row'
import styles from './KeyForm.module.css'

interface Props {
  rows: MediaFolderRow[]
  /** Existing library folders, offered as suggestions and in the browser. */
  folders: string[]
  ownClaims: string[]
  onChange: (rows: MediaFolderRow[]) => void
}

/**
 * Media writes confined to a folder and everything beneath it (D117).
 *
 * Its own block rather than a row in Instance capabilities, because the plain
 * `media:create` there already means the whole library and a folder row is the
 * narrower of the two. A folder is typed or picked from the library's tree;
 * typing stays, because a claim names a path, and a path the library does not
 * hold yet is still one an operator may grant. A permission the current key
 * could not delegate in that folder is offered disabled, and the row says why.
 */
export function MediaFolderGrants({ rows, folders, ownClaims, onChange }: Props) {
  const [browsing, setBrowsing] = useState<number | null>(null)

  const replace = (index: number, row: MediaFolderRow) =>
    onChange(rows.map((held, position) => (position === index ? row : held)))

  const delegatable = (folder: string, permission: MediaFolderPermission): boolean =>
    Claims.canDelegate(ownClaims, [Claims.media(folder, permission)])

  /** Why a row's checkboxes are off, or null when at least one is on offer. */
  const hint = (row: MediaFolderRow): string | null => {
    if (!row.folder.trim()) return null
    const folder = KeyMediaFolder.normalize(row.folder)
    if (folder === null) return `Not a folder a claim can name. ${MediaFolderName.Rule}`
    if (!KeyMediaFolder.Permissions.some((permission) => delegatable(folder, permission))) {
      return 'The current key cannot grant media writes in this folder.'
    }
    return null
  }

  /** The library root is the Media capabilities below, and a folder the
   *  current key can grant nothing in is not worth choosing. */
  const pickerBlockedReason = (path: string): string | undefined => {
    if (path === '') return 'The whole library is the Media capabilities below.'
    if (!KeyMediaFolder.Permissions.some((permission) => delegatable(path, permission))) {
      return 'The current key cannot grant media writes in this folder.'
    }
    return undefined
  }

  const browsed = browsing === null ? null : rows[browsing]

  return (
    <div className={styles.block}>
      <h3>Media folders</h3>
      <p>
        Upload, delete or replace files in one folder and every folder inside it. The Media
        capabilities below cover the whole library.
      </p>

      {rows.length === 0 ? (
        <p className={styles.wildNote}>No folder grants. Add a folder to confine media writes to it.</p>
      ) : (
        rows.map((row, index) => {
          const folder = KeyMediaFolder.normalize(row.folder)
          const note = hint(row)
          return (
            <div className={styles.advancedRow} key={index}>
              <div className={styles.advancedRowHead}>
                <div className={styles.scopeRow}>
                  <input
                    className="input"
                    list="silo-known-media-folders"
                    placeholder="Type a path like /marketing, or browse"
                    aria-label="Folder"
                    value={row.folder}
                    onChange={(event) => replace(index, { ...row, folder: event.target.value })}
                  />
                </div>
                <Button variant="secondary" size="sm" onClick={() => setBrowsing(index)}>
                  <FolderOpen size={13} /> Browse
                </Button>
                <button
                  type="button"
                  className={styles.scopeRemove}
                  title="Remove folder"
                  onClick={() => onChange(rows.filter((_, position) => position !== index))}
                >
                  <Trash2 size={14} />
                </button>
              </div>

              {note && <p className={styles.wildNote}>{note}</p>}

              <div className={styles.permissions}>
                {KeyMediaFolder.Permissions.map((permission) => {
                  const unavailable = folder === null || !delegatable(folder, permission)
                  return (
                    <label
                      key={permission}
                      className={`${styles.permission} ${unavailable ? styles.permissionBlocked : ''}`}
                      title={
                        folder === null
                          ? 'Type or browse to a folder first.'
                          : unavailable
                            ? 'The current key cannot delegate this permission in this folder.'
                            : ClaimWords.mediaFolder[permission]
                      }
                    >
                      <input
                        type="checkbox"
                        checked={row.permissions.includes(permission)}
                        disabled={unavailable}
                        onChange={() =>
                          replace(index, {
                            ...row,
                            permissions: row.permissions.includes(permission)
                              ? row.permissions.filter((held) => held !== permission)
                              : [...row.permissions, permission],
                          })
                        }
                      />
                      <span>
                        <b>{ClaimWords.mediaFolder[permission]}</b>
                        <small>{permission}</small>
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )
        })
      )}

      <datalist id="silo-known-media-folders">
        {folders.map((known) => (
          <option key={known} value={known} />
        ))}
      </datalist>

      <Button variant="secondary" size="sm" onClick={() => onChange([...rows, { folder: '', permissions: [] }])}>
        <Plus size={13} /> Add folder
      </Button>

      {browsing !== null && browsed && (
        <FolderPickerDialog
          title="Choose a folder"
          description="The grant covers this folder and every folder inside it."
          folders={folders}
          initialFolder={KeyMediaFolder.normalize(browsed.folder) ?? undefined}
          blockedReason={pickerBlockedReason}
          confirmLabel="Choose"
          onChoose={(path) => {
            replace(browsing, { ...browsed, folder: path })
            setBrowsing(null)
          }}
          onClose={() => setBrowsing(null)}
        />
      )}
    </div>
  )
}
