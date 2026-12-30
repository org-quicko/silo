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

  const other = "01OTHERASSET";

  /** What the cache's files and asset directories take, in whole blocks. */
  async function charged(): Promise<number> {
    let total = 0;
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      total += Block;
      for (const name of await fs.readdir(path.join(root, entry.name))) {
        const { size } = await fs.stat(path.join(root, entry.name, name));
        total += Math.max(1, Math.ceil(size / Block)) * Block;
      }
    }
    return total;
  }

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
    const variant = MediaImageVariant.of("hash1", lossy, "image/png");
    await cache.write(asset, variant, new Uint8Array([1, 2, 3, 4]));
    const read = await cache.read(asset, variant);
    if (read?.kind !== "copy") throw new Error(`read ${read?.kind}`);
    expect(read.size).toBe(4);
    expect(new Uint8Array(await new Response(read.body).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  test("a remembered fallback reads as the upload, and nothing written reads as nothing", async () => {
    const variant = MediaImageVariant.of("hash1", lossy, "image/png");
    expect(await cache.read(asset, variant)).toBeNull();
    await cache.write(asset, variant, null);
    expect(await cache.read(asset, variant)).toEqual({ kind: "upload" });
  });

  test("a hash with characters a file name cannot hold is cached under its own sha256", async () => {
    for (const hash of ["2a5c-legacy", "../../etc", "caf\u00e9 key", ""]) {
      const variant = MediaImageVariant.of(hash, lossy, "image/png");
      await cache.write(asset, variant, new Uint8Array([1]));
      expect(await cache.read(asset, variant)).not.toBeNull();
      expect(MediaImageVariant.hashOf(variant)).toBe(MediaImageVariant.key(hash));
    }
    expect(MediaImageVariant.key("2a5c-legacy")).toBe("2a5c-legacy");
    expect(MediaImageVariant.key("../../etc")).toMatch(/^[0-9a-f]{64}$/);
    expect((await cache.sweep(new Map([[asset, MediaImageVariant.key("2a5c-legacy")]]))).removed).toBe(3);
  });

  test("a name that could leave the directory is refused", async () => {
    await expect(cache.write("../escape", "x", new Uint8Array([1]))).rejects.toThrow();
    await expect(cache.read(asset, "../../x")).rejects.toThrow();
  });

  test("the sweep keeps current copies and drops gone assets, old uploads and old encoders", async () => {
    const current = MediaImageVariant.of("hash2", lossy, "image/png");
    await cache.write(asset, current, new Uint8Array([1]));
    await cache.write(asset, MediaImageVariant.of("hash1", lossy, "image/png"), new Uint8Array([1]));
    await cache.write(asset, "hash2.w1024.q90.v0", new Uint8Array([1]));
    await cache.write("01GONE", MediaImageVariant.of("hashx", lossy, "image/png"), new Uint8Array([1]));

    const result = await cache.sweep(new Map([[asset, "hash2"]]));
    expect(result.removed).toBe(3);
    expect(await cache.read(asset, current)).not.toBeNull();
    expect(await fs.readdir(root)).toEqual([asset]);
  });

  test("the sweep keeps every engine's copies, and drops those of one that is not here", async () => {
    const kept = [MediaImageVariant.of("hash", lossy, "image/png"), MediaImageVariant.of("hash", lossy, "image/avif")];
    expect(kept).toEqual(["hash.w1024.q90.v1", "hash.w1024.q80.v1s"]);
    for (const variant of [...kept, "hash.w1024.q90.v1x"]) await cache.write(asset, variant, new Uint8Array([1]));

    expect((await cache.sweep(new Map([[asset, "hash"]]))).removed).toBe(1);
    for (const variant of kept) expect(await cache.read(asset, variant)).not.toBeNull();
  });

  test("a write that does not fit removes the least recently used copies first", async () => {
    const all = names(8);
    await aged(all, Block);
    cache = new FsMediaImageCache(root, 10 * Block);
    // Eight copies and their directory: nine blocks. A read counts as use.
    await cache.read(asset, all[0]);
    await Bun.sleep(50);

    await cache.write(other, all[0], new Uint8Array(Block));
    expect(await cache.read(other, all[0])).not.toBeNull();
    expect(await cache.read(asset, all[0])).not.toBeNull();
    expect(await cache.read(asset, all[1])).toBeNull();
    expect(await charged()).toBeLessThanOrEqual(10 * Block);
  });

  test("writes that arrive together take turns and stay under the ceiling", async () => {
    cache = new FsMediaImageCache(root, 4 * Block);
    await Promise.all(names(6).map((name) => cache.write(asset, name, new Uint8Array(Block))));
    expect(await charged()).toBeLessThanOrEqual(4 * Block);
    expect(await cache.read(asset, names(6)[5])).not.toBeNull();
  });

  test("a write queued before a sweep lands; one that arrives during it is skipped, not held", async () => {
    cache = new FsMediaImageCache(root, 10 * Block);
    const [first, second] = names(2);
    const before = cache.write(asset, first, new Uint8Array(Block));
    const sweep = cache.sweep(new Map([[asset, "hash"]]));
    const during = cache.write(asset, second, new Uint8Array(Block));
    await Promise.all([before, sweep, during]);
    expect(await cache.read(asset, first)).not.toBeNull();
    expect(await cache.read(asset, second)).toBeNull();
  });

  test("a stray file in the root is passed over by the count and the sweep", async () => {
    await fs.writeFile(path.join(root, ".DS_Store"), "x");
    await cache.write(asset, names(1)[0], new Uint8Array(Block));
    expect(await cache.read(asset, names(1)[0])).not.toBeNull();
    expect((await cache.sweep(new Map([[asset, "hash"]]))).removed).toBe(0);
  });

  test("a write that fails before its temp file exists charges nothing", async () => {
    cache = new FsMediaImageCache(root, 4 * Block);
    const [first, second, third] = names(3);
    const failing = spyOn(fs, "writeFile").mockRejectedValueOnce(Object.assign(new Error("no space"), { code: "ENOSPC" }));
    try {
      await expect(cache.write(asset, first, new Uint8Array(Block))).rejects.toThrow("no space");
    } finally {
      failing.mockRestore();
    }
    // Directory and two copies: three blocks, so nothing had to go.
    await cache.write(asset, second, new Uint8Array(Block));
    await cache.write(asset, third, new Uint8Array(Block));
    expect(await cache.read(asset, second)).not.toBeNull();
    expect(await cache.read(asset, third)).not.toBeNull();
  });

  test("rewriting a copy counts its bytes once", async () => {
    cache = new FsMediaImageCache(root, 4 * Block);
    const [first, second] = names(2);
    await cache.write(asset, first, new Uint8Array(Block));
    await cache.write(asset, first, new Uint8Array(Block));
    await cache.write(asset, second, new Uint8Array(Block));
    expect(await cache.read(asset, first)).not.toBeNull();
    expect(await cache.read(asset, second)).not.toBeNull();
  });

  test("files are charged in whole blocks, and each asset directory as one", async () => {
    cache = new FsMediaImageCache(root, 6 * Block);
    for (const name of names(8)) await cache.write(asset, name, new Uint8Array(1));
    await cache.write(other, names(1)[0], null);
    expect(await charged()).toBeLessThanOrEqual(6 * Block);
  });

  test("a copy larger than half the cache is served, not kept", async () => {
    cache = new FsMediaImageCache(root, 4 * Block);
    await cache.write(asset, names(1)[0], new Uint8Array(3 * Block));
    expect(await cache.read(asset, names(1)[0])).toBeNull();
  });

  test("copies already on disk count at the first write after a start", async () => {
    const all = names(3);
    await aged(all.slice(0, 2), Block);
    cache = new FsMediaImageCache(root, 4 * Block);
    await cache.write(asset, all[2], new Uint8Array(Block));
    expect(await cache.read(asset, all[0])).toBeNull();
    expect(await cache.read(asset, all[2])).not.toBeNull();
  });

  test("a cache it cannot read skips writes until a sweep reads it again", async () => {
    const refused = spyOn(fs, "readdir").mockRejectedValueOnce(Object.assign(new Error("denied"), { code: "EACCES" }));
    try {
      await expect(cache.write(asset, names(1)[0], new Uint8Array(Block))).rejects.toThrow("denied");
      await cache.write(asset, names(2)[1], new Uint8Array(Block));
      expect(refused).toHaveBeenCalledTimes(1);
    } finally {
      refused.mockRestore();
    }
    expect(await cache.read(asset, names(2)[1])).toBeNull();
    await cache.sweep(new Map([[asset, "hash"]]));
    await cache.write(asset, names(2)[1], new Uint8Array(Block));
    expect(await cache.read(asset, names(2)[1])).not.toBeNull();
  });

  test("past the ceiling the least recently used copies go first, down to 90% of it", async () => {
    // Three copies of four blocks and their directory, written before a
    // restart: 13 blocks against 10. The oldest going brings it to 9.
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
