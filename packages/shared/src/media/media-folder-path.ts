/**
 * Where one media folder sits relative to another.
 *
 * Shared because two things ask it: the server, when it moves or deletes a
 * subtree, and the claim engine, when a folder grant decides whether it reaches
 * a file (D117). Two copies of a subtree test would be two answers to an
 * authorization question.
 */
export class MediaFolderPath {
  /**
   * True when `folder` is `parent` or sits underneath it. The root (`""`)
   * contains everything.
   *
   * The test is on whole segments: `/market` does not contain `/marketing`.
   */
  static isWithin(folder: string, parent: string): boolean {
    if (!parent) return true;
    return folder === parent || folder.startsWith(parent + "/");
  }
}
