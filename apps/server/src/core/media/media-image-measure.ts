import { MediaImageDefaults } from "./media-image-defaults";
import { MediaImageEncoder } from "./media-image-encoder";

/** A picture's upright size in pixels. */
export interface MediaImageSize {
  width: number;
  height: number;
}

/**
 * Measuring an upload, so the catalog can record its size (D120).
 *
 * `Bun.Image`'s `metadata()` reads the header alone and applies the EXIF
 * orientation first, so a phone photo stored sideways is measured as the
 * portrait it is: the size a browser draws, and the one every `srcset` label
 * must agree with.
 */
export class MediaImageMeasure {
  /**
   * The size, or `null` when there is none to record: a type that is not
   * resized, bytes past the ceiling, a runtime without `Bun.Image`, or bytes
   * the decoder refuses. Never throws, because a measurement that failed must
   * not fail the upload it belongs to.
   */
  static async of(bytes: Uint8Array, contentType: string): Promise<MediaImageSize | null> {
    if (!MediaImageDefaults.resizable(contentType)) return null;
    if (bytes.byteLength > MediaImageDefaults.MaxSourceBytes) return null;
    if (!MediaImageEncoder.available()) return null;
    try {
      const { width, height } = await new Bun.Image(bytes, {
        maxPixels: MediaImageDefaults.MaxSourcePixels,
      }).metadata();
      return MediaImageMeasure.valid(width) && MediaImageMeasure.valid(height) ? { width, height } : null;
    } catch {
      return null;
    }
  }

  /** The two fields to spread into an asset record: both or neither. */
  static async fields(bytes: Uint8Array, contentType: string): Promise<Partial<MediaImageSize>> {
    return (await MediaImageMeasure.of(bytes, contentType)) ?? {};
  }

  /** A stored dimension is believed only if it is a positive whole number. */
  static valid(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0;
  }
}
