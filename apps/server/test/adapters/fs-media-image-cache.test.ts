import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { FsMediaImageCache } from "../../src/adapters/cache/fs-media-image-cache";
import { MediaImageDefaults } from "../../src/core/media/media-image-defaults";
import { MediaImageVariant } from "../../src/core/media/media-image-variant";

const asset = "01J8XQ4Z8K9M2P3R5T7V9X1B3D";
const lossy = { width: 1024, lossless: false };

/** The resized-copy cache on disk (D120). Everything in it is disposable. */
describe("FsMediaImageCache", () => {
  let root: string;
  let cache: FsMediaImageCache;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "silo-image-cache-"));
    cache = new FsMediaImageCache(root);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  test("a copy written is read back whole", async () => {
    const variant = MediaImageVariant.of("hash1", lossy);
    await cache.write(asset, variant, new Uint8Array([1, 2, 3, 4]));
    const read = await cache.read(asset, variant);
    if (read?.kind !== "copy") throw new Error(`read ${read?.kind}`);
    expect(read.size).toBe(4);
    expect(new Uint8Array(await new Response(read.body).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  test("a remembered fallback reads as the upload, and nothing written reads as nothing", async () => {
    const variant = MediaImageVariant.of("hash1", lossy);
    expect(await cache.read(asset, variant)).toBeNull();
    await cache.write(asset, variant, null);
    expect(await cache.read(asset, variant)).toEqual({ kind: "upload" });
  });

  test("a name that could leave the directory is refused", async () => {
    await expect(cache.write("../escape", "x", new Uint8Array([1]))).rejects.toThrow();
    await expect(cache.read(asset, "../../x")).rejects.toThrow();
  });

  test("the sweep keeps current copies and drops gone assets, old uploads and old encoders", async () => {
    const current = MediaImageVariant.of("hash2", lossy);
    await cache.write(asset, current, new Uint8Array([1]));
    await cache.write(asset, MediaImageVariant.of("hash1", lossy), new Uint8Array([1]));
    await cache.write(asset, "hash2.w1024.q90.v0", new Uint8Array([1]));
    await cache.write("01GONE", MediaImageVariant.of("hashx", lossy), new Uint8Array([1]));

    const result = await cache.sweep(new Map([[asset, "hash2"]]));
    expect(result.removed).toBe(3);
    expect(await cache.read(asset, current)).not.toBeNull();
    expect(await fs.readdir(root)).toEqual([asset]);
  });

  test("a write that would pass the ceiling is declined, and a sweep makes room again", async () => {
    cache = new FsMediaImageCache(root, 1000);
    const [first, second, third] = MediaImageDefaults.Widths.slice(0, 3).map((width) => `hash.w${width}.q90.v1`);
    await cache.write(asset, first, new Uint8Array(600));
    await cache.write(asset, second, new Uint8Array(600));
    expect(await cache.read(asset, first)).not.toBeNull();
    expect(await cache.read(asset, second)).toBeNull();

    // The sweep drops the copy of a replaced upload, and the space is free again.
    await cache.sweep(new Map([[asset, "other"]]));
    await cache.write(asset, third, new Uint8Array(600));
    expect(await cache.read(asset, third)).not.toBeNull();
  });

  test("writes that race reserve their space first, so together they cannot pass the ceiling", async () => {
    cache = new FsMediaImageCache(root, 1000);
    const names = MediaImageDefaults.Widths.slice(0, 3).map((width) => `hash.w${width}.q90.v1`);
    await Promise.all(names.map((name) => cache.write(asset, name, new Uint8Array(400))));
    const kept = await Promise.all(names.map((name) => cache.read(asset, name)));
    expect(kept.filter((read) => read !== null)).toHaveLength(2);
  });

  test("rewriting a copy counts its bytes once", async () => {
    cache = new FsMediaImageCache(root, 1000);
    const [first, second] = MediaImageDefaults.Widths.slice(0, 2).map((width) => `hash.w${width}.q90.v1`);
    await cache.write(asset, first, new Uint8Array(400));
    await cache.write(asset, first, new Uint8Array(400));
    await cache.write(asset, second, new Uint8Array(400));
    expect(await cache.read(asset, second)).not.toBeNull();
  });

  test("a remembered fallback counts as one disk block", async () => {
    cache = new FsMediaImageCache(root, 6000);
    const [first, second] = MediaImageDefaults.Widths.slice(0, 2).map((width) => `hash.w${width}.q90.v1`);
    await cache.write(asset, first, null);
    await cache.write(asset, second, null);
    expect(await cache.read(asset, first)).toEqual({ kind: "upload" });
    expect(await cache.read(asset, second)).toBeNull();
  });

  test("a cache full of current copies that turned a write away makes room at the next sweep", async () => {
    cache = new FsMediaImageCache(root, 1000);
    const names = MediaImageDefaults.Widths.slice(0, 3).map((width) => `hash.w${width}.q90.v1`);
    for (const [index, name] of names.slice(0, 2).entries()) {
      await cache.write(asset, name, new Uint8Array(500));
      const when = new Date(Date.now() - (2 - index) * 60_000);
      await fs.utimes(path.join(root, asset, `${name}.webp`), when, when);
    }
    // Exactly at the ceiling: the sweep alone would leave it there.
    await cache.write(asset, names[2], new Uint8Array(100));
    expect(await cache.read(asset, names[2])).toBeNull();

    const result = await cache.sweep(new Map([[asset, "hash"]]));
    expect(result).toEqual({ removed: 1, bytes: 500 });
    await cache.write(asset, names[2], new Uint8Array(100));
    expect(await cache.read(asset, names[2])).not.toBeNull();
  });

  test("copies already on disk count at the first write after a start", async () => {
    const [first, second] = MediaImageDefaults.Widths.slice(0, 2).map((width) => `hash.w${width}.q90.v1`);
    await cache.write(asset, first, new Uint8Array(600));
    cache = new FsMediaImageCache(root, 1000);
    await cache.write(asset, second, new Uint8Array(600));
    expect(await cache.read(asset, second)).toBeNull();
  });

  test("past the ceiling the oldest copies go first, down to 90% of it", async () => {
    // Three copies of 40% of the ceiling each: 120% in all. The oldest going
    // brings it to 80%, under the 90% the sweep stops at.
    // Written by a cache with room, as copies left from before a restart.
    const size = 400;
    const names = MediaImageDefaults.Widths.slice(0, 3).map((width) => `hash.w${width}.q90.v1`);
    for (const [index, name] of names.entries()) {
      await cache.write(asset, name, new Uint8Array(size));
      const when = new Date(Date.now() - (names.length - index) * 60_000);
      await fs.utimes(path.join(root, asset, `${name}.webp`), when, when);
    }
    cache = new FsMediaImageCache(root, 1000);

    const result = await cache.sweep(new Map([[asset, "hash"]]));
    expect(result).toEqual({ removed: 1, bytes: 400 });
    expect(await cache.read(asset, names[0])).toBeNull();
    expect(await cache.read(asset, names[1])).not.toBeNull();
    expect(await cache.read(asset, names[2])).not.toBeNull();
  });
});
