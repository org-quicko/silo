import type sharpModule from "sharp";
import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageEngine } from "./media-image-engine";
import type { MediaImageSize } from "./media-image-measure";
import type { MediaImageFallback } from "./media-image-outcome";
import type { MediaImageSpec } from "./media-image-request";

type Sharp = typeof sharpModule;

/** Substituted by `tools/build/` as `SILO_VERSION` is, and undeclared
 *  everywhere but in a single-file binary, so read through `typeof`. */
declare const SILO_COMPILED: true | undefined;

/**
 * The one class that calls sharp: the engine for AVIF, which `Bun.Image`
 * cannot decode on Linux (D121).
 */
export class SharpImageEngine implements MediaImageEngine {
  readonly tag = "s";
  readonly types: readonly string[] = ["image/avif"];
  readonly quality = MediaImageDefaults.AvifQuality;
  readonly maxPixels = MediaImageDefaults.MaxAvifPixels;

  private static readonly Unsupported = "unsupported image format";

  /** How sharp, libvips and libheif word a picture they cannot decode. Their
   *  errors carry no code, and one not listed here, running out of memory
   *  among them, is a fault: remembering it would lose the copy for good. */
  private static readonly Refusals = new RegExp(
    `${SharpImageEngine.Unsupported}|is empty|bad dimensions|Security limit exceeded|heif: (Invalid input|Unsupported)`,
    "i"
  );

  private readonly sharp: Sharp;

  private constructor(sharp: Sharp) {
    this.sharp = sharp;
  }

  /**
   * Throws where sharp, or its native library for this platform, is not
   * installed. `require`, so that happens here and not in the import graph at
   * startup, and never in a binary: there it would run whatever `sharp` the
   * working directory's `node_modules` holds.
   */
  static load(): SharpImageEngine {
    if (typeof SILO_COMPILED !== "undefined") throw new Error("not part of a single-file binary");
    const sharp: Sharp = require("sharp");
    // An upload's type comes from its name (D83), so without this an SVG
    // named `.avif` would reach the SVG renderer.
    sharp.block({ operation: ["VipsForeignLoad"] });
    sharp.unblock({ operation: ["VipsForeignLoadHeifBuffer"] });
    // `MediaImageGate` rations resizes and the copies have their own cache,
    // so sharp needs neither more threads per picture nor its own cache.
    sharp.concurrency(1);
    sharp.cache(false);
    return new SharpImageEngine(sharp);
  }

  /** Refuses what the header alone shows cannot be copied: HEIC, whose
   *  pictures sharp opens but cannot decode, and a sequence, whose copy would
   *  be its first frame standing still. */
  async measure(upload: Uint8Array): Promise<MediaImageSize> {
    const { autoOrient, compression, pages = 1 } = await this.open(upload).metadata();
    if (compression !== "av1" || pages > 1) throw new Error(SharpImageEngine.Unsupported);
    return { width: autoOrient.width, height: autoOrient.height };
  }

  async webp(upload: Uint8Array, spec: MediaImageSpec): Promise<MediaImageSize & { bytes: Uint8Array }> {
    const { data, info } = await this.open(upload)
      .autoOrient()
      .resize({ width: spec.width, withoutEnlargement: true })
      .keepIccProfile()
      .webp(spec.lossless ? { lossless: true } : { quality: this.quality })
      .toBuffer({ resolveWithObject: true });
    return { bytes: new Uint8Array(data), width: info.width, height: info.height };
  }

  refusal(caught: unknown): MediaImageFallback | undefined {
    if (!(caught instanceof Error)) return undefined;
    if (caught.message.includes("exceeds pixel limit")) return "size";
    return SharpImageEngine.Refusals.test(caught.message) ? "rejected" : undefined;
  }

  private open(upload: Uint8Array) {
    return this.sharp(upload, { limitInputPixels: this.maxPixels, failOn: "error" });
  }
}
