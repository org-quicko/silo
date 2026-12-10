import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { MediaImageDefaults } from "../../core/media/media-image-defaults";
import { MediaImageVariant } from "../../core/media/media-image-variant";
import type { MediaCachedImage, MediaImageCache, MediaImageCacheSweep } from "../../core/ports/media-image-cache";
import { FileByteStream } from "../blob/file-byte-stream";

/** One file in the cache, as the sweep sees it. */
interface CacheFile {
  filePath: string;
  size: number;
  modified: number;
}

/**
 * Resized copies in a directory on the server's disk (D120, storage §6.7):
 * `<root>/<assetId>/<variant>.webp`, or an empty `<variant>.original` for a
 * size that is served as the upload.
 *
 * Disposable by design. Deleting the directory is always safe, and a write
 * is a temp file renamed over the name, as `FsBlobStorage.put` writes, so a
 * reader never sees half a copy. Unlike the blob store nothing is flushed to
 * disk first: a copy lost to a power cut is made again on the next request.
 */
export class FsMediaImageCache implements MediaImageCache {
  private static readonly Copy = ".webp";
  private static readonly Upload = ".original";
  /** A temp file older than this was left by a crash, not a write in progress. */
  private static readonly StaleTempMs = 60 * 60 * 1000;
  /** Files are charged in whole blocks of this size, an empty marker and each
   *  asset directory as one, so many small files cannot pass the ceiling on
   *  disk. */
  private static readonly BlockBytes = 4096;

  private readonly root: string;
  private readonly maxBytes: number;
  /** What the cache is charged, or `null` until counted from disk. Only ever
   *  changed inside `exclusive`, so it is exact. */
  private used: number | null = null;
  /** Set when a count failed: writes are skipped until a sweep counts again,
   *  rather than every write walking the cache only to fail. */
  private unreadable = false;
  /** Writes, counts and sweeps run one at a time, in arrival order. */
  private queue: Promise<unknown> = Promise.resolve();
  /** Set while a sweep waits or walks. A write then is skipped rather than
   *  queued behind the walk, so a finished resize answers at once instead of
   *  holding its slot. */
  private sweeping = false;

  /** `maxBytes` is the fixed ceiling outside tests. */
  constructor(root: string, maxBytes = MediaImageDefaults.CacheMaxBytes) {
    this.root = root;
    this.maxBytes = maxBytes;
  }

  /** A hit counts as use: its modified time moves to now, so a full cache
   *  removes what nobody asks for, not what is popular. */
  async read(assetId: string, variant: string): Promise<MediaCachedImage | null> {
    const base = this.pathOf(assetId, variant);
    const copyPath = base + FsMediaImageCache.Copy;
    const copy = await FsMediaImageCache.statOf(copyPath);
    if (copy && copy.size > 0) {
      FsMediaImageCache.touch(copyPath);
      return { kind: "copy", body: FileByteStream.open(copyPath, 0, copy.size - 1), size: copy.size };
    }
    const uploadPath = base + FsMediaImageCache.Upload;
    if (!(await FsMediaImageCache.statOf(uploadPath))) return null;
    FsMediaImageCache.touch(uploadPath);
    return { kind: "upload" };
  }

  /**
   * Keeps a copy. The route is public, so the ceiling is held on every write,
   * not only by the hourly sweep: a write that does not fit first removes the
   * least recently used files, down to 90% of the ceiling, so the cache keeps
   * working when it is full. Writes, counts and sweeps take turns, so the
   * count is exact.
   */
  async write(assetId: string, variant: string, bytes: Uint8Array | null): Promise<void> {
    const base = this.pathOf(assetId, variant);
    const target = base + (bytes ? FsMediaImageCache.Copy : FsMediaImageCache.Upload);
    const charge = FsMediaImageCache.charge(bytes?.byteLength ?? 0);
    // A copy larger than half the cache would empty it to fit; it is served,
    // not kept.
    if (this.sweeping || charge > this.maxBytes * 0.5) return;
    await this.exclusive(async () => {
      let used = await this.count();
      if (used === null) return;
      // Room for the file and, if its asset has none yet, its directory.
      const room = charge + FsMediaImageCache.BlockBytes;
      if (used + room > this.maxBytes) {
        used = await this.recount(() => this.trim(Math.min(this.maxBytes * 0.9, this.maxBytes - room)));
        // Files that would not go (a copy being sent, on Windows) can leave
        // too little room: then this one is served, not kept.
        if (used + room > this.maxBytes) return;
      }
      // Renamed over a copy already there, whose charge then goes.
      const old = await FsMediaImageCache.fileOf(target);
      const directory = path.dirname(target);
      const created = (await fs.mkdir(directory, { recursive: true })) !== undefined;
      used += created ? FsMediaImageCache.BlockBytes : 0;
      this.used = used;
      const temp = path.join(directory, `.tmp-${crypto.randomBytes(8).toString("hex")}`);
      try {
        await fs.writeFile(temp, bytes ?? new Uint8Array());
        await fs.rename(temp, target);
      } catch (caught) {
        // A temp file that was never made costs nothing. One that would not
        // go is still on disk, at a size not known here: the next write
        // counts the disk again.
        const cleanup = await fs.unlink(temp).then(
          () => "gone",
          (failure: { code?: unknown }) => (failure?.code === "ENOENT" ? "gone" : "left")
        );
        if (cleanup === "left") this.used = null;
        throw caught;
      }
      this.used = used + charge - (old ? FsMediaImageCache.chargeOf(old) : 0);
    });
  }

  async sweep(current: ReadonlyMap<string, string>): Promise<MediaImageCacheSweep> {
    this.sweeping = true;
    try {
      return await this.exclusive(() =>
        this.recount(async () => {
          const result: MediaImageCacheSweep = { removed: 0, bytes: 0 };
          const kept: CacheFile[] = [];
          // A file or directory that would not go is still on disk, and still counts.
          let stuck = 0;

          for (const assetId of await FsMediaImageCache.assets(this.root)) {
            const directory = path.join(this.root, assetId);
            const hash = current.get(assetId);
            for (const name of await FsMediaImageCache.list(directory)) {
              const file = await FsMediaImageCache.fileOf(path.join(directory, name));
              if (!file) continue;
              if (FsMediaImageCache.keep(name, hash, file)) kept.push(file);
              else if (!(await FsMediaImageCache.remove(file, result))) stuck += FsMediaImageCache.chargeOf(file);
            }
            // Gone once empty; refused while a file is left or still being read.
            if (!(await fs.rmdir(directory).then(() => true, () => false))) stuck += FsMediaImageCache.BlockBytes;
          }

          // Past the ceiling, the least recently used copies go first, down to
          // 90% of it, so the next few copies do not set off another round.
          let used = stuck + FsMediaImageCache.sum(kept);
          if (used > this.maxBytes) used -= await FsMediaImageCache.evict(kept, used - this.maxBytes * 0.9, result);
          return { used, value: result };
        })
      );
    } finally {
      this.sweeping = false;
    }
  }

  /** Runs `task` after every write, count and sweep queued before it. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  /** The count, from disk if it is not known. `null` while the cache cannot
   *  be read, which skips writes until a sweep reads it again. */
  private async count(): Promise<number | null> {
    if (this.used !== null) return this.used;
    if (this.unreadable) return null;
    return this.recount(async () => {
      const { files, directories } = await this.walk();
      const used = FsMediaImageCache.sum(files) + directories * FsMediaImageCache.BlockBytes;
      return { used, value: used };
    });
  }

  /** Runs a walk that ends in a fresh count. While it runs, and if it fails
   *  part way, the count is unknown; a failure also marks the cache
   *  unreadable. */
  private async recount<T>(task: () => Promise<{ used: number; value: T }>): Promise<T> {
    this.used = null;
    try {
      const { used, value } = await task();
      this.used = used;
      this.unreadable = false;
      return value;
    } catch (caught) {
      this.unreadable = true;
      throw caught;
    }
  }

  /** Removes the least recently used files until the cache is charged at
   *  most `target`. */
  private async trim(target: number): Promise<{ used: number; value: number }> {
    const { files, directories } = await this.walk();
    let used = FsMediaImageCache.sum(files) + directories * FsMediaImageCache.BlockBytes;
    const settled = files.filter((file) => !path.basename(file.filePath).startsWith(".tmp-"));
    if (used > target) used -= await FsMediaImageCache.evict(settled, used - target, { removed: 0, bytes: 0 });
    return { used, value: used };
  }

  /** Every file in every asset directory, and how many directories. Throws on
   *  anything but a missing entry, so a count is never quietly short. */
  private async walk(): Promise<{ files: CacheFile[]; directories: number }> {
    const files: CacheFile[] = [];
    const assets = await FsMediaImageCache.assets(this.root);
    for (const assetId of assets) {
      const directory = path.join(this.root, assetId);
      for (const name of await FsMediaImageCache.list(directory)) {
        const file = await FsMediaImageCache.fileOf(path.join(directory, name));
        if (file) files.push(file);
      }
    }
    return { files, directories: assets.length };
  }

  /** Removes the least recently used of `files` until `needed` bytes of
   *  charge are freed, and answers how much was. */
  private static async evict(files: CacheFile[], needed: number, result: MediaImageCacheSweep): Promise<number> {
    let freed = 0;
    for (const file of [...files].sort((left, right) => left.modified - right.modified)) {
      if (freed >= needed) break;
      if (await FsMediaImageCache.remove(file, result)) freed += FsMediaImageCache.chargeOf(file);
    }
    return freed;
  }

  /** `size` bytes in whole blocks; an empty file is one block. */
  private static charge(size: number): number {
    return Math.max(1, Math.ceil(size / FsMediaImageCache.BlockBytes)) * FsMediaImageCache.BlockBytes;
  }

  private static chargeOf(file: CacheFile): number {
    return FsMediaImageCache.charge(file.size);
  }

  private static sum(files: CacheFile[]): number {
    return files.reduce((total, file) => total + FsMediaImageCache.chargeOf(file), 0);
  }

  /** Moves a file's modified time to now, without waiting or failing. */
  private static touch(filePath: string): void {
    const now = new Date();
    void fs.utimes(filePath, now, now).catch(() => {});
  }

  /** Whether a file is a current copy of an asset that is still active. */
  private static keep(name: string, hash: string | undefined, file: CacheFile): boolean {
    if (name.startsWith(".tmp-")) return Date.now() - file.modified < FsMediaImageCache.StaleTempMs;
    const variant = name.replace(/\.(webp|original)$/, "");
    if (variant === name || !hash) return false;
    return MediaImageVariant.hashOf(variant) === hash && MediaImageVariant.current(variant);
  }

  /** Asset ids are catalog ULIDs and variant names start with a safe hash
   *  (`MediaImageVariant.key`); anything else never names a file here. */
  private pathOf(assetId: string, variant: string): string {
    if (!/^[A-Za-z0-9]+$/.test(assetId) || !/^[A-Za-z0-9_-]+(\.[A-Za-z0-9]+)*$/.test(variant)) {
      throw new Error(`invalid image cache name "${assetId}/${variant}"`);
    }
    return path.join(this.root, assetId, variant);
  }

  /** Counted only when it went: a copy being sent is refused on Windows and
   *  is simply left for the next sweep. */
  private static async remove(file: CacheFile, result: MediaImageCacheSweep): Promise<boolean> {
    try {
      await fs.unlink(file.filePath);
    } catch {
      return false;
    }
    result.removed++;
    result.bytes += file.size;
    return true;
  }

  /** A directory's names. Only a directory that is not there is empty: any
   *  other failure is thrown, so a count is never quietly short. */
  private static async list(directory: string): Promise<string[]> {
    return fs.readdir(directory).catch(FsMediaImageCache.absent([]));
  }

  /** The asset directories in the root. Anything else there, such as a
   *  `.DS_Store`, is not the cache's and is passed over. */
  private static async assets(root: string): Promise<string[]> {
    const entries = await fs.readdir(root, { withFileTypes: true }).catch(FsMediaImageCache.absent([]));
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  }

  private static async fileOf(filePath: string): Promise<CacheFile | null> {
    const stats = await fs.stat(filePath).catch(FsMediaImageCache.absent(null));
    return stats?.isFile() ? { filePath, size: stats.size, modified: stats.mtimeMs } : null;
  }

  /** For a read: any failure is "not cached", since the cache only saves work. */
  private static async statOf(filePath: string) {
    return fs.stat(filePath).catch(() => null);
  }

  /** `fallback` for ENOENT, the error itself for anything else. */
  private static absent<T>(fallback: T): (caught: unknown) => T {
    return (caught) => {
      if ((caught as { code?: unknown } | null)?.code === "ENOENT") return fallback;
      throw caught;
    };
  }
}
