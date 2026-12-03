/**
 * The media writes a claim can confine to one folder (D117).
 *
 * Each is the folder-sized version of a library-wide claim of the same name:
 * `media:create`, `media:delete`, `media:replace`. `purge` and `configure` have
 * no folder form, because each acts on the whole library by definition.
 */
export type MediaFolderPermission = "create" | "delete" | "replace";
