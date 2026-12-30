import { describe, expect, test } from "bun:test";
import { ValidationError } from "@silo/shared/validation-error";
import { BunImageEngine } from "../../src/core/media/bun-image-engine";
import { MediaImageDefaults } from "../../src/core/media/media-image-defaults";
import { MediaImageEngines } from "../../src/core/media/media-image-engines";
import { MediaImageRequest } from "../../src/core/media/media-image-request";
import { SharpImageEngine } from "../../src/core/media/sharp-image-engine";

/** The `400` a request should get, or a failure naming what it got instead. */
function refusal(query: Record<string, string>): ValidationError {
  try {
    MediaImageRequest.parse(query);
  } catch (caught) {
    if (ValidationError.is(caught)) return caught;
    throw caught;
  }
  throw new Error(`accepted ${JSON.stringify(query)}`);
}

/**
 * Which `/media/{id}` requests ask for a resized copy (D120).
 *
 * The first case is the backward-compatibility promise: a request without `w`
 * must keep the path it has today, whatever else it carries.
 */
describe("MediaImageRequest", () => {
  test("no parameters is the upload itself", () => {
    expect(MediaImageRequest.parse({})).toBeNull();
  });

  test("parameters that are not about resizing leave the upload path alone", () => {
    expect(MediaImageRequest.parse({ download: "true" })).toBeNull();
  });

  test("each offered width is a lossy copy", () => {
    for (const width of MediaImageDefaults.Widths) {
      expect(MediaImageRequest.parse({ w: String(width) })).toEqual({ width, lossless: false });
    }
  });

  test("lossless=true with a width asks for a lossless copy", () => {
    expect(MediaImageRequest.parse({ w: "1024", lossless: "true" })).toEqual({
      width: 1024,
      lossless: true,
    });
  });

  test("lossless other than the literal true is lossy, as download is", () => {
    for (const value of ["false", "1", "TRUE", ""]) {
      expect(MediaImageRequest.parse({ w: "1024", lossless: value })?.lossless).toBe(false);
    }
  });

  test("a width can be combined with download", () => {
    expect(MediaImageRequest.parse({ w: "512", download: "true" })).toEqual({
      width: 512,
      lossless: false,
    });
  });

  // ---- refused ----

  test("a width outside the four is refused, naming the ones offered", () => {
    for (const raw of ["800", "0", "-512", "8192", "abc", ""]) {
      expect(refusal({ w: raw }).message).toContain("512, 1024, 2048, 4096");
    }
  });

  test("another spelling of an offered width is refused, not a second URL for it", () => {
    for (const raw of ["0512", "512.0", "+512", " 512", "512px", "5e2"]) {
      refusal({ w: raw });
    }
  });

  test("lossless=true without a width is refused", () => {
    expect(refusal({ lossless: "true" }).message).toContain("lossless");
  });

  test("h, format and quality are refused in any form, even empty", () => {
    for (const name of ["h", "format", "quality"]) {
      for (const value of ["", "100", "avif"]) {
        expect(refusal({ w: "1024", [name]: value }).message).toContain(`"${name}"`);
        expect(refusal({ [name]: value }).message).toContain(`"${name}"`);
      }
    }
  });
});

describe("MediaImageEngines.for", () => {
  test("JPEG, PNG and WebP go to Bun.Image, whatever the case or parameters", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "IMAGE/PNG", "image/jpeg; charset=binary"]) {
      expect(MediaImageEngines.for(type)).toBeInstanceOf(BunImageEngine);
    }
  });

  test("only AVIF goes to sharp", () => {
    expect(MediaImageEngines.for("image/avif")).toBeInstanceOf(SharpImageEngine);
    expect(MediaImageEngines.for("image/avif")!.types).toEqual(["image/avif"]);
  });

  test("the start log names every type, and no reason while sharp is here", () => {
    expect(MediaImageEngines.summary()).toEqual({ types: "image/jpeg image/png image/webp image/avif" });
  });

  test("every other type is served as uploaded", () => {
    for (const type of ["image/gif", "image/svg+xml", "image/heic", "video/mp4", "application/pdf", ""]) {
      expect(MediaImageEngines.for(type)).toBeNull();
    }
  });
});
