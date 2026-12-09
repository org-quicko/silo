import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageFallback, MediaImageOutcome } from "./media-image-outcome";
import type { MediaImageSpec } from "./media-image-request";

/**
 * The one class that calls `Bun.Image` (D120, storage §6.7).
 *
 * An asset that cannot or should not be resized is not an error: it is
 * answered with its upload, so a template can put `?w=` on every media field
 * without knowing which are pictures. Only a failure that says something is
 * wrong with silo itself is thrown.
 *
 * Takes the upload's bytes, never a path: a path given to `Bun.Image` is read
 * by Bun itself, which would be a second way into the filesystem beside
 * `BlobStorage`, and would not reach a bucket.
 */
export class MediaImageEncoder {
  /** `Bun.Image` codes that mean "these bytes cannot be resized here". Any
   *  other code, `ERR_INVALID_STATE` included, is a bug and is thrown. */
  private static readonly Refusals: Readonly<Record<string, MediaImageFallback>> = {
    ERR_IMAGE_TOO_MANY_PIXELS: "size",
    ERR_IMAGE_FORMAT_UNSUPPORTED: "rejected",
    ERR_IMAGE_UNKNOWN_FORMAT: "rejected",
    ERR_IMAGE_DECODE_FAILED: "rejected",
    ERR_IMAGE_ENCODE_FAILED: "rejected",
  };

  /** Whether this runtime can resize at all. `Bun.Image` first ships in Bun
   *  1.3.14; an older Bun serves uploads unresized rather than failing. */
  static available(): boolean {
    return typeof (Bun as { Image?: unknown }).Image === "function";
  }

  /**
   * A WebP copy of `upload` at most `spec.width` wide, never enlarged, with
   * the height following the aspect ratio; EXIF orientation is applied first,
   * so a phone photo comes out upright.
   */
  static async encode(upload: Uint8Array, contentType: string, spec: MediaImageSpec): Promise<MediaImageOutcome> {
    if (!MediaImageDefaults.resizable(contentType)) return MediaImageEncoder.fallback("type");
    if (upload.byteLength > MediaImageDefaults.MaxSourceBytes) return MediaImageEncoder.fallback("size");
    if (!MediaImageEncoder.available()) return MediaImageEncoder.fallback("runtime");

    const options = { maxPixels: MediaImageDefaults.MaxSourcePixels };
    const image = new Bun.Image(upload, options)
      .resize(spec.width, undefined, { withoutEnlargement: true })
      .webp(spec.lossless ? { lossless: true } : { quality: MediaImageDefaults.Quality });

    let sourceWidth: number;
    let bytes: Uint8Array;
    try {
      // The header alone, upright: what the `srcset` label for the full
      // width was written from.
      sourceWidth = (await new Bun.Image(upload, options).metadata()).width;
      bytes = await image.bytes();
    } catch (caught) {
      const reason = MediaImageEncoder.refusal(caught);
      if (!reason) throw caught;
      return MediaImageEncoder.fallback(reason);
    }

    // At the upload's own width, a copy no smaller than the upload is worse
    // in every way: more bytes, and a second lossy generation of a picture
    // already compressed. A narrower copy is always served, because the
    // `srcset` promised that width and the upload is wider.
    const shrunk = sourceWidth > spec.width;
    if (!shrunk && bytes.byteLength >= upload.byteLength) return MediaImageEncoder.fallback("not-smaller");
    return { kind: "copy", bytes, width: image.width, height: image.height };
  }

  private static refusal(caught: unknown): MediaImageFallback | undefined {
    const code = (caught as { code?: unknown } | null)?.code;
    return typeof code === "string" ? MediaImageEncoder.Refusals[code] : undefined;
  }

  private static fallback(reason: MediaImageFallback): MediaImageOutcome {
    return { kind: "upload", reason };
  }
}
