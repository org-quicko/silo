import type sharpModule from "sharp";
import { MediaImageDefaults } from "./media-image-defaults";
import type { MediaImageEngine, MediaImageTarget } from "./media-image-engine";
import type { MediaImageSize } from "./media-image-measure";
import type { MediaImageFallback } from "./media-image-outcome";

type Sharp = typeof sharpModule;

/**
 * The one class that calls sharp: the engine wherever it is installed, and
 * the only one that decodes AVIF on Linux (D121).
 */
export class SharpImageEngine implements MediaImageEngine {
  readonly tag = "s";
  readonly types: readonly string[] = ["image/jpeg", "image/png", "image/webp", "image/avif"];

  /** The only libvips decoders left on. An upload's type comes from its name
   *  (D83), so without this an SVG named `.png` would reach the SVG renderer. */
  private static readonly Loaders = [
    "VipsForeignLoadJpegBuffer",
    "VipsForeignLoadPngBuffer",
    "VipsForeignLoadWebpBuffer",
    "VipsForeignLoadHeifBuffer",
  ];

  private readonly sharp: Sharp;

  private constructor(sharp: Sharp) {
    this.sharp = sharp;
  }

  /** `null` where sharp, or its native library for this platform, is not
   *  installed. `require`, so a missing package is caught here and not by
   *  the import graph at startup. */
  static load(): SharpImageEngine | null {
    let sharp: Sharp;
    try {
      sharp = require("sharp");
    } catch {
      return null;
    }
    sharp.block({ operation: ["VipsForeignLoad"] });
    sharp.unblock({ operation: SharpImageEngine.Loaders });
    // `MediaImageGate` rations resizes and the copies have their own cache,
    // so sharp needs neither more threads per picture nor its own cache.
    sharp.concurrency(1);
    sharp.cache(false);
    return new SharpImageEngine(sharp);
  }

  async measure(upload: Uint8Array): Promise<MediaImageSize> {
    const { autoOrient } = await this.open(upload).metadata();
    return { width: autoOrient.width, height: autoOrient.height };
  }

  async webp(upload: Uint8Array, target: MediaImageTarget): Promise<MediaImageSize & { bytes: Uint8Array }> {
    const { data, info } = await this.open(upload)
      .autoOrient()
      .resize({ width: target.width, withoutEnlargement: true })
      .webp(target.lossless ? { lossless: true } : { quality: target.quality })
      .toBuffer({ resolveWithObject: true });
    return { bytes: new Uint8Array(data), width: info.width, height: info.height };
  }

  /** sharp's errors carry no code, only libvips' text, so every `Error` it
   *  raises about a picture is that picture's fault. A `TypeError` or a
   *  `RangeError` is ours. */
  refusal(caught: unknown): MediaImageFallback | undefined {
    if (!(caught instanceof Error) || caught instanceof TypeError || caught instanceof RangeError) return undefined;
    return caught.message.includes("exceeds pixel limit") ? "size" : "rejected";
  }

  private open(upload: Uint8Array) {
    return this.sharp(upload, { limitInputPixels: MediaImageDefaults.MaxSourcePixels, failOn: "error" });
  }
}
