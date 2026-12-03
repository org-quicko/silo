import { Claims } from '@silo/shared/claims'
import type { MediaFolderPermission } from '@silo/shared/media-folder-permission'
import { MediaPath } from './media-path'

/**
 * What a key may write where in the media library (D117), asked through
 * `Claims` exactly as the server asks it, so a control and a refusal cannot
 * disagree.
 *
 * A write claim may be confined to a folder, so "can this key delete?" has no
 * answer until the folder is known: each control asks about the folder it
 * acts in.
 */
export class MediaAccess {
  private readonly claims: readonly string[]

  constructor(claims: readonly string[]) {
    this.claims = claims
  }

  /** `permission` in `folder` (`''` is the root). */
  can(permission: MediaFolderPermission, folder: string): boolean {
    return Claims.canWriteMedia(this.claims, folder, permission)
  }

  /** `permission` in some part of the library, for a control that is shown
   *  before its folder is chosen. */
  anywhere(permission: MediaFolderPermission): boolean {
    return Claims.hasAnyMediaPermission(this.claims, permission)
  }

  /**
   * Whether moving a selection into `target` would pass: `create` where each
   * item is, and where each lands — `target` for a file, and the folder's
   * new path, `target/<its name>`, for a folder.
   */
  canMove(assets: readonly { folder: string }[], folderPaths: readonly string[], target: string): boolean {
    if (!this.all('create', assets, folderPaths)) return false
    if (assets.length > 0 && !this.can('create', target)) return false
    return folderPaths.every((path) => this.can('create', MediaPath.child(target, MediaPath.name(path))))
  }

  /**
   * Whether New folder can make anything in `parent`: `create` there, or a
   * folder claim naming one of its direct children, which the server allows
   * that child to be made by even while the parent is out of reach.
   */
  canCreateFolderIn(parent: string): boolean {
    if (this.can('create', parent)) return true
    return this.claims.some((claim) => {
      try {
        const parsed = Claims.parse(claim)
        return parsed.kind === 'media' && parsed.mediaPermission === 'create' && MediaPath.parent(parsed.folder!) === parent
      } catch {
        return false
      }
    })
  }

  /** `permission` over every item of a selection: assets at their own folder,
   *  folders at their own path. The server refuses a batch whole when one
   *  item is out of reach, so the control does too. */
  all(permission: MediaFolderPermission, assets: readonly { folder: string }[], folderPaths: readonly string[]): boolean {
    return (
      assets.every((asset) => this.can(permission, asset.folder)) &&
      folderPaths.every((path) => this.can(permission, path))
    )
  }
}
