import { useMobileLayout } from '../../utils/use-mobile-layout'
import { ColumnLabel } from './column-label'
import { ChevronDown, ChevronUp, MoreHorizontal } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { Formatters } from '../../utils/formatters'
import type { Entry } from '../../api/types/entry'
import type { MediaAsset } from '../../api/types/media-asset'
import type { SearchSnippet } from '../../api/types/search-snippet'
import { SchemaType } from '../../schema/schema-type'
import { CellValue } from './CellValue'
import { ColumnWidths } from './column-widths'
import { EntriesTableHead } from './EntriesTableHead'
import { EntryLabels } from './entry-labels'
import { RowMenu } from './RowMenu'
import { Snippets } from './Snippets'
import table from '../../components/data/DataTable.module.css'
import styles from './Entries.module.css'

/**
 * The entries grid itself — header, rows, empty state — split out of
 * `Entries.tsx` so the table's own rendering stays apart from the page's
 * search/filter/sort/column state that feeds it.
 */
export function EntriesTable({
  schema,
  entries,
  primary,
  sub,
  extra,
  widths,
  onResizeColumn,
  onResetColumn,
  expandedId,
  onExpand,
  mediaById,
  baseUrl,
  snippets,
  cursor,
  onCursorChange,
  sortIcon,
  onToggleSort,
  onEditEntry,
  menuId,
  onMenuToggle,
  canEdit,
  canDelete,
  onDeleteRow,
  emptyMessage,
  pagination,
}: {
  schema: any
  entries: Entry[]
  primary: string | null
  sub: string | null
  extra: readonly string[]
  /** Column name → the width its reader dragged it to; absent means the table sizes it. */
  widths: Record<string, number>
  onResizeColumn: (name: string, width: number) => void
  onResetColumn: (name: string) => void
  expandedId: string | null
  onExpand: (id: string | null) => void
  mediaById: Record<string, MediaAsset>
  baseUrl?: string
  snippets: Record<string, SearchSnippet[]>
  /** The row the keyboard is on, by index; `null` when it is on none of them. */
  cursor: number | null
  onCursorChange: (index: number | null) => void
  sortIcon: (path: string) => ReactNode
  onToggleSort: (path: string) => void
  onEditEntry: (e: Entry) => void
  menuId: string | null
  onMenuToggle: (id: string | null) => void
  canEdit: boolean
  canDelete: boolean
  onDeleteRow: (e: Entry) => void
  /** Shown when nothing matched — the caller knows *why* (a search or a filter). `null` while a request is still in flight, so a stale "nothing here" never flashes before the real answer arrives. */
  emptyMessage: string | null
  /** Rendered as the card's own last row, not a block below it — the card's
   *  `overflow: hidden` then clips it to the same rounded corners and border
   *  rather than leaving it looking like a second, separate panel. */
  pagination?: ReactNode
}) {
  const mobile = useMobileLayout()
  const label = (e: Entry) => EntryLabels.of(e, primary, schema)
  // The id is the fallback title as well as the default subtitle, and an entry
  // with nothing nameable in it would otherwise print it on both lines.
  const subtitle = (e: Entry) => {
    const under = sub ? String(e.data?.[sub] ?? '') : Formatters.shortId(e.id)
    return under === label(e) ? '' : under
  }

  // Numbers render right-aligned in the cell (handoff 1e), so the heading and
  // the cell's own em-dash follow them over: a left heading above a right
  // column reads as two different columns, and a dash parked on the left of one
  // reads as a different column again.
  const numeric = new Set(extra.filter((column) => SchemaType.isNumeric(schema?.properties?.[column])))

  // `--cols` sits on the card and inherits, so a drag can repaint the grid by
  // writing one property on one element rather than re-rendering every row per
  // frame. The label column and `Updated` are two of the data columns a width
  // has to be left for.
  const card = useRef<HTMLDivElement>(null)
  // Focus the primary button so the browser scrolls the row into view and
  // screen readers announce it. Details and actions remain separate controls.
  const cursorRow = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (cursor !== null) cursorRow.current?.focus()
  }, [cursor])

  const resize = {
    clamp: (width: number) => ColumnWidths.clamp(width, ColumnWidths.max(card.current?.clientWidth ?? 0, extra.length + 2)),
    preview: (name: string, width: number) =>
      card.current?.style.setProperty('--cols', ColumnWidths.template(extra, { ...widths, [name]: width })),
    commit: onResizeColumn,
    reset: onResetColumn,
  }

  return (
    <div className="card" ref={card} style={{ ['--cols' as any]: ColumnWidths.template(extra, widths) }}>
      {!mobile && (
        <EntriesTableHead
          primary={primary}
          extra={extra}
          numeric={numeric}
          sortIcon={sortIcon}
          onToggleSort={onToggleSort}
          resize={resize}
        />
      )}

      {entries.map((e, index) => (
        <div
          key={e.id}
          className={`${mobile ? styles.mobileRow : table.row} ${table.clickable} ${index === cursor ? styles.rowCursor : ''}`}
          onClick={() => onEditEntry(e)}
        >
          <button
            type="button"
            ref={index === cursor ? cursorRow : undefined}
            className={`${table.cell} ${styles.openEntry}`}
            aria-label={label(e)}
            // The list has one keyboard cursor. Arrow keys move it between entries.
            tabIndex={index === (cursor ?? 0) ? 0 : -1}
            onFocus={() => onCursorChange(index)}
          >
            <span className={table.primary}>
              <span className={table.title}>{label(e)}</span>
              <span className={table.subtitle}>{subtitle(e)}</span>
              <Snippets snippets={snippets[e.id]} />
            </span>
          </button>
          {mobile && extra.length > 0 && (
            <div className={styles.fields} onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                aria-label={`Details for ${label(e)}`}
                aria-expanded={expandedId === e.id}
                onClick={() => onExpand(expandedId === e.id ? null : e.id)}
              >
                {expandedId === e.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                Details
              </button>
              {expandedId === e.id && extra.map((name) => (
                <div key={name}>
                  <span>{ColumnLabel.of(name)}</span>
                  <CellValue schema={schema} name={name} value={e.data?.[name]} mediaById={mediaById} baseUrl={baseUrl} />
                </div>
              ))}
            </div>
          )}
          {!mobile && extra.map((c) => (
            <div key={c} className={`${table.cell} ${numeric.has(c) ? styles.numericCell : ''}`}>
              <CellValue schema={schema} name={c} value={e.data?.[c]} mediaById={mediaById} baseUrl={baseUrl} />
            </div>
          ))}
          <div className={`${table.cell} ${styles.relativeTime}`}>{Formatters.relativeTime(e.updated_at)}</div>
          <div className={`${table.actions} ${styles.menuCell}`} onClick={(evt) => evt.stopPropagation()}>
            <button
              className={styles.menuButton}
              aria-label={`Actions for ${label(e)}`}
              aria-expanded={menuId === e.id}
              onClick={(evt) => {
                evt.stopPropagation()
                onMenuToggle(menuId === e.id ? null : e.id)
              }}
            >
              <MoreHorizontal size={15} />
            </button>
            {menuId === e.id && (
              <RowMenu
                canEdit={canEdit}
                canDelete={canDelete}
                onClose={() => onMenuToggle(null)}
                onEdit={() => {
                  onMenuToggle(null)
                  onEditEntry(e)
                }}
                onDelete={() => {
                  onMenuToggle(null)
                  onDeleteRow(e)
                }}
              />
            )}
          </div>
        </div>
      ))}

      {entries.length === 0 && emptyMessage && <div className={`${table.cell} ${styles.noResults}`}>{emptyMessage}</div>}

      {pagination}
    </div>
  )
}
