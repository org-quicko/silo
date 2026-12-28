import crypto from "crypto";
import { MediaImageDefaults } from "./media-image-defaults";
import { MediaImageEngines } from "./media-image-engines";
import type { MediaImageSpec } from "./media-image-request";

/**
 * The name of one resized copy of one upload (D120).
 *
 * `<hash>.w<width>.<q90|q80|lossless>.v<encoder><engine>`: the upload's hash, so a
 * replace (D67) is a new name and an old copy is never served again; the
 * width and quality, so each URL has its own; and the encoder version and
 * engine, so a change to how copies are made, installing sharp included,
 * retires every old one. The same text, quoted,
 * is the answer's `ETag`.
 */
export class MediaImageVariant {
  static of(hash: string, spec: MediaImageSpec, contentType: string): string {
    const quality = spec.lossless ? "lossless" : `q${MediaImageVariant.quality(contentType)}`;
    return `${MediaImageVariant.key(hash)}.w${spec.width}.${quality}.${MediaImageVariant.encoder()}`;
  }

  /** The lossy quality a copy of this type of upload is made at. */
  static quality(contentType: string): number {
    return MediaImageEngines.essence(contentType) === "image/avif"
      ? MediaImageDefaults.AvifQuality
      : MediaImageDefaults.Quality;
  }

  /**
   * The hash as it goes into a name: as it is when it is letters, digits,
   * `-` and `_`, as every sha256 is, else its own sha256. A hash `reconcile`
   * adopted from a pre-D23 blob key can hold anything, and a name the cache
   * refused would mean that asset is resized on every request.
   */
  static key(hash: string): string {
    return /^[A-Za-z0-9_-]{1,128}$/.test(hash) ? hash : crypto.createHash("sha256").update(hash).digest("hex");
  }

  static etag(hash: string, spec: MediaImageSpec, contentType: string): string {
    return `"${MediaImageVariant.of(hash, spec, contentType)}"`;
  }

  /** The upload's hash a variant name was made from, as `key` wrote it. */
  static hashOf(variant: string): string {
    return variant.split(".")[0];
  }

  /** Whether a variant name was made by this encoder version and engine. */
  static current(variant: string): boolean {
    return variant.endsWith(`.${MediaImageVariant.encoder()}`);
  }

  /** `v2s` with sharp, `v2b` with `Bun.Image`. */
  private static encoder(): string {
    return `v${MediaImageDefaults.EncoderVersion}${MediaImageEngines.current()?.tag ?? ""}`;
  }
}
