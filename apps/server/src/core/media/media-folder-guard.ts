/**
 * A check on the folder an asset sits in, run **under the write lock**, after
 * the asset is read and before it is changed (D117). It refuses by throwing.
 *
 * The http layer checks a folder claim before it calls in, so a key that
 * cannot write anywhere near the asset is refused before a body is read. That
 * check cannot be the last word: another key may move the asset between it
 * and the write, and for a replace that window is the whole upload. The guard
 * repeats the question against the folder the write actually finds.
 */
export type MediaFolderGuard = (folder: string) => void;
