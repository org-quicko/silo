import type { MediaImageFallback } from "./media-image-outcome";
import type { MediaImageSize } from "./media-image-measure";
import type { MediaImageSpec } from "./media-image-request";

/**
 * A library that measures and resizes some types of picture (D121,
 * storage §6.7).
 *
 * Both methods apply the EXIF orientation first and refuse a picture past
 * `maxPixels`. They throw whatever the library throws; `refusal` says what
 * that means, and `undefined` means a fault rather than a bad picture.
 */
export interface MediaImageEngine {
  /** Ends the name of every copy this engine makes, so its copies are never
   *  served as another's. Letters only, or empty. */
  readonly tag: string;
  /** The content types this engine decodes. No two engines share one. */
  readonly types: readonly string[];
  /** The quality of its lossy copies. */
  readonly quality: number;
  /** Width times height past which it refuses a picture. */
  readonly maxPixels: number;
  measure(upload: Uint8Array): Promise<MediaImageSize>;
  /** A WebP at most `spec.width` wide, never enlarged. */
  webp(upload: Uint8Array, spec: MediaImageSpec): Promise<MediaImageSize & { bytes: Uint8Array }>;
  refusal(caught: unknown): MediaImageFallback | undefined;
}
