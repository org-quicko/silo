import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import { MediaImageDefaults } from "../../src/core/media/media-image-defaults";
import { MediaImageEncoder } from "../../src/core/media/media-image-encoder";
import type { MediaImageOutcome } from "../../src/core/media/media-image-outcome";
import { TestPictures } from "./support/test-pictures";

const lossy = (width: number) => ({ width, lossless: false });

/** The copy an outcome holds, or a failure naming the fallback it got. */
function copyOf(outcome: MediaImageOutcome): Uint8Array {
  if (outcome.kind !== "copy") throw new Error(`served the upload: ${outcome.reason}`);
  return outcome.bytes;
}

/**
 * Resizing one upload (D120).
 *
 * Every fallback case answers "send the upload", never an error: a template
 * puts `?w=` on whatever a media field holds, and a PDF behind it must still
 * download.
 */
describe("MediaImageEncoder", () => {
  const photo = TestPictures.photo(3000, 2000);

  test("a PNG becomes a WebP of the asked width, keeping its aspect ratio", async () => {
    const outcome = await MediaImageEncoder.encode(photo, "image/png", lossy(1024));
    const metadata = await new Bun.Image(copyOf(outcome)).metadata();
    expect(metadata).toMatchObject({ width: 1024, format: "webp" });
    // 1024 × 2000 / 3000 is 682.67: either rounding keeps the ratio.
    expect(Math.abs(metadata.height - 682.67)).toBeLessThan(1);
    expect(outcome).toMatchObject({ width: metadata.width, height: metadata.height });
  });

  test("JPEG and WebP uploads are resized too", async () => {
    for (const format of ["jpeg", "webp"] as const) {
      const upload = await TestPictures.as(photo, format);
      const outcome = await MediaImageEncoder.encode(upload, `image/${format}`, lossy(512));
      expect((await new Bun.Image(copyOf(outcome)).metadata()).width).toBe(512);
    }
  });

  test("every offered width is honoured on an upload wider than all of them", async () => {
    const wide = TestPictures.photo(4600, 300);
    for (const width of MediaImageDefaults.Widths) {
      const outcome = await MediaImageEncoder.encode(wide, "image/png", lossy(width));
      expect((await new Bun.Image(copyOf(outcome)).metadata()).width).toBe(width);
    }
  });

  test("an upload narrower than the width is never enlarged", async () => {
    const small = TestPictures.photo(800, 600);
    const outcome = await MediaImageEncoder.encode(small, "image/png", lossy(2048));
    expect(await new Bun.Image(copyOf(outcome)).metadata()).toEqual({ width: 800, height: 600, format: "webp" });
  });

  test("lossless is a different, larger copy than lossy", async () => {
    const lossyCopy = copyOf(await MediaImageEncoder.encode(photo, "image/png", lossy(512)));
    const losslessCopy = copyOf(
      await MediaImageEncoder.encode(photo, "image/png", { width: 512, lossless: true })
    );
    expect(losslessCopy.byteLength).toBeGreaterThan(lossyCopy.byteLength);
  });

  // ---- the upload instead ----

  test("a type no engine resizes is served as uploaded", async () => {
    for (const type of ["image/gif", "image/svg+xml", "video/mp4", "application/pdf"]) {
      expect(await MediaImageEncoder.encode(photo, type, lossy(512))).toEqual({ kind: "upload", reason: "type" });
    }
  });

  test("an animated WebP is served as uploaded, so it still moves", async () => {
    const upload = await TestPictures.animated(900, 600);
    expect((await TestPictures.sharp(() => sharp(upload, { animated: true }).metadata())).pages).toBe(2);
    expect(await MediaImageEncoder.encode(upload, "image/webp", lossy(512))).toEqual({ kind: "upload", reason: "rejected" });
  });

  test("an upload over the byte ceiling is not decoded", async () => {
    const huge = new Uint8Array(MediaImageDefaults.MaxSourceBytes + 1);
    expect(await MediaImageEncoder.encode(huge, "image/png", lossy(512))).toEqual({ kind: "upload", reason: "size" });
  });

  test("a small file claiming more pixels than the ceiling is refused before decoding", async () => {
    const claim = TestPictures.claiming(10_000, 10_000);
    expect(claim.byteLength).toBeLessThan(1024 * 1024);
    expect(await MediaImageEncoder.encode(claim, "image/png", lossy(512))).toEqual({ kind: "upload", reason: "size" });
  });

  test("bytes the decoder cannot read are served as uploaded", async () => {
    const garbage = new TextEncoder().encode("not a picture at all");
    expect(await MediaImageEncoder.encode(garbage, "image/png", lossy(512))).toEqual({
      kind: "upload",
      reason: "rejected",
    });
    const truncated = photo.subarray(0, 200);
    expect((await MediaImageEncoder.encode(truncated, "image/png", lossy(512))).kind).toBe("upload");
  });

  test("a copy that would not be smaller than an already-compressed upload is not served", async () => {
    // A low-quality WebP re-encoded at 90 without shrinking gains bytes, as
    // the 177 KB photo that became 223 KB did.
    const compressed = await TestPictures.as(TestPictures.photo(900, 600), "webp", 30);
    expect(await MediaImageEncoder.encode(compressed, "image/webp", lossy(1024))).toEqual({
      kind: "upload",
      reason: "not-smaller",
    });
  });

  test("a narrower copy is served even when it is not smaller, so its srcset label holds", async () => {
    // Barely narrower than the upload and far higher quality: the copy gains
    // bytes, and answering the 1100 px upload would break a `1024w` label.
    const compressed = await TestPictures.as(TestPictures.photo(1100, 700), "webp", 5);
    const outcome = await MediaImageEncoder.encode(compressed, "image/webp", lossy(1024));
    expect(copyOf(outcome).byteLength).toBeGreaterThanOrEqual(compressed.byteLength);
    expect(outcome).toMatchObject({ kind: "copy", width: 1024 });
  });

  test("an upload exactly the asked width is not shrunk, so it may fall back", async () => {
    const compressed = await TestPictures.as(TestPictures.photo(1024, 600), "webp", 30);
    expect(await MediaImageEncoder.encode(compressed, "image/webp", lossy(1024))).toEqual({
      kind: "upload",
      reason: "not-smaller",
    });
  });

  // ---- AVIF (D121) ----

  test("an AVIF becomes a narrower WebP", async () => {
    const upload = await TestPictures.avif(TestPictures.photo(900, 600));
    const outcome = await MediaImageEncoder.encode(upload, "image/avif", lossy(512));
    expect(await new Bun.Image(copyOf(outcome)).metadata()).toMatchObject({ width: 512, format: "webp" });
  });

  test("an AVIF keeps its transparency", async () => {
    const clear = { width: 600, height: 400, channels: 4 as const, background: { r: 0, g: 0, b: 0, alpha: 0 } };
    const upload = new Uint8Array(await sharp({ create: clear }).avif().toBuffer());
    const outcome = await MediaImageEncoder.encode(upload, "image/avif", lossy(512));
    const pixels = await TestPictures.sharp(() => sharp(copyOf(outcome)).ensureAlpha().raw().toBuffer());
    expect(pixels[3]).toBe(0);
  });

  test("an AVIF keeps its colour profile", async () => {
    const picture = TestPictures.photo(600, 400);
    const wide = await TestPictures.sharp(() => sharp(picture).withIccProfile("p3").avif({ effort: 0 }).toBuffer());
    const outcome = await MediaImageEncoder.encode(wide, "image/avif", lossy(512));
    expect((await TestPictures.sharp(() => sharp(copyOf(outcome)).metadata())).icc).toBeDefined();
  });

  test("a 10-bit AVIF is resized", async () => {
    const picture = TestPictures.photo(600, 400);
    const deep = await TestPictures.sharp(() => sharp(picture).avif({ effort: 0, bitdepth: 10 }).toBuffer());
    expect(await MediaImageEncoder.encode(deep, "image/avif", lossy(512))).toMatchObject({ kind: "copy", width: 512 });
  });

  test("an AVIF claiming more pixels than its own ceiling is refused before decoding", async () => {
    const claim = await TestPictures.claimingAvif(4096, 3073);
    expect(await MediaImageEncoder.encode(claim, "image/avif", lossy(512))).toEqual({ kind: "upload", reason: "size" });
  });

  test("a truncated AVIF is served as uploaded", async () => {
    const upload = await TestPictures.avif(TestPictures.photo(300, 200));
    const outcome = await MediaImageEncoder.encode(upload.subarray(0, upload.length >> 1), "image/avif", lossy(512));
    expect(outcome).toEqual({ kind: "upload", reason: "rejected" });
  });

  test("an SVG named as a picture never reaches a renderer", async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>');
    for (const type of ["image/png", "image/avif"]) {
      expect(await MediaImageEncoder.encode(svg, type, lossy(512))).toEqual({ kind: "upload", reason: "rejected" });
    }
  });

  test("without an engine for its type, as an AVIF is without sharp, an upload is served as it is", async () => {
    const upload = await TestPictures.avif(TestPictures.photo(600, 400));
    expect(await MediaImageEncoder.encode(upload, "image/avif", lossy(512), null)).toEqual({ kind: "upload", reason: "type" });
  });
});
