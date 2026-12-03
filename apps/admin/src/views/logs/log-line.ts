import type { LogRecord } from '../../api/types/log-record'

/**
 * One row of the Logs page: a logged record, or a note about the lines around
 * it. `key` increases down the list and never repeats, so it anchors the
 * scroll position while older rows are trimmed off the top.
 */
export type LogLine =
  /** `text` is the lowercased message and fields, precomputed for search. */
  | { kind: 'record'; key: number; record: LogRecord; text: string }
  /** Lines the server dropped before this page read them. */
  | { kind: 'gap'; key: number; dropped: number }
  /** The server restarted; what follows is the new process's log. */
  | { kind: 'restart'; key: number }
