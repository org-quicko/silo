import { NotFoundError } from "../errors/not-found-error";
import type { MediaFolderGuard } from "./media-folder-guard";
import { MediaPaths } from "./media-paths";

/** The folder guards the core itself needs (D117). */
export class MediaFolderGuards {
  /**
   * Refuses an asset that is no longer at or under `folder` — one a recursive
   * folder delete listed before it took the lock, and that has been moved out
   * since. It is not part of that folder any more, so it is reported as gone
   * from it rather than deleted with it.
   */
  static within(folder: string): MediaFolderGuard {
    return (current) => {
      if (!MediaPaths.isWithin(current, folder)) {
        throw new NotFoundError(`media asset is no longer in folder "${folder}"`);
      }
    };
  }
}
