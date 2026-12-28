import type { MediaImageFallback } from "./media-image-outcome";
import type { MediaImageSize } from "./media-image-measure";

/** What an engine is asked to make: a WebP at most `width` wide, never
 *  enlarged. `quality` is ignored when `lossless` is set. */
export interface MediaImageTarget {
  width: number;
  lossless: boolean;
  quality: number;
}

/**
 * A library that measures and resizes pictures (D121, storage §6.7).
 *
 * Both methods apply the EXIF orientation first and refuse a picture past
 * `MaxSourcePixels`. They throw whatever the library throws; `refusal` says
 * what that means, and `undefined` means a bug rather than a bad picture.
 */
export interface MediaImageEngine {
  /** Part of every copy's name, so one engine's copy is never served as
   *  another's. Letters only. */
  readonly tag: string;
  /** The content types this engine decodes. */
  readonly types: readonly string[];
  measure(upload: Uint8Array): Promise<MediaImageSize>;
  webp(upload: Uint8Array, target: MediaImageTarget): Promise<MediaImageSize & { bytes: Uint8Array }>;
  refusal(caught: unknown): MediaImageFallback | undefined;
}
