import type { MediaAsset } from "./media-asset";
import { MediaImageDefaults } from "./media-image-defaults";
import { MediaImageEngines } from "./media-image-engines";

/**
 * The ready-made `srcset` the media API hands out for a picture (D120,
 * storage §6.7).
 *
 * Every label is the width of the picture its URL answers, because a browser
 * believes it: a `w` descriptor must be the candidate's intrinsic width, and
 * where a page has not fixed an image's size in CSS the browser draws it at
 * the size it works out from the label. So the list is the offered widths
 * narrower than the upload, then one candidate at the upload's own width:
 * the next offered width up, which is never enlarged past the upload, labelled
 * with the upload's width. A 1536 px upload is
 * `?w=512&v=<hash8> 512w, ?w=1024&v=<hash8> 1024w, ?w=2048&v=<hash8> 1536w`.
 * `v` is the first 8 characters of the upload's hash: the server ignores it,
 * and a replace changes it.
 */
export class MediaSrcset {
  /** `route` is silo's own `/media/<id>` for the asset, never a bucket's.
   *  `undefined` whenever a label could be wrong. */
  static for(route: string, asset: MediaAsset): string | undefined {
    const width = asset.width;
    if (width === undefined || asset.height === undefined) return undefined;
    const engine = MediaImageEngines.for(asset.content_type);
    if (!engine) return undefined;
    // Past either ceiling every candidate would answer the whole upload.
    if (asset.size > MediaImageDefaults.MaxSourceBytes) return undefined;
    if (width * asset.height > engine.maxPixels) return undefined;

    // Part of every URL, so a replace (D67) is new URLs and no browser or CDN
    // reuses an old copy, fresh for an hour, under the new picture's labels.
    // Only a prefix that needs no encoding: a sha256 always is one, and a
    // hash `reconcile` adopted from a blob key that is not goes without `v`.
    const short = asset.hash.slice(0, 8);
    const version = /^[A-Za-z0-9_-]+$/.test(short) ? `&v=${short}` : "";

    // A narrower copy taller than WebP allows cannot be made; its URL would
    // answer the upload, wider than its label, so it is left out. The top
    // candidate is safe: whatever it answers is the width it is labelled.
    const height = asset.height;
    // Rounded as the encoder rounds: 513 x 16415 at 512 wide is 16383 tall.
    const fits = (step: number) => Math.round((height * step) / width) <= MediaImageDefaults.MaxWebpSide;

    // The widest any answer is: the upload, or 4096 past it.
    const offered = MediaImageDefaults.Widths;
    const widest = Math.min(width, offered[offered.length - 1]);
    const candidates = offered
      .filter((step) => step < widest && fits(step))
      .map((step) => `${route}?w=${step}${version} ${step}w`);
    const top = offered.find((step) => step >= widest);
    candidates.push(`${route}?w=${top}${version} ${widest}w`);
    return candidates.join(", ");
  }
}
