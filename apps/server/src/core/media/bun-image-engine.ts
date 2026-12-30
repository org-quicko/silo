import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageEngine } from "./media-image-engine";
import type { MediaImageSize } from "./media-image-measure";
import type { MediaImageFallback } from "./media-image-outcome";
import type { MediaImageSpec } from "./media-image-request";

/**
 * The one class that calls `Bun.Image`: the engine for JPEG, PNG and WebP. It
 * cannot decode AVIF on Linux, so it does not offer to anywhere (D121).
 */
export class BunImageEngine implements MediaImageEngine {
  /** Empty, so the copies made before there were two engines keep their names. */
  readonly tag = "";
  readonly types: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
  readonly quality = MediaImageDefaults.Quality;
  readonly maxPixels = MediaImageDefaults.MaxSourcePixels;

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
    const { width, height } = await this.open(upload).metadata();
    return { width, height };
  }

  async webp(upload: Uint8Array, spec: MediaImageSpec): Promise<MediaImageSize & { bytes: Uint8Array }> {
    const image = this.open(upload)
      .resize(spec.width, undefined, { withoutEnlargement: true })
      .webp(spec.lossless ? { lossless: true } : { quality: this.quality });
    const bytes = await image.bytes();
    return { bytes, width: image.width, height: image.height };
  }

  refusal(caught: unknown): MediaImageFallback | undefined {
    const code = (caught as { code?: unknown } | null)?.code;
    return typeof code === "string" ? BunImageEngine.Refusals[code] : undefined;
  }

  private open(upload: Uint8Array) {
    return new Bun.Image(upload, { maxPixels: this.maxPixels });
  }
}
