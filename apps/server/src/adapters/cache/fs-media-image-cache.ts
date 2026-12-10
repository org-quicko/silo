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
  /** What an empty `.original` marker is charged: one disk block, so markers
   *  are bounded by the ceiling too. */
  private static readonly MarkerBytes = 4096;

  private readonly root: string;
  private readonly maxBytes: number;
  /** Bytes the cache holds plus the bytes writes in progress have reserved.
   *  Counted from disk once, before the first write, and set again by every
   *  sweep. */
  private used = 0;
  /** The one count from disk, shared by writes that arrive before it ends. */
  private counted: Promise<void> | null = null;
  /** Bytes reserved by writes still in progress. */
  private inFlight = 0;
  /** Net bytes written so far, so a sweep can add what landed during it. */
  private written = 0;
  /** Whether a write was declined since the last sweep: the cache is full of
   *  current copies, and the sweep should make room even at the ceiling. */
  private declined = false;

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
   * the ceiling is held on every write, not only by the hourly sweep: the
   * space is reserved before the write starts, so writes that race cannot
   * pass it together. A full cache declines, and the answer is still sent,
   * only not kept, until the next sweep makes room.
   */
  async write(assetId: string, variant: string, bytes: Uint8Array | null): Promise<void> {
    const base = this.pathOf(assetId, variant);
    const target = base + (bytes ? FsMediaImageCache.Copy : FsMediaImageCache.Upload);
    const charge = bytes ? bytes.byteLength : FsMediaImageCache.MarkerBytes;
    await (this.counted ??= this.countFromDisk());
    if (this.used + charge > this.maxBytes) {
      this.declined = true;
      return;
    }
    this.used += charge;
    this.inFlight += charge;

    let replaced = 0;
    try {
      // Renamed over a copy already there, whose bytes then stop counting.
      const old = await FsMediaImageCache.fileOf(target);
      replaced = old ? FsMediaImageCache.chargeOf(old) : 0;
      await fs.mkdir(path.dirname(target), { recursive: true });
      const temp = path.join(path.dirname(target), `.tmp-${crypto.randomBytes(8).toString("hex")}`);
      try {
        await fs.writeFile(temp, bytes ?? new Uint8Array());
        await fs.rename(temp, target);
      } catch (caught) {
        await fs.unlink(temp).catch(() => {});
        throw caught;
      }
    } catch (caught) {
      this.used -= charge;
      throw caught;
    } finally {
      this.inFlight -= charge;
    }
    this.used -= replaced;
    this.written += charge - replaced;
  }

  async sweep(current: ReadonlyMap<string, string>): Promise<MediaImageCacheSweep> {
    const result: MediaImageCacheSweep = { removed: 0, bytes: 0 };
    const kept: CacheFile[] = [];
    // A file that would not go is still on disk, and still counts.
    let stuck = 0;
    const writtenBefore = this.written;

    for (const assetId of await FsMediaImageCache.list(this.root)) {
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

    // Past the ceiling, or at it with a write turned away since the last
    // sweep, the oldest copies go first, down to 90% of it, so the next few
    // copies have room and do not set off another round at once.
    let total = stuck + kept.reduce((sum, file) => sum + FsMediaImageCache.chargeOf(file), 0);
    const floor = this.maxBytes * 0.9;
    if (total > this.maxBytes || (this.declined && total > floor)) {
      for (const file of kept.sort((left, right) => left.modified - right.modified)) {
        if (total <= floor) break;
        if (await FsMediaImageCache.remove(file, result)) total -= FsMediaImageCache.chargeOf(file);
      }
    }
    this.declined = false;
    // What the walk saw, plus what landed while it walked (some of which it
    // may also have seen: counting it twice only errs on the full side), plus
    // what writes still in progress have reserved.
    this.used = total + (this.written - writtenBefore) + this.inFlight;
    this.counted ??= Promise.resolve();
    return result;
  }

  /** What one file counts against the ceiling. */
  private static chargeOf(file: CacheFile): number {
    return file.size > 0 ? file.size : FsMediaImageCache.MarkerBytes;
  }

  /** Counts what is on disk, once, before the first write after a start. */
  private async countFromDisk(): Promise<void> {
    this.used += await this.measure();
  }

  /** Every file's charge. */
  private async measure(): Promise<number> {
    let total = 0;
    for (const assetId of await FsMediaImageCache.list(this.root)) {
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

  private static async list(directory: string): Promise<string[]> {
    return fs.readdir(directory).catch(() => []);
  }

  private static async fileOf(filePath: string): Promise<CacheFile | null> {
    const stats = await FsMediaImageCache.statOf(filePath);
    return stats?.isFile() ? { filePath, size: stats.size, modified: stats.mtimeMs } : null;
  }

  private static async statOf(filePath: string) {
    return fs.stat(filePath).catch(() => null);
  }
}
