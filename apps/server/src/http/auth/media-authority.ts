import type { Context } from "hono";
import { Claims } from "@silo/shared/claims";
import type { MediaFolderPermission } from "@silo/shared/media-folder-permission";
import { ForbiddenError } from "../../core/errors/forbidden-error";
import type { AuthenticatedKey } from "../../core/keys/authenticated-key";
import type { MediaFolderGuard } from "../../core/media/media-folder-guard";
import type { MediaService } from "../../core/services/media/media-service";
import { RouteAuth } from "./route-auth";

/**
 * What a media write asks for, now that a write claim can be confined to a
 * folder (D117).
 *
 * Every check is "the permission, at the folder the write lands in". The root
 * folder's claim is the plain library-wide one (`media:create`), so a key
 * minted before D117 is asked exactly what it was asked before.
 *
 * An asset's folder is checked twice: here, before the request body is read,
 * so a key that cannot reach the asset pays for nothing; and again under the
 * write lock through {@link guard}, against the folder the write finds — an
 * asset another key moved in between is judged where it now is.
 */
export class MediaAuthority {
  /**
   * Refuses a key that holds `permission` nowhere in the library, before the
   * request is read. A key that holds it somewhere still has to pass
   * {@link requireAt} once the folder is known.
   *
   * The refusal names the library-wide claim, the same words it used before
   * folder claims existed.
   */
  static requireAny(c: Context, permission: MediaFolderPermission): AuthenticatedKey {
    const key = RouteAuth.requireKey(c);
    if (!Claims.hasAnyMediaPermission(key.claims, permission)) {
      throw new ForbiddenError(`this key is missing claim "${Claims.media("", permission)}"`);
    }
    return key;
  }

  /** `permission` in `folder` (`""` is the root). The library-wide claim
   *  answers for any folder string, normalized or not. */
  static requireAt(c: Context, folder: string, permission: MediaFolderPermission): AuthenticatedKey {
    const key = RouteAuth.requireKey(c);
    const claim = Claims.media(folder, permission);
    if (!Claims.canWriteMedia(key.claims, folder, permission)) {
      const where = folder ? `"${folder}"` : "the library root";
      throw new ForbiddenError(`this key cannot ${permission} media in ${where}; it is missing claim "${claim}"`);
    }
    return key;
  }

  /** {@link requireAt} as a `MediaFolderGuard`, for the service to run under
   *  the write lock against the folder it finds. */
  static guard(c: Context, permission: MediaFolderPermission): MediaFolderGuard {
    return (folder) => {
      MediaAuthority.requireAt(c, folder, permission);
    };
  }

  /**
   * `permission` at each asset's own folder. An id with no asset behind it is
   * skipped: the operation reports it as not found, which tells the caller
   * nothing the listing does not (reads are open, D58).
   *
   * Whole-request, not per id: one asset the key cannot reach refuses the
   * batch, the way `requireMediaContentAuthority` refuses it for one referrer.
   */
  static async requireForAssets(
    c: Context,
    media: MediaService,
    ids: readonly string[],
    permission: MediaFolderPermission,
  ): Promise<void> {
    const key = MediaAuthority.requireAny(c, permission);
    // The library-wide claim covers every folder, so there is nothing to look up.
    if (Claims.has(key.claims, Claims.media("", permission))) return;
    for (const id of ids) {
      const folder = await media.folderOf(id);
      if (folder === null) continue;
      MediaAuthority.requireAt(c, folder, permission);
    }
  }
}
