import { useEffect, useMemo, useRef, useState } from 'react'
import { LoadingState } from '../../components/feedback/LoadingState'
import { CornerDownLeft, Database, Eye, FileText, Image, Search, TriangleAlert } from 'lucide-react'
import { api } from '../../api/silo-api'
import type { MediaAsset } from '../../api/types/media-asset'
import type { ScopeRef } from '../../api/types/scope-ref'
import type { SearchHit } from '../../api/types/search-hit'
import type { SearchReach } from '../../api/types/search-reach'
import type { SearchSnippet } from '../../api/types/search-snippet'
import { router } from '../../router/router'
import { MediaPreviewDialog } from '../media/MediaPreviewDialog'
import { PaletteResults, type PaletteItem } from './palette-results'
import { SnippetView } from './snippet-view'
import { useCollectionSchemas } from '../../store/use-collection-schemas'
import { ScopeMatcher } from './scope-match'
import { ScopeSuggest } from './ScopeSuggest'
import { MentionToken, type ActiveMention } from './mention-token'
import { CollectionVisits } from '../../utils/collection-visits'
import { PlatformKeys } from '../../utils/platform-keys'
import { SearchMemory } from './search-memory'
import styles from './SmartSearch.module.css'

const DEBOUNCE_MS = 200
const ENTRY_LIMIT = 20
const MEDIA_LIMIT = 6

/**
 * The top chrome search bar: searches across all collections in the active
 * scope by default, or narrows to a specific collection when the user scopes
 * it with an `@`-mention.
 *
 * Full-text search results render in an in-place dropdown directly extending
 * beneath the search bar, with keyboard navigation and snippet highlights.
 */
export function SmartSearch({
  serverId,
  url,
  apiKey,
  scope,
  collections,
}: {
  serverId: string
  url: string
  apiKey: string
  scope: ScopeRef
  /** Names and counts only. Schemas, which only field matching needs, are
   *  fetched here rather than handed down (D54). */
  collections: readonly { name: string; count: number | null }[]
}) {
  const saved = useMemo(
    () => SearchMemory.get(serverId, scope.project, scope.env),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serverId, scope.project, scope.env],
  )

  const [text, setText] = useState(saved?.text ?? '')
  const [query, setQuery] = useState(saved?.text?.trim() ?? '')
  const [chip, setChip] = useState<string | null>(saved?.chip ?? null)
  const [mention, setMention] = useState<ActiveMention | null>(null)
  const [highlightedMention, setHighlightedMention] = useState(0)
  const [hits, setHits] = useState<SearchHit[]>(saved?.hits ?? [])
  const [assets, setAssets] = useState<MediaAsset[]>(saved?.assets ?? [])
  const [engine, setEngine] = useState<'fts5' | 'postgres' | 'scan' | null>(saved?.engine ?? null)
  const [truncated, setTruncated] = useState(saved?.truncated ?? false)
  const [error, setError] = useState(saved?.error ?? '')
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null)

  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const seq = useRef(0)

  const recentOrder = useMemo(
    () => CollectionVisits.recent(serverId, scope.project, scope.env),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serverId, scope.project, scope.env],
  )

  // Matching a collection by one of its *field* names (handoff 1f) is the one
  // thing here that needs schemas, and it needs them only once somebody has
  // typed. Loading them with the collection list would put every schema in the
  // scope on the shell's own path, for a match most sessions never ask for
  // (D54). Until they arrive the bar matches by name, which is the same answer
  // minus the field group.
  const wantsFieldMatches = mention !== null || (!chip && query !== '')
  const schemas = useCollectionSchemas(serverId, url, apiKey, scope, wantsFieldMatches)
  const matchable = useMemo(() => {
    if (schemas.collections.length === 0) return collections
    const byName = new Map(schemas.collections.map((c) => [c.name, c.schema]))
    return collections.map((c) => ({ ...c, schema: byName.get(c.name) }))
  }, [collections, schemas.collections])

  // Collections are matched here rather than asked of the server: the session
  // already holds every name, so the bar can keep the half of its promise that
  // needs no request. Only while it is searching the whole scope — once a chip
  // has narrowed it to one collection, offering a list of collections would
  // undo the narrowing the reader just asked for.
  const groups = useMemo(
    () =>
      PaletteResults.build(
        hits,
        assets,
        { serverId, scope },
        chip || !query ? [] : ScopeMatcher.rank(query, matchable, recentOrder),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hits, assets, chip, query, matchable, recentOrder, serverId, scope.project, scope.env],
  )
  const items = useMemo(() => PaletteResults.flatten(groups), [groups])

  // Dismiss dropdown / mention on click outside
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        setMention(null)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [])

  // ⌘K / Ctrl-K and bare `/` focus the search bar from anywhere; the keycap
  // beside the field names whichever of the two this platform actually has.
  useEffect(() => {
    const typing = (el: EventTarget | null) => {
      const tag = (el as HTMLElement | null)?.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || (el as HTMLElement | null)?.isContentEditable
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
        setIsOpen(true)
      } else if (e.key === '/' && !typing(e.target)) {
        e.preventDefault()
        inputRef.current?.focus()
        setIsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [text])

  const target: SearchReach = chip
    ? { kind: 'collection', scope, collection: chip }
    : { kind: 'scope', scope }

  useEffect(() => {
    setActive(0)
    if (!query) {
      setHits([])
      setAssets([])
      setEngine(null)
      setTruncated(false)
      setError('')
      return
    }

    const ticket = ++seq.current
    setLoading(true)
    Promise.all([
      api.search.run(url, apiKey, target, { query, limit: ENTRY_LIMIT }),
      // No claim check: reading the library needs none since D58.
      !chip
        ? api.media.list(url, apiKey, { q: query, limit: MEDIA_LIMIT }).catch(() => ({ items: [] as MediaAsset[] }))
        : Promise.resolve({ items: [] as MediaAsset[] }),
    ])
      .then(([page, media]) => {
        if (seq.current !== ticket) return
        setHits(page.items)
        setAssets(media.items)
        setEngine(page.engine)
        setTruncated(page.truncated)
        setError('')
      })
      .catch((e: unknown) => {
        if (seq.current !== ticket) return
        setHits([])
        setAssets([])
        setError(e instanceof Error ? e.message : 'Search failed')
      })
      .then(() => {
        if (seq.current === ticket) setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, apiKey, query, chip, scope.project, scope.env])

  const open = (item: PaletteItem) => {
    router.navigate(item.href)
    setIsOpen(false)
    setMention(null)
  }

  const openPreview = (asset: MediaAsset) => {
    setPreviewAsset(asset)
    setIsOpen(false)
    setMention(null)
  }

  const matchCount = mention ? ScopeMatcher.rank(mention.query, matchable, recentOrder).length : 0

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value
    setText(next)
    setIsOpen(true)
    const at = MentionToken.at(next, e.target.selectionStart ?? next.length)
    setMention(at)
    setHighlightedMention(0)
  }

  const commitMention = (name: string) => {
    if (!mention) return
    const rest = MentionToken.consume(text, mention)
    setMention(null)
    setChip(name)
    setText(rest)
    inputRef.current?.focus()
  }

  const removeChip = () => {
    setChip(null)
    inputRef.current?.focus()
  }

  useEffect(() => {
    const nextSaved = SearchMemory.get(serverId, scope.project, scope.env)
    setText(nextSaved?.text ?? '')
    setQuery(nextSaved?.text?.trim() ?? '')
    setChip(nextSaved?.chip ?? null)
    setHits(nextSaved?.hits ?? [])
    setAssets(nextSaved?.assets ?? [])
    setEngine(nextSaved?.engine ?? null)
    setTruncated(nextSaved?.truncated ?? false)
    setError(nextSaved?.error ?? '')
    setMention(null)
    setIsOpen(false)
  }, [serverId, scope.project, scope.env])

  useEffect(() => {
    SearchMemory.set(serverId, scope.project, scope.env, {
      text,
      chip,
      hits,
      assets,
      engine,
      truncated,
      error,
    })
  }, [serverId, scope.project, scope.env, text, chip, hits, assets, engine, truncated, error])

  const clear = () => {
    setText('')
    setQuery('')
    setHits([])
    setAssets([])
    setEngine(null)
    setTruncated(false)
    setError('')
    setIsOpen(false)
    SearchMemory.clear(serverId, scope.project, scope.env)
    inputRef.current?.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (mention) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlightedMention((h) => (matchCount === 0 ? 0 : (h + 1) % matchCount))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlightedMention((h) => (matchCount === 0 ? 0 : (h - 1 + matchCount) % matchCount))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const matches = ScopeMatcher.rank(mention.query, matchable, recentOrder)
        const picked = matches[highlightedMention]
        if (picked) {
          commitMention(picked.name)
        } else {
          setMention(null)
        }
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setMention(null)
      }
      return
    }

    if (e.key === 'Backspace' && text === '' && chip !== null) {
      e.preventDefault()
      removeChip()
      return
    }

    if (e.key === 'Escape') {
      e.preventDefault()
      setIsOpen(false)
      inputRef.current?.blur()
      return
    }

    if (isOpen && items.length > 0) {
      if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) {
        e.preventDefault()
        setActive((at) => (items.length === 0 ? 0 : (at + 1) % items.length))
      } else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) {
        e.preventDefault()
        setActive((at) => (items.length === 0 ? 0 : (at - 1 + items.length) % items.length))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const item = items[active]
        if (!item) return
        if (e.shiftKey && item.kind === 'media' && item.asset) {
          openPreview(item.asset)
        } else {
          open(item)
        }
      } else if ((e.key === ' ' || e.code === 'Space') && (e.ctrlKey || e.metaKey || e.altKey)) {
        e.preventDefault()
        const item = items[active]
        if (item?.kind === 'media' && item.asset) {
          openPreview(item.asset)
        }
      }
    }
  }

  // Keep the highlighted row in view when the arrow keys walk past the edge
  useEffect(() => {
    listRef.current?.querySelector(`[data-active="true"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const activeInput = text.trim() !== ''
  const placeholder = chip ? `Search in ${chip}…` : 'Search collections, entries, media…'

  let index = -1

  return (
    <div ref={wrapRef} data-open={isOpen} className={`${styles.wrap} ${focused ? styles.focused : ''}`}>
      <Search size={15} className={styles.icon} />
      {chip && (
        <span className={styles.chip} title={chip}>
          <span className={styles.chipName}>{chip}</span>
          <button type="button" className={styles.chipRemove} onClick={removeChip} aria-label={`Remove ${chip} scope`}>
            ×
          </button>
        </span>
      )}
      <input
        ref={inputRef}
        value={text}
        placeholder={placeholder}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true)
          setIsOpen(true)
        }}
        onBlur={() => setFocused(false)}
        aria-label="Search"
      />
      {engine && <span className={styles.engineTag}>{engine}</span>}
      {activeInput ? (
        <button type="button" className={styles.clear} onClick={clear} aria-label="Clear search">
          ×
        </button>
      ) : (
        <span className={styles.keycap}>{PlatformKeys.command()}K</span>
      )}

      <button
        type="button"
        className={styles.dismiss}
        aria-label="Close search"
        onClick={() => {
          setIsOpen(false)
          setMention(null)
          inputRef.current?.blur()
        }}
      >
        Done
      </button>

      {mention ? (
        <ScopeSuggest
          query={mention.query}
          collections={matchable}
          recentOrder={recentOrder}
          highlighted={highlightedMention}
          onHighlight={setHighlightedMention}
          onCommit={commitMention}
        />
      ) : (
        isOpen && query && (
          <div className={styles.dropdown}>
            {error && (
              <div className={styles.notice}>
                <TriangleAlert size={13} /> {error}
              </div>
            )}
            {truncated && !error && (
              <div className={styles.notice}>
                <TriangleAlert size={13} /> The scan stopped at its limit — there may be more.
              </div>
            )}

            <div className={styles.results} ref={listRef}>
              {loading && hits.length === 0 && assets.length === 0 && (
                <LoadingState inline size="sm" message="Searching…" />
              )}
              {!loading && items.length === 0 && !error && (
                <div className={styles.hint}>Nothing matches “{query}”.</div>
              )}

              {groups.map((group) => (
                <div key={group.key} className={styles.group}>
                  <div className={styles.groupHead}>
                    <GroupIcon kind={group.kind} />
                    <span className={styles.groupLabel}>{group.label}</span>
                    {group.scope && <span className={styles.groupScope}>{group.scope}</span>}
                  </div>
                  {group.items.map((item) => {
                    index++
                    const at = index
                    const isMedia = item.kind === 'media' && !!item.asset
                    return (
                      <div
                        key={item.id}
                        role="option"
                        aria-selected={at === active}
                        tabIndex={-1}
                        className={`${styles.item} ${at === active ? styles.active : ''}`}
                        data-active={at === active}
                        onMouseMove={() => setActive(at)}
                        onClick={() => open(item)}
                      >
                        <span className={styles.itemMain}>
                          <span className={styles.itemTitle}>{item.title}</span>
                          <span className={styles.itemSubtitle}>{item.subtitle}</span>
                        </span>
                        {item.snippets.length > 0 && <Snippet snippet={item.snippets[0]} />}
                        <div className={styles.itemActions}>
                          {isMedia && (
                            <button
                              type="button"
                              className={styles.previewActionBtn}
                              onClick={(e) => {
                                e.stopPropagation()
                                openPreview(item.asset!)
                              }}
                              title={`Preview (${PlatformKeys.shift()}↵)`}
                            >
                              <Eye size={12} />
                              <span>Preview</span>
                              {at === active && (
                                <span className={styles.shortcutKey}>{PlatformKeys.shift()}↵</span>
                              )}
                            </button>
                          )}
                          {at === active && (
                            <span className={styles.enterHint} title={isMedia ? 'Open folder (↵)' : 'Open (↵)'}>
                              <CornerDownLeft size={13} />
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        )
      )}

      {previewAsset && (
        <MediaPreviewDialog
          asset={previewAsset}
          assets={assets}
          baseUrl={url}
          onClose={() => setPreviewAsset(null)}
          onNavigate={(next) => setPreviewAsset(next)}
        />
      )}
    </div>
  )
}

function GroupIcon({ kind }: { kind: 'collection' | 'entry' | 'media' }) {
  if (kind === 'collection') return <Database size={12} />
  if (kind === 'media') return <Image size={12} />
  return <FileText size={12} />
}

function Snippet({ snippet }: { snippet: SearchSnippet }) {
  const s = SnippetView.clamp(snippet)
  return (
    <span className={styles.itemSnippet}>
      {s.before}
      <mark className={styles.match}>{s.match}</mark>
      {s.after}
    </span>
  )
}

