import path from "path";
import { MediaCatalog } from "../../media/media-catalog";
import type { MediaAsset } from "../../media/media-asset";
import type { MediaImageAnswer } from "../../media/media-image-answer";
import { MediaImageDefaults } from "../../media/media-image-defaults";
import { MediaImageEncoder } from "../../media/media-image-encoder";
import { MediaImageEngines } from "../../media/media-image-engines";
import type { MediaImageFallback } from "../../media/media-image-outcome";
import type { MediaImageSpec } from "../../media/media-image-request";
import { MediaImageVariant } from "../../media/media-image-variant";
import type { MediaCachedImage, MediaImageCacheSweep } from "../../ports/media-image-cache";
import type { ServiceContext } from "../support/service-context";
import type { MediaCatalogStore } from "./media-catalog-store";
import { MediaImageGate } from "./media-image-gate";

/**
 * Serves a resized copy of an upload: the catalog, then the cache, then a
 * resize (D120, storage §6.7).
 *
 * The catalog is always asked first, so a deleted asset is a `404` whatever
 * the cache still holds, and a copy is named by the upload's hash, so a
 * replaced one is never served stale.
 */
export class MediaImageDelivery {
  /** Fallbacks that hold for as long as the upload's bytes do, so the cache
   *  remembers them. A type without an engine is the install's, not the
   *  bytes', and an upgraded server should try again. */
  private static readonly Remembered: readonly MediaImageFallback[] = ["size", "rejected", "not-smaller"];

  private readonly context: ServiceContext;
  private readonly catalog: MediaCatalogStore;
  private readonly gate = new MediaImageGate();

  constructor(context: ServiceContext, catalog: MediaCatalogStore) {
    this.context = context;
    this.catalog = catalog;
  }

  /** `null` when there is no such asset, or its bytes are gone. */
  async open(id: string, spec: MediaImageSpec, ifNoneMatch?: string): Promise<MediaImageAnswer | null> {
    const entry = await this.catalog.findAsset(id);
    // A pre-D23 key has no record to resize from: it is served as it always was.
    if (!entry) return { kind: "upload" };
    const asset = MediaCatalog.toAsset(entry);

    const variant = MediaImageVariant.of(asset.hash, spec, asset.content_type);
    const etag = MediaImageVariant.etag(asset.hash, spec, asset.content_type);
    if (ifNoneMatch === etag) return { kind: "not-modified", etag };

    if (!MediaImageDelivery.resizable(asset)) return { kind: "upload", etag };

    // The cache only saves work: a name it refuses (a hash `reconcile`
    // adopted from a blob key can hold "-") or a read that fails is a miss,
    // never a 500.
    const cached = await this.cached(entry.id, variant);
    if (cached?.kind === "upload") return { kind: "upload", etag };
    const filename = MediaImageDelivery.filename(asset, spec);
    if (cached) return { kind: "copy", etag, body: cached.body, size: cached.size, filename };

    const made = await this.gate.run(`${entry.id}/${variant}`, () => this.make(entry.id, asset, variant, spec));
    if (!made) return null;
    if (made.kind === "upload") return { kind: "upload", etag };
    return { kind: "copy", etag, body: made.body, size: made.body.size, filename };
  }

  /** The cache's answer, or `null` for a miss, whatever the cache throws or
   *  rejects with. */
  private async cached(id: string, variant: string): Promise<MediaCachedImage | null> {
    try {
      return (await this.context.imageCache?.read(id, variant)) ?? null;
    } catch {
      return null;
    }
  }

  /** Drops copies of assets that are gone or changed, then the oldest past
   *  the ceiling. Nothing to do on a service without a cache. */
  async sweep(): Promise<MediaImageCacheSweep> {
    const cache = this.context.imageCache;
    if (!cache) return { removed: 0, bytes: 0 };
    const current = new Map<string, string>();
    for (const entry of await this.catalog.allAssets()) {
      const asset = MediaCatalog.toAsset(entry);
      if (asset.state === "active") current.set(entry.id, MediaImageVariant.key(asset.hash));
    }
    return cache.sweep(current);
  }

  /** One resize, run inside the gate. `null` when the bytes are gone. A copy
   *  is one `Blob`, shared by every request that joined this resize, so a
   *  burst for a new picture holds its bytes once. */
  private async make(
    id: string,
    asset: MediaAsset,
    variant: string,
    spec: MediaImageSpec
  ): Promise<{ kind: "copy"; body: Blob } | { kind: "upload" } | null> {
    const blob = await this.context.blobStorage.get(asset.blob_key);
    if (!blob) return null;
    const outcome = await MediaImageEncoder.encode(blob.data, asset.content_type, spec);

    const cache = this.context.imageCache;
    if (cache && (outcome.kind === "copy" || MediaImageDelivery.Remembered.includes(outcome.reason))) {
      // The cache saves work and nothing more, so a write it refuses (a full
      // disk, a copy another request is reading on Windows) still answers.
      try {
        await cache.write(id, variant, outcome.kind === "copy" ? outcome.bytes : null);
      } catch {
        // Ignored, whether it rejected or threw before returning a promise.
      }
    }
    return outcome.kind === "copy" ? { kind: "copy", body: new Blob([outcome.bytes]) } : { kind: "upload" };
  }

  /** Checked from the catalog before anything is read. */
  private static resizable(asset: MediaAsset): boolean {
    return MediaImageEngines.for(asset.content_type) !== null && asset.size <= MediaImageDefaults.MaxSourceBytes;
  }

  /** `hero-1024.webp`: what a `?download=true` saves as. */
  private static filename(asset: MediaAsset, spec: MediaImageSpec): string {
    return `${path.parse(asset.filename).name || "image"}-${spec.width}.webp`;
  }
}
