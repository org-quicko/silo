import { describe, expect, test } from "bun:test";
import type { MediaAsset } from "../../src/core/media/media-asset";
import { MediaLinks } from "../../src/core/media/media-links";
import { MediaSrcset } from "../../src/core/media/media-srcset";

const route = "/media/01J8XQ4Z8K9M2P3R5T7V9X1B3D";

const picture = (patch: Partial<MediaAsset>): MediaAsset => ({
  filename: "hero.png",
  folder: "",
  blob_key: "media/01J8XQ4Z8K9M2P3R5T7V9X1B3D",
  size: 2_000_000,
  content_type: "image/png",
  hash: "abc",
  state: "active",
  tags: [],
  width: 1536,
  height: 1024,
  ...patch,
});

/** The widths each candidate is labelled with, in order. */
const labels = (srcset: string | undefined) => srcset?.split(", ").map((candidate) => candidate.split(" ")[1]);

/**
 * The ready-made `srcset` (D120). Every case is a way a label could disagree
 * with the picture its URL answers, which a browser believes and draws from.
 */
describe("MediaSrcset", () => {
  test("narrower widths, then one candidate at the upload's own width", () => {
    expect(MediaSrcset.for(route, picture({}))).toBe(
      `${route}?w=512&v=abc 512w, ${route}?w=1024&v=abc 1024w, ${route}?w=2048&v=abc 1536w`
    );
  });

  test("an upload exactly an offered width ends on that width", () => {
    expect(labels(MediaSrcset.for(route, picture({ width: 1024, height: 768 })))).toEqual(["512w", "1024w"]);
  });

  test("an upload narrower than every width is one candidate at its own width", () => {
    expect(MediaSrcset.for(route, picture({ width: 300, height: 200 }))).toBe(`${route}?w=512&v=abc 300w`);
  });

  test("an upload exactly 4096 wide lists 4096 once", () => {
    expect(labels(MediaSrcset.for(route, picture({ width: 4096, height: 2048 })))).toEqual([
      "512w",
      "1024w",
      "2048w",
      "4096w",
    ]);
  });

  test("an upload wider than 4096 ends at 4096, once, which is what that URL answers", () => {
    expect(labels(MediaSrcset.for(route, picture({ width: 6000, height: 4000 })))).toEqual([
      "512w",
      "1024w",
      "2048w",
      "4096w",
    ]);
  });

  test("each URL carries the upload's hash, so a replace is new URLs", () => {
    const urls = (hash: string) => MediaSrcset.for(route, picture({ hash }))!.split(", ").map((c) => c.split(" ")[0]);
    expect(urls("0123456789abcdef")[0]).toBe(`${route}?w=512&v=01234567`);
    expect(urls("fedcba9876543210")).not.toEqual(urls("0123456789abcdef"));
    expect(MediaSrcset.for(route, picture({ hash: "" }))).toBe(
      `${route}?w=512 512w, ${route}?w=1024 1024w, ${route}?w=2048 1536w`
    );
  });

  test("a narrower width whose copy would be taller than WebP allows is left out", () => {
    // 600 x 20000: at 512 wide the copy would be 17067 px tall, past 16383,
    // so that URL would answer the 600 px upload under a 512w label.
    expect(labels(MediaSrcset.for(route, picture({ width: 600, height: 20_000 })))).toEqual(["600w"]);
    // 1100 x 30000: 512 wide is 13964 tall and fits; 1024 wide does not.
    expect(labels(MediaSrcset.for(route, picture({ width: 1100, height: 30_000 })))).toEqual(["512w", "1100w"]);
    // Rounded as the encoder rounds: 513 x 16415 makes a 512 x 16383 copy;
    // 513 x 16416 would be 16384 tall, and the encoder refuses it.
    expect(labels(MediaSrcset.for(route, picture({ width: 513, height: 16_415 })))).toEqual(["512w", "513w"]);
    expect(labels(MediaSrcset.for(route, picture({ width: 513, height: 16_416 })))).toEqual(["513w"]);
  });

  test("a hash whose prefix would need encoding gets no v, and never throws", () => {
    for (const hash of ["abcdefg\u{1F600}xyz", "abc\uD800defgh", "ab%2Fcdefgh"]) {
      expect(MediaSrcset.for(route, picture({ hash }))).toBe(
        `${route}?w=512 512w, ${route}?w=1024 1024w, ${route}?w=2048 1536w`
      );
    }
  });

  test("absent wherever a label could be wrong", () => {
    expect(MediaSrcset.for(route, picture({ width: undefined, height: undefined }))).toBeUndefined();
    expect(MediaSrcset.for(route, picture({ content_type: "image/gif" }))).toBeUndefined();
    expect(MediaSrcset.for(route, picture({ size: 65 * 1024 * 1024 }))).toBeUndefined();
    expect(MediaSrcset.for(route, picture({ width: 10_000, height: 10_000 }))).toBeUndefined();
  });

  test("an AVIF has a pixel ceiling of its own, below the other types'", () => {
    const avif = { content_type: "image/avif", width: 4096 };
    expect(labels(MediaSrcset.for(route, picture({ ...avif, height: 3072 })))).toEqual(["512w", "1024w", "2048w", "4096w"]);
    expect(MediaSrcset.for(route, picture({ ...avif, height: 3073 }))).toBeUndefined();
    expect(MediaSrcset.for(route, picture({ width: 4096, height: 3073 }))).toBeDefined();
  });

  test("silo's own route, never the bucket's, even where url is the bucket's", () => {
    const bucket = "https://s3.example.com/silo-media";
    const links = MediaLinks.of({ extensions: ["*"] }, bucket, "");
    expect(links.forAsset("01J8", "media/01J8")).toBe(`${bucket}/media/01J8`);
    expect(links.routeFor("01J8")).toBe("/media/01J8");
  });

  test("rooted at base_url when one is set", () => {
    const links = MediaLinks.of({ extensions: ["*"], base_url: "https://cms.example.com/" }, "", "");
    expect(links.routeFor("01J8")).toBe("https://cms.example.com/media/01J8");
  });
});
