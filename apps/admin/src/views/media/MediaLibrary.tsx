import { useMobileLayout } from '../../utils/use-mobile-layout'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChartPie, FolderPlus, FolderUp, LayoutGrid, List, MoreVertical, Plus, Settings, Trash2 } from 'lucide-react'
import { Claims } from '@silo/shared/claims'
import type { MediaAsset } from '../../api/types/media-asset'
import type { ScopeRef } from '../../api/types/scope-ref'
import type { SessionInfo } from '../../api/types/session-info'
import { Button } from '../../components/buttons/Button'
import { Segmented } from '../../components/controls/Segmented'
import { Breadcrumb } from '../../components/navigation/Breadcrumb'
import { Pagination } from '../../components/data/Pagination'
import { Link } from '../../router/Link'
import { Routes } from '../../router/routes'
import { SmartSearch } from '../search/SmartSearch'
import { TopBar } from '../shell/TopBar'
import { MediaAccess } from './media-access'
import { MediaDialogs } from './MediaDialogs'
import { MediaModifiedFilter } from './MediaModifiedFilter'
import { MediaNotice } from './MediaNotice'
import { MediaPath } from './media-path'
import { MediaPathTrail } from './MediaPathTrail'
import { MediaContents } from './MediaContents'
import { MediaSelectionBar } from './MediaSelectionBar'
import { MediaTypeFilter } from './MediaTypeFilter'
import { useMediaDeleteFlow, type DeleteSubject } from './use-media-delete-flow'
import { useMediaDownloadFlow } from './use-media-download-flow'
import { useMediaLibrary } from './use-media-library'
import { useMediaMoveFlow } from './use-media-move-flow'
import { useMediaPurge } from './use-media-purge'
import { useMediaRenameFolderFlow } from './use-media-rename-folder-flow'
import { useMediaReplaceFlow } from './use-media-replace-flow'
import { ToastManager } from '../../utils/toast-manager'
import styles from './MediaLibrary.module.css'

type LibraryView = 'grid' | 'list'

const VIEW_KEY = 'silo_media_view'
/** A leading checkbox column, since every key may select for a download
 *  (D106). The last column holds six hover actions on a file row since
 *  Replace joined Rename and Move (D66, D67). */
const LIST_COLS = '28px minmax(0, 1fr) 100px 100px 206px'

function deletedMessage(subject: DeleteSubject): string {
  if (subject.kind === 'folder') return `Folder "${MediaPath.name(subject.path)}" deleted`
  const count = subject.kind === 'mixed' ? subject.assets.length + subject.folderPaths.length : subject.assets.length
  return count === 1 ? 'File deleted' : `${count} items deleted`
}

interface Props {
  serverId: string
  scope: ScopeRef
  collections: readonly { name: string; count: number | null }[]
  url: string
  apiKey: string
  claims: string[]
  /** Read by the delete dialog for whether a delete is recoverable (D113). */
  session: SessionInfo | null
  /** A search carried in by the URL — the command palette links assets this way. */
  initialQuery?: string
  /** Directory folder carried in by the URL path. */
  initialFolder?: string
  /** Fired when folder navigation changes so the router URL updates. */
  onFolderChange?: (folder: string) => void
}

/**
 * The media library: one instance-global catalog (D23), browsed one folder
 * at a time like a directory tree — folders and files share the same grid at
 * whatever level you're at, and clicking a folder navigates into it rather
 * than just filtering the current view.
 *
 * The contents and every operation on them live in `useMediaLibrary`; this file
 * is the page.
 */
export function MediaLibraryView({
  serverId,
  scope,
  collections,
  url,
  apiKey,
  claims,
  session,
  initialQuery = '',
  initialFolder = '',
  onFolderChange,
}: Props) {
  const library = useMediaLibrary(url, apiKey, initialQuery, initialFolder, onFolderChange)
  const deleteFlow = useMediaDeleteFlow(library.bulkDelete, library.deleteFolderRecursive, (subject) =>
    ToastManager.show(deletedMessage(subject)),
  )
  const purgeFlow = useMediaPurge(library.purge, () => ToastManager.show('Media library purged'))
  const renameFolderFlow = useMediaRenameFolderFlow(library.renameFolder, () => ToastManager.show('Folder renamed'))
  const replaceFlow = useMediaReplaceFlow(library.usageOf, library.replaceContent, () =>
    ToastManager.show('File replaced'),
  )
  const moveFlow = useMediaMoveFlow(library.moveItems, (subject, target) => {
    const count = subject.assets.length + subject.folderPaths.length
    const targetLabel = target === '' ? 'root' : `"${MediaPath.name(target)}"`
    ToastManager.show(count === 1 ? `Moved 1 item to ${targetLabel}` : `Moved ${count} items to ${targetLabel}`)
  })

  const [editing, setEditing] = useState<MediaAsset | null>(null)
  const [editingBusy, setEditingBusy] = useState(false)
  const [editingError, setEditingError] = useState('')
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [creatingFolderBusy, setCreatingFolderBusy] = useState(false)
  const [creatingFolderError, setCreatingFolderError] = useState('')
  const mobile = useMobileLayout()
  const [headMenuOpen, setHeadMenuOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null)
  const [view, setView] = useState<LibraryView>(
    () => (localStorage.getItem(VIEW_KEY) as LibraryView | null) || 'grid',
  )
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const headMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!headMenuOpen) return
    const onDoc = (e: MouseEvent) => {
      if (headMenuRef.current && !headMenuRef.current.contains(e.target as Node)) setHeadMenuOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [headMenuOpen])

  // Write claims may be confined to a folder (D117), so each control asks
  // about the folder it acts in. Replace is its own claim, not `media:create`
  // (D67); whether the key may replace *this* file is a second question the
  // dialog answers, from the referrers, through `MediaContentAvailability`.
  const access = useMemo(() => new MediaAccess(claims), [claims])
  const canUpload = access.can('create', library.folder)
  // Both halves, exactly as `POST /api/media/purge` asks for them (D65), and
  // library-wide: purge has no folder form.
  const canPurge = Claims.has(claims, Claims.MediaDelete) && Claims.has(claims, Claims.MediaPurge)
  const baseUrl = url ? (url.endsWith('/') ? url.slice(0, -1) : url) : ''
  const downloadFlow = useMediaDownloadFlow(url, apiKey, baseUrl, library.setError, (message) =>
    ToastManager.show(message),
  )

  const browse = () => fileInput.current?.click()
  const browseFolder = () => folderInput.current?.click()

  /** Hands the pick on, then clears the input: a folder is often picked a
   *  second time after its names were fixed, and the same pick fires nothing. */
  const takePicked = (input: HTMLInputElement) => {
    if (input.files?.length) library.uploadFiles(input.files)
    input.value = ''
  }

  const progress = library.uploadProgress
  const uploadLabel = progress ? `Uploading ${progress.done} of ${progress.total}…` : 'Upload files'

  const changeView = (next: LibraryView) => {
    setView(next)
    localStorage.setItem(VIEW_KEY, next)
  }

  /** A refusal keeps the dialog open with the message inside it, so only a
   *  success closes — the same rule every other dialog in the library takes. */
  const submitNewFolder = async (name: string) => {
    setCreatingFolderBusy(true)
    setCreatingFolderError('')
    try {
      const failure = await library.createFolder(MediaPath.child(library.folder, name))
      setCreatingFolderError(failure ?? '')
      if (!failure) {
        setCreatingFolder(false)
        ToastManager.show(`Folder "${name}" created`)
      }
    } finally {
      setCreatingFolderBusy(false)
    }
  }

  const openNewFolder = () => {
    setCreatingFolderError('')
    setCreatingFolder(true)
  }

  const openRename = (asset: MediaAsset) => {
    setEditingError('')
    setEditing(asset)
  }

  /** A move needs create where each item is and where it lands (D117). */
  const handleDropToFolder = (targetFolder: string, assets: MediaAsset[], folderPaths: string[]) => {
    if (!access.canMove(assets, folderPaths, targetFolder)) return
    moveFlow.start({ assets, folderPaths }, targetFolder)
  }

  const selectedAssets = library.assets.filter((asset) => library.selected.has(asset.id))
  const selectedFolderPaths = library.subfolders.filter((path) => library.selectedFolders.has(path))
  const selectedCount = selectedAssets.length + selectedFolderPaths.length

  const pager = library.total > 0 && (
    <Pagination
      bordered={view === 'grid'}
      page={Math.floor(library.offset / library.pageSize) + 1}
      pageSize={library.pageSize}
      total={library.total}
      onPageChange={(page) => library.setOffset((page - 1) * library.pageSize)}
      onPageSizeChange={library.setPageSize}
    />
  )

  return (
    <>
      <TopBar
        search={
          <SmartSearch
            serverId={serverId}
            url={url}
            apiKey={apiKey}
            scope={scope}
            collections={collections}
          />
        }
      />

      <div className="content">
        <Breadcrumb crumbs={[{ label: 'Admin' }, { label: 'Media Library' }]} />
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(event) => takePicked(event.target)}
        />
        {/* React's types do not know `webkitdirectory`; the spread carries it to the DOM. */}
        <input
          ref={folderInput}
          type="file"
          hidden
          {...{ webkitdirectory: '' }}
          onChange={(event) => takePicked(event.target)}
        />

        <div className={`page-head ${styles.pageHeader}`}>
          <div className="page-title-group">
            <h2 className="page-title">Media Library</h2>
            <span className="page-sub">
              One library for the whole instance. Collections reference these files by ID,
              <br />
              so a file can be reused across entries.
            </span>
          </div>
          <div className="head-actions">
            {!canUpload && access.canCreateFolderIn(library.folder) && (
              <Button variant="secondary" onClick={openNewFolder}>
                <FolderPlus size={14} /> New folder
              </Button>
            )}
            {canUpload && (
              <>
                <Button variant="secondary" onClick={openNewFolder}>
                  <FolderPlus size={14} /> New folder
                </Button>
                {!mobile && (
                  <Button variant="secondary" onClick={browseFolder} disabled={library.uploading}>
                    <FolderUp size={14} /> Upload folder
                  </Button>
                )}
                <Button variant="primary" onClick={browse} disabled={library.uploading}>
                  <Plus size={14} /> {uploadLabel}
                </Button>
              </>
            )}
            <div ref={headMenuRef} className={styles.headMenuWrap}>
              <Button
                variant="secondary"
                className={styles.headMenuButton}
                aria-label="More actions"
                title="More actions"
                onClick={() => setHeadMenuOpen((open) => !open)}
              >
                <MoreVertical size={16} />
              </Button>
              {headMenuOpen && (
                <div className={styles.headMenu}>
                  {mobile && canUpload && (
                    <button
                      type="button"
                      className={styles.cardMenuItem}
                      disabled={library.uploading}
                      onClick={() => {
                        setHeadMenuOpen(false)
                        browseFolder()
                      }}
                    >
                      <FolderUp size={16} /> Upload folder
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.cardMenuItem}
                    onClick={() => {
                      setHeadMenuOpen(false)
                      setStatsOpen(true)
                    }}
                  >
                    <ChartPie size={14} /> <span>Library stats</span>
                  </button>
                  <Link
                    to={Routes.serverSettings(serverId, 'media-storage')}
                    className={styles.cardMenuItem}
                    onNavigate={() => setHeadMenuOpen(false)}
                  >
                    <Settings size={14} /> <span>Storage settings</span>
                  </Link>
                  {canPurge && (
                    <button
                      type="button"
                      className={`${styles.cardMenuItem} ${styles.cardMenuDanger}`}
                      onClick={() => {
                        setHeadMenuOpen(false)
                        purgeFlow.start()
                      }}
                    >
                      <Trash2 size={14} /> <span>Purge library</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <MediaNotice
          message={library.error}
          className={styles.error}
          onDismiss={() => library.setError('')}
        />
        <MediaNotice
          message={library.stalled}
          className={styles.stalled}
          onDismiss={() => library.setStalled('')}
        />
        <MediaNotice
          message={library.deleteIssues}
          className={styles.deleteIssues}
          onDismiss={() => library.setDeleteIssues('')}
        />

        <MediaPathTrail
          folder={library.folder}
          canDrop={access.anywhere('create')}
          onSelectFolder={library.selectFolder}
          onDropToFolder={handleDropToFolder}
        />

        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <MediaTypeFilter extensions={library.extensions} value={library.ext} onChange={library.setExt} />
            <MediaModifiedFilter value={library.modified} onChange={library.setModified} />
          </div>
          <Segmented
            value={view}
            onChange={changeView}
            variant="compact"
            options={[
              { value: 'grid', label: <LayoutGrid size={14} aria-label="Grid view" /> },
              { value: 'list', label: <List size={14} aria-label="List view" /> },
            ]}
          />
        </div>

        {selectedCount > 0 && (
          <MediaSelectionBar
            count={selectedCount}
            canMove={access.all('create', selectedAssets, selectedFolderPaths)}
            canDelete={access.all('delete', selectedAssets, selectedFolderPaths)}
            downloading={downloadFlow.busy}
            onClear={library.clearSelection}
            onDownload={() => downloadFlow.start(selectedAssets, selectedFolderPaths)}
            onMove={() => moveFlow.startPicker({ assets: selectedAssets, folderPaths: selectedFolderPaths })}
            onDelete={() => deleteFlow.startMixed(selectedAssets, selectedFolderPaths)}
          />
        )}

        <MediaContents
          view={view}
          library={library}
          deleteFlow={deleteFlow}
          moveFlow={moveFlow}
          renameFolderFlow={renameFolderFlow}
          replaceFlow={replaceFlow}
          canUpload={canUpload}
          access={access}
          baseUrl={baseUrl}
          listCols={LIST_COLS}
          onBrowse={browse}
          onEditAsset={openRename}
          onPreviewAsset={setPreviewAsset}
          onDropToFolder={handleDropToFolder}
          pagination={view === 'list' ? pager : undefined}
        />

        {view === 'grid' && pager}
      </div>

      <MediaDialogs
        url={url}
        apiKey={apiKey}
        statsOpen={statsOpen}
        onCloseStats={() => setStatsOpen(false)}
        downloadFlow={downloadFlow}
        claims={claims}
        session={session}
        baseUrl={baseUrl}
        assets={library.assets}
        editing={editing}
        editingBusy={editingBusy}
        editingError={editingError}
        deleteFlow={deleteFlow}
        moveFlow={moveFlow}
        purgeFlow={purgeFlow}
        renameFolderFlow={renameFolderFlow}
        replaceFlow={replaceFlow}
        previewAsset={previewAsset}
        onClosePreview={() => setPreviewAsset(null)}
        onNavigatePreview={setPreviewAsset}
        onRenameAsset={async (filename) => {
          if (!editing) return
          setEditingBusy(true)
          setEditingError('')
          try {
            const failure = await library.rename(editing.id, filename, editing.folder)
            setEditingError(failure ?? '')
            if (!failure) {
              setEditing(null)
              ToastManager.show('File renamed')
            }
          } finally {
            setEditingBusy(false)
          }
        }}
        onCloseRenameAsset={() => setEditing(null)}
        creatingFolder={creatingFolder}
        creatingFolderBusy={creatingFolderBusy}
        creatingFolderError={creatingFolderError}
        currentFolder={library.folder}
        folders={library.allFolders}
        onCreateFolder={submitNewFolder}
        onCloseNewFolder={() => setCreatingFolder(false)}
      />
    </>
  )
}
