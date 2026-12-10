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
  /** Files are charged in whole blocks of this size, an empty marker as one,
   *  so many small files cannot pass the ceiling on disk. */
  private static readonly BlockBytes = 4096;

  private readonly root: string;
  private readonly maxBytes: number;
  /** What the files here are charged, or `null` until counted from disk.
   *  Only ever changed inside `exclusive`, so it is exact. */
  private used: number | null = null;
  /** The largest write declined since the last sweep, which that sweep makes
   *  room for even when the cache is not over the ceiling. */
  private declined = 0;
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

  async read(assetId: string, variant: string): Promise<MediaCachedImage | null> {
    const base = this.pathOf(assetId, variant);
    const copy = await FsMediaImageCache.statOf(base + FsMediaImageCache.Copy);
    if (copy && copy.size > 0) {
      return { kind: "copy", body: FileByteStream.open(base + FsMediaImageCache.Copy, 0, copy.size - 1), size: copy.size };
    }
    return (await FsMediaImageCache.statOf(base + FsMediaImageCache.Upload)) ? { kind: "upload" } : null;
  }

  /**
   * Keeps a copy unless the cache is at its ceiling. The route is public, so
   * the ceiling is held on every write, not only by the hourly sweep. Writes
   * and sweeps take turns, so the count is exact: a full cache declines, and
   * the answer is still sent, only not kept, until the next sweep makes room.
   */
  async write(assetId: string, variant: string, bytes: Uint8Array | null): Promise<void> {
    const base = this.pathOf(assetId, variant);
    const target = base + (bytes ? FsMediaImageCache.Copy : FsMediaImageCache.Upload);
    const charge = FsMediaImageCache.charge(bytes?.byteLength ?? 0);
    if (this.sweeping) return;
    await this.exclusive(async () => {
      const used = (this.used ??= await this.measure());
      if (used + charge > this.maxBytes) {
        this.declined = Math.max(this.declined, charge);
        return;
      }
      // Renamed over a copy already there, whose charge then goes.
      const old = await FsMediaImageCache.fileOf(target);
      await fs.mkdir(path.dirname(target), { recursive: true });
      const temp = path.join(path.dirname(target), `.tmp-${crypto.randomBytes(8).toString("hex")}`);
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
    return this.exclusive(async () => {
      // Unknown until the walk ends: a walk that fails part way has already
      // removed files, so the next write counts the disk again.
      this.used = null;
      const result: MediaImageCacheSweep = { removed: 0, bytes: 0 };
      const kept: CacheFile[] = [];
      // A file that would not go is still on disk, and still counts.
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
        // Empty once its files are gone; refused while one is still being read.
        await fs.rmdir(directory).catch(() => {});
      }

      // Past the ceiling, or without room for the largest write declined
      // since the last sweep, the oldest copies go first, down to 90% of the
      // ceiling and far enough for that write, so the next few copies do not
      // set off another round at once.
      let total = stuck + kept.reduce((sum, file) => sum + FsMediaImageCache.chargeOf(file), 0);
      const target = Math.min(this.maxBytes * 0.9, this.maxBytes - this.declined);
      if (total > this.maxBytes || total + this.declined > this.maxBytes) {
        for (const file of kept.sort((left, right) => left.modified - right.modified)) {
          if (total <= target) break;
          if (await FsMediaImageCache.remove(file, result)) total -= FsMediaImageCache.chargeOf(file);
        }
      }
      this.declined = 0;
      this.used = total;
      return result;
    }).finally(() => {
      this.sweeping = false;
    });
  }

  /** Runs `task` after every write, count and sweep queued before it. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  /** `size` bytes in whole blocks; an empty file is one block. */
  private static charge(size: number): number {
    return Math.max(1, Math.ceil(size / FsMediaImageCache.BlockBytes)) * FsMediaImageCache.BlockBytes;
  }

  private static chargeOf(file: CacheFile): number {
    return FsMediaImageCache.charge(file.size);
  }

  /** Every file's charge, before the first write after a start. Throws on
   *  anything but a missing directory, so a short count never admits writes. */
  private async measure(): Promise<number> {
    let total = 0;
    for (const assetId of await FsMediaImageCache.assets(this.root)) {
      const directory = path.join(this.root, assetId);
      for (const name of await FsMediaImageCache.list(directory)) {
        const file = await FsMediaImageCache.fileOf(path.join(directory, name));
        if (file) total += FsMediaImageCache.chargeOf(file);
      }
    }
    return total;
  }

  /** Whether a file is a current copy of an asset that is still active. */
  private static keep(name: string, hash: string | undefined, file: CacheFile): boolean {
    if (name.startsWith(".tmp-")) return Date.now() - file.modified < FsMediaImageCache.StaleTempMs;
    const variant = name.replace(/\.(webp|original)$/, "");
    if (variant === name || !hash) return false;
    return MediaImageVariant.hashOf(variant) === hash && MediaImageVariant.current(variant);
  }

  /** Asset ids are catalog ULIDs; anything else never names a directory here. */
  private pathOf(assetId: string, variant: string): string {
    if (!/^[A-Za-z0-9]+$/.test(assetId) || !/^[A-Za-z0-9.]+$/.test(variant)) {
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
