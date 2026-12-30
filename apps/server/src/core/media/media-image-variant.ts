import crypto from "crypto";
import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageEngine } from "./media-image-engine";
import { MediaImageEngines } from "./media-image-engines";
import type { MediaImageSpec } from "./media-image-request";

/**
 * The name of one resized copy of one upload (D120).
 *
 * `<hash>.w<width>.<q90|q80|lossless>.v<encoder><engine>`: the upload's hash,
 * so a replace (D67) is a new name and an old copy is never served again; the
 * width and quality, so each URL has its own; and the encoder version and
 * engine tag, so a change to how a type's copies are made, installing sharp
 * included, retires its old ones. The same text, quoted, is the answer's
 * `ETag`.
 */
export class MediaImageVariant {
  static of(hash: string, spec: MediaImageSpec, contentType: string): string {
    const engine = MediaImageEngines.for(contentType);
    const quality = spec.lossless ? "lossless" : `q${engine?.quality ?? MediaImageDefaults.Quality}`;
    return `${MediaImageVariant.key(hash)}.w${spec.width}.${quality}.${MediaImageVariant.encoder(engine)}`;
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

  /** Whether a variant name was made by this encoder version and an engine
   *  that is here. */
  static current(variant: string): boolean {
    return MediaImageEngines.all().some((engine) => variant.endsWith(`.${MediaImageVariant.encoder(engine)}`));
  }

  /** `v1` from `Bun.Image`, and for a type with no engine; `v1s` from sharp. */
  private static encoder(engine: MediaImageEngine | null): string {
    return `v${MediaImageDefaults.EncoderVersion}${engine?.tag ?? ""}`;
  }
}
