import { x } from "tar";
import { ArchiveTooLargeError } from "../errors/archive-too-large-error";
import { ImportLimits } from "./import-limits";

/**
 * `tar.x` with a disk budget (D85).
 *
 * A gzip archive says nothing about its size until it is inflated, and a
 * 128 MB upload can inflate to over a hundred gigabytes onto the disk the
 * database shares. tar hands every header to a `filter` before it writes the
 * entry, and a header states the entry's size, so the budget is spent there:
 * each entry costs its stated size or one filesystem block, whichever is
 * larger, plus its 512-byte header — which also bounds an archive of a million
 * empty files, where the cost is inodes rather than bytes. The first entry that
 * would overspend aborts the whole extraction before it is written, so the
 * budget is never exceeded on disk: tar stops at an error its filter throws.
 */
export class ArchiveExtractor {
  static readonly HeaderBytes = 512;
  static readonly BlockBytes = 4096;

  /** What one entry is charged against the budget. */
  static cost(size: number): number {
    return ArchiveExtractor.HeaderBytes + Math.max(size, ArchiveExtractor.BlockBytes);
  }

  static async extract(file: string, destination: string, limits?: ImportLimits): Promise<void> {
    let spent = 0;
    await x({
      file,
      cwd: destination,
      filter: (_path, entry) => {
        if (!limits) return true;
        spent += ArchiveExtractor.cost(entry.size ?? 0);
        if (spent <= limits.maxExtractedBytes) return true;
        throw new ArchiveTooLargeError(
          `archive expands past ${ImportLimits.megabytes(limits.maxExtractedBytes)} MB; ` +
            `raise [transfer] max_extracted_size_mb to load it`
        );
      },
    });
  }
}
