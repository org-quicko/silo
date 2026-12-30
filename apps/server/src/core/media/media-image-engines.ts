import { BunImageEngine } from "./bun-image-engine";
import type { MediaImageEngine } from "./media-image-engine";
import { SharpImageEngine } from "./sharp-image-engine";

/**
 * The engines this process has, and which one a picture goes to:
 * `Bun.Image` for JPEG, PNG and WebP, and sharp, where it is installed, for
 * AVIF (D121). A type with no engine is served as uploaded.
 */
export class MediaImageEngines {
  private static loaded: readonly MediaImageEngine[] | undefined;
  /** Why sharp is not among them, for the start log. */
  private static withoutSharp: string | undefined;

  /** Loaded on first use, so a command that touches no picture never pays
   *  for sharp's native library. */
  static all(): readonly MediaImageEngine[] {
    return (MediaImageEngines.loaded ??= MediaImageEngines.load());
  }

  /** The engine for a content type, or `null` when nothing here decodes it. */
  static for(contentType: string): MediaImageEngine | null {
    // `image/avif` out of `IMAGE/AVIF; charset=binary`.
    const essence = contentType.split(";")[0].trim().toLowerCase();
    return MediaImageEngines.all().find((engine) => engine.types.includes(essence)) ?? null;
  }

  /** What `silo serve` logs at start: the types resized here and, where AVIF
   *  is not one, why. */
  static summary(): { types: string; without_sharp?: string } {
    const types = MediaImageEngines.all().flatMap((engine) => engine.types).join(" ");
    const reason = MediaImageEngines.withoutSharp;
    return reason === undefined ? { types } : { types, without_sharp: reason };
  }

  private static load(): MediaImageEngine[] {
    const engines: MediaImageEngine[] = BunImageEngine.available() ? [new BunImageEngine()] : [];
    try {
      engines.push(SharpImageEngine.load());
    } catch (caught) {
      // sharp's own message goes on for several lines of install advice.
      MediaImageEngines.withoutSharp = (caught instanceof Error ? caught.message : String(caught)).split("\n")[0];
    }
    return engines;
  }
}
