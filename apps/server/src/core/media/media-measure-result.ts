/**
 * What `silo media measure` recorded (D120).
 *
 * D120 records a picture's width and height when its bytes arrive. Assets
 * stored before that have neither, so the media API gives them no `srcset`
 * rather than one with wrong labels. This is the one-off that fills them in,
 * and it is safe to run again: an asset that has a size is counted and left.
 */
export interface MediaMeasureResult {
  /** Assets whose width and height were recorded by this run. */
  measured: number;
  /** Assets that already had a size. */
  current: number;
  /**
   * Assets with no size to record: a type the engine here does not decode, past
   * the byte ceiling, mid-deletion, or replaced while this run was reading
   * them (the bytes it measured are no longer the asset's).
   */
  skipped: number;
  /** Assets whose bytes the decoder refused. They stay without a `srcset`
   *  and are still served as uploaded. */
  unreadable: number;
  /** Assets whose record named bytes the store does not hold. Left alone:
   *  a record with no blob is `reconcile`'s to judge. */
  missing: number;
  /** Assets that could not be read or written, by id, with the reason. The
   *  run continues past each one. */
  failed: { id: string; reason: string }[];
}
