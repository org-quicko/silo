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
      `${route}?w=512 512w, ${route}?w=1024 1024w, ${route}?w=2048 1536w`
    );
  });

  test("an upload exactly an offered width ends on that width", () => {
    expect(labels(MediaSrcset.for(route, picture({ width: 1024, height: 768 })))).toEqual(["512w", "1024w"]);
  });

  test("an upload narrower than every width is one candidate at its own width", () => {
    expect(MediaSrcset.for(route, picture({ width: 300, height: 200 }))).toBe(`${route}?w=512 300w`);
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

  test("absent wherever a label could be wrong", () => {
    expect(MediaSrcset.for(route, picture({ width: undefined, height: undefined }))).toBeUndefined();
    expect(MediaSrcset.for(route, picture({ content_type: "image/gif" }))).toBeUndefined();
    expect(MediaSrcset.for(route, picture({ size: 65 * 1024 * 1024 }))).toBeUndefined();
    expect(MediaSrcset.for(route, picture({ width: 10_000, height: 10_000 }))).toBeUndefined();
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
