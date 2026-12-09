import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageSpec } from "./media-image-request";

/**
 * The name of one resized copy of one upload (D120).
 *
 * `<hash>.w<width>.<q90|lossless>.v<encoder>`: the upload's hash, so a
 * replace (D67) is a new name and an old copy is never served again; the
 * width and quality, so each URL has its own; and the encoder version, so a
 * change to how copies are made retires every old one. The same text, quoted,
 * is the answer's `ETag`.
 */
export class MediaImageVariant {
  static of(hash: string, spec: MediaImageSpec): string {
    const quality = spec.lossless ? "lossless" : `q${MediaImageDefaults.Quality}`;
    return `${hash}.w${spec.width}.${quality}.v${MediaImageDefaults.EncoderVersion}`;
  }

  static etag(hash: string, spec: MediaImageSpec): string {
    return `"${MediaImageVariant.of(hash, spec)}"`;
  }

  /** The upload's hash a variant name was made from. */
  static hashOf(variant: string): string {
    return variant.split(".")[0];
  }

  /** Whether a variant name was made by this encoder version. */
  static current(variant: string): boolean {
    return variant.endsWith(`.v${MediaImageDefaults.EncoderVersion}`);
  }
}
