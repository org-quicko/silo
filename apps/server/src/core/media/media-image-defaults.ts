/**
 * The fixed values behind `/media/{id}?w=` (D120, storage §6.7).
 *
 * Constants rather than `[media]` settings until someone needs another value:
 * each one bounds how many copies an asset can have or how much work one
 * request can cause, and a setting would be one more thing to get wrong.
 */
export class MediaImageDefaults {
  /** The only widths served: Framer's Small, Medium, Large and Full, and the
   *  breakpoints a `srcset` is written for. A free width would mint a copy per
   *  request. */
  static readonly Widths: readonly number[] = [512, 1024, 2048, 4096];

  /** Lossy WebP quality, chosen for libraries of high-quality originals. */
  static readonly Quality = 90;

  /** An upload larger than this is served as it is, never decoded. */
  static readonly MaxSourceBytes = 64 * 1024 * 1024;

  /** Width times height past which an upload is served as it is. Checked by
   *  the decoder before it allocates, so a small file claiming huge
   *  dimensions costs nothing. */
  static readonly MaxSourcePixels = 50_000_000;

  /** The tallest or widest picture WebP can hold. A copy whose height would
   *  pass it cannot be made, so the `srcset` never offers one. */
  static readonly MaxWebpSide = 16383;

  /** Part of every cached copy's name and `ETag`. Raised when the encoder's
   *  output changes, so no copy made the old way is served again. */
  static readonly EncoderVersion = 1;

  /** The most disk the cache of copies may hold. The hourly sweep removes
   *  the oldest copies past it, down to 90%. */
  static readonly CacheMaxBytes = 1024 * 1024 * 1024;

  /** How often `silo serve` sweeps the cache, as the trash is swept. */
  static readonly CacheSweepIntervalMs = 60 * 60 * 1000;

  /** The types `Bun.Image` decodes on every platform silo runs on. GIF is
   *  absent because only its first frame would survive; AVIF and HEIC do not
   *  decode on Linux. */
  static readonly Types: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

  /** Whether an asset of this content type can be resized at all. */
  static resizable(contentType: string): boolean {
    const essence = contentType.split(";")[0].trim().toLowerCase();
    return MediaImageDefaults.Types.includes(essence);
  }
}
