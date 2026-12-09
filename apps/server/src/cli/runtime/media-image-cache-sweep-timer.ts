import { MediaImageDefaults } from "../../core/media/media-image-defaults";
import type { MediaService } from "../../core/services/media/media-service";
import type { Logger } from "../../logging/logger";

/**
 * The hourly clean-up of resized copies `silo serve` runs (D120), the shape
 * `TrashSweepTimer` has. A copy that is never removed is only disk: every one
 * is named by its upload's hash and is never served stale.
 */
export class MediaImageCacheSweepTimer {
  /** Starts sweeping. `unref`, so a shutdown is not held open by the next sweep. */
  static start(
    media: Pick<MediaService, "sweepImageCache">,
    logger: Pick<Logger, "info" | "warn">
  ): ReturnType<typeof setInterval> {
    const timer = setInterval(
      () => void MediaImageCacheSweepTimer.runOnce(media, logger),
      MediaImageDefaults.CacheSweepIntervalMs
    );
    timer.unref?.();
    return timer;
  }

  /** One sweep and its log line. Never throws. */
  static async runOnce(
    media: Pick<MediaService, "sweepImageCache">,
    logger: Pick<Logger, "info" | "warn">
  ): Promise<void> {
    try {
      const result = await media.sweepImageCache();
      if (result.removed > 0) {
        logger.info("removed resized image copies", { count: result.removed, bytes: result.bytes });
      }
    } catch (caught: unknown) {
      logger.warn("image cache sweep failed", {
        message: caught instanceof Error ? caught.message : String(caught),
      });
    }
  }
}
