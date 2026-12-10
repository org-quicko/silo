import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { FsMediaImageCache } from "../../src/adapters/cache/fs-media-image-cache";
import { MediaImageDefaults } from "../../src/core/media/media-image-defaults";
import { MediaImageVariant } from "../../src/core/media/media-image-variant";

const asset = "01J8XQ4Z8K9M2P3R5T7V9X1B3D";
const lossy = { width: 1024, lossless: false };
const Block = 4096;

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

  /** `count` variant names of the current upload "hash". */
  const names = (count: number) =>
    ["q90", "lossless"].flatMap((quality) => MediaImageDefaults.Widths.map((width) => `hash.w${width}.${quality}.v1`)).slice(0, count);

  /** Writes copies of `size` bytes with a roomy cache, oldest first. */
  async function aged(variants: string[], size: number, id = asset) {
    const roomy = new FsMediaImageCache(root);
    for (const [index, name] of variants.entries()) {
      await roomy.write(id, name, new Uint8Array(size));
      const when = new Date(Date.now() - (variants.length - index) * 60_000);
      await fs.utimes(path.join(root, id, `${name}.webp`), when, when);
    }
  }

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
    cache = new FsMediaImageCache(root, 1.5 * Block);
    const [first, second, third] = names(3);
    await cache.write(asset, first, new Uint8Array(Block));
    await cache.write(asset, second, new Uint8Array(Block));
    expect(await cache.read(asset, first)).not.toBeNull();
    expect(await cache.read(asset, second)).toBeNull();

    // The sweep drops the copy of a replaced upload, and the space is free again.
    await cache.sweep(new Map([[asset, "other"]]));
    await cache.write(asset, third, new Uint8Array(Block));
    expect(await cache.read(asset, third)).not.toBeNull();
  });

  test("writes that arrive together take turns, so together they cannot pass the ceiling", async () => {
    cache = new FsMediaImageCache(root, 2 * Block);
    const all = names(3);
    await Promise.all(all.map((name) => cache.write(asset, name, new Uint8Array(Block))));
    const kept = await Promise.all(all.map((name) => cache.read(asset, name)));
    expect(kept.filter((read) => read !== null)).toHaveLength(2);
  });

  test("a write queued before a sweep lands; one that arrives during it is skipped, not held", async () => {
    cache = new FsMediaImageCache(root, 2 * Block);
    const [first, second, third] = names(3);
    const before = cache.write(asset, first, new Uint8Array(Block));
    const sweep = cache.sweep(new Map([[asset, "hash"]]));
    const during = cache.write(asset, second, new Uint8Array(Block));
    await Promise.all([before, sweep, during]);
    expect(await cache.read(asset, first)).not.toBeNull();
    expect(await cache.read(asset, second)).toBeNull();

    // After the sweep the count is exact: one block used, one free.
    await cache.write(asset, second, new Uint8Array(Block));
    await cache.write(asset, third, new Uint8Array(Block));
    expect(await cache.read(asset, second)).not.toBeNull();
    expect(await cache.read(asset, third)).toBeNull();
  });

  test("a stray file in the root is passed over by the count and the sweep", async () => {
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, ".DS_Store"), "x");
    await cache.write(asset, names(1)[0], new Uint8Array(Block));
    expect(await cache.read(asset, names(1)[0])).not.toBeNull();
    expect((await cache.sweep(new Map([[asset, "hash"]]))).removed).toBe(0);
  });

  test("a write that fails before its temp file exists charges nothing", async () => {
    cache = new FsMediaImageCache(root, 2 * Block);
    const [first, second, third] = names(3);
    const failing = spyOn(fs, "writeFile").mockRejectedValueOnce(Object.assign(new Error("no space"), { code: "ENOSPC" }));
    try {
      await expect(cache.write(asset, first, new Uint8Array(Block))).rejects.toThrow("no space");
    } finally {
      failing.mockRestore();
    }
    await cache.write(asset, second, new Uint8Array(Block));
    await cache.write(asset, third, new Uint8Array(Block));
    expect(await cache.read(asset, second)).not.toBeNull();
    expect(await cache.read(asset, third)).not.toBeNull();
  });

  test("rewriting a copy counts its bytes once", async () => {
    cache = new FsMediaImageCache(root, 2 * Block);
    const [first, second] = names(2);
    await cache.write(asset, first, new Uint8Array(Block));
    await cache.write(asset, first, new Uint8Array(Block));
    await cache.write(asset, second, new Uint8Array(Block));
    expect(await cache.read(asset, second)).not.toBeNull();
  });

  test("a file is charged in whole blocks, a remembered fallback as one", async () => {
    cache = new FsMediaImageCache(root, 1.5 * Block);
    const [first, second, third] = names(3);
    await cache.write(asset, first, null);
    await cache.write(asset, second, null);
    await cache.write(asset, third, new Uint8Array(1));
    expect(await cache.read(asset, first)).toEqual({ kind: "upload" });
    expect(await cache.read(asset, second)).toBeNull();
    expect(await cache.read(asset, third)).toBeNull();
  });

  test("a cache full of current copies that turned a write away makes room at the next sweep", async () => {
    cache = new FsMediaImageCache(root, 2 * Block);
    const all = names(3);
    await aged(all.slice(0, 2), Block);
    // Exactly at the ceiling: the sweep alone would leave it there.
    await cache.write(asset, all[2], new Uint8Array(100));
    expect(await cache.read(asset, all[2])).toBeNull();

    const result = await cache.sweep(new Map([[asset, "hash"]]));
    expect(result).toEqual({ removed: 1, bytes: Block });
    await cache.write(asset, all[2], new Uint8Array(100));
    expect(await cache.read(asset, all[2])).not.toBeNull();
  });

  test("the sweep makes room for a declined write larger than the 10% it keeps free", async () => {
    // 90% full, so the sweep alone would stop, yet a two-block write does not fit.
    const other = "01OTHERASSET";
    const third = "01THIRDASSET";
    await aged(names(8), Block);
    await aged(names(1), Block, other);
    cache = new FsMediaImageCache(root, 10 * Block);
    await cache.write(third, names(1)[0], new Uint8Array(2 * Block));
    expect(await cache.read(third, names(1)[0])).toBeNull();

    const current = new Map([[asset, "hash"], [other, "hash"], [third, "hash"]]);
    expect((await cache.sweep(current)).removed).toBe(1);
    await cache.write(third, names(1)[0], new Uint8Array(2 * Block));
    expect(await cache.read(third, names(1)[0])).not.toBeNull();
  });

  test("copies already on disk count at the first write after a start", async () => {
    const [first, second] = names(2);
    await cache.write(asset, first, new Uint8Array(Block));
    cache = new FsMediaImageCache(root, 1.5 * Block);
    await cache.write(asset, second, new Uint8Array(Block));
    expect(await cache.read(asset, second)).toBeNull();
  });

  test("past the ceiling the oldest copies go first, down to 90% of it", async () => {
    // Three copies of 40% of the ceiling each, written before a restart:
    // 120% in all. The oldest going brings it to 80%, under the 90% the
    // sweep stops at.
    const all = names(3);
    await aged(all, 4 * Block);
    cache = new FsMediaImageCache(root, 10 * Block);

    const result = await cache.sweep(new Map([[asset, "hash"]]));
    expect(result).toEqual({ removed: 1, bytes: 4 * Block });
    expect(await cache.read(asset, all[0])).toBeNull();
    expect(await cache.read(asset, all[1])).not.toBeNull();
    expect(await cache.read(asset, all[2])).not.toBeNull();
  });
});
