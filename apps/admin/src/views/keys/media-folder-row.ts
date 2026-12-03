import type { MediaFolderPermission } from '@silo/shared/media-folder-permission'

/** One folder's media writes in the Advanced tab (D117). */
export interface MediaFolderRow {
  /** The folder as typed. `KeyMediaFolder.normalize` reads it as a library
   *  path; a row whose folder names none composes nothing and is refused on
   *  save. */
  folder: string
  permissions: MediaFolderPermission[]
}
