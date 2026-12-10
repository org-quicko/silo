import { ValidationError } from "@silo/shared/validation-error";
import { MediaImageDefaults } from "./media-image-defaults";

/** A resized copy a request asked for. */
export interface MediaImageSpec {
  /** One of `MediaImageDefaults.Widths`. */
  width: number;
  lossless: boolean;
}

/**
 * The query parameters of `/media/{id}` that ask for a resized copy (D120,
 * storage §6.7).
 *
 * `null` means "the upload itself", which is the path every request without
 * `w` keeps. A malformed request is the caller's mistake and is refused with a
 * `400`, so a URL that asks for something silo does not offer never quietly
 * answers something else.
 */
export class MediaImageRequest {
  /** Refused in any form, even empty, so each stays free to mean something
   *  later without changing what an existing URL returns. */
  private static readonly Reserved: readonly string[] = ["h", "format", "quality"];

  static parse(query: Record<string, string | undefined>): MediaImageSpec | null {
    for (const name of MediaImageRequest.Reserved) {
      if (query[name] !== undefined) {
        throw new ValidationError(`"${name}" is not supported: resize with w only`);
      }
    }

    // Only the literal `true` opts in, as with `download` (D100) and `force`.
    const lossless = query.lossless === "true";
    const width = query.w;
    if (width === undefined) {
      if (lossless) throw new ValidationError(`"lossless" needs a width: add w`);
      return null;
    }

    return { width: MediaImageRequest.width(width), lossless };
  }

  /** Compared as text, so `0512`, `512.0` and `+512` are refused rather
   *  than each becoming another URL for the same copy. */
  private static width(raw: string): number {
    const width = MediaImageDefaults.Widths.find((allowed) => String(allowed) === raw);
    if (width === undefined) {
      const allowed = MediaImageDefaults.Widths.join(", ");
      throw new ValidationError(`invalid w "${raw}": must be one of ${allowed}`);
    }
    return width;
  }
}
