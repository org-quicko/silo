/** A cached answer for one resized copy (D120). */
export type MediaCachedImage =
  /** The copy, read from the cache as it is sent. */
  | { kind: "copy"; body: ReadableStream<Uint8Array>; size: number }
  /** A remembered "this size is served as the upload". */
  | { kind: "upload" };

/** What one sweep removed. */
export interface MediaImageCacheSweep {
  removed: number;
  bytes: number;
}

/**
 * Where resized copies are kept between requests (D120, storage §6.7).
 *
 * Derived bytes only, and disposable: everything here can be made again from
 * the upload, so a cache may lose any entry at any time and nothing is wrong.
 * It is not `BlobStorage` on purpose: the reconciler, exports, trash and
 * rekey all walk the blob store, and none of them should meet a copy.
 *
 * `variant` is a `MediaImageVariant` name; `assetId` is a catalog id.
 */
export interface MediaImageCache {
  read(assetId: string, variant: string): Promise<MediaCachedImage | null>;

  /** Keeps a copy, or with `null`, remembers that this size is served as the
   *  upload so it is not attempted again for the same bytes. */
  write(assetId: string, variant: string, bytes: Uint8Array | null): Promise<void>;

  /**
   * Drops copies of assets not in `current` (asset id to its upload's hash)
   * and copies of an older upload or encoder, then the oldest copies while
   * the cache is over its ceiling.
   */
  sweep(current: ReadonlyMap<string, string>): Promise<MediaImageCacheSweep>;
}
