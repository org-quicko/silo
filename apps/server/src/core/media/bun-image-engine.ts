import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageEngine, MediaImageTarget } from "./media-image-engine";
import type { MediaImageSize } from "./media-image-measure";
import type { MediaImageFallback } from "./media-image-outcome";

/**
 * The one class that calls `Bun.Image`: the engine where sharp is not
 * installed, as in the single-file binaries (D121). It cannot decode AVIF on
 * Linux, so it does not offer to anywhere.
 */
export class BunImageEngine implements MediaImageEngine {
  readonly tag = "b";
  readonly types: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

  /** `Bun.Image` codes that mean "these bytes cannot be resized here". Any
   *  other code, `ERR_INVALID_STATE` included, is a bug. */
  private static readonly Refusals: Readonly<Record<string, MediaImageFallback>> = {
    ERR_IMAGE_TOO_MANY_PIXELS: "size",
    ERR_IMAGE_FORMAT_UNSUPPORTED: "rejected",
    ERR_IMAGE_UNKNOWN_FORMAT: "rejected",
    ERR_IMAGE_DECODE_FAILED: "rejected",
    ERR_IMAGE_ENCODE_FAILED: "rejected",
  };

  /** `Bun.Image` first ships in Bun 1.3.14. */
  static available(): boolean {
    return typeof (Bun as { Image?: unknown }).Image === "function";
  }

  async measure(upload: Uint8Array): Promise<MediaImageSize> {
    const { width, height } = await BunImageEngine.open(upload).metadata();
    return { width, height };
  }

  async webp(upload: Uint8Array, target: MediaImageTarget): Promise<MediaImageSize & { bytes: Uint8Array }> {
    const image = BunImageEngine.open(upload)
      .resize(target.width, undefined, { withoutEnlargement: true })
      .webp(target.lossless ? { lossless: true } : { quality: target.quality });
    const bytes = await image.bytes();
    return { bytes, width: image.width, height: image.height };
  }

  refusal(caught: unknown): MediaImageFallback | undefined {
    const code = (caught as { code?: unknown } | null)?.code;
    return typeof code === "string" ? BunImageEngine.Refusals[code] : undefined;
  }

  private static open(upload: Uint8Array) {
    return new Bun.Image(upload, { maxPixels: MediaImageDefaults.MaxSourcePixels });
  }
}
