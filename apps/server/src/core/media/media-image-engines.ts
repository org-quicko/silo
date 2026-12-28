import { BunImageEngine } from "./bun-image-engine";
import type { MediaImageEngine } from "./media-image-engine";
import { SharpImageEngine } from "./sharp-image-engine";

/**
 * Picks the engine once per process: sharp where it is installed, else
 * `Bun.Image`, else none and every upload is served as it is (D121).
 */
export class MediaImageEngines {
  private static chosen: MediaImageEngine | null | undefined;

  /** Loaded on first use, so a command that touches no picture never pays
   *  for sharp's native library. */
  static current(): MediaImageEngine | null {
    if (MediaImageEngines.chosen === undefined) {
      MediaImageEngines.chosen =
        SharpImageEngine.load() ?? (BunImageEngine.available() ? new BunImageEngine() : null);
    }
    return MediaImageEngines.chosen;
  }

  /** Whether an asset of this content type can be resized here. */
  static resizable(contentType: string): boolean {
    return MediaImageEngines.current()?.types.includes(MediaImageEngines.essence(contentType)) ?? false;
  }

  /** `image/avif` out of `IMAGE/AVIF; charset=binary`. */
  static essence(contentType: string): string {
    return contentType.split(";")[0].trim().toLowerCase();
  }
}
