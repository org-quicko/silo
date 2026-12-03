import type { MediaFolderPermission } from "./media-folder-permission";

/**
 * A media write confined to one folder and everything beneath it:
 * `media:<folder>:<permission>`, as in `media:/marketing/2026:create` (D117).
 *
 * The folder is a normalized library path — it starts with `/`, has no empty
 * segment and no trailing `/` — and `Claims.normalize` enforces its segment
 * rule at runtime. There is no spelling for the root: the whole library is the
 * plain `media:create`, which already exists, and a second way to write it
 * would be a second string to compare.
 */
export type MediaFolderClaim = `media:/${string}:${MediaFolderPermission}`;
