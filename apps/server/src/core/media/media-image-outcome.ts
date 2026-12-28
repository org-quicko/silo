/**
 * Why an asset is answered with its upload instead of a resized copy (D120).
 *
 * - `type`: not a type the engine here decodes.
 * - `size`: over `MaxSourceBytes` on disk or `MaxSourcePixels` decoded.
 * - `runtime`: neither sharp nor `Bun.Image` is here.
 * - `rejected`: the decoder or encoder refused the bytes.
 * - `not-smaller`: the copy came out no smaller than the upload.
 *
 * Every one is the same answer to the caller; the reason is for the cache,
 * which remembers the ones that will not change while the upload does not.
 */
export type MediaImageFallback = "type" | "size" | "runtime" | "rejected" | "not-smaller";

/** What resizing an upload produced: a WebP copy, or a reason to send the
 *  upload as it is. */
export type MediaImageOutcome =
  | { kind: "copy"; bytes: Uint8Array; width: number; height: number }
  | { kind: "upload"; reason: MediaImageFallback };
