import { Claims } from '@silo/shared/claims'
import type { MediaFolderPermission } from '@silo/shared/media-folder-permission'

/** A folder typed into the key form, read the way the server reads one (D117). */
export class KeyMediaFolder {
  /** The three folder permissions, in the order the library-wide claims are listed. */
  static readonly Permissions: readonly MediaFolderPermission[] = ['create', 'delete', 'replace']

  /**
   * The library path `text` names — `marketing/2026/` reads as
   * `/marketing/2026` — or null when it names the root or nothing a claim can
   * hold.
   *
   * A segment's own spaces are kept, trailing ones included: the library can
   * hold `/Team ` beside `/Team`, so trimming the end of what was picked would
   * grant the sibling. A segment of nothing but spaces is dropped.
   *
   * The root is null on purpose: the whole library is the plain
   * `media:create` in Instance capabilities, and a folder row for it would be
   * a second control for the same claim.
   */
  static normalize(text: string): string | null {
    const path = '/' + text.split('/').filter((segment) => segment.trim().length > 0).join('/')
    if (path === '/') return null
    return Claims.isValid(Claims.media(path, 'create')) ? path : null
  }
}
