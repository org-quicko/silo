import { Folder } from 'lucide-react'
import type { ReactNode } from 'react'
import type { MediaAsset } from '../../api/types/media-asset'
import { Checkbox } from '../../components/controls/Checkbox'
import { LoadingState } from '../../components/feedback/LoadingState'
import { FolderRow } from './FolderRow'
import { FolderTile } from './FolderTile'
import type { MediaAccess } from './media-access'
import { MediaCard } from './MediaCard'
import { MediaRow } from './MediaRow'
import { UploadZone } from './UploadZone'
import type { useMediaDeleteFlow } from './use-media-delete-flow'
import type { useMediaLibrary } from './use-media-library'
import type { useMediaMoveFlow } from './use-media-move-flow'
import type { useMediaRenameFolderFlow } from './use-media-rename-folder-flow'
import type { useMediaReplaceFlow } from './use-media-replace-flow'
import table from '../../components/data/DataTable.module.css'
import styles from './MediaLibrary.module.css'

interface Props {
  view: 'grid' | 'list'
  library: ReturnType<typeof useMediaLibrary>
  deleteFlow: ReturnType<typeof useMediaDeleteFlow>
  moveFlow: ReturnType<typeof useMediaMoveFlow>
  renameFolderFlow: ReturnType<typeof useMediaRenameFolderFlow>
  replaceFlow: ReturnType<typeof useMediaReplaceFlow>
  /** Upload into the folder on screen, for its empty state. */
  canUpload: boolean
  /** Every other control asks about the item it acts on (D117). */
  access: MediaAccess
  baseUrl: string
  listCols: string
  onBrowse: () => void
  onEditAsset: (asset: MediaAsset) => void
  onPreviewAsset: (asset: MediaAsset) => void
  onDropToFolder: (targetFolder: string, assets: MediaAsset[], folderPaths: string[]) => void
  /** List view only — rendered as the card's own last row (the grid has no
   *  enclosing card to sit inside, so `MediaLibraryView` renders it as its
   *  own block below the tiles there instead). */
  pagination?: ReactNode
}

/**
 * What the current folder shows: the empty states, and the folders and files
 * in whichever of the two layouts is selected.
 */
export function MediaContents({
  view,
  library,
  deleteFlow,
  moveFlow,
  renameFolderFlow,
  replaceFlow,
  canUpload,
  access,
  baseUrl,
  listCols,
  onBrowse,
  onEditAsset,
  onPreviewAsset,
  onDropToFolder,
  pagination,
}: Props) {
  const hasQuery = library.query.trim() !== ''
  const nothingHere = library.subfolders.length === 0 && library.assets.length === 0
  const genuinelyEmpty = nothingHere && !hasQuery

  if (genuinelyEmpty) {
    return canUpload ? (
      <UploadZone
        folder={library.folder}
        uploading={library.uploading}
        onDrop={library.uploadDropped}
        onBrowse={onBrowse}
      />
    ) : (
      <div className={`center-wrap ${styles.empty}`}>
        <Folder size={32} strokeWidth={1.5} />
        <span>This folder is empty.</span>
      </div>
    )
  }

  if (library.loading && nothingHere) {
    return <LoadingState message="Loading the media library…" />
  }

  if (nothingHere) {
    return (
      <div className={`center-wrap ${styles.empty}`}>
        <Folder size={32} strokeWidth={1.5} />
        <span>No files match “{library.query}”.</span>
      </div>
    )
  }

  const noMatchNote = library.assets.length === 0 && hasQuery && (
    <p className={styles.noMatchNote}>No files match these filters.</p>
  )

  const openFolder = (path: string) => () => library.selectFolder(path)
  const renameFolder = (path: string) => () => renameFolderFlow.start(path)
  const deleteFolder = (path: string) => () => deleteFlow.startFolder(path)
  const moveFolder = (path: string) => () => moveFlow.startPicker({ assets: [], folderPaths: [path] })
  const moveAsset = (asset: MediaAsset) => () => moveFlow.startPicker({ assets: [asset], folderPaths: [] })

  const handleDragAsset = (asset: MediaAsset) => (e: React.DragEvent) => {
    const isSelected = library.selected.has(asset.id)
    const movingAssets = isSelected
      ? library.assets.filter((a) => library.selected.has(a.id))
      : [asset]
    const movingFolders = isSelected
      ? library.subfolders.filter((p) => library.selectedFolders.has(p))
      : []

    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({
        assets: movingAssets,
        folderPaths: movingFolders,
      }),
    )
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragFolder = (folderPath: string) => (e: React.DragEvent) => {
    const isSelected = library.selectedFolders.has(folderPath)
    const movingFolders = isSelected
      ? library.subfolders.filter((p) => library.selectedFolders.has(p))
      : [folderPath]
    const movingAssets = isSelected
      ? library.assets.filter((a) => library.selected.has(a.id))
      : []

    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({
        assets: movingAssets,
        folderPaths: movingFolders,
      }),
    )
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleFolderDrop = (targetFolder: string, e: React.DragEvent) => {
    try {
      const raw = e.dataTransfer.getData('application/json')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed.assets || parsed.folderPaths) {
          onDropToFolder(targetFolder, parsed.assets || [], parsed.folderPaths || [])
        }
      }
    } catch {
      // Ignore invalid drag format
    }
  }

  if (view === 'grid') {
    return (
      <>
        <div className={styles.grid}>
          {library.subfolders.map((path) => (
            <FolderTile
              key={path}
              path={path}
              itemCount={library.folderCounts[path]}
              canEdit={access.can('create', path)}
              canDelete={access.can('delete', path)}
              selected={library.selectedFolders.has(path)}
              onToggleSelect={() => library.toggleFolderSelected(path)}
              onOpen={openFolder(path)}
              onRename={renameFolder(path)}
              onMove={moveFolder(path)}
              onDelete={deleteFolder(path)}
              onDragStart={handleDragFolder(path)}
              onDropToFolder={handleFolderDrop}
            />
          ))}
          {library.assets.map((asset) => (
            <MediaCard
              key={asset.id}
              asset={asset}
              baseUrl={baseUrl}
              canEdit={access.can('create', asset.folder)}
              canReplace={access.can('replace', asset.folder)}
              canDelete={access.can('delete', asset.folder)}
              selected={library.selected.has(asset.id)}
              onToggleSelect={() => library.toggleSelected(asset.id)}
              onPreview={onPreviewAsset}
              onEdit={() => onEditAsset(asset)}
              onMove={moveAsset(asset)}
              onReplace={() => replaceFlow.start(asset)}
              onDelete={() => deleteFlow.start([asset])}
              onDragStart={handleDragAsset(asset)}
            />
          ))}
        </div>
        {noMatchNote}
      </>
    )
  }

  const pageItemCount = library.subfolders.length + library.assets.length
  const pageSelectedCount =
    library.subfolders.filter((path) => library.selectedFolders.has(path)).length +
    library.assets.filter((asset) => library.selected.has(asset.id)).length
  const pageSelected = pageItemCount > 0 && pageSelectedCount === pageItemCount
  const pageIndeterminate = !pageSelected && pageSelectedCount > 0

  return (
    <>
      <div className="card">
        <div className={`${table.header} ${table.table} ${styles.listHead}`} style={{ ['--cols' as any]: listCols }}>
          <span className={styles.checkboxCell}>
            <Checkbox
              checked={pageSelected}
              indeterminate={pageIndeterminate}
              onChange={(checked) =>
                library.selectAllOnPage(
                  library.assets.map((asset) => asset.id),
                  library.subfolders,
                  checked,
                )
              }
              aria-label="Select all files and folders on this page"
            />
          </span>
          <span>Name</span>
          <span>Size</span>
          <span>Modified</span>
          <span />
        </div>
        {library.subfolders.map((path) => (
          <FolderRow
            key={path}
            path={path}
            itemCount={library.folderCounts[path]}
            gridCols={listCols}
            selected={library.selectedFolders.has(path)}
            onToggleSelect={() => library.toggleFolderSelected(path)}
            canEdit={access.can('create', path)}
            canDelete={access.can('delete', path)}
            onOpen={openFolder(path)}
            onRename={renameFolder(path)}
            onMove={moveFolder(path)}
            onDelete={deleteFolder(path)}
            onDragStart={handleDragFolder(path)}
            onDropToFolder={handleFolderDrop}
          />
        ))}
        {library.assets.map((asset) => (
          <MediaRow
            key={asset.id}
            asset={asset}
            baseUrl={baseUrl}
            canEdit={access.can('create', asset.folder)}
            canReplace={access.can('replace', asset.folder)}
            canDelete={access.can('delete', asset.folder)}
            gridCols={listCols}
            selected={library.selected.has(asset.id)}
            onToggleSelect={() => library.toggleSelected(asset.id)}
            onPreview={onPreviewAsset}
            onEdit={() => onEditAsset(asset)}
            onMove={moveAsset(asset)}
            onReplace={() => replaceFlow.start(asset)}
            onDelete={() => deleteFlow.start([asset])}
            onDragStart={handleDragAsset(asset)}
          />
        ))}
        {pagination}
      </div>
      {noMatchNote}
    </>
  )
}
