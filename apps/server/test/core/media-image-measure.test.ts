import { describe, expect, test } from "bun:test";
import { MediaImageDefaults } from "../../src/core/media/media-image-defaults";
import { MediaImageMeasure } from "../../src/core/media/media-image-measure";
import { TestPictures } from "./support/test-pictures";

/**
 * Measuring an upload for the catalog (D120).
 *
 * The size recorded is what every `srcset` label is written from, so the one
 * thing it must never be is a size the browser will not draw: a sideways
 * phone photo measured as stored would label a portrait with a landscape
 * width.
 */
describe("MediaImageMeasure", () => {
  const photo = TestPictures.photo(640, 480);

  test("a PNG, a JPEG and a WebP are measured", async () => {
    expect(await MediaImageMeasure.of(photo, "image/png")).toEqual({ width: 640, height: 480 });
    for (const format of ["jpeg", "webp"] as const) {
      const bytes = await TestPictures.as(photo, format);
      expect(await MediaImageMeasure.of(bytes, `image/${format}`)).toEqual({ width: 640, height: 480 });
    }
  });

  test("an AVIF is measured", async () => {
    expect(await MediaImageMeasure.of(await TestPictures.avif(photo), "image/avif")).toEqual({ width: 640, height: 480 });
  });

  test("a phone photo stored sideways is measured upright", async () => {
    const sideways = await TestPictures.sideways(300, 100);
    expect(await MediaImageMeasure.of(sideways, "image/jpeg")).toEqual({ width: 100, height: 300 });
  });

  test("another type is not measured, even when its bytes are a picture", async () => {
    for (const type of ["image/gif", "image/svg+xml", "application/pdf"]) {
      expect(await MediaImageMeasure.of(photo, type)).toBeNull();
    }
  });

  test("bytes the decoder refuses give no size, and do not throw", async () => {
    expect(await MediaImageMeasure.of(new TextEncoder().encode("not a picture"), "image/png")).toBeNull();
  });

  test("past either ceiling, no size is recorded", async () => {
    expect(await MediaImageMeasure.of(TestPictures.claiming(10_000, 10_000), "image/png")).toBeNull();
    expect(await MediaImageMeasure.of(await TestPictures.claimingAvif(4096, 3073), "image/avif")).toBeNull();
    const huge = new Uint8Array(MediaImageDefaults.MaxSourceBytes + 1);
    expect(await MediaImageMeasure.of(huge, "image/png")).toBeNull();
  });

  test("fields spreads both or neither", async () => {
    expect(await MediaImageMeasure.fields(photo, "image/png")).toEqual({ width: 640, height: 480 });
    expect(await MediaImageMeasure.fields(photo, "application/pdf")).toEqual({});
  });

  test("only a positive whole number is a believable stored dimension", () => {
    for (const value of [1, 640, 4096]) expect(MediaImageMeasure.valid(value)).toBe(true);
    for (const value of [0, -1, 1.5, Number.NaN, "640", null, undefined]) {
      expect(MediaImageMeasure.valid(value)).toBe(false);
    }
  });
});
