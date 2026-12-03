import { MediaFolderPath } from "../media/media-folder-path";
import { ClaimGrammar } from "./claim-grammar";

/**
 * Which folder claims a folder move changes the reach of (D117). Pure, so the
 * rule is testable without a store.
 *
 * A folder claim names a **path**, not a folder record, and a move never
 * rewrites one. That is D64's rule for prefix patterns applied to folders: the
 * claim keeps meaning exactly what it says, and the change in what it reaches
 * is reported rather than mechanised. It fails closed — a key that loses a
 * folder to a rename loses access, it does not follow the files somewhere an
 * operator never granted.
 *
 * Moving `from` to `to` carries every file under `from` to the same place under
 * `to`. A claim's reach changes when it covered some of those files before and
 * not after, or the reverse:
 *
 * - it names `from` or an ancestor of it — it covered every moved file, and
 *   still does only when it also contains `to`. `/m` for `/m/a` → `/m/b` is
 *   unaffected, and so is `/a` for a merge of `/a/x` into `/a`;
 * - it names something strictly inside `from` — those files have left;
 * - otherwise it covered none of them, and gains some when it names `to`, an
 *   ancestor of it, or something inside it. A claim inside `to` is reported
 *   whether or not a moved file lands under it, which errs toward telling.
 *
 * The library-wide `media:*` claims and root cover every folder before and
 * after, so a move never affects them.
 */
export class MediaFolderClaimReach {
  static changedBy(claim: string, from: string, to: string): boolean {
    let folder: string;
    try {
      const parsed = ClaimGrammar.parse(claim);
      if (parsed.kind !== "media") return false;
      folder = parsed.folder!;
    } catch {
      return false;
    }
    if (MediaFolderPath.isWithin(from, folder)) return !MediaFolderPath.isWithin(to, folder);
    if (MediaFolderPath.isWithin(folder, from)) return true;
    return MediaFolderPath.isWithin(to, folder) || MediaFolderPath.isWithin(folder, to);
  }

  /** The claims in `claims` whose reach moving `from` to `to` changes. */
  static affected(claims: readonly string[], from: string, to: string): string[] {
    return claims.filter((claim) => MediaFolderClaimReach.changedBy(claim, from, to));
  }
}
