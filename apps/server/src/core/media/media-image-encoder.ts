import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageEngine } from "./media-image-engine";
import { MediaImageEngines } from "./media-image-engines";
import type { MediaImageFallback, MediaImageOutcome } from "./media-image-outcome";
import type { MediaImageSpec } from "./media-image-request";
import { MediaImageVariant } from "./media-image-variant";

/**
 * Turns an upload into a resized copy, or a reason to send the upload (D120,
 * D121, storage §6.7).
 *
 * An asset that cannot or should not be resized is not an error: it is
 * answered with its upload, so a template can put `?w=` on every media field
 * without knowing which are pictures. Only a failure that says something is
 * wrong with silo itself is thrown.
 *
 * Takes the upload's bytes, never a path: a library given a path reads it
 * itself, which would be a second way into the filesystem beside
 * `BlobStorage`, and would not reach a bucket.
 */
export class MediaImageEncoder {
  /**
   * A WebP copy of `upload` at most `spec.width` wide, never enlarged, with
   * the height following the aspect ratio; EXIF orientation is applied first,
   * so a phone photo comes out upright.
   */
  static async encode(
    upload: Uint8Array,
    contentType: string,
    spec: MediaImageSpec,
    engine: MediaImageEngine | null = MediaImageEngines.current()
  ): Promise<MediaImageOutcome> {
    if (!engine) return MediaImageEncoder.fallback("runtime");
    if (!engine.types.includes(MediaImageEngines.essence(contentType))) return MediaImageEncoder.fallback("type");
    if (upload.byteLength > MediaImageDefaults.MaxSourceBytes) return MediaImageEncoder.fallback("size");

    try {
      // The header alone, upright: what the `srcset` label for the full
      // width was written from.
      const source = await engine.measure(upload);
      const copy = await engine.webp(upload, { ...spec, quality: MediaImageVariant.quality(contentType) });

      // At the upload's own width, a copy no smaller than the upload is worse
      // in every way: more bytes, and a second lossy generation of a picture
      // already compressed. A narrower copy is always served, because the
      // `srcset` promised that width and the upload is wider.
      const shrunk = source.width > spec.width;
      if (!shrunk && copy.bytes.byteLength >= upload.byteLength) return MediaImageEncoder.fallback("not-smaller");
      return { kind: "copy", ...copy };
    } catch (caught) {
      const reason = engine.refusal(caught);
      if (!reason) throw caught;
      return MediaImageEncoder.fallback(reason);
    }
  }

  private static fallback(reason: MediaImageFallback): MediaImageOutcome {
    return { kind: "upload", reason };
  }
}
