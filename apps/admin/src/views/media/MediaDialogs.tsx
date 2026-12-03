import type { MediaAsset } from '../../api/types/media-asset'
import type { SessionInfo } from '../../api/types/session-info'
import { AssetInUseDialog } from './AssetInUseDialog'
import { DeleteAssetDialog } from './DeleteAssetDialog'
import { DownloadArchiveDialog } from './DownloadArchiveDialog'
import { MediaContentAvailability } from './media-content-availability'
import { MergeFolderDialog } from './MergeFolderDialog'
import { MoveMediaDialog } from './MoveMediaDialog'
import { MediaAccess } from './media-access'
import { MoveToFolderDialog } from './MoveToFolderDialog'
import { MediaPreviewDialog } from './MediaPreviewDialog'
import { MediaStatsDialog } from './MediaStatsDialog'
import { NewFolderDialog } from './NewFolderDialog'
import { PurgeLibraryDialog } from './PurgeLibraryDialog'
import { RenameAssetDialog } from './RenameAssetDialog'
import { RenameFolderDialog } from './RenameFolderDialog'
import { ReplaceAssetDialog } from './ReplaceAssetDialog'
import type { useMediaDeleteFlow } from './use-media-delete-flow'
import type { useMediaDownloadFlow } from './use-media-download-flow'
import type { useMediaMoveFlow } from './use-media-move-flow'
import type { useMediaPurge } from './use-media-purge'
import type { useMediaRenameFolderFlow } from './use-media-rename-folder-flow'
import type { useMediaReplaceFlow } from './use-media-replace-flow'

interface Props {
  url: string
  apiKey: string
  statsOpen: boolean
  onCloseStats: () => void
  downloadFlow: ReturnType<typeof useMediaDownloadFlow>
  claims: string[]
  /** Read by the delete dialog for whether a delete is recoverable (D113). */
  session: SessionInfo | null
  baseUrl: string
  assets: MediaAsset[]
  editing: MediaAsset | null
  editingBusy: boolean
  /** Why the open rename dialog's last save was refused. */
  editingError: string
  deleteFlow: ReturnType<typeof useMediaDeleteFlow>
  moveFlow: ReturnType<typeof useMediaMoveFlow>
  purgeFlow: ReturnType<typeof useMediaPurge>
  renameFolderFlow: ReturnType<typeof useMediaRenameFolderFlow>
  replaceFlow: ReturnType<typeof useMediaReplaceFlow>
  previewAsset: MediaAsset | null
  onClosePreview: () => void
  onNavigatePreview: (asset: MediaAsset) => void
  onRenameAsset: (filename: string) => void
  onCloseRenameAsset: () => void
  creatingFolder: boolean
  creatingFolderBusy: boolean
  /** Why the open new-folder dialog's last attempt was refused. */
  creatingFolderError: string
  /** Where the library is now: the new folder's parent, and the branch the
   *  move picker opens on. */
  currentFolder: string
  /** Every folder in the library, flat — the move picker's tree. */
  folders: string[]
  onCreateFolder: (name: string) => void
  onCloseNewFolder: () => void
}

/**
 * Every overlay the library can open, in one place.
 *
 * The flows decide *which* is showing and are passed whole rather than
 * unpacked: each already owns a mutually exclusive pair (a confirm and its
 * follow-up), so splitting one across a prop list would put that exclusivity
 * back in the caller's hands. `MediaLibraryView` is then the page and this is
 * what the page can ask.
 */
export function MediaDialogs({
  url,
  apiKey,
  statsOpen,
  onCloseStats,
  downloadFlow,
  claims,
  session,
  baseUrl,
  assets,
  editing,
  editingBusy,
  editingError,
  deleteFlow,
  moveFlow,
  purgeFlow,
  renameFolderFlow,
  replaceFlow,
  previewAsset,
  onClosePreview,
  onNavigatePreview,
  onRenameAsset,
  onCloseRenameAsset,
  creatingFolder,
  creatingFolderBusy,
  creatingFolderError,
  currentFolder,
  folders,
  onCreateFolder,
  onCloseNewFolder,
}: Props) {
  return (
    <>
      {statsOpen && <MediaStatsDialog url={url} apiKey={apiKey} onClose={onCloseStats} />}

      {downloadFlow.archive && (
        <DownloadArchiveDialog
          archive={downloadFlow.archive}
          onDownload={downloadFlow.open}
          onClose={downloadFlow.close}
        />
      )}

      {previewAsset && (
        <MediaPreviewDialog
          asset={previewAsset}
          assets={assets}
          baseUrl={baseUrl}
          onClose={onClosePreview}
          onNavigate={onNavigatePreview}
        />
      )}

      {moveFlow.subject && moveFlow.targetFolder !== null && (
        <MoveMediaDialog
          subject={moveFlow.subject}
          targetFolder={moveFlow.targetFolder}
          busy={moveFlow.busy}
          error={moveFlow.error}
          onConfirm={moveFlow.confirm}
          onClose={moveFlow.cancel}
        />
      )}

      {moveFlow.subject && moveFlow.targetFolder === null && (
        <MoveToFolderDialog
          subject={moveFlow.subject}
          currentFolder={currentFolder}
          folders={folders}
          busy={moveFlow.busy}
          error={moveFlow.error}
          onMove={moveFlow.moveTo}
          onClose={moveFlow.cancel}
          access={new MediaAccess(claims)}
        />
      )}

      {replaceFlow.asset && (
        <ReplaceAssetDialog
          asset={replaceFlow.asset}
          usageCount={replaceFlow.referrers?.usage_count ?? null}
          unavailable={
            replaceFlow.referrers
              ? MediaContentAvailability.unavailable([replaceFlow.referrers], claims)
              : null
          }
          loading={replaceFlow.loading}
          busy={replaceFlow.busy}
          error={replaceFlow.error}
          onReplace={replaceFlow.confirm}
          onClose={replaceFlow.cancel}
        />
      )}

      {editing && (
        <RenameAssetDialog
          asset={editing}
          busy={editingBusy}
          error={editingError}
          onSave={onRenameAsset}
          onClose={onCloseRenameAsset}
        />
      )}

      {creatingFolder && (
        <NewFolderDialog
          parent={currentFolder}
          busy={creatingFolderBusy}
          error={creatingFolderError}
          onCreate={onCreateFolder}
          onClose={onCloseNewFolder}
        />
      )}

      {renameFolderFlow.path !== null && !renameFolderFlow.mergeOffer && (
        <RenameFolderDialog
          path={renameFolderFlow.path}
          busy={renameFolderFlow.busy}
          error={renameFolderFlow.error}
          onSave={renameFolderFlow.save}
          onClose={renameFolderFlow.cancel}
        />
      )}

      {renameFolderFlow.mergeOffer && (
        <MergeFolderDialog
          from={renameFolderFlow.mergeOffer.from}
          to={renameFolderFlow.mergeOffer.to}
          busy={renameFolderFlow.busy}
          onConfirm={renameFolderFlow.confirmMerge}
          onClose={renameFolderFlow.cancel}
        />
      )}

      {purgeFlow.purging && (
        <PurgeLibraryDialog
          busy={purgeFlow.busy}
          error={purgeFlow.error}
          onConfirm={purgeFlow.confirm}
          onClose={purgeFlow.cancel}
        />
      )}

      {deleteFlow.subject && !deleteFlow.inUse && (
        <DeleteAssetDialog
          subject={deleteFlow.subject}
          busy={deleteFlow.busy}
          session={session}
          onConfirm={deleteFlow.confirm}
          onClose={deleteFlow.cancel}
        />
      )}

      {deleteFlow.inUse && (
        <AssetInUseDialog
          assets={deleteFlow.inUse}
          checked={deleteFlow.forceChecked}
          busy={deleteFlow.busy}
          forceUnavailable={MediaContentAvailability.unavailable(deleteFlow.inUse, claims)}
          onCheckedChange={deleteFlow.setForceChecked}
          onForceDelete={deleteFlow.forceDelete}
          onClose={deleteFlow.cancel}
        />
      )}
    </>
  )
}
