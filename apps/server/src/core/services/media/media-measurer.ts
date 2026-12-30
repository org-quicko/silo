import { MediaCatalog } from "../../media/media-catalog";
import type { MediaAsset } from "../../media/media-asset";
import { MediaImageDefaults } from "../../media/media-image-defaults";
import { MediaImageEngines } from "../../media/media-image-engines";
import { MediaImageMeasure, type MediaImageSize } from "../../media/media-image-measure";
import type { MediaMeasureResult } from "../../media/media-measure-result";
import type { ServiceContext } from "../support/service-context";
import type { MediaCatalogStore } from "./media-catalog-store";

/**
 * Records the width and height of pictures stored before D120.
 *
 * Operator-invoked, one-off and safe to run again, the shape `MediaRekeyer`
 * has. Unlike it, this does not hold the write lock for the whole run: it
 * reads every picture in the library, which on a bucket is a download each,
 * and nothing else should wait on that. Each asset is read and measured
 * unlocked, then written under the lock only if its record still names the
 * bytes that were measured.
 *
 * Never run from a request: a public `GET /media/{id}` that wrote the catalog
 * would take the write lock on a route that needs no key.
 */
export class MediaMeasurer {
  private readonly context: ServiceContext;
  private readonly catalog: MediaCatalogStore;

  constructor(context: ServiceContext, catalog: MediaCatalogStore) {
    this.context = context;
    this.catalog = catalog;
  }

  async run(): Promise<MediaMeasureResult> {
    const result: MediaMeasureResult = {
      measured: 0,
      current: 0,
      skipped: 0,
      unreadable: 0,
      missing: 0,
      failed: [],
    };

    for (const entry of await this.catalog.allAssets()) {
      const asset = MediaCatalog.toAsset(entry);
      if (asset.width !== undefined) {
        result.current++;
        continue;
      }
      if (!MediaMeasurer.measurable(asset)) {
        result.skipped++;
        continue;
      }
      try {
        await this.measure(entry.id, asset, result);
      } catch (caught: any) {
        result.failed.push({ id: entry.id, reason: caught?.message || String(caught) });
      }
    }

    result.failed.sort((left, right) => left.id.localeCompare(right.id));
    return result;
  }

  private async measure(id: string, asset: MediaAsset, result: MediaMeasureResult): Promise<void> {
    const blob = await this.context.blobStorage.get(asset.blob_key);
    if (!blob) {
      result.missing++;
      return;
    }
    const dimensions = await MediaImageMeasure.of(blob.data, asset.content_type);
    if (!dimensions) {
      result.unreadable++;
      return;
    }
    const written = await this.context.withWriteLock(() => this.record(id, asset, dimensions));
    if (written) result.measured++;
    else result.skipped++;
  }

  /** Writes the size onto the record as it is now, or declines when the
   *  asset was replaced, rekeyed, deleted or measured since it was read. */
  private async record(id: string, read: MediaAsset, dimensions: MediaImageSize): Promise<boolean> {
    const entry = await this.catalog.findAsset(id);
    if (!entry) return false;
    const current = MediaCatalog.toAsset(entry);
    const unchanged =
      current.hash === read.hash && current.blob_key === read.blob_key && current.state === "active";
    if (!unchanged || current.width !== undefined) return false;
    await this.catalog.putAsset(id, { ...current, ...dimensions });
    return true;
  }

  private static measurable(asset: MediaAsset): boolean {
    return (
      asset.state === "active" &&
      MediaImageEngines.for(asset.content_type) !== null &&
      asset.size <= MediaImageDefaults.MaxSourceBytes
    );
  }
}
