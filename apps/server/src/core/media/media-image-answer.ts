/**
 * What `/media/{id}?w=` answers (D120).
 *
 * - `not-modified`: the caller's `If-None-Match` names this answer; `304`.
 * - `copy`: a WebP copy, from the cache or just made.
 * - `upload`: send the upload itself, as `/media/{id}` would, because this
 *   asset is not resized or the copy would not be smaller.
 *
 * `etag` names the URL's answer, so it is stable even where that answer is
 * the upload, and is absent only for a pre-D23 key with no catalog record.
 */
export type MediaImageAnswer =
  | { kind: "not-modified"; etag: string }
  | { kind: "copy"; etag: string; body: Blob | ReadableStream<Uint8Array>; size: number; filename: string }
  | { kind: "upload"; etag?: string };
