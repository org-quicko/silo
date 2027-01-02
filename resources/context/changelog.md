# Changelog

> Every change that altered behaviour, architecture or layout, newest first.
> The *current* state is [CONTEXT.md](../../CONTEXT.md); this is how it got
> there.

- **Silo Media lazy images keep `sizes="auto"` on the published site (component
  version 5, 2026-12-30).** Framer's prerender writes a breakpoint condition in
  front of every `sizes` value, and `auto` only counts as the first entry, so
  on the live site lazy thumbnails drawn 76px wide loaded the 2048 copy. A lazy
  image with a srcset now leaves its `src`, `srcset` and `sizes` out of the
  prerender and sets them once the page is live, so React writes `sizes` itself
  and the browser makes one request at the drawn width (512 for a 76px
  thumbnail). A `noscript` copy keeps the picture for readers without scripts.
  Eager images are unchanged, and `100vw` survives the rewrite. Tested by
  rendering the component on the server, applying the live rewrite, and
  hydrating it in Chromium at 1x, 2x and 3x.

- **Silo Media sizes CMS images (component version 4, 2026-12-30).** With Resolution Auto and no saved
  sizes for the URL, the Framer component builds a `srcset` of `?w=512`, `1024`
  and `2048` copies from a Silo `/media/<id>` link, so images from CMS fields
  stop loading at full size. Each label is the width asked for, since a URL
  does not say how wide the original is. Bucket hosts, other URLs, URLs that
  already carry `w` and videos are untouched; saved sizes and Lossless work as
  before. `sizes` stays `auto, 100vw` for lazy images and `100vw` for eager ones: an
  eager image loads before layout, and resizing `sizes` afterwards would fetch it twice.
  Projects get version 4
  the next time someone opens the plugin in them (`ensureSiloMediaComponent`
  replaces a file whose version is lower).

- **Archives are read and written with tar 8 (2026-12-30).** An error thrown in
  an extraction's filter now stops it, so `ArchiveExtractor` calls `tar.x`
  instead of driving an `Unpack` by hand. The two `[transfer]` ceilings, the
  `413 archive_too_large` and its message do not change. tar 8 has its own
  types, so `@types/tar` is gone. `bun audit` listed 22 reports against tar
  7.5.24 and now lists none.

- **AVIF uploads are resized, with sharp (D121, 2026-12-28).** `/media/{id}?w=`
  answers a WebP copy of an AVIF, at quality 80, and its record carries
  `width`, `height` and `srcset`. sharp is an optional dependency of the
  server and the engine for AVIF alone: `Bun.Image` keeps JPEG, PNG and WebP,
  whose copies and `ETag`s do not change. The Docker image has sharp, its build
  now fails if sharp cannot resize an AVIF, and `compose.yml` uploads an AVIF to
  the running image and checks its 512-pixel copy. The single-file binaries
  never load sharp, not even one in the folder they are run in, and serve an
  AVIF as uploaded. An AVIF past 4096 × 3072 pixels, a HEIC and an AVIF
  sequence are served whole. `silo serve` logs the types it resizes. Run
  `silo media measure` once for AVIFs already in a library.

- **1.9.1 has a release note; older notes removed (2026-12-15).**
  `resources/release-notes/1.9.1.md` covers the mobile admin, the lighter
  first load, the filter and line-break fixes, and the plugin folder move and
  Framer plugin from #67, with nothing to do on upgrade. Its Version section
  describes 1.9.1, which `bun run set-version 1.9.1` has yet to write. The notes
  for 1.6.0–1.7.0 were removed from `release-notes/`; they remain at their
  release tags and on their GitHub releases, and the entries below still name
  them as they were.

- **Line breaks survive single-line fields (2026-12-15).** A plain string
  field stripped line breaks when it lost focus, so tapping into one whose
  value had paragraphs (from the API or an import) and back out rewrote it as
  one line and marked the entry unsaved. Such a value now gets the multi-line
  field, on desktop and mobile alike.

- **Mobile admin (2026-12-15).** Mobile devices and narrow windows get a
  stepped server picker, navigation drawers, compact search, expandable entries,
  touch filters and sorting, sticky save controls and a full-screen media picker.
  Scrolling a drawer or sheet no longer drags the page behind it.
  Settings, keys, webhooks, logs and trash keep the same scope and claims.
  String fields and code editors render at 16px there, so iOS does not zoom on
  focus, and single-line fields wrap instead of scrolling sideways. Settings
  and the two editors load on first use; an editor loading shows its own
  spinner rather than blanking the workspace.
  Entry lists now wrap a filter with the client’s `Filter.raw` before sending it.
  Previously a filter without search text failed in the client.

- **D120 review fixes (2026-12-10).** From the PR 66 review.
  `FsMediaImageCache` holds its 1 GiB ceiling on every write (a running total,
  counted from disk at the first write and reset by each sweep; a full cache
  declines the write and the answer is still sent; an `.original` marker
  counts 4 KiB), because the route is public and the hourly sweep alone let a
  crawler fill the data disk. `MediaImageDelivery` treats a cache read that
  throws as a miss, so an asset whose hash `reconcile` adopted from a blob key
  (which can hold `-`) no longer answers `500` on every `?w=`, and shares one
  `Blob` among requests that joined the same resize. `MediaImageGate` runs at
  most 2 resizes (`MaxRunning`), not `max(2, cores/2)`: one resize can hold
  ~270 MB. `MediaSrcset` adds `&v=<hash8>` to every candidate so a replace is
  new URLs, and leaves out a narrower candidate taller than WebP's 16383 px
  (`MediaImageDefaults.MaxWebpSide`, rounded as the encoder rounds), whose
  URL would answer the wider upload. Two Codex reviews of these fixes shaped
  the cache's count: writes, the first count and sweeps run one at a time in
  one queue so the total is exact; files are charged in whole 4 KiB blocks; a
  rename over a copy stops counting the old one; a temp or stale file that
  would not go still counts; a count fails on anything but ENOENT rather than
  coming up short; and the sweep makes room for the largest write declined
  since the last one. Writes that arrive during a sweep are skipped rather
  than queued behind it; a failed temp cleanup or a sweep that fails part way
  makes the next write recount; stray files in the root are ignored. A blind
  review then found that a full cache declined every write until the hourly
  sweep, so a crawler could fill it once and make every later request resize
  again. Now a write that does not fit removes the least recently used files
  down to 90% (a hit refreshes a file's modified time), a copy over half the
  ceiling is not kept, each asset directory counts one block, a failed count
  skips writes until a sweep instead of recounting on each, and
  `MediaImageVariant.key` names a copy by the hash's sha256 when the hash is
  not file-name safe, so reconciled assets are cached too. `v` is
  left out for a hash whose prefix would need
  encoding, and a cache lookup or write that throws synchronously is ignored.

- **1.9.0 has a release note (2026-12-10).**
  `resources/release-notes/1.9.0.md` covers resized images on
  `/media/{id}?w=` and the media API's `width`, `height` and `srcset` (D120),
  and `silo media measure`, with upgrade notes: run `measure` once, leave
  about 1 GiB beside the data directory, keep it on a persistent volume in
  Docker, and Bun 1.4.5 or later from source. `bun run set-version 1.9.0`
  moved the root, `apps/admin`, `apps/server`, `packages/create-silo-plugin`,
  `packages/shared` and `openapi.json`'s `info.version` to 1.9.0 on the
  feature branch rather than in a separate release commit.

- **Resized images for `srcset` (D120, 2026-12-09).** `/media/{id}?w=`
  answers a WebP copy 512, 1024, 2048 or 4096 px wide, never enlarged, at
  quality 90 or `lossless=true`; `h`, `format`, `quality` and any other
  width are a `400`. `MediaImageRequest` parses, `MediaImageEncoder` is the
  one class calling `Bun.Image` (no dependency added), `MediaImageDelivery`
  asks the catalog, then `FsMediaImageCache` (`<data>/cache/images/<id>/<hash>.w<width>.<q90|lossless>.v1.webp`,
  outside `BlobStorage`, swept hourly by `MediaImageCacheSweepTimer` under
  1 GiB), then resizes inside `MediaImageGate` (`max(2, cores/2)` at once,
  64 waiting, else `MediaImageBusyError` → `503`, duplicate requests share
  one resize). A type that is not resized, an upload past 64 MiB or 50 MP, a
  decode failure, or a full-width copy no smaller than the upload is answered
  with the upload under the copy's `ETag`. `GET /media/:idOrKey` moved to
  `http/routes/media-stream-routes.ts` unchanged for requests without `w`.
  `MediaSrcset` gives each media API record a `srcset` whose every label is
  the width its URL answers, on `MediaLinks.routeFor` (`base_url` or
  relative, never the bucket). The stated Bun minimum is 1.4.5.

- **Picture sizes in the media catalog (D120, 2026-12-09).**
  `_media` records an upload's upright `width` and `height` for JPEG, PNG and
  WebP (`MediaImageMeasure`, `Bun.Image`'s `metadata()`, EXIF orientation
  applied), measured outside the write lock on upload and re-measured on
  replace, where the old pair is dropped rather than spread forward. Both or
  neither: `MediaCatalog.toAsset` keeps a pair only when both are positive
  integers. The media API and `openapi.json`'s `MediaAsset` return them.
  `silo media measure` (`MediaMeasurer`) fills in assets stored earlier,
  measuring each unlocked and writing only if the record still names the bytes
  measured. They are what D120's `srcset` labels are written from.

- **1.8.0 has a release note (2026-12-04).**
  `resources/release-notes/1.8.0.md` covers durable outbound webhooks (D116),
  media write claims per folder (D117), the server log in the admin (D118) and
  MCP `upload_media` (D119), with upgrade notes: a `manage` key minted before
  1.8.0 lacks `webhooks:read`, `SILO_WEBHOOKS_ENABLED` is strict, private
  endpoints need `allow_private_urls`, and a 1.7.x server refuses a folder
  claim. The `[webhooks]` block in `resources/guide/configuration.md` showed
  defaults and ranges the server never applied (`retry_base_seconds` 15,
  `max_concurrency` 8 up to 64, `delivery_retention_days` 30, `timeout_ms`
  from 500); it now shows `WebhooksDefaults` and the loader's bounds (10, 5
  up to 50, 14 up to 365, from 1000).

- **MCP media upload (D119, 2026-12-04).** `upload_media` joins `MediaTools`:
  `filename`, an optional `folder`, and exactly one of `content_base64` (a
  `data:` URL prefix and line breaks accepted, decoded with
  `Uint8Array.fromBase64`) or `text` (stored as UTF-8). `ToolUpload` builds the
  `multipart/form-data` body and `McpToolRunner` sends it when a request carries
  `McpToolRequest.form`, leaving the content type and boundary to the runtime.
  The call lands on `POST /api/media` with the caller's key, so
  `media:create` or a D117 folder claim, the extension allow-list and the
  extension-derived type apply unchanged. Neither or both contents, or base64
  that does not decode, is `-32602`, checked in code because a top-level
  `oneOf` is refused by some model APIs. The JSON-RPC message carries the file,
  so `[http] max_json_body_size_mb` bounds it (about 3 MB of file at the 4 MB
  default). The server's MCP instructions, `llms.txt`, both MCP guides, the
  `/api/mcp` description in `openapi.json`, §8.6 of the design and the
  architecture and repo map say so; the catalog is twenty tools.

- **The server log in the admin (D118, 2026-12-03).** `LogBuffer`
  (`apps/server/src/logging/`) keeps the last 2000 lines that passed `[log]
  level` as structured `LogRecord`s — `seq`, `ts`, `level`, `msg` cut at 1024
  characters, a detached `fields` cut at 4096 characters of JSON — filled by
  `Logger.emit` after the sinks, with the timestamp the console or file line
  carries; `Logger.raw` (the bootstrap banner and its root key) never reaches
  it. `Logger` gains `buffer`, `level` and `Logger.buffered(level)` for tests
  and embedders. `GET /api/logs` (`LogsRoutes`, claim `logs:read`) answers a
  JSON page after `after` (`boot`, `level`, `limit`), or with `Accept:
  application/x-ndjson` a pull-based follow (`LogStream`): `hello`, the
  backlog, each new line, `heartbeat` after 15 s, `gap` when a reader fell a
  whole buffer behind; eight at once, then `429 too_many_streams`. A follow
  calls `server.timeout(request, 0)`, because on Bun 1.4.5 a streaming
  response is cut at `idle_timeout` even while it writes every second —
  measured, and true of the transfer progress stream as well, which this
  change does not touch. `logs:read` joins the fixed claims (`@silo/shared`),
  carried by no preset but root; `llms.txt`, `openapi.json` (`getLogs`,
  `LogRecord`, `LogPage`, `LogStreamLine`), both HTTP API docs, the claims
  guide and the public claims pages say so, and the TypeScript, Java and Dart
  route inventories list the route as an operator surface. In the admin,
  Settings → Logs (`views/logs/`): `LogsApi.follow`, `NdjsonLines` (now also
  under `ProgressReader`), `LogFollower` (reconnects from its cursor with
  backoff, drops a connection silent for three heartbeats, stops on 401/403),
  `useLogStream` (one commit per animation frame, 5000 lines kept, closed
  while paused or the tab is hidden — `usePageVisible`), `LogViewer`/`LogRow`
  over `LogWindow` (fixed 24 px rows, only those in view render, the tail
  followed only at the bottom, the top row held in place otherwise), a level
  filter sent to the server, a deferred search over the lines held, a JSON
  detail per row, and an NDJSON download (`LogDownload`). `apps/admin/.gitignore`
  ignored any folder named `logs` (the Vite template's rule), which hid
  `src/views/logs/` from git; it is anchored to `/logs` now.

- **Media write claims per folder (D117, 2026-12-03).** `media:<folder>:create`,
  `:delete` and `:replace` confine a media write to a folder and everything
  beneath it, matched on whole segments. The plain `media:create`,
  `media:delete` and `media:replace` keep meaning the whole library and are the
  root's only spelling, so every stored key, export and plugin manifest means
  what it did; only an older server refuses a key carrying the new string. In
  `@silo/shared`: `ParsedClaim` kind `media`, `ClaimGrammar.media`,
  `Claims.canWriteMedia` / `hasAnyMediaPermission`, `MediaFolderPath.isWithin`
  (moved from the server's `MediaPaths`), `MediaFolderName.Segment` and the pure
  `MediaFolderClaimReach`. On the server, `MediaAuthority` checks each media
  write where it lands — upload and folder create at the folder, delete and
  replace at the asset's folder (a batch refuses whole), a file or folder move
  `media:create` at both ends, a folder delete at its path, a trash restore
  where it goes back — and `MediaService.folderOf` reads an asset's folder
  without counting usages. The asset's folder is checked again under the write
  lock (`MediaFolderGuard`, threaded through update, replace and both delete
  paths), and a recursive folder delete leaves an asset moved out after it was
  listed (`MediaFolderGuards.within`). A folder rename rewrites no claim;
  `MediaFolderGrantAudit` records `media.folder.rename` with the affected claims,
  keys (every `_keys` page) and `silo.toml` plugins when there are any, and
  `silo serve` audits a move it finished on start. In the admin, `MediaAccess` gates every media
  library control on its own folder (a move checks where each item lands, New
  folder appears where a granted child can be made), `MediaWidget` uploads only where the key
  can, the key form's Advanced tab has a Media folders block (`MediaFolderGrants`,
  `KeyMediaFolder`, `useMediaFolderList`) whose rows take a typed path or one
  picked from the library tree (`FolderPickerDialog`, the move dialog's tree), the claim summary and reference
  speak folder claims, and the Custom tab splits claims on lines and commas only
  so a folder name may hold a space. CASL, Cedar and Zanzibar-style services
  were evaluated and refused (see D117).

- **Durable outbound Webhook Framework (D116, 2026-11-30).** Added a full
  durable webhook subsystem across `@silo/shared`, `apps/server`, and `apps/admin`:
  event catalog spanning all 9 CMS domains (`entry`, `collection`, `project`,
  `environment`, `variable`, `media`, `settings`, `trash`, `transfer`), scope
  filters with D51 rename cascade, debounced & cron `scheduled_digest`
  batching (`CronExpression` 5-field POSIX + IANA timezones), atomic outbox
  writes inside `EntryService` and `TransferApplier` on `AtomicStorage`,
  SSRF-safe `WebhookHttpTransport` with redirect refusal and redacted response
  snippets, HMAC-SHA256 `Silo-Webhook-Signature`, `webhooks:read` /
  `webhooks:manage` claims with D37/D22 `WebhookVisibility` and
  `WebhookAuthority`, `[webhooks]` config + `SILO_WEBHOOKS_*`, 14
  `/api/webhooks/*` HTTP routes, OpenAPI schema updates, and Server Settings ->
  Webhooks UI with delivery inspector, replay/cancel, secret reveal/rotation,
  and live cron schedule preview.

- **1.7.0 has a release note and runs on Bun 1.4.5 (2026-11-27).**
  `resources/release-notes/1.7.0.md` covers entry `PATCH`, open discovery
  endpoints, admin entry/schema editing, collection search and saved layout,
  full-library media picking and drop/paste upload, per-server appearance,
  and the move to Bun 1.4.5. `BUN_VERSION` moves from 1.4.4 to 1.4.5 in
  `test.yml`, `release.yml`, `release-docker-snapshot.yml`,
  `release-silo-client.yml` and `Dockerfile` (plus the pin comment in
  `create-silo-plugin-worker.test.ts`).

- **Strict client-side schema validation in `EntryJsonEditor` (`apps/admin`,
  2026-11-27).** Added `EntryJsonSchema` (`entry-json-schema.ts`,
  `entry-json-schema.test.ts`), `EntryJsonValidator` (`entry-json-validator.ts`,
  `entry-json-validator.test.ts`), `FormCompatibility` (`form-compatibility.ts`,
  `form-compatibility.test.ts`), and `JsonLocation` (`json-location.ts`,
  `json-location.test.ts`) using `ajv`/`ajv-formats` (`Ajv2020` for 2020-12,
  `Ajv` for Draft-07, `ownProperties: true`). Structured object use-sites are
  strictly closed (`unevaluatedProperties: false` in 2020-12,
  `additionalProperties: false` on non-composed Draft-07 objects) while `any`
  (`{}`) and free-form `{ type: "object" }` fields remain open. `useEntryForm`
  owns `jsonText` and `jsonValidation` as a single source of truth so invalid
  JSON or undeclared keys block Save (and unknown keys / widget-incompatible
  values like object items in `TagsWidget` block `JSON -> Form` for writable
  users) without falsely marking clean `{}` drafts dirty, while
  `JsonDiagnosticsExtension` and `EntryJsonEditor` display multi-diagnostic
  underlines, span-aware tooltips, and a clickable error list.

- **Dual-mode Visual Tree and rich CodeMirror JSON editor (`apps/admin`,
  2026-11-27).** Replaced the minimal JSON/any editor with a shared suite in
  `apps/admin/src/components/json/`: `JsonSyntax` (`json-syntax.ts`,
  `json-syntax.test.ts`), `JsonValue` (`json-value.ts`, `json-value.test.ts`),
  `JsonDiagnosticsExtension` (line highlight, wavy mark, error gutter dot,
  hover tooltip, and `jumpTo` via `@uiw/react-codemirror`'s single state copy),
  `JsonCodeEditor` (bracket matching, code folding, `⌘F`/`Ctrl+F` search,
  line-wrap toggle, and inline diagnostics), `JsonToolbar` (non-submitting
  Format, Compact, Sort keys, Wrap, Copy, and Expand actions),
  `JsonExpandModal` (backed by `Modal` `size="xl"`), and the Visual Tree
  builder (`JsonVisualEditor`, `JsonTreeNode`, `JsonPrimitiveInput`,
  `JsonTypeBadge` supporting quick-start type creation, inline key renaming,
  type coercion, collapse/expand, array reordering, duplication, and scalar
  controls). `JsonField` defaults values of `<= 200` nodes to Visual mode and
  larger payloads to Code mode while preserving `onJsonValidityChange` and
  external `formData` sync; `EntryJsonEditor` adds reserved-key location
  diagnostics, line/byte metrics, Compact/Sort keys/Wrap/Copy, and Expand
  modal; and `SchemaEditor` delegates its Code tab to `SchemaCodePane` with
  toolbar actions, Expand modal, and footer `Jump to error`.

- **Revision-checked entry PATCH via RFC 7396 Merge Patch (2026-11-26, D115).**
  `EntryService.patch` and `EntriesRoutes` (`PATCH /api/projects/:project/environments/:env/collections/:name/:id`
  and `/envs/` alias) add partial entry updates so callers can change fields
  without a full-document `PUT` or accidental `{{NAME}}` template resolution.
  Patches must be plain JSON objects free of `ReservedFieldNames`; the service
  reads the stored raw entry, verifies `expectedRev` early, applies
  `MergePatch.applyToObject` onto `current.data` (preserving untouched
  `{{NAME}}` templates and valid `silo://media/<id>` references, deleting keys
  set to `null`, replacing arrays whole), and runs the standard `commitUpdate`
  pipeline (`beforeValidate`, `prepare` capturing a schema snapshot tied to
  `SchemaRegistry.currentGeneration()` and retrying superseded generations
  without calling `invalidate()`, `beforeWrite`, then inside `withWriteLock`:
  authoritative `assertRev`,
  `current.rev === previewEntry.rev && current.seq === previewEntry.seq`
  protection against same-revision overwrites without exposing internal `seq`
  in the `ConflictError` message, `store.findCollection` re-check +
  re-validation if the schema or registry generation changed while hooks ran —
  invalidating only on direct store schema drift so concurrent writers do not
  escalate generations, and protecting `create()` against `A -> B -> A` schema
  oscillation while `SchemaValidator.invalidate()` and
  `RemoteSchemaLoader.invalidate()` swap `cache = new Map()` to isolate obsolete
  in-flight compilations —
  `MediaReferenceGuard.assertReferencable` which still rejects untouched
  dangling media refs, `store.put`, `derivedIndex`, and `afterWrite`).
  Because the response returns untouched fields, the route requires an API key
  and both `Claims.CollectionEntriesRead` and `Claims.CollectionEntriesUpdate`,
  expects `If-Match` or `?rev=`, accepts only `application/merge-patch+json` or
  `application/json` (rejecting missing or `text/plain` `Content-Type` with
  `400 ValidationError`), and honours `?variables=raw`. Mirrored as
  `CollectionHandle.patch` (with `EntryPatch<Fields>` in `packages/silo-client`,
  case-insensitive header merging in `Transport.buildHeaders`, cache eviction,
  and `RouteInventory` parity across TypeScript, Dart and Java) alongside
  `resources/openapi.json` (`patchEntry`), `llms-txt.ts`,
  `resources/guide/http-api.md`, `resources/design/http-api.md`,
  `packages/silo-client/README.md`, and `entry-patch.test.ts` (core and HTTP
  across `sqlite`, `fs`, and `PgTestDatabase` Postgres parity).
- **Guarded entry/schema editing, stale revision detection, and Save shortcut
  (2026-11-26).** `BrowserRouter.block` intercepts `navigate` (unless
  `{ force: true }`) and `popstate` (reverting and resuming browser history
  positions), paired with `useDirtyGuard` (`beforeunload`, `DiscardChangesModal`),
  `useEscapeToDiscard` (yielding when `[role="dialog"], [aria-modal="true"]`
  is open on `Modal`), and LIFO `ModalStack` (`modal-stack.ts`) so Escape closes
  only the topmost stacked dialog and unsaved edits in `EntryForm` and
  `SchemaEditorView` are never discarded silently. `SaveShortcut` and
  `useSaveShortcut` wire `⌘S`/`Ctrl+S` (updating `ShortcutsDialog`), with
  synchronous `savingRef`, frozen controls during `saving`, unconditional
  `onMutated` cache/count invalidation (`afterEntriesChange` also bumping
  `entriesRefresh` and calling `store.recordMutation` so `useScopeMutationVersion`
  refreshes newly mounted shells after same-key Settings detours) vs guarded
  `onSaved`/`onDeleted` navigation (`mountedRef`, action token, and `Workspace`
  `store.sessionEpoch()` / visit checks — with `App` keying `Workspace` on
  `server.apiKey` and registering `api.setUnauthorizedHandler` in
  `useLayoutEffect` before child passive effects run, `HttpTransport` binding
  `unauthorizedHandler` to `authEpoch` + `sessionKey` (and exposing
  `currentAuthEpoch()` for `PluginsApi.installArchive`'s `fetchRaw` upload) so
  late 401s from a previous key never disconnect the active session, and
  `Store.clearEpoch` / `sessionEpoch()` + `settle` clearing orphaned
  `loading: true` reads and gating `Entries.tsx`, `useEntriesData`, and
  `TrashUndo.offer` across API key switches, returning silently if a session
  changed while `restore()` was already in flight),
  `SchemaSaveGuard` (`schema-save-guard.ts`) locking `saving` across both
  `persist()` and `RenameForm` `Confirm` (`runCommit` via `useRenameFlow`/
  `RenameForm`) through post-save refresh/navigation while validating
  `isCurrent(runToken)`, making `save()` and `removeCollection()` mutually
  exclusive, gating `RenameForm` via `RenameEligibility` (`rename-eligibility.ts`,
  re-checking `!dirty && !saving && !deleting` pre-lock `allowed` after dry-run
  preview fetch, auto-clearing idle open previews if dirty, and separating
  commit-time `canCommit` (`canRename && !dirtyRef.current`) inside `runCommit`
  before rename), and
  `SchemaRedirectGuard` (`schema-redirect-guard.ts`, wired into `useRouteGuard`
  and `Workspace` via `onMutationStart`/`onMutationEnd` with monotonic
  `PendingSchemaScope.mutationId` ownership and `SchemaRedirectGuard.release`)
  suppressing missing-collection redirects when `refreshCollections()` settles
  ahead of `store.refresh(schema)` during save/rename/delete without letting
  stale completions clear a newer visit's guard even across Browser Back. `EntryBaseline` binds `(data, rev)` atomically: clean
  SWR refreshes adopt newer entries (skipping adoption while `mediaUploading`
  so active uploads survive without resetting the form session), while dirty
  drafts (including invalid `JsonField` or `EntryJsonEditor` syntax) lock
  `baseline.rev`, warn when `entry.rev > baseline.rev` with
  `ReloadRevisionModal`, preserve drafts on `409 Conflict` with a background
  `store.refresh`, and drive the extracted `EntrySystemRail` via `useEntryForm`
  (`use-entry-form.ts`). `SchemaDirty` tracks `SchemaEditorView` dirtiness
  across new collection `name`, `fields`, `text`, `auth`, and invalid JSON
  syntax (`CollectionRail` shows the unsaved indicator).
- **Inline collection search, persisted entries layout, page clamping, and
  navigation-scoped list return (2026-11-26).** `EntriesToolbar` adds a
  debounced (200ms) inline search input and Clear button (`Enter` commits
  immediately, `Esc` clears or blurs) wired to `query.q` (`replace: true`,
  `page: 1`), surfacing the existing collection `/search` and snippet view
  directly in the toolbar. `EntriesPreferences` (`localStorage`, keyed by
  `(serverId, scope, collection)`, with `try/catch`-guarded global storage
  access, resilient in-memory fallback, and live React state in `EntriesView`)
  persists chosen extra columns (`Columns.parseStored`) and `pageSize`
  (`10/25/50/100` in `Pagination`), while letting explicit URL `?cols=` override
  stored defaults so shared links keep their layout. `EntriesPreferences.clampPage`
  rewrites `page` back onto the last valid page if deletions leave
  `offset >= total`, and `ListReturnMemory` (storing `{ returnTo, focusEntryId }`
  under a per-navigation `returnToken` in `BrowserRouter` `history.state`, with
  `try/catch`-guarded `sessionStorage` + in-memory fallback) restores both the
  exact originating list URL (`?q=`, `?filter=`, `?sort=`, `?page=`, `?cols=`)
  and the keyboard row cursor (`focusEntryId` via `useEntriesKeyboard`) across
  Save, Discard, Delete, Breadcrumbs, and Back/Forward without leaking onto
  `⌘K` jumps.
- **Lossless EntryMapper, CodeMirror JsonField, and Form/JSON entry editor
  (2026-11-26).** `EntryMapper.fromApiEntry` used to unwrap `item.data` and
  strip `collection` heuristically, corrupting entries whose schema had a user
  field named `data` or `collection`; it now strictly decodes flat
  `EntryUtils.toApiResponse` payloads (`id`, `rev`, `seq`, `created_at`,
  `updated_at`, `...data`) while `EntryMapper.fromEnvelope` handles explicit
  envelopes. `JsonField` moves from a plain `<textarea>` to CodeMirror
  (`@uiw/react-codemirror`, `@codemirror/lang-json`, `useThemeMode`), adding a
  `Format` button, inline parse errors, non-clobbering external `formData` sync
  when valid, and path-keyed (`fieldPathId.path`) `onJsonValidityChange`
  reporting so `seo_meta` vs `seo.meta` never collide (blocking both Form submit
  and `Form -> JSON` mode switches via `EntryBaseline.planModeSwitch` and
  focusing the offending `JsonField`). `EntryJsonDocument` (requiring plain
  objects free of `ReservedFieldNames` and using `Object.fromEntries` so own
  `__proto__` keys survive formatting) and `EntryJsonEditor` power a
  `Form | JSON` `Segmented` toggle in `useEntryForm`/`EntryForm`, blocking
  `Form -> JSON` switches when any `MediaWidget` upload is pending (and
  disabling the toggle during save/upload), blocking invalid `JSON -> Form`
  switches or submits with inline error + focus, skipping
  `MediaValue.omitUnresolved` in JSON mode so explicit non-media `null`s
  survive, and setting RJSF `emptyObjectFields: 'skipDefaults'` and
  `constAsDefaults: 'never'` (`EntryBaseline.defaultFormStateBehavior`) when
  editing an existing entry or after editing JSON so `JSON -> Form` never
  injects schema defaults into `{}`.
- **Full-library MediaPickerDialog and drop/paste upload in MediaWidget
  (2026-11-26).** `MediaPickerQuery` and `RequestSequence` replace the flat
  100-item fetch in `useMediaPicker`/`MediaPickerDialog` with `Pagination`
  (`24`/`48`/`96`), folder filtering (`api.media.listFolders`, `recursive: true`
  when browsing all folders and `false` within a folder), MIME prefix filtering
  (`All`, `Images`, `Video`, `Audio`, `PDF`, `Text`), automatic page-1 reset on
  filter changes, immediate `listSequenceRef` invalidation on query intent
  changes (preventing earlier in-flight responses during the 250ms search
  debounce from calling `clampPage`), a dedicated `uploadSequenceRef` guard
  (invalidated on `choose`, `closePicker`, `openPicker`, and `cancelUpload`,
  with asset cards disabled while uploading), and folder-targeted uploads.
  `MediaDrop`, `MediaUploadPending` (`media-upload-pending.ts`), and
  `MediaWidget` add single-file drag-and-drop onto both the empty `.dropzone`
  and `.selectedCard` plus root `onPaste` (acting only when
  `clipboardData.files.length > 0` so text paste in `manualInput` is untouched),
  gate all upload affordances on `Claims.MediaCreate` via `formContext.claims`,
  keep existing values intact behind a dismissible `uploadError` banner on
  failure, and report per-instance (`useId()`) pending upload state via
  `onMediaUploadPendingChange` (scoped to `(url, apiKey)` and cleared on
  unmount) so `EntryForm` waits before saving or switching to JSON mode.

- **Open discovery endpoints at the server root (2026-11-25, D114).**
  `DiscoveryRoutes` registers three unauthenticated `GET`/`HEAD` routes before
  the Admin SPA fallback: `GET /openapi.json` serves the checked-in
  `resources/openapi.json` via `OpenApiDocument` (bundled by static import for
  source runs, tests from any directory, and `bun build --compile` binaries,
  and copied in `Dockerfile`), `GET /mcp` returns `McpCatalogView`
  (`{ server, endpoint, transport, auth, instructions, tools }`) from the shared
  `McpToolCatalog`, and `GET /llms.txt` renders `LlmsTxt` explaining how to use
  `/openapi.json`, `/mcp`, `POST /api/mcp`, API keys/claims, queries,
  concurrency, variables, media, and trash. All three enable cross-origin `GET`/
  `HEAD`, set `nosniff` and `Cache-Control: no-cache`, and return `405`
  (`Allow: GET, HEAD`) to mutating methods (with `POST /mcp` directing callers
  to `POST /api/mcp`). `MediaTools` (`list_media`,
  `get_media`) also dropped the stale `Needs media:read.` note (retired in D58),
  and `resources/openapi.json`, `resources/guide/`, `resources/design/`, and
  `docs/` are updated in step.

- **1.6.3 has a release note (2026-11-16).**
  `resources/release-notes/1.6.3.md` covers the logo, the move to Bun 1.4.4
  and the Postgres host-name message that move needed. The versions were set
  to 1.6.3 in `726bd04`. `openapi.json`'s `info.version`, left at 1.6.0
  through 1.6.1 and 1.6.2, is 1.6.3 too, and `bun run set-version` now
  writes it with the five manifests: a pattern of its own finds `version`
  inside `info`, and each rewrite checks that the text it found holds the
  version the parse reads. `version.test.ts` checks `info.version` against
  the root manifest, so a stale copy fails the suite.

- **CI and releases run Bun 1.4.4 (2026-11-16).** `BUN_VERSION` moves from
  1.4.2 to 1.4.4 in `test.yml`, `release.yml`, `release-docker-snapshot.yml`,
  `release-silo-client.yml` and the `Dockerfile`, so the suite runs on the
  runtime developers already had and the release binary and image ship it.
  The `test` workflow had also failed on Linux at
  `instance-move.test.ts` "a move loads only through the CLI": the refusal
  names the first move-only collection the archive lists, ext4 listed
  `_transfers` first, and the test's pattern allowed only `_audit` and
  `_plugins`, from before D111 made the transfer ledger move-only. It now
  allows all three. NTFS lists names in order, which is why it passed on
  Windows.

- **A Postgres certificate for another host is named as such again on Bun
  1.4.4 (2026-11-16).** Bun 1.4.2 raised a host name mismatch as an empty
  `Error`, which `PgErrorMap` read as "does not name the host". Bun 1.4.4
  raises it with code `ERR_TLS_CERT_ALTNAME_INVALID` and OpenSSL's text, so
  that text reached the operator instead and `postgres-tls.test.ts` failed.
  `PgErrorMap.certificate` now reads the code as the same case, and keeps the
  empty-error path for older Bun. `pg-error-map.test.ts` covers both shapes;
  `resources/design/storage.md` §6.6 says which Bun raises which.

- **The admin shows silo's logo (2026-11-16).** `SiloMark` drew a generic
  three-ellipse barrel; it now draws the logo, two rims joined by an S,
  from the designer's SVG with its two paths unchanged. It takes `color`
  (default `currentColor`) instead of `stroke`, and is `aria-hidden`. The
  sidebar header shows it bare at 24px in `--sidebar-text`, and the Server
  Browser at 30px in `--text`; the accent tile and the accent-bordered box
  it sat in are gone, so it follows the light and dark themes. `public/favicon.svg` was still Vite's template
  icon; it is now the logo, dark or white with the browser's colour scheme.
  `favicon.ico` and `apple-touch-icon.png` are new, linked from `index.html`,
  and embedded in the binary with the rest of `dist/`. Vite's unused
  template sprite `public/icons.svg` is deleted. The docs site showed Bun's
  logo and favicon, from `media.brand.dev` URLs in `docs.json`; it now uses
  the designer's two files as `docs/logo/light.svg` and `dark.svg`, and the
  mark on a tile as `docs/favicon.svg`, replacing the Mintlify starter kit's
  placeholders.

- **A populated collection's schema can change to one its entries satisfy
  (2026-10-19, D70 rewritten in place).** A save used to be refused whenever
  the collection held an entry and the validating shape changed. Now
  `CollectionService.putSchema` calls `SchemaChangeGuard.assertEntriesFit`,
  which validates each stored entry against the incoming bundled schema under
  the write lock, 500 a page, and stops at the first that fails with a `409`
  naming only the collection. It compiles a fresh `SchemaValidator` each time,
  because the validator caches by collection name and a shared one would
  judge a retry with the refused schema. Imports and transfer plans still
  call `SchemaChangeGuard.assert` and refuse any change of shape over entries.
  The admin's schema editor is no longer read-only on a populated collection:
  `frozen`, its banner and the `locked` prop through `FieldList`, `FieldRow`,
  `FieldEditor`, `FieldConstraints`, `ConstraintBounds` and `ConstraintNumber`
  are gone, so `x-silo-search` is editable from the admin again.
  `schema-freeze.test.ts` covers an accepted change, a refusal, the early
  exit and the full scan (by counting `list` calls), a retry after a refusal,
  and deleting the entry that failed. `openapi.json` now lists the `409` on
  `PUT …/schema`, which it never did, and the MCP `update_schema` tool's
  description, which agents read, states the new rule.
- **A saved schema shows in the admin without a reload (2026-10-19).** After
  a save, the editor, the entries table's columns and the entry form kept the
  old schema until a full reload. `Workspace` reads the open collection's
  schema with `useCollectionSchema`, whose key a save does not change, and the
  save handler refreshed only the collection list. It now calls
  `store.refresh` on that key, which loads at once, rather than `invalidate`,
  which a reader already mounted never acts on; it also invalidates the
  scope's `schemas` key that search reads. The bug predates the change above,
  which made it common by letting a live collection's schema be edited.
  `resources/design/admin-ui.md` §9.1 records when `refresh` is needed.

- **The admin can be deployed to Vercel on its own (2026-10-19).** A reload or
  a shared link to any page but `/` was a 404 there: the router uses the
  History API, and a static host looks for a file at the path before the app
  has loaded. `apps/admin/public/vercel.json` rewrites every path to
  `/index.html`, as silo's server already does; Vercel still serves files that
  exist first. It is in `public/` so the build copies it to the root of `dist/`,
  which is what gets deployed and where Vercel reads it; the binary carries it
  too, so silo serves it at `/vercel.json`. No change inside the app could fix
  it, because the 404 comes before the app runs; the alternatives were hash
  URLs, which change every link, or a `404.html` copy of the shell, which
  answers every deep link with status 404. `apps/admin/README.md` has a
  "Hosting it on its own" section, `repo-map.md` names the file, and
  `CONTEXT.md` says it in one line.

- **A SQLite list is one statement, and the admin loads folder counts six at
  a time (2026-10-19).** On prod (1.4.0, SQLite), opening a media folder with
  52 subfolders sent 52 count requests at once. Every request lists `_keys` to
  check its key, and on SQLite a list was two statements on the read thread
  (D81), so 32 requests filled its 64-slot queue and 18 were refused. 1.4.0's
  auth middleware answered that refusal as `401 invalid API key`. Since 1.5.0
  it is `503 busy` (D102), which still left those folders without counts.
  Postgres, with one statement per list behind a gate of `pool_size - 2`
  running and 64 waiting, would have taken the same burst.
  - `SqliteEntryStore.list` puts the count in a subquery beside the page, as
    `PgEntryStore.list` does, and counts again on its own only for an empty
    page past the offset. The read thread now holds 64 lists at once. New
    cases in `sqlite-read-worker.test.ts`: a full queue of lists is answered
    (the old code answered 32 of 64), and a page past the end keeps its total
    on the worker, a path the conformance suite cannot reach under `bun test`.
  - `use-folder-counts.ts` loads through `MediaFolderCounts` (new, tested):
    at most six requests out, and none started once the folder changes. It
    asks for `limit: 1`. The server reads `limit: 0` as its default page of
    50, so each "count-only" request had been reading and returning up to 50
    assets with their usage counts.
  - `storage.md` (D81), `http-api.md` and `MediaLinkResolver`'s comment no
    longer say a list is two statements; `repo-map.md` describes the counts.
  - Filed as [#59](https://github.com/org-quicko/silo/issues/59). Its release
    note is `resources/release-notes/1.6.1.md`, a file of its own because
    `release.yml` reads `<version>.md` for the tag it cuts. The versions still
    read 1.6.0.
- **The 1.6.0 release note is features and fixes (2026-10-15).** A release
  note describes what is new and what was fixed; upgrade checks and rollback
  steps belong in one only for a breaking or major change. The note drops
  "Before you upgrade", the trash's operator notes and the 1.5.0 rollback
  limits, and keeps the trash's settings, `?permanent=true` and the Java
  client's `void` to `Optional<String>` break, the one breaking change. The
  operator notes stay in `docs/guides/trash.mdx`; the rollback limits are
  recorded in "1.6.0 upgrade and rollback notes" below.
- **Every version is 1.6.0 (2026-10-15, D28).** `bun run set-version 1.6.0`
  moved silo's five manifests from 1.5.0. The rest were moved by hand, since
  `set-version` leaves them out on purpose: the TypeScript client from 1.1.2,
  the Java client's `pom.xml` from 1.1.0, the Dart client's `pubspec.yaml`
  from 1.0.0, and the observability and Strapi import plugins from 1.0.0.
  Each client gained the trash since its last release and Java's `delete()`
  broke binary compatibility, so they needed a bump anyway; the owner chose
  to align them with silo's number this once. The clients still release on
  their own tags, and `set-version` still leaves them alone. `bun.lock`'s
  workspace versions, the Java and Dart install snippets (README and
  `docs/guides/dart-client.mdx`) and `openapi.json`'s `info.version`, which
  had stayed at 1.1.0 since D69, follow; the Dart `CHANGELOG.md` has a 1.6.0
  entry. The compose example and the deployment guide keep `1.5.0`, which
  they name as the first release with the Postgres driver. Each plugin's
  `"silo": "^1.0.0"` range is unchanged.
- **1.6.0 upgrade and rollback notes (2026-10-15, D113).** A 1.5.0 to 1.6.0
  to 1.5.0 round trip on SQLite, SQLite with S3, fs and Postgres, with old and
  new clients, found the server drop-in compatible but left operators things
  to know. `resources/release-notes/1.6.0.md` gains an Upgrade notes section,
  pointed at from "Read this before you upgrade": with a public S3 bucket a
  trashed file's link keeps working until the purge, because the URL names
  the bucket and the trash keeps the object; `entries:read` now reads a
  collection's deleted entries and any key sees media trash
  (`TrashVisibility`); `[trash] enabled = false` hides existing items and
  stops the sweep, while `POST /api/trash/purge` still works; the Strapi
  plugin's `replace` deletes entry by entry into the trash; a restore fires
  no hooks. Rollback limits: 1.5.0 refuses a key naming `trash:purge`
  (`ClaimGrammar.normalize` in `authenticate`), its fs usage scanner reads
  `_trash_items` as live references, its import refuses the `_transfers`
  schema every `--instance` export carries, and its reconcile reports
  trashed files as orphans. 1.6.0's reconcile no longer does
  (`TrashStore.parkedBlobKeys`), so that point is a rollback limit, not an
  upgrade one. Clients: `delete()` returns the receipt id in all three, and
  Java's `void` to `Optional<String>` needs a recompile. The trash guide
  says the same where it fits. Client versions are still TypeScript 1.1.2,
  Java 1.1.0 and Dart 1.0.0; CONTEXT.md lists the bump as open work.
- **A flaky trash restore test is fixed (2026-10-15).** "an interrupted
  collection restore retries safely" with `edited=true` failed about two runs
  in three, on the committed code as well. It edited `entries[0]` as the entry
  the interrupted restore had written, but entries replay in id order and
  `EntryUtils.newID` ids made in one millisecond are unordered. The test now
  reads back the one entry that was written. Monotonic `_trash_items` ids were
  considered and not taken: capture copies in entry-id order, so the replay
  order would still not be creation order, and kinds already replay
  containers before entries (`TrashKinds.RestoreOrder`). The row names now
  print `edited=true`/`false` (`%p`), since `%s` left the two rows with one
  name. The pitfall is in code-design.md (Tests).
- **Trash fixes from the 1.5.0 to 1.6.0 compatibility check (2026-10-15,
  D113).** `SILO_TRASH_ENABLED` read `!== "false"`, so `0`, `no` and `False`
  left the trash on; it now takes `true` or `false` in any case
  (`TrashDefaults.parseEnabled`) and any other value stops the start with an
  error naming the variable, since guessing either way loses something. An
  unset variable and a `silo.toml` with no `[trash]` table still mean on, so
  an upgrade from any earlier version keeps the trash on; a test pins that.
  The hourly sweep moved out of `ServeCommand` into `TrashSweepTimer` and now
  logs a warning with the count when a receipt fails to purge, which it
  previously never logged. `silo media reconcile` counts the blob keys of
  parked trash assets as claimed (`TrashStore.parkedBlobKeys`), so it no
  longer reports a trashed asset as an orphan or adopts a trashed pre-D23 key
  as a second live asset. `TrashSweeper.resumePending` rolls a `parking`
  receipt back (drops its items, then the receipt, and no blob) instead of
  marking it `parked`: every delete path commits its capture before it
  erases, so a `parking` receipt always stands over content that is still
  live, and the old comment describing a roll-forward predated copy-only
  capture. Each fix has a regression test that fails on the previous code;
  the trash ones run on SQLite, fs and Postgres.
- **Trash and transfer P2 review fixes (2026-10-15, D111, D113).** A
  restored entry is validated against its collection's current schema, which
  can change once the collection is empty (D70); a mismatch is a `409` naming
  the entry, and the receipt stays parked. A prepared transfer's review
  records the destination's project and environment ids
  (`TransferDestination`), and Apply refuses with `stale_preview` when the
  environment was deleted or recreated since, instead of recreating it. The
  trash list, the sweep and startup recovery read every receipt rather than
  the newest thousand (`TrashStore.allReceipts`), a blocker's receipt is
  looked up by subject id, and `GET /api/trash` applies the caller's
  visibility before it pages, so `total` and the pages agree. The admin
  Trash page has the shared pager. The TypeScript, Java and Dart clients
  evict every cached entry read after a restore, reversing the documented
  "call `clear()`" advice. On Windows, a staged package's rename into place
  failed with `EPERM` about one time in 25: a stress loop showed the hold is
  outside silo (awaiting the spool's close and the extractor's source made no
  difference) and clears within about 10 ms, so `FsFiles.rename` retries for
  up to five seconds on Windows only, for the adopt and for `writeAtomic`.
  Each fix has a regression test that fails on the previous code.
- **Trash P1 review fixes (2026-10-15, D113).** Reading a container receipt's
  contents now requires `entries:read` over that container as well as the
  `schema:read` that permits its metadata. A purge checks the live media
  catalog before deleting a parked blob, so importing an asset back does not
  leave it vulnerable to an old receipt's purge or expiry. Restore records an
  intent in each parked item before writing it and can recognize its own
  unchanged writes after failure or restart; a renamed destination is retained
  and authorized again on retry. Changes made to a restored entry still cause
  a conflict. Journal pagination uses immutable item ids and journal fields
  stay out of HTTP responses. The admin's Empty trash dialog explicitly names
  the entire server's trash, including items hidden by filters. Running the
  trash suite on fs as well as SQLite and Postgres also exposed and repaired
  the fs usage scanner counting parked trash as live media references.
- **The refused-key dialog can forget the server (2026-10-15).** The edit
  dialog a refused key opens had only Cancel and Save, so a server that was
  gone for good could only be fixed or left in the list: its settings gear
  sends the same refused key and ends at the gate. `AddServerDialog` now
  takes `onForget` and, when editing, shows Forget server at the left of its
  actions. One click turns the row into "Remove from this browser only?"
  with Keep and Forget server, the same single confirm Settings' Connection
  page asks. `App.forgetServer` is the one removal both paths call (the
  server list, the remembered active id, `ScopeMemory`), and `Workspace`
  passes it to the picker it opens. Checked in the browser against a running
  server with a made-up key: the button shows, Keep backs out, Forget removes
  only that server, and the Add dialog has no button. Admin only, no route
  change.
- **A chain restore checks every item it brings back (2026-10-15, D113).**
  `POST /api/trash/{id}/restore` with `{"chain": true}` replays the trashed
  containers that block the item first, but the claim check ran only on the
  item asked for. A key with `entries:read` and `entries:create` on one
  collection could restore a trashed entry with `chain` and bring back the
  trashed collection above it, or a whole trashed project. `TrashService.
  restore` now takes an `authorize` callback and runs it on every receipt in
  the chain before the first is written; the route passes
  `TrashRestoreAuthority.requireEach`, which asks for the read claim and the
  write claims of each one. An ancestor the key cannot read is a 403, not a
  404, because the blocked item's `blocked_by` already names it. The route
  still checks the asked-for item first, so a key without its claims hears 403
  before a blocked item's 409.
- **Code scanning: two real findings fixed, four left as false positives
  (2026-10-15).** CodeQL's six open alerts on `main` were checked one by one.
  The Strapi import panel's `text()` helper only turned a value into a string
  and did not escape it, yet the panel put labels, table names, notes and file
  names from an uploaded Strapi database into `innerHTML` through it. A
  database or a file name with markup in it could run script in the panel
  (alerts 17 and 18). `text()` now escapes `& < > " '`, and the drop zone's
  "Reading…" and "Uploading…" lines are set with `textContent`. The admin's
  font URL put the typed font name into the Google Fonts query unencoded, so a
  `&` or `#` cut the family short and rewrote the rest of the URL (alert 5;
  the host is fixed, so not a script risk). Each word is now
  `encodeURIComponent`ed, and a `theme-manager.test.ts` case covers it. Left
  as they are: alert 4 (`KeyUtils.hashKey` uses SHA-256) because every key is
  32 random bytes, so a slow password hash would only add cost to each
  request; and alerts 2 and 3 (`App.tsx` keeps saved servers and their keys in
  `localStorage`) because that is the design of the server manager (D15,
  `resources/design/http-api.md`), and the plugin-panel sandbox (D41) and the
  media CSP (D83) exist to keep that store out of reach.
- **The Trash page looks like the rest of the admin (2026-10-15, D113).** It
  now sits in the same frame as Media Library: the top search bar, the
  breadcrumb and the page head. The name filter is the shared `ColumnSearch`
  box (which gained a `className` for a host outside a column), and the type
  filter is a "Type" chip with the media library's menu (D55), in place of the
  browser's own `<select>` and text field. A row's menu (`TrashRowMenu`) closes
  on an outside click or Escape and opens upward near the bottom of the page.
  Before, the list clipped it with `overflow: hidden`, so the last row's
  "Delete permanently" was cut off. "Delete permanently" now asks first, in a
  plain confirm (`PurgeTrashItemDialog`) that names the item, where it was and
  what is in it; typing a word back stays with "Empty trash". The search box
  is scoped under `.toolbar` so it outranks `ColumnSearch`'s own margin and
  input height in either stylesheet order, which had left it 8px off the Type
  chip in a built admin. The page's CSS also used two tokens the design system
  does not have (`--radius-xs`, `--danger`) and an error banner class that
  does not exist; they are now `--r-1`, `--bad` and `banner banner-bad`.
- **A media folder is one trash item, and the trash checks today's names
  (2026-10-15, D113).** Two gaps from `feature/trash`, where the D113 row
  promised more than the code did. First, `DELETE /api/media/folders` sent each
  file to the trash on its own and destroyed the `_media_folders` records, and
  an empty folder's delete was permanent. `MediaTrashService` now parks the
  folder records and every file that goes as one `media_folder` receipt
  (`TrashCapture.folder`, which nothing called before). A file still in use
  stays and is reported per id as before, and then the folder records stay
  too. The receipt id comes back in `X-Silo-Trash-Id`, on the `200` and on the
  `204`. A restore joins a folder made again since instead of writing a second
  record for the path. `?permanent=true` on the non-recursive delete now asks
  for `trash:purge`; it was ignored. Second, the trash checked claims against
  the names saved at delete time while a restore lands by record id. After
  `posts` became `articles`, a key scoped to `posts` could restore into
  `articles`, and a key scoped to `articles` got a 404. `TrashService` now
  hands out every receipt with its origin's current names
  (`TrashLocator.currentNames`), so visibility, the restore check, the
  `?project=`/`?env=`/`?collection=` filters and the admin breadcrumb follow a
  rename; a saved name stays only for a container that is gone. The restore
  check also uses a `rename` target in place of the subject's own name, since
  that is where the content lands. `MediaDeleteBatch.describe` is the per-id
  failure shape both folder paths share.
- **The Dart and Java clients have the trash (2026-10-15, D113).** `silo.trash`
  in Dart and `silo.trash()` in Java cover the six `/api/trash` routes: a paged
  list filtered by kind, project, environment, collection, delete time and
  name, then get, contents, restore (with `rename` and `chain`), purge and
  empty, one class per file under `trash/`. An entry or asset delete now
  answers its `X-Silo-Trash-Id` receipt, `String?` in Dart and
  `Optional<String>` in Java, through a new `emptyWithHeaders` on each
  transport (java-client.md §15.9 says why `Optional`). Both route inventories
  add the trash routes as covered and `GET /api/media/stats`,
  `POST /api/media/archives` and `GET /api/media/archives/:ticket/:part` as out
  of scope (D106), so both drift tests pass again. `TrashKind.of` throws on a
  kind it does not know. The test stubs can answer a 204 with headers, and the
  Dart `asset()` fixture moved to `test/support/stub_http.dart`. The Java
  `delete` methods no longer return `void`, which callers' source survives but
  compiled callers do not; neither package's version moved.
- **`feature/trash` merged in (2026-10-15, D113).** The trash below was built
  on 1.4.0 as D91. D91 is the Dart client here, so the trash is D113, and every
  `(D91)` it wrote in code and docs now says D113. Both sides are kept:
  `_transfers` and the two trash collections make eleven system collections,
  which all three adapters seed (Postgres too) with no DDL change. `serve`
  resumes pending trash work, then settles interrupted transfer applies.
  `/api/*` CORS exposes `X-Silo-Trash-Id`, and `/media/*` keeps its read-only
  CORS (D101). The sidebar gains Trash under Media and keeps the theme toggle
  beside Settings. Imports, transfer applies (D111) and `silo export --instance`
  (D97) neither capture nor carry the trash; the D113 row says why. The full
  decision row moved to `resources/design/decisions.md`, with a one-line index
  entry in `IMPLEMENTATION.md`. `test/core/trash.test.ts` now runs on Postgres
  as well as SQLite when `SILO_TEST_PG_URL` is set. Only the TypeScript client
  has `silo.trash`; the Dart and Java clients do not yet, so their route
  inventory drift tests no longer match the TypeScript list.
- **A delete goes to the trash, and one new claim takes it out for good
  (2026-09-22, D113; D91 when it was built).** Deleting a project, an
  environment, a collection, an entry, a media asset or a media folder no
  longer destroys it. The content leaves the live tables and is parked in two
  new system collections in `Scope.System` — `_trash`, one small receipt per
  **explicitly** deleted thing, and `_trash_items`, the records themselves, read
  only on a restore. That is
  D12's trick for `_keys` and D23's for `_media` again, which is what gives the
  trash every storage adapter, the conformance suite and the query layer for
  free; it also means adding it is two entries in `SystemCollections.All`, so
  **no DDL changed and `FormatVersion` did not move**. An instance upgraded in
  place keeps working and starts with an empty trash.
  - **One receipt per thing you deleted on purpose.** A collection deleted with
    300 entries under it produces one item saying "300 entries", not 301, and
    restoring it brings all 300 back. This is the rule the FreeDesktop trash
    specification states for directories and the one Google Drive encodes as
    `explicitlyTrashed` beside `trashed`. The list is therefore flat and
    newest-first, with the project/environment/collection hierarchy as a
    *filter* over it rather than a tree drawn through it — a trash tree is
    mostly empty nodes, and an entry whose collection was deleted afterwards has
    no node to hang under at all. The hierarchy reappears inside a receipt,
    through `GET /api/trash/{id}/items`, which is the one place it is never
    empty.
  - **Capture is copy-only and runs before the erase it belongs to.**
    `TrashCapture` reads what is about to go and writes it into `_trash_items`;
    every existing delete path then runs exactly as it did, with its own
    ordering, counts and hooks, so none of the four had to be rewritten. A
    collection's entries are read twice, which is the price. Media is the one
    exception, handled by `MediaTrashService`: the D23 saga exists to make the
    blob and the catalog record agree, and the trash needs the opposite — the
    record goes, the bytes stay, and only a purge takes them.
  - **A receipt anchors on ids and draws with names.** `origin` carries both,
    and `TrashLocator` turns each id back into the name the `Storage` port
    addresses by at the moment of the restore, so a project renamed between the
    delete and the restore does not misfile the content. A missing container
    **blocks** the restore and says which one is in the way rather than orphaning
    the content the way Drive does; `{"chain": true}` restores the ancestors
    first when they are in the trash too. A name or id taken in the meantime is
    refused with a 409 and an offer to restore under another name, because
    parking frees a name at once and restoring one thing by destroying another
    is not a restore.
  - **Six routes, and reading them needs no claim.** `GET /api/trash`,
    `/{id}`, `/{id}/items`, `POST /{id}/restore`, `DELETE /{id}` and
    `POST /api/trash/purge`. A global `trash:read` is the opposite of D58's
    retired `media:read` — the catalog was an index of an open shelf, the trash
    is content removed from view — so `TrashVisibility` gates each receipt on the
    read claim its origin already required instead. The trash is therefore **per
    key**: `total` counts only what the caller may see, and `GET /api/trash/{id}`
    answers 404 rather than 403 for the rest, because "forbidden" would confirm
    that something was deleted there.
  - **Restoring asks for the write claims at the destination**
    (`TrashRestoreAuthority`), not a claim of its own: restoring an entry into
    `prod` is writing to `prod`. A `trash:restore` claim would let a key place
    content into a scope it cannot otherwise write to, which is the escalation
    D37 measured for `keys:import`. Sending something to the trash asks for
    nothing new either, so no existing key changed meaning on upgrade.
  - **`trash:purge` is the only claim added**, on `media:purge`'s argument
    (D65): whoever deleted the content already spent their delete claim, and
    ending it forever is a second decision. It gates `DELETE /api/trash/{id}`,
    the `{"confirm": "empty"}` purge, and `?permanent=true` on any delete route.
    No preset but `root` carries it. It is deliberately *not* in
    `PluginForbiddenClaims`, which is for claims that let a plugin escape its own
    grant.
  - **`[trash] enabled` and `retention_days = 30`**, swept hourly beside the
    run-file heartbeat. The expiry is stamped per receipt at delete time rather
    than compared against the live setting, so shortening the window never
    retroactively destroys content somebody was counting on. `enabled = false`
    restores silo's pre-D113 behaviour exactly, which is what a CI instance wants.
    `GET /api/session` now answers `{enabled, retention_days}`, because every
    delete dialog has to say whether the delete can be undone.
  - **`DELETE` on an entry or an asset answers `X-Silo-Trash-Id`**, exposed
    through CORS — a header rather than a body, so the 204 contract does not move
    and an older client sees what it always saw. The admin hangs its undo toast
    off it, which is where most of the value is collected: mistakes are usually
    noticed within seconds, and `ToastManager` already keeps a toast with an
    action on screen until it is acted on, so it needed no new infrastructure.
  - **The admin has a Trash page** at `/servers/:sid/trash`, beside Media in the
    sidebar for the same reason: both are instance-global. One row per receipt
    with its type, origin breadcrumb, contents, who deleted it, when, and when it
    expires; a blocked row says what is in the way and offers "Restore both".
    Every delete dialog now says whether the delete can be undone, and "Empty
    trash" takes the typed confirmation `DangerConfirm` already provides.
  - **The client SDK gained `silo.trash`** — `list`, `get`, `contents`,
    `restore`, `purge`, `empty` — and `CollectionHandle.delete` and
    `MediaAsset.delete` now answer the receipt's id or null. `_trash` rides no
    export, and an import **never** accepts it: a crafted `_trash_items`
    document is a way to plant content a later restore writes into any scope.
- **Docs and the release note for copying between instances (2026-10-14).**
  The seventh step, for 1.6.0. `resources/guide/transfer.md` gains *Copying an
  environment from another instance*: the three steps, the two keys, the admin
  steps, the HTTP routes with the progress lines, the rules, the error codes,
  and what `transfer:copy` opens (H7). `docs/guides/transfer.mdx` gains the
  same in the public site's voice, rows for the package and transfer routes and
  their claims, and a corrected system records table: `_audit` and `_plugins`
  were listed as never imported, which D97 changed, and `_transfers` joins them.
  Its description no longer says every transfer streams with nothing staged on
  disk, which a prepared transfer does. `storage.md` names Apply as the commit's
  first caller and counts nine system collections, not seven. The README gains
  a *Promotion between instances* feature. `resources/release-notes/1.6.0.md`
  is new: what to check before upgrading (which keys hold `transfer:copy`, and
  egress rules), the new feature, the fixes since 1.5.0, and the rest.
  `release.yml`'s publish step now reads `resources/release-notes/<version>.md`
  from the tagged commit through the contents API (the job checks nothing
  out) and puts it above the install text and GitHub's generated list. A
  version with no file gets a warning and the old text; any other API failure
  stops the publish, so a written note is never silently dropped. Dry-run
  against a stubbed `gh` in all three cases. The version bump is left to the
  maintainer.
- **Copy key checks and source trees answer only for their own inputs
  (2026-10-14).** Three faults on the two copy pages. In each, a check or a read
  outlived the URL or key it was made for. (1) The server-wide *Copy from silo*
  tab sent a narrowed copy as the whole source when its tree was missing. With
  only `posts` checked, a failed project listing set the tree to null, the
  request dropped `include`, and the dry run counted every collection (+4, not
  +1). While *Choose* is on, Preview copy now waits for the tree (*Waiting for
  the source scope*). `use-transfer-tree.ts` returns a tree only for the URL and
  key it was read with, so a new source never draws, or narrows a copy with,
  the last one's. The Export tab already waited for its tree. (2) The
  `use-source-key.ts` from the entry below, and (3) D112's `use-copy-source.ts`,
  set *checking* in an effect. So the render that took an edit to an accepted
  key still read *ready*, and one read went out with the new key; its `401`
  logged the admin out. Both now keep the URL and key beside the answer and
  work the status out during render, so an edited key is unchecked at once.
  Checked in the browser against two scratch SQLite servers, each fault
  reproduced first: an edited key on either page now sends only
  `/api/session`; with the project listing made to fail in the tab, Preview
  copy is disabled and sends nothing; once the listing works again the request
  carries `include: ["default/prod/posts"]` and the preview counts +1.
- **The server-wide copy tab checks its pasted key first (2026-10-14).** On the
  server Data Transfer page, *Copy from silo* read the source's tree once
  *Choose* was picked, with the pasted URL and key, through
  `HttpTransport.silo()`, whose `401` fires the app-wide handler. A wrong or
  revoked source key therefore disconnected the admin from the destination and
  sent it to `/servers`. `views/transfer/use-source-key.ts` now asks the
  source's `/api/session` first (`api.session.verify`, which reads a `401` as
  an answer), the same check as D112's `use-copy-source.ts`, and
  `use-transfer-tree.ts` runs only once the key is accepted. A refusal shows
  *The source refused this key.* under the key field; a source that does not
  answer shows *Could not reach the source.* Preview and Apply were never
  affected: they go through the destination, which turns the source's `401`
  into a `400`. Checked in the browser with two scratch SQLite servers: before
  the fix a wrong key went to `/servers` after one `GET /api/projects` (401);
  after it the page stays and only `/api/session` is called, a good key then
  loads the tree, and a closed port shows the second line.
- **The env Data Transfer page can copy from another server (2026-10-14, D112).**
  The sixth step of copying selected content between instances. A *Source
  server* select offers this server and every other saved one. For another
  server the page asks for a key for this copy only, checks it against that
  server's `/api/session` (a wrong key says so under the field instead of
  logging the admin out), and reads the source's projects, environments,
  collections and search with it. Preview prepares a transfer here and shows
  the saved plan: totals, a media line, plan pages, and the packaged copy of an
  entry. Apply writes exactly that plan or nothing; a stale or expired preview
  shows *Preview again*, and a lost Apply answer is followed by a read of the
  transfer. A preparation is cancelled when an input changes, when the page
  goes, when the tab closes, and when it was started for a form that moved on.
  The page also names `transfer:copy`, `media:create` and the source's
  `transfer:export` when they are missing. `HttpTransport.streamed` replaces
  `TransferApi`'s private copy, and `ProgressReader` now passes each progress
  line on whole; `progress-reader.test.ts` (2) covers that and the error code.
  Checked in the browser against two scratch servers: wrong key, preview,
  inspect, stale after a schema change, preview again, apply (entries, the
  image and its bytes landed), cancel on an input change and on leaving the
  page, a source key without `transfer:export`, and the local copy and the
  server copy unchanged.
- **A prepared transfer can be applied (2026-10-14, D111).** The fifth step of
  copying selected content into another instance.
  `POST /api/projects/{project}/envs/{env}/transfers/{id}/apply` asks again for
  prepare's write claims and writes the plan as one `AtomicStorage.commit`:
  every baseline is a precondition, every writing line a write, and last a
  `_system/_transfers/<id>` ledger row that must not exist yet. Anything moved
  is `409 stale_preview` and the transfer becomes `stale`; an applied one is
  answered again with `200`; a second apply while one runs is
  `409 transfer_in_progress`. The new assets' files go first, under free keys
  saved in `record.json` before the first one, and are taken back when the
  commit does not land; a failure is settled by the ledger row, and
  `silo serve` settles any apply a stop interrupted. Media is planned under
  D111's rules: an asset this server lacks is added under its own key; one it
  holds under the same id is never changed (`unchanged` or `skipped` with the
  reason); folders match by path; nothing is deleted; references that will not
  resolve are listed. `_transfers` is a ninth system collection, instance-local
  like `_audit`. `prepared-transfer-apply.test.ts` (11) covers the write, the
  idempotent second apply, five ways a plan goes stale, the media rules,
  replace, `media: none`, the claims, a concurrent apply, an S3 store failing
  its second put, and a trigger failing the commit on SQLite and Postgres;
  `prepared-transfer-recovery.test.ts` (2) kills a real process after the files
  and after the commit. The admin page is next.
- **A prepared transfer is planned by the importer's own rules (2026-10-14, D110).**
  The fourth step of copying selected content into another instance. The
  importer's decisions moved to `ImportRules` (which schema it writes and
  whether the D70 guard applies; which side of an entry wins in merge), and
  `Importer` now calls them; its flow and its tests are otherwise unchanged.
  Once a package is verified, `TransferPlanner` plans it against the
  destination environment with the same rules, reading only, and checks each
  entry it would write against the schema the transfer leaves in place
  (`SchemaValidator.validateEntryAgainst`), since one commit cannot write the
  schemas first. A refused entry is a `rejected` line; a merge that changes a
  populated collection's schema fails the preparation with the guard's `409`.
  `plan.ndjson` replaces the entry index: a line per packaged entry, then per
  row `replace` removes, each with the destination row it was read from. The
  record's `review` holds the totals, counted as the importer counts them, and
  the baseline Apply will check: each row's `seq`, each collection's record
  stamp, the exact rows in `replace`, and emptiness where the guard allowed a
  change only for an empty collection. `GET …/transfers/{id}` now pages the
  plan, and shows a removed row's id and a destination `rev` only to a key with
  the env copy's read claims on that collection. Progress gains a `plan`
  phase. `prepared-transfer-plan.test.ts` (3) covers the decisions and the
  re-addressing, the effective schema and the guard, and what a reader sees;
  `import-rules.test.ts` (1) pins the instance tie-break, which no test held.
  Sixteen deliberate breaks were each caught. Media planning and Apply are next
  (D111).
- **Prepared transfers hold a verified package for review (2026-10-14, D109).**
  The third step of copying selected content into another instance, on the
  destination. `POST /api/projects/{project}/envs/{env}/transfers` takes
  `{source: {url, api_key}, from, selection, mode, prefer, media}`, refuses
  what it can without the source (claims: `transfer:copy`, the env copy's
  write claims per collection, the replace claims in `replace`, `media:create`
  unless `media: none`; a missing environment; a store with no
  `AtomicStorage.commit`, `409 atomic_commit_unsupported`; no free slot,
  `429 too_many_transfers`), then pulls the source's package once through
  `Importer.stage` under `[transfer]`'s ceilings and verifies it exactly:
  only plain files and folders, nothing beyond the selection and its media
  closure, sizes and sha256s that are the rows', and a `package.json` that
  agrees with what was counted. A refused package is deleted with its record.
  The transfer lives in `<data>/transfer/prepared/<id>/`, answers only the key
  that prepared it under its own environment (`404` for anyone else), expires
  60 minutes after it was prepared, is one of at most 4 open, and keeps its
  record 24 hours once ended. `GET …/transfers/{id}` pages the packaged
  entries, `GET …/transfers/{id}/entries/{collection}/{entry}` shows one raw,
  and `DELETE` cancels, aborting a pull still running. The source key is never
  written down. With `Accept: application/x-ndjson` the first line names the
  transfer. `ConflictError` gained a `code`, so a `409` can say which conflict
  it is, and `ProgressStream` is generic over what it reports. There is no
  source allowlist, so `transfer:copy` now reaches any routable address
  through two routes (audit H7); `transfer.md` §7.10 and `claims.md` say so.
  `prepared-transfer.test.ts` (10) and `prepared-transfer-verification.test.ts`
  (12) cover the review, the binding, the slots, the expiry, a cancel mid-pull,
  a restart's leftovers, the claims, the fs refusal, nine tampered packages,
  servers without the route and the size limits; thirteen deliberate breaks of
  the code were each caught by the test meant to catch them. Apply is next.

- **A transfer package sends only what was picked (2026-10-14, D108).** The
  second step of copying selected content into another instance.
  `POST /api/projects/{project}/envs/{env}/package` takes
  `{collections: [{name, entry_ids?}], media: referenced|none}` and streams
  the §6.3 tree cut to exactly that: the scope's markers, each named
  collection's schema, and its whole content or exactly the named entries.
  With `referenced` it adds each active asset those entries use whose bytes
  exist, the bytes, and the folder records above them, and `package.json`
  lists every reference it could not satisfy as `missing_media`; `none` sends
  no catalog row or byte, and `all` is refused. Variables, keys and folder
  moves never ride. Every name and id is checked before the first byte (`400`,
  `404`). Claims are a narrowed export's. The code is
  `core/transfer/package/`, `TransferService.package` and
  `TransferPackageRoutes`. `Importer` now refuses a tree holding
  `package.json` with a `400` naming it a transfer package, so a package can
  never be loaded by `/api/import` as if it held whole collections. The three
  clients list the route as out of scope. `transfer-package.test.ts` pins the
  exact file list, `media: none`, six refusals, the claims and the import
  refusal; the file-list and import tests were checked to fail when the
  package ignored `entry_ids` and when the importer skipped the check.
  `resources/openapi.json`, both `http-api.md` files and `transfer.md` §7.9
  describe it. Nothing calls it yet; the destination's prepared transfer is
  next. The Dart and Java route inventories were already missing
  `GET /api/media/stats` from D106, which fails the Dart drift test; that is
  left for its own change.

- **The storage port can commit many writes as one (2026-10-14, D107).** The
  first step of copying selected content from one instance into another
  environment of another: applying a reviewed plan has to land all of it or
  none of it, and every port write was its own transaction. `AtomicStorage`
  is a new optional capability, like `IndexedStorage`: `commit(changes)` takes
  a `ChangeSet` of `CommitPrecondition`s and ordered `CommitWrite`s, checks the
  preconditions and makes the writes in one transaction, and throws a
  `CommitConflictError` (`409`) naming each precondition that no longer holds
  before writing anything. `SqliteStore` implements it in `sqlite-commit.ts`
  as one synchronous transaction; `PgStore` in `pg-commit.ts` as one
  transaction with its own resolver. That needed `PgCollectionStore.putIn` and
  `findIn`, and `PgEntryStore.putIn`, `deleteIn`, `seqIn` and `rowsIn`, which
  run on a transaction the caller holds; `put` and `delete` now call the same
  statements. The fs adapter does not offer it. `FsBlobStorage.put` now
  flushes the temp file before its rename and the directory after it, so a
  key that exists after a power cut is whole. The conformance runner takes
  `{ atomic: true }` from the SQLite and Postgres test files and runs
  `CommitSuite` for them: a commit that lands every write with its derived
  rows, five preconditions that each refuse it with nothing written, and a
  write that fails part way leaving nothing behind. Each was checked to fail
  against a commit without its transaction, or with the shared resolver on
  Postgres. No route uses it yet.

- **A refused key opens its server in an edit dialog (2026-10-14).** Picking a
  saved server whose key the server no longer accepts showed a banner, and
  nothing in the admin could change the key: the server's settings gear loads
  with the same key, so its `401` sent the reader back to the gate. Only
  clearing `localStorage` got them in. `useScopeBrowser` now checks the key
  with `GET /api/session` before it lists projects. A refused key sets
  `refusedServer`, and `ServerManager` opens `AddServerDialog` in a new edit
  mode, with the server's name, URL and key filled in, the error shown and the
  old key selected. Saving verifies, keeps the server's id and checks it
  again (`onUpdateServer`, through `App.updateServer`, which clears the store
  when the key changes, as `patchServer` already did); Cancel deselects the
  server so a second click asks again. Checking first also keeps the
  app-wide 401 handler out of the picker, which used to close a workspace
  open behind it when another server's key was refused. Checked in the
  browser against a scratch SQLite server: add, revoke, the dialog, a wrong
  key, Cancel, a good key, opening the workspace, and the same from the
  browser opened over a workspace. Admin only, no route change.

- **The internal docs live in `resources/`, and every link now says so
  (2026-10-13).** `6ef46ca` moved `context/`, `design/`, `guide/`, `help/`
  and `openapi.json` from `docs/` to `resources/`, and `3254ddb` put the
  Mintlify site at `docs/`. About 160 references still named the old paths:
  `CLAUDE.md`, `CONTEXT.md`, `IMPLEMENTATION.md`, the READMEs, the guide's
  headers, the `x-maintenance` note and the MCP route description in
  `openapi.json`, the issue form's Documentation link, a `test.yml` comment,
  and doc comments in the server, `shared` and both clients. Each now names
  the file under `resources/`, and every relative link was checked to
  resolve. `repo-map.md`, the README's layout table and `CLAUDE.md` list
  `resources/` and name `docs/` as the Mintlify site. `ui-assets.ts` cited a
  `build-and-release.md` that never existed; it now cites D26. Older entries
  below use the new paths too, except the three that record a move into
  `docs/` (the decisions table, the README's reference, the docs split),
  which keep the paths of their day. No script or workflow reads these paths.

- **An import stores media with its type and disposition (2026-10-13, D88).**
  `ImportMedia.load` wrote each blob with `put(key, bytes)` and no options, so
  every import, `POST /api/import` and server-to-server copy left objects with
  no `Content-Disposition`, and on S3 a `media/<id>` key, which has no
  extension, was stored as `application/octet-stream`. A bucket in front of
  silo then served SVGs that did not draw. Found after a copy from prod into a
  Postgres instance on S3. The archive's `_media` row now gives each blob its
  `content_type` and `MediaDisposition.header(content_type, filename)`, as an
  upload stores them; a blob no row claims is written bare, as before.
  `silo media rekey --rewrite` repairs a library imported before this.
  `import-media-keys.test.ts` records the put options for a `media/<id>` key, a
  pre-D88 key and an unclaimed blob. The D88 row and `transfer.md` §7.1 say so.

- **A saved server URL that is not http(s) never leads a media link
  (2026-09-30).** CodeQL (`js/xss-through-dom`) traced the server form's
  input, by way of localStorage, into the Download `href`s and
  `BrowserDownload`. `MediaFileUrl.root` now parses the URL and returns it only
  for `http:` or `https:`, writing the scheme itself, so a stored
  `javascript:` value becomes a relative link. `forId` encodes the id.

- **The media library downloads a selection, and shows library stats
  (2026-09-30, D106).** The selection bar had Move and Delete only. It now has
  **Download**, and every file and folder is selectable whatever the key holds,
  since Download needs a key and no claim (the checkboxes used to need
  `media:delete`). One file downloads as itself from `/media/{id}?download=true`.
  More is two requests: `POST /api/media/archives` (`{ids, folders}`, any key)
  plans the selection once and answers a ticket with one URL per part, and
  `GET /api/media/archives/{ticket}/{part}` (no key; the ticket is the
  credential) streams a STORE-only ZIP from the new `ZipWriter`, opening each
  blob only when the archive reaches it. A selected folder keeps its name, its
  tree and its empty subfolders; a collision becomes `name (1).ext`, the older
  upload keeping the plain name (ties break on `seq`, not the ULID); a file
  whose bytes are gone is skipped and named in `missing-files.txt`. Parts close
  before 2 GiB, a file over 2 GiB is listed in `separate` for a direct
  download, one download holds at most 5000 files and 5 GB (`413`, naming
  the key), and three parts stream at once server-wide (`503 busy`,
  `Retry-After: 30`). All three are `[media]` keys (`download_max_files`,
  `download_max_size_mb`, `download_max_streams`, with `SILO_MEDIA_DOWNLOAD_*`
  variables), edited in a new Bulk downloads section of Settings, Media
  Library, and applied to the next download with no restart. One
  part starts at once in the admin; several open `DownloadArchiveDialog`, a
  button per part. The page-head menu gains **Library stats**:
  `GET /api/media/stats` (no claim) totals files, bytes and folders with a
  split by kind, the largest file and the last upload, and `MediaStatsDialog`
  shows them as tiles and a share table. `ByteSize` now reaches GB and TB.
  `resources/openapi.json` and both HTTP docs carry the three routes, and the TS
  client's `RouteInventory` lists them as out of its scope. New tests:
  `media-archives.test.ts` (reads every ZIP through its central directory
  with an independent CRC, in `test/http/support/zip-entries.ts`, and checks
  that a cancelled download releases the blob it was reading) and
  `media-stats.test.ts`; the `[media]` tests cover the three keys
  (`media-table`, `media-policy-settings`, `media-settings-api`,
  `media-policy-draft`). The archive was also checked by hand with Python's
  `zipfile`, `unzip -t` and Windows' `Expand-Archive`. The admin was not
  checked in a browser.

- **The media library uploads folders (2026-09-29, D105).** The admin had
  **Upload files** only, so a folder came in as a flat pile, and a folder
  dropped on the zone was handed over as a "file" that failed. There is now an
  **Upload folder** button (a `webkitdirectory` input) and the drop zone reads
  a dropped folder to its leaves. The subfolders are recreated under the folder
  being browsed: each file is a `POST /api/media` with its own `folder`, which
  makes every ancestor exist (D20), and a directory with nothing in it, which
  only a drop can show, gets `POST /api/media/folders`. Folder names are
  checked against the server's rule before the first byte is sent, and a name
  it would refuse (`_assets`, `.git`, `Résumé`) refuses the whole upload with
  the segment and the rule, not half a tree. A file the server refuses (an
  extension off the allowlist, a body over the limit) is skipped and named at
  the end (`37 uploaded, 3 refused. First: …`) and the rest go on; any other
  failure ends the run and says how far it got. The button reads
  `Uploading 12 of 40…` while it runs. `MediaFolderName` in `@silo/shared` now
  holds the folder-name rule, and `MediaPaths.normalizeFolder` uses it with its
  messages unchanged. No route, parameter, body or claim changed, so
  `openapi.json` and the HTTP docs stand. New tests: `media-folder-name.test.ts`
  (shared) and, beside the admin source, `media-upload-planner`,
  `media-upload-check`, `media-uploader` and `media-library-error`. Checked by
  hand against a running server: a dropped tree with an empty folder and a
  `.exe`, a picked tree into the root and into a subfolder, and a tree with an
  illegal name.

- **Collection names may have 128 characters (2026-09-28, D104).** They were
  capped at 64 with project and env ids, and a longer one gave any key but
  root a `403 missing claim` that never said the name was the problem, since
  the claim was checked first. `CollectionName` in `@silo/shared` now holds
  the rule and a plain reason ("the name has 129 characters, and the most is
  128"); the claim grammar's collection segment is built from it; the create
  and rename routes check the name before the claim and before a dry run. The
  admin shows the reason as you type, in the new-collection field and the
  rename form. MCP, the Strapi importer and `resources/openapi.json` (a
  `CollectionName` schema) follow; projects and environments stay at 64. New
  tests `collection-name.test.ts` (shared) and `collection-names.test.ts`
  (HTTP).

- **Postgres open items from the review (2026-09-28, D103).**
  - `max_lifetime` defaults to 0: Bun ends a connection at its lifetime even
    during a commit.
  - The owner lock's check has a deadline, a retake ends this server's own
    session left behind by a healed partition instead of shutting down, and
    every connection asks for TCP keepalive, so a crashed host's lock is
    released in about a minute.
  - Only the schema's owner shapes the search index. A CLI command or a
    second server beside a running one follows its index; `serve` claims the
    lock before it makes a searcher or rebuilds, and closes the store when a
    later start step fails.
  - A foreign `entry_search` table is refused by the format guard.
  - Reindex, on Postgres and SQLite, pages by id and never writes text older
    than the entry.
  - CI, the release workflows and the Dockerfile run Bun 1.4.2; the compose
    example pins 1.5.0.
  - The configuration guide corrects `connect_timeout = 0`, `pool_size` below
    3 and `idle_in_transaction_timeout`.

- **Postgres stress review fixes (2026-09-28, D102).** A stress run (kills
  every 250 ms, a chaos proxy, a soak with fast connection churn, `serve`
  under 64 HTTP clients through two failovers) and two review passes found:
  - Bun 1.4.2 can break its own pool under repeated terminations
    (oven-sh/bun#42804), after which every statement failed at once as a
    `500`. `PgConnection` now replaces such a pool and retries on the new
    one, bounds the driver's `close`, and counts it in
    `storage.database.pool.replaced` (OpenAPI, observability panel).
  - A key that storage could not look up answered `401 invalid API key`, so
    a database blip logged every admin tab out. It is `503 busy` with
    `Retry-After` now, on every driver. New test `auth-storage-busy.test.ts`.
  - A list or search sorted by a data field and asked for a page past the
    end was a `500` (`42P18`): the recount bound the sort's parameters.
  - `$.data.title[0]` matched a plain string on Postgres, whose `-> 0` on a
    scalar answers the scalar. Index steps are a strict jsonpath now, and an
    index past `int4` selects nothing, as on SQLite and fs.
  - A term of exactly 2,047 bytes made an entry unwritable with search on
    (Postgres's lexeme limit is 2,046). Trigram no longer drops long terms.
  - A collection delete on `pool_size = 1` waited forever for a second
    connection.
  New conformance cases pin the paging and index rules on all three
  adapters. `storage.md` §6.6 records what the run measured about Bun's
  `maxLifetime`, `idleTimeout` and `idle_in_transaction_session_timeout`.

- **Text previews work across origins (2026-09-28, D101).** The media
  preview's `fetch` of a `.txt` or `.json` asset failed with a CORS error
  whenever the admin was on another origin than the server, which is always
  the case for the dev admin on `:5173`. `/media/*` now allows any origin for
  `GET` and `HEAD`, with no credentials, and the preview reads through
  `MediaFileUrl.forId` so a bucket-backed instance works too. New test file
  `media-cors.test.ts`; the OpenAPI description, the HTTP API guide and design
  follow.

- **The media Download button saves the file (2026-09-28, D100, issue #37).**
  It was an `<a download>` on the file's URL, which a browser ignores across
  origins, so it opened the image. `GET /media/{id}?download=true` now sends
  any type as an `attachment` (only the literal `true`, and it never makes an
  attachment `inline`), and both Download links in the preview point at
  `MediaFileUrl.downloadUrl`, which is always silo's own route. The OpenAPI
  parameter, the HTTP API guide and design, and D83's tests follow.

- **`set-version` takes an alpha again (2026-09-28).** Since 2026-09-19 it
  refused every suffix, but `release-docker-snapshot.yml` builds `v*-alpha*`
  tags and fails one whose `package.json` disagrees, telling you to run
  `set-version`. So an alpha could not be cut at all. It now takes
  `MAJOR.MINOR.PATCH-alpha` or `-alpha.N` beside a plain release, still refuses
  `-rc`, `-beta` and the rest, and says which workflow the tag will start.

- **CONTEXT.md and IMPLEMENTATION.md trimmed (2026-09-28).** CONTEXT.md's
  "Where things stand" was a 2,000-line narrative that repeated this changelog;
  it is now a short snapshot by subsystem plus open work. IMPLEMENTATION.md's
  decisions table (300 KB) moved verbatim to `docs/design/decisions.md`, and
  IMPLEMENTATION.md keeps the vision, a one-line index of D1–D99, and the
  design index. The design doc headers, `repo-map.md`, `CLAUDE.md` and the
  `media-rekeyer.ts` comment point at the new file.

- **Named endpoints, and the key in the request log (2026-09-28, D99).**
  Reverts the server half of `ac2141f`, which keyed metrics by the raw
  requested path: `/api/observability` is back to route patterns, now with a
  successful request's project, environment and collection filled in
  (`EndpointName`), ids never, and each caller shown names only where its
  collection claims reach (`Claims.reaches`; the rest fold into the pattern).
  A named series past the 256 cap joins its pattern instead of `<other>`. The
  request log gains `key` and `key_id`. The observability plugin requests an
  optional `collections:*/*/*:schema:read` for names; its README, panel copy
  and permission text, the OpenAPI descriptions, D52's section and the HTTP
  API design follow. The deleted test that kept typed paths out of the
  snapshot is back.

- **A compose file for silo with Postgres, and a Database card (2026-09-28,
  D98).** `packaging/compose/compose.yaml` (Postgres 18 plus the published
  image, password required from `.env`, `SILO_IMAGE` to pin a version),
  exercised by the new `.github/workflows/compose.yml`: a built image, the root
  key read from the log, `postgres` with the owner lock held, and no new key
  after a restart. The observability panel draws `storage.database` as a
  Database card, hidden without a database. The deployment guide gains
  *Docker Compose with Postgres*; `packaging/compose/.env` is gitignored.

- **A whole-instance move replaces the planned migrate command (2026-09-28,
  D97).** `silo export --instance` carries everything a whole export does plus
  every key (managed ones too), the plugin grants and the audit log, and
  stamps `instance: true` in the manifest; it refuses `--include`, `--media
  referenced` and a pending rename. The import gate loads `_audit` and
  `_plugins` only from a stamped archive and only through the CLI (a new
  `ImportGrants.instance` answer), so the HTTP import refuses one for every
  key; `--include` against a move is refused. The configuration guide gains
  *Changing the storage driver*, six steps; the transfer, CLI and plugin docs
  say where the managed-key and system-record rules now bend.
  `instance-move.test.ts` moves SQLite to fs, and to Postgres when
  `SILO_TEST_PG_URL` is set.

- **Postgres over TLS, and Postgres in CI (2026-09-25, D96).** `PgTls` reads
  the URL's libpq TLS parameters (`sslmode`, `sslrootcert`, `sslcert`,
  `sslkey`) into the driver's options, for the pool and the owner lock; Bun
  1.4.2 reads only `sslmode` and sends the rest to the server, which refuses
  them. `prefer` and `allow` are refused (the driver hangs in them against a
  server without TLS), as are other `ssl*` parameters and certificates beside
  `disable`. A TLS failure is `PgUnavailableError` failure `tls`, never
  retried, and its message names what to change — including a TLS-only
  server's plain-text refusal and the driver's empty error for a host name
  mismatch. `storage.database.tls` in `/api/observability` (and
  `openapi.json`) reports the mode and the protocol in use. The scaffold and
  the settings help mention `sslmode`. `.github/workflows/test.yml` is the
  first CI on pull requests and `main`: the suite against `postgres:18`, the
  Postgres files against `postgres:14`; both release `verify` jobs gain the
  service. `SILO_TEST_PG_REQUIRED=1` makes a skipped Postgres test fail, and
  `postgres-tls.test.ts` builds its own TLS-only server from `initdb` and
  `openssl`.

- **Postgres search (2026-09-25, D95).** `PgSearcher` answers search on the
  `postgres` driver from an `entry_search` table written inside `put`: a
  hand-built `tsvector` from `SearchTokens` under `unicode61`, `pg_trgm`
  substrings under `trigram` (refused without the extension), ranked 10:1
  label to body, with a stamp that forces a rebuild. `SearchEngine` gains
  `postgres` (API, `openapi.json`, admin), `ClaimSegment.postgres` joins
  `ClaimSegment.sql`, and `SearchText.Version` is the extractor version both
  engines stamp.

- **Postgres is selectable, and survives a misbehaving database (2026-09-25,
  D94).** `[storage] driver = "postgres"` with `url` (masked by the settings
  API through a new `secret` field flag), `schema`, `pool_size` and six
  timeouts. Startup waits for a server that is not up yet; broken connections
  and serialization failures are retried when nothing can have committed; lists
  are gated so writes keep two connections; close drains inside `serve`'s exit;
  `serve` claims the owner lock through the new `OwnedStorage` capability and a
  heartbeat retakes or gives it up; `GET /api/observability` gains
  `storage.database` through `MeasuredStorage`. `postgres` joins the reserved
  driver names, in `create-silo-plugin` too.

- **Postgres adapter core (2026-09-25, D93).** `PgStore` passes the
  conformance suite against a real Postgres: silo's tables in one schema,
  hand-written SQL behind `PgConnection`, DDL under an advisory lock, a
  stricter format guard, a gapless `seq` counter row, SQLSTATE error mapping
  and a per-schema owner lock. Not reachable from `silo.toml` until P3. The
  conformance context now closes its last store after the suite, since an
  open pool kept the test process alive.

- **The storage contract says one thing per query (2026-09-24, D92).** Ahead
  of a Postgres adapter, the places SQLite and fs disagreed are settled and
  pinned by `QueryTypesSuite`: type-strict `eq`/`neq`/`in`, range operators
  within one type, codepoint string order (`CodepointOrder`) for comparisons,
  sorts and listings, a type rank on every sort, and `created_at` kept on an
  overwrite. SQLite gained `json_type` guards and a sort rank; fs moved off
  `localeCompare`, so its lists can reorder (`B` now sorts before `a`).
  `PortableData` refuses NUL characters and unpaired surrogates in entry data,
  and `assertSafeSegment` refuses unpaired surrogates. Search is found through
  `IndexedStorage` rather than `instanceof SqliteStore`; `Searcher.check()` is
  async; `SqliteStore.createSearcher()` takes no tokenizer, using the one it was
  opened with.

- **A Dart client (2026-09-23, D91).** `packages/silo-client-dart`, published
  as `silo_client`: the TypeScript and Java surface for Dart and Flutter, on
  `package:http` and `package:clock`, tested on `MockClient` and held to the
  TypeScript route inventory and filter operators by a drift test.

- **A release publishes a multi-arch container image to Docker Hub and GHCR
  (2026-09-22, D90).** The only image silo had was the one an operator built
  from the Dockerfile, and the only image it pushed was an amd64 alpha in GHCR
  that no release tag pointed at. `release.yml` gained `image`, which builds
  one architecture per native runner (`ubuntu-24.04`, `ubuntu-24.04-arm` —
  each half builds in well under a minute there, and emulating a Bun and Vite
  build of the admin UI is several times slower for a runner this repository
  gets free), runs `silo version` inside what it built,
  and pushes it *by digest* to `docker.io/labsatquicko/silo` and
  `ghcr.io/org-quicko/silo` in one export; and `publish-image`, which waits for
  the GitHub release and then turns the two digests into `:VERSION` and
  `:latest` in both registries with `docker buildx imagetools create`. Until
  that last step nothing is reachable by name, so a failed architecture leaves
  no half-published tag behind. A `workflow_dispatch` builds and smoke-tests
  both halves without pushing, which is how a Dockerfile change is rehearsed.
  The release notes and the install docs name the image, Docker Hub
  authenticates with an organisation-wide `DOCKERHUB_TOKEN` secret and a
  `DOCKERHUB_USERNAME` variable, and `release-docker-snapshot.yml` moved its
  moving tag to `:alpha` so an alpha can no longer take `latest` away from a
  release.
  - **The index is signed twice, like the tarballs.** `cosign sign` keyless over
    the index digest in each registry, and `actions/attest-build-provenance`
    over the same digest into GitHub's own store, so
    `cosign verify labsatquicko/silo:1.3.0` and
    `gh attestation verify oci://labsatquicko/silo:1.3.0` both answer. The index
    digest and not the per-architecture ones, because that is what a
    `docker pull` of a tag resolves to; one signature therefore covers both
    halves. The signature lands beside the image as a `sha256-….sig` tag, which
    is how the registry stores one.
  - **A released image reports the release version.** It runs from source, where
    the `--define SILO_VERSION` a compiled binary carries cannot reach it, so
    every image ever built said `<version>-dev` — including the published ones,
    which exist precisely to be the artifact nobody built themselves.
    `version.ts` falls back to `process.env.SILO_VERSION` when the define is
    absent, the Dockerfile bakes it in from a build arg, and the release passes
    the version it is cutting. A `docker build` with no arg gets an empty
    string, reads as absent, and keeps the `-dev` that D28 put there to separate
    a published artifact from a laptop's. A compiled binary always has the
    define, so it never reads the environment; the suite proves the new path by
    spawning `main.ts version` with the variable set.

- **The transfer scope picker opens empty, with a select-all box per column
  (2026-09-22, D89).** It opened with every box already checked, because an
  empty `include` *is* the whole instance on the wire and the screen had
  inherited the wire's spelling — so narrowing an export began with unchecking,
  the affordance the picker exists to avoid, and D74 needed a rule that wrote
  the implied selection out in full before the first uncheck could subtract from
  it. `TransferInclude` is literal now: `covered` is a plain prefix test,
  `collapse` rolls a complete set of children up into the parent that stands for
  them (stopping below the instance, which has no rule string), and
  `wire(rules, tree)` is the single place a selection covering every project
  becomes the empty list the route reads. That deletes the first-uncheck rule
  and moves the translation to the one call that talks to the API. Each column
  now carries its own box at the far end of its header, opposite the title,
  through `BrowserColumn`'s new `headerAction` slot; the box is the rule of the
  *level above* it, so all environments is the project and the project row moves
  with it, and the roll-up keeps the tri-states from disagreeing when a column
  is checked wholesale. An empty selection is a real state on both tabs that
  browse: Export disables Download and says "Check what to export first", Copy
  disables Preview and refuses the request, and the fact list reads "Nothing
  selected" rather than counting the instance.

- **The server manager's rows reach their own settings, and an environment
  opens on a second click (2026-09-22).** Only the server column had a settings
  affordance, so a project or an environment could be configured only by opening
  the workspace first and going back out through the sidebar.
  `components/browser/ColumnSettingsButton.tsx` is now that affordance for all
  three columns — hidden until its row is hovered, stopping the click before the
  row sees it — rather than the server column's copy being written out twice
  more. A project's goes to `projectSettings(…, 'general')` and an
  environment's to `envSettings(…, 'general')`, neither needing the row selected
  first; `ServerManager` takes one callback per scope, since each settings route
  is addressed by a different number of names. Environments also open on a click
  that selects what is already selected, beside the existing double-click: it is
  the last column, so that click has nothing else it could mean, and the footer
  button after it answers nothing. The first click still only selects.
  `BrowserRouter.navigate` already returns early on the current URL, so the
  click-click-dblclick sequence adds one history entry, not three. Environment
  rows gained the chevron the other two columns carry, that row now leading
  somewhere as well.

- **The browser tab is named after the route (2026-09-22).** Every page carried
  the same "silo admin", so a row of tabs said nothing about which server or
  scope each was open on. `router/document-title.ts` maps a route to
  `silo - <server> - <project>/<env>`, `silo - <server> - Media Library <folder>`
  or `silo - <server> - Settings - <tab>`, with the settings tab spelled as the
  nav spells it and a project or environment page carrying its scope, since the
  nav nests *General* under both. Pure, and beside `Routes` because a title is a
  second rendering of the route; `App` is the only caller, so no view can leave
  the wrong name behind when another mounts. The gate keeps the served "silo - admin",
  having no server to name.

- **Two admin fixes on the API keys screens (2026-09-22).** The key list sized
  its action column at a fixed 150px and `.cell` hides its overflow, so a row
  carrying Edit beside Revoke had its buttons clipped; the track is 180px, wide
  enough for the busiest row, and stays fixed rather than content-sized because
  each row is its own grid and `max-content` would let every row pick a
  different width. On the key form's Advanced tab, each capability checkbox is a
  hidden `position: absolute` input inside its label, but the label was not
  positioned — so the input's containing block was the initial one, outside
  `.content`'s scroller, and it stopped moving when the page scrolled.
  Measured in the running admin: the input sat 1306px from its own label, and
  clicking the label focused it and threw the scroller back to where it had been
  left behind. `.capability` is `position: relative`.

- **A blob key is `media/<assetId>` (2026-09-22, D88).** D23's key was
  `<assetId><ext>`, so `/media/<id>` addressed an object called `<id>.jpg` and
  only a catalog lookup joined the two — which is what stopped a bucket, or a
  CDN in front of one, from answering that URL itself, and what made an origin
  group with S3 primary and silo failover impossible, since a group sends one
  URI to both origins. The key is now the URL path minus its leading slash.
  `blob_key` is stored rather than derived, so keys written before this go on
  resolving and nothing is migrated in place. The archive keeps its flat
  `media/<name>` layout: the prefix is stripped on export and `ImportMedia` maps
  each entry back through the archive's own `_media` rows, so a pre-D88 archive
  loads to its own `<id><ext>` keys and a blob no row claims keeps its name —
  no `format_version` bump, and an older silo still reads a new archive. The
  extension rule on `replaceContent` stays, now resting on `content_type` being
  read off the filename (D83) rather than on the key's tail. An object now also carries a
  `Content-Disposition`, set at upload and at replace, because a bucket serving its
  own bytes sends what is stored on it and nothing else -- without it a
  bucket-served asset lost its filename and an SVG lost the `attachment` D83
  put on it. `silo media rekey`
  moves what is already stored, headers and all, in the order copy, repoint, remove, so an
  interrupted run leaves a duplicate or an orphan and never a record naming
  bytes that are not there; it is safe to run again and nothing depends on
  having run it.

- **Releases are `vMAJOR.MINOR.PATCH` only; media streams open on first read
  (2026-09-19).** `release.yml` triggered on `v*` and routed a suffixed tag to
  a GitHub pre-release kept off the tap and the dnf repo. It now triggers on
  `v[0-9]+.[0-9]+.[0-9]+`, which GitHub matches against the whole tag, so
  `v1.2.3-rc.1`, `-alpha`, `-beta`, `-SNAPSHOT` and `+build` tags start no run.
  The version job's shell glob became an anchored regex that also refuses
  leading zeros (the one thing the filter cannot express) and a suffixed
  dispatch input. With no pre-release able to reach them, the `prerelease`
  output, `--prerelease` and the `homebrew`/`dnf-repo` `if:` gates were
  removed; those jobs still skip on a dispatch because `release` does.
  `tools/set-version.ts` now refuses a suffix rather than letting it become a
  tag that builds nothing. The dnf index still filters out GitHub
  pre-releases, for any made by hand or before this change.

  Separately, `bun test` on the tree failed: 2 tests and 10 unhandled errors, all
  from `FileByteStream`. A `ReadableStream` at the default high-water mark
  pulls once when it is built, so the file handle opened before anyone read,
  and a body nobody consumed (headers-only tests; in production a `HEAD`,
  which Hono answers with `new Response(null, getResponse)` without
  cancelling the GET's body) held it until the collector closed it, which Bun
  1.4.0 (bumped from 1.3.14) raises as `ERR_INVALID_STATE`. The stray errors
  also landed in unrelated tests (`transfer-progress`, and `media-replace`'s
  write on a closed database). The stream now has a zero high-water mark, so
  nothing opens until a reader asks. `blob-storage.test.ts` pins it by swapping
  the file between building and reading the stream.

- **One `silo` name in every client; Claude Desktop's URL and key are settings
  (2026-09-19).** The Claude Desktop extension was named `Silo — <saved server
  name>` and baked its connection into a bundled `connection.json`, so pointing
  it at another server or key meant downloading and installing a new
  extension, and every client got a per-server name (`silo-<id>`). Every
  client now lists the connection as `silo` (`AiAssistantConfig.ServerName`).
  `DesktopExtension` writes `name: silo`, `display_name: Silo` and two optional
  MCPB `user_config` settings, `server_url` and a `sensitive` `api_key`, which
  default to the current connection and reach the bridge as `SILO_URL` and
  `SILO_API_KEY`; Claude Desktop edits them under Settings > Extensions >
  Silo. The bridge treats an empty or unexpanded setting as unset, gives a bare
  host `http://`, and answers a missing URL, a refused key or a non-MCP reply
  with the setting to fix. The Claude Code command removes a user-scope `silo`
  before adding it, since `claude mcp add` refuses an existing name, so running
  it again switches the connection.

- **AI assistant setup now uses the saved connection directly (2026-09-19).**
  **Settings > AI assistants** prepares setup with the existing key. It makes
  a client-specific action from the current saved
  connection: a self-contained Claude Desktop extension, Claude Code command,
  Codex setup prompt with a manual TOML fallback, or a Cursor deep link with a
  manual JSON fallback.
  Each has a stable instance-specific client name, preserves URL path prefixes,
  and says that adding configuration cannot prove a remote client is connected.

- **The SQLite read thread keeps the process alive while a read is pending
  (2026-09-18, D81 fix).** Run from source, `silo serve` and every CLI command
  that opens SQLite storage exited 0 at once with nothing printed: the D81
  worker was permanently unref'd, `main.ts` fires `Cli.run()` without awaiting
  it, and `bun:sqlite` holds nothing open, so the first threaded read (`keys
  list`'s filter, `serve`'s bootstrap) was the only thing on the loop and the
  loop drained before the answer came. `bun test` never saw it because the
  runner's `NODE_ENV=test` turns the thread off. `SqliteReadThread` now `ref`s
  the worker while a message is out or the thread is starting and `unref`s it
  when nothing waits, so an idle thread still lets a command end.
  `CommandRouter.runAgainstData` also closes the runtime on the success path,
  so the WAL is checkpointed and the thread's connection released before exit.
  `test/adapters/sqlite-read-thread-liveness.test.ts` spawns a child without
  `NODE_ENV` for both the store alone and `silo keys list`.

- **silo is an MCP server (2026-09-18, D86).** `POST /api/mcp` speaks the
  Model Context Protocol over Streamable HTTP, under the CORS, body-limit and
  auth middleware every API route has, and `silo mcp --url <server>` bridges a
  client's stdio to it for hosts that spawn a process. Nineteen hand-written
  tools in `apps/server/src/mcp/tools/` (whoami, projects, environments,
  variables, collections and schemas, entries, search, media) each stand for
  one route; `McpToolRunner` dispatches a call back through the same Hono app
  with the caller's own `Authorization` header, so `RouteAuth` decides as it
  does over HTTP and a refusal reaches the model naming the missing claim.
  Arguments are AJV-checked against the tool's schema before dispatch
  (`-32602`); a route's `4xx` is a result with `isError`. Stateless (no
  session id, `GET`/`DELETE` are `405`), a key is required even where a read
  would be public, no SDK. New: `resources/guide/mcp.md`, `/api/mcp` in
  `openapi.json`, the `--url`/`--key` flags and `SILO_URL`/`SILO_API_KEY`.

- **A streamed import is bounded, locks only its load, and never empties a
  collection before it fills it (2026-09-18, D85).** A 128 MB `.tar.gz` could
  inflate to over a hundred gigabytes onto the data disk with nothing but
  `ENOSPC` to stop it; the write lock was held from the upload's first byte,
  so a slow sender held every write on the instance; and replace mode deleted
  a collection and then refilled it, so a failure between the two left it
  empty. Now `[transfer] max_archive_size_mb` (default 1024) is enforced as
  the spool arrives and `max_extracted_size_mb` (default 4096) as tar hands
  each header to `ArchiveExtractor`'s filter, every entry costing at least a
  4 KB block, with the first overspend aborting the parser before the entry
  is written — `413 archive_too_large`, naming the setting; both take
  `SILO_TRANSFER_*` overrides and sit on **Settings > Configuration >
  Transfers**; a file named on the command line is not bounded.
  `TransferService` unpacks with `Importer.stage` before taking the lock and
  holds it for `importDir` alone. Replace writes every row the archive carries
  over what is there and then `prune`s the rows it did not carry, so an
  interruption leaves extra rows, never missing ones; the counts read as
  before. Found by the 2026-09-18 audit (H4, H5, H6).

- **An archive's `_system` half is gated per collection (2026-09-18, D84).**
  Only `_keys` was gated; a key with `transfer:import` and write on one
  collection could plant `_variables` for any project, forge `_audit` events,
  or empty the audit trail with a whole-instance replace. `ImportSystemGate`
  now judges the rows after the filter and before anything is written, against
  `ImportGrants`: `_keys` needs `keys:import`; the media catalog needs
  `media:create` even with `media=none`, and `media:delete` when a replace
  would empty it; `_variables` need `create` and `entries:update` over the
  whole project they belong to, by the archive's own project markers.
  `_audit`, `_plugins`, `_scope_renames` and any unknown `_system` name are a
  `400` whoever asks. The routes derive the grants from the caller's claims;
  the CLI passes `ImportGrants.Trusted`, which is also the default; `allowKeys`
  is gone. Found by the 2026-09-18 audit (H3).

- **Nothing silo did not write may render as a page on silo's origin
  (2026-09-18, D83).** An SVG uploaded with a `write`-preset key was served
  inline from the origin the admin lives on, and one click ran its script with
  every saved API key in `localStorage` in reach; a public plugin route
  answering HTML was the same door with no upload. `ResponseSandbox` now puts
  `X-Content-Type-Options: nosniff` and a `Content-Security-Policy` on every
  `/media/{id}` answer (`sandbox`) and every `/api/ext/{name}/*` answer
  (`default-src 'none'; sandbox`, the panel route's policy), replacing a
  plugin's own. `MediaDisposition` sends images, video, audio and PDF inline
  and everything else — an SVG first — as an attachment; an `<img>` still
  draws it. An asset's `content_type` comes from its extension and never from
  what the upload declared, so `MediaService.save` and `replaceContent` lost
  that parameter and `MimeUtils` learnt `avif`, `mov`, `m4a` and the office
  types. `svg` is out of the default allowlist; add it back where every
  uploader is trusted. Measured on a Chromium browser first: a PDF renders
  under `sandbox`, and an iframe `sandbox` attribute blanks it, which is why
  the admin's PDF preview relies on the header. Found by the 2026-09-18 audit
  (H1, H2).

- **A run record is live by identity, not by pid (2026-09-18, D82).** The
  guard asked the kernel whether the recorded pid existed. Under Docker the
  server is pid 1 every time, so after an OOM kill the restarted container
  found "itself" alive and refused to start until a human deleted
  `silo.run.json`; after an unclean reboot a root-owned early service read as
  alive too, and `silo stop` on one instance could SIGTERM another on a shared
  box. `RunFile.liveness` now applies four tests: the record names this very
  process; it carries a `boot_id` from another boot (`BootId`, Linux); its pid
  is gone; or no server has refreshed its `heartbeat_at` for two minutes,
  where `serve` refreshes it every 30 s. `stop` and `status` say which. The
  record is written atomically, and `serve` catches uncaught errors and
  unhandled rejections to remove the record and exit 1 rather than leave it
  behind. Records from older versions, with no heartbeat, are judged by pid as
  before. Found by the 2026-09-18 audit (C5).

- **Entry lists and searches scan on a storage read worker, not on the event
  loop (2026-09-18, D81).** `bun:sqlite` is synchronous and every filter or
  sort over entry data is a full scan of the collection, so on 200,000 rows
  one `contains` held the one JS thread for 0.6 s and a 49-way `or` for 12 s,
  `/api/health` included — anonymously, on any public collection.
  `SqliteReadThread` is one `Worker` per process holding one connection per
  database path (WAL, `query_only`, source as a `data:` URL like the plugin
  host's, unref'd), and `SqliteReadWorker` a store's handle on it;
  `SqliteEntryStore.list` and `SqliteSearcher.search` await their statements
  from it. One thread rather than one per store because the first cut spawned
  539 workers across a full test run and crashed Bun at 11 GB. Off under
  `bun test` unless a store asks (`SqliteStore.readThreadDefault`,
  `SILO_READ_THREAD=on|off`), because the runner's `expect(...).rejects` wait
  does not deliver a worker's replies once it has answered twice; the thread's
  own test opts in. Reads queue to 64 and
  the next is `503 busy` with `Retry-After: 1`. A filter may name at most
  `MaxFilterLeaves` (16) field tests. `close` waits for the worker to release
  its handle before terminating, which the conformance suite caught as `EBUSY`
  on the first run without it. An in-memory database reads as before. Found by
  the 2026-09-18 audit (C4).

- **Media is read from the store as it is sent, and a `Range` is honoured
  (2026-09-18, D80).** `/media/{id}` read every asset whole and copied it once
  more per request, with the largest asset one anonymous `?sort=-size` away.
  `BlobStorage` gains an optional `stream(key, range?)`; the fs store answers
  it with `FileByteStream`, a hand-written 64 KB pull reader over a file
  handle, because every runtime file body was measured to buffer the file or
  mis-slice a range on Bun 1.3.14; the S3 store answers with the object
  handle's stream, whose slice is a ranged `GetObject`. `MediaDelivery.open`
  resolves a `Range` against the catalog's size (`ByteRange`), the route
  answers `206` with `Content-Range`, `416` past the end, and always
  `Accept-Ranges: bytes`. Measured against a real listener: six concurrent
  60 MB downloads grew the process by 24 MB where the old path held about
  720 MB. A whole answer is chunked, since the runtime drops a `Content-Length`
  on a stream body. Found by the 2026-09-18 audit (C3).

- **Every request body has a ceiling, by route class (2026-09-18, D79).** The
  listener passed no `maxRequestBodySize`, and the runtime buffers a body
  whether or not a handler reads it: eight concurrent unread 120 MB bodies took
  a probe server from 50 MB to a 1.4 GB peak, with no key and no valid route.
  `[http] max_body_size_mb` (default 128, the runtime's own) is now passed to
  `Bun.serve` and bounds the four upload routes and plugin routes;
  `[http] max_json_body_size_mb` (default 4) bounds every other `/api` route
  through the new `BodyLimitMiddleware`, installed before auth, answering
  `413 payload_too_large` from `Content-Length` or by counting a chunked body.
  Both are on the Connections settings page with `SILO_HTTP_*` overrides.
  `POST /api/projects` and environment create ask for a key before reading the
  body; `ExtRequest` checks a plugin route's `max_bytes` against the header
  first and while reading, not after buffering. Found by the 2026-09-18 audit
  (C2). The runtime facts — a `Content-Length` over the cap is refused up
  front, an unread chunked body is cut at the cap, a consumed chunked stream is
  not bounded — were measured, and are why the import route is exempt rather
  than wrapped.

- **The fs adapter no longer loses a collection on rename (2026-09-18).**
  `FsCollectionStore.delete` removed the content directory with `fs.rm` and no
  `recursive`, which never removes a directory, and swallowed the error; every
  collection delete left an empty `content/<name>/` behind. `moveIfPresent`
  then read an existing destination as "this move already landed" and removed
  the source. Renaming a live collection onto a name deleted earlier erased
  every entry of the renamed collection, silently — reproduced from the
  2026-09-18 audit (C1). `delete` now refuses while entry files remain, as the
  SQLite adapter does, and removes the directory whole; the content move
  removes an empty leftover, refuses a destination that holds entries, and
  never discards the source; `rename` refuses a destination whose content
  directory holds entries even without a marker. Two conformance tests pin it
  for both adapters.

- **Live Node cache verification (2026-09-18).** `tools/verifyCache.mjs` and
  `npm run verify:cache` exercise the built client against the public production
  GST state-code collection. GET request counts verify hits, expiry, capacity,
  clearing, client isolation and uncached health reads without changing data.
  Target URL, project, environment and collection can be set through environment variables.

- **Node client option handling is simpler (2026-09-18).** Silo, Transport and
  ResponseCache use the supplied options directly. Removed defensive copies and
  the test for mutation protection; callers treat configuration as immutable.
  Transport reads options without duplicate fields or a snapshot helper. The
  request builder now lives inside `transport-request.ts`, corresponding to
  Java's nested `TransportRequest.Builder`; the separate builder file is removed.

- **A JVM consumer reading one entry on every request paid a round trip for
  each of them (2026-09-17, D86).** The Java client gains a Caffeine response
  cache, declared by `@Cache` — Spring's `@Cacheable` by the name a Java
  consumer already has, and deliberately not Spring's mechanism. There is no
  container here, every handle is `final` and none implements an interface, so
  a proxy had nothing to stand in front of: interfaces plus `Proxy` would have
  doubled the surface and broken D69's promise that the object graph is the
  TypeScript client's, ByteBuddy would have cost `final`, a bytecode dependency
  and Spring's own self-invocation footgun, and a processor would have needed
  something non-final to decorate anyway. **The annotation is read, not woven.**
  `EntryReader` resolves each `@Cache` once into a `CachePolicy` constant, hands
  it to the request it builds, and `Transport` — already the one place a request
  is made — consults the cache before sending; `CachePolicy.declaredOn` throws
  off the stack, and both its numbers are optional — what a read states wins,
  what it leaves out comes from `CacheOptions` on `SiloOptions`, and a number
  neither names is refused rather than invented. A read calls `.cache()` with no argument and
  `declaredOnCaller` takes the `@Cache` off exactly the method that called it,
  memoised per method. That is what makes the annotation decide **whether**
  caching happens — delete it and the read raises, where an earlier draft with a
  resolved constant would have compiled and quietly cached nothing.
  **`@Cache(ttl = 30, maxSize = 1024)` is the whole annotation.** This is a
  published client, so both are defaults and not impositions: `CacheOptions`
  replaces either for every cache (`ttl`, `maxSize`), with `inForce` where
  declared meets chosen. **Nothing names a cache.** A read needs a Caffeine
  instance of its own only because both bounds are per-instance and neither is
  per-entry, so the instances are keyed by the `CachePolicy` itself.
  **The key is composed from the request, the way a CDN composes one.**
  `Transport` sees a built method, path and query and never a caller's
  arguments, so Spring's `key = "#id"` has nothing to evaluate against here —
  and that is also the right answer, because `#id` alone would serve `01ABC` of
  `acme/prod/posts` to a read of `01ABC` in `beta/staging/posts`. The path
  carries the scope, and `CacheKey` takes the method, the path and **every**
  query parameter: there is nothing to declare and nothing to leave out,
  because a parameter left out of a key is two different responses sharing one
  entry. It sorts the parameters so two callers who built one read differently
  still meet one entry, percent-encodes the values so a filter holding an `&`
  cannot forge the key of a read carrying one more parameter, and drops a
  parameter that was never sent rather than rendering it as null.
  Taking the query in is what makes a raw read and a
  resolved read of one entry two entries and two windows of one filter two more,
  and why `all()` and `pages()` are cached without declaring anything — they page
  through `list()`. A write declares what it invalidated rather than being
  inspected for it: `evicts` carries the collection's path, `Transport` drops
  everything stored at or below it on a successful response, and a boundary
  check on the prefix keeps a write to `posts` off `posts-archive`. **Only
  entries, and only when asked.** Schemas, searches, variables and media reach
  the server every time, and the whole cache is off until `SiloOptions.cache`
  turns it on — a cached read hands back the `rev` it was stored with, and the
  write carrying a stale one raises a `ConflictException` the caller did nothing
  to cause, which is the absent-default-scope reasoning one layer down. A cache
  belongs to one transport, so `withKey` and `withUrl` start empty. D7 is
  untouched: that is the server's storage layer, not a client holding what it
  already fetched. `CacheTest` is 30 cases and the README's block is one more in
  `ExamplesTest`; the suite is 114.

- **Node caching follows the Java client (2026-09-17).** Local metadata-only
  `@Cache()` decorators mark individual entry reads. `.cache(this.get)` reads
  `method.cachePolicy` directly, using a string property instead of a Symbol.
  Transport owns the TTL caches; `SiloContext` and `@org-quicko/core` are removed.
  Options are `{ enabled, ttl, maxSize }` with no TTL/capacity defaults, and
  `silo.cache().clear()` replaces `clearCache()`. Cache statistics and collection
  write invalidation match Java's behavior. The explicit method reference replaces
  StackWalker so the same implementation runs in browsers and Node.

- **Node caching no longer uses result filtering (2026-09-17).** Core's `@Cache`
  accepts only a key; the `unless` option is removed. Successful `null` responses
  are cached. Rejected requests and `undefined` remain uncached.

- **Node collection caching uses core's decorator (2026-09-17).** Replaces the
  D71 transport cache with `@Cache` and a per-client Symbol-attached TTL cache.
  Only collection entry GETs are cached, with the API path and query as the key.
  Search methods remain uncached. Options
  are `{ ttl, max? }`, with no default capacity. Derived clients have independent
  caches. `clearCache()` clears current entries; writes do not invalidate them.
  Entry reads call the decorated fetch directly; cache hits do not check abort signals.
  One `SiloContext` holds the transport and optional cache for each client.
  Project handles and scopes carry `siloContext`; only readers use `CACHE_MAP_KEY`.
  Cache options use `@isaacs/ttlcache` validation, including support for `ttl: Infinity`.
  `packages/silo-client/tools/verifyCache.mjs` checks caching against a live collection
  using GET requests and HTTP request-count assertions.

- **The receiving end of a transfer is memory-flat too (2026-09-17).** A
  destination taking a 750 MB copy peaked at **2.0 GB** of private memory, which
  is the side of a transfer a small instance is least able to absorb. Two
  causes, found by bisecting rather than guessing. `ImportWalker` handed the
  importer an `Entry[]` per collection, so the whole archive's content was
  parsed before a single row landed — `ImportEntries` replaces the array with a
  directory recorded and opened one file at a time, and because the importer
  already worked one collection and one entry at a time, only the shape it was
  handed changed (D77). That took it to 1.0 GB. A **dry run** then peaked
  identically while writing nothing, which ruled out the entry writes, the media
  load and SQLite in one pass and left extraction: `tar.x` with no `file` is a
  writable parser that keeps accepting entries while it writes them out, so it
  absorbed the archive as fast as the socket delivered it. The upload is now
  spooled to one file and extracted from that, where tar pulls at its own pace
  (D78). **516 MB private for the same copy**, against a runtime baseline near
  390 MB, and still verified faithful: 6,000 entries and 150 media files, every
  count matching.

  The trade is stated rather than hidden: an intermediate `.tar.gz` is written
  again, which D73 was pleased to remove on the export side. It is the right
  trade here and the wrong one there, because an export has a reader waiting on
  a first byte and an import has nobody waiting, and a small host has more disk
  than memory.

  Separately pinned: a transfer's media goes to the store the **instance** is
  configured with, never to a directory derived from the data path. It already
  did; every entry point takes `BlobStorage | string` and builds an
  `FsBlobStorage` for the string, so one caller passing a path would have sent
  an import's media to local disk on an S3 instance with nothing to say so.
  Four tests hand the destination a recording store and assert the local
  directory stays empty.

- **Export is memory-flat, and the reason it was not is three layers down
  (2026-09-17).** D73 claimed peak memory was one entry rather than one media
  library. Measured, it was not: a 500 MB library exported at a 500 MB peak, and
  a t3.micro would not have survived it. Bisecting the pipeline took four
  runs — the tar writer alone held **67 MB** for the same bytes, the same bytes
  through the web `CompressionStream` held **583 MB**, `node:zlib` held
  **116 MB**, and `Bun.serve` pulling a response body eagerly held **2.1 GB**
  when nothing upstream paced it. So `GzipStream` (`node:zlib`) replaces
  `CompressionStream`, and `exportTarGz` flushes its `FileSink` on an 8 MB
  budget rather than trusting `write`, which answers a count and not a promise.
  A 500 MB archive now exports at a **147 MB** peak, over HTTP and to disk both,
  with the first byte still at 0.04s (D76). One self-inflicted bug fell out on
  the way: `GzipStream.write` attached three `once` listeners per backpressured
  write and removed none of them, which `MaxListenersExceededWarning` announced
  at eleven and a long export turned into thousands.

  Verified at size rather than argued: 6,000 entries and 150 media files copied
  between two instances over `POST /api/copy`, every collection count and the
  media count matching. **The import side is not fixed**: a destination still
  peaks at roughly twice the archive, because `ImportWalker` reads every entry
  of every collection into memory before the importer writes any of them.

- **Data transfer is granular, and export no longer times out (2026-09-17).**
  `GET /api/export` closed under a reverse proxy with a `503` and nothing in
  silo's log to show for it. Three facts had to be lined up to see why:
  `Bun.serve` was started with no `idleTimeout`, so the runtime's own **10
  seconds** applied; `Exporter` assembled the whole archive into a temp tree
  before the first byte, which on the instance that found this meant 1,619 S3
  objects and 68 seconds of silence; and the handler then ran to completion and
  logged its own `200` for a client that had left a minute earlier. The proxy
  reported `upstream prematurely closed connection while reading response
  header`, so every symptom named the proxy and none named the cause.

  Four decisions came out of it. **D72** gives the listener `[http]
  idle_timeout` (default 120s, `SILO_HTTP_IDLE_TIMEOUT`, a settings-API field),
  clamped to the runtime's ceiling of 255 rather than refused, because a config
  that is merely too generous must not be what stops a server starting.
  **D73** removes the staging pass: the walk writes through an `ExportSink`,
  with a tar sink over silo's own `TarWriter` emitting ustar entries (PAX for a
  long path) straight into the gzip stream, so the first byte leaves in
  milliseconds and peak memory is one entry. Reading is still `tar.x`. Two
  things fall out: archives are now genuinely reproducible, since every entry
  carries the export's own `exported_at` rather than the clock at staging time;
  and a blob failure truncates the body instead of becoming an error status,
  which is accepted because a truncated archive fails its own gzip check and
  extracts nothing. Import keeps its temp tree but stages it under
  `<data>/transfer/`, since a hardened systemd unit puts `/tmp` on a RAM-backed
  tmpfs while the data volume is the disk provisioned for this.

  **D74** gives all three operations one selection vocabulary and three media
  modes. `include` is repeatable and names a `project`, a `project/env` or a
  `project/env/collection`; empty is the whole instance. `media` is
  `all|referenced|none`, defaulting to `all` for a whole transfer and
  `referenced` for a narrowed one, so a whole export stays lossless and a narrow
  one does not drag the library with it. `none` carries the catalog and no
  bytes, which is the answer for two instances sharing one bucket. A copy
  forwards its selection to the source's own export. Claims follow the reach:
  instance-wide without a selection, per-rule with one, which is D22's rule
  applied to the archive routes. This also forced a correctness fix that was not
  optional — replace mode used to clear **every blob in the destination**
  whenever an archive had a `media/` directory, and to empty `_media` because
  the collection appeared in the archive. Both were right by accident while
  every archive was the whole instance; `ImportAuthority` now scopes replace to
  what the archive is authoritative for.

  **D75** adds an opt-in NDJSON progress stream to `/api/import` and
  `/api/copy`, the two operations that have nothing to send until they are done.
  The status goes out before the work begins, so the outcome is the last line
  rather than the status code, and that is exactly why it is opt-in. The admin
  uses it, so a long import or copy reports what it is doing.

  The admin's Data Transfer page gains a scope picker and a media control on all
  three tabs. The picker is the **server manager's own column browser**, lifted
  into `components/browser/` rather than copied: projects, then environments,
  then collections, one pane per level, with a checkbox on each row and every
  box checked by default because an empty selection *is* everything. The panes
  are a fixed height and their lists scroll, which they could not do until
  `.column` and `.columnList` were allowed to shrink below their content. What
  a narrowed archive covers is stated as the projects it touches, with a sheet
  behind it, since a fact row ellipsises and forty-six rules on one line says
  nothing; `FactList` gained the end-of-row `action` that link sits in. An
  archive now downloads stamped to the second in UTC, so a directory of them
  sorts into the order they were taken. The tab strip stopped clipping a label
  longer than its fixed 120px. The stale `?validate=` parameter D70 removed, and
  the `rejected`/`rejections` fields it added, are finally correct in
  `resources/openapi.json`.

- **silo-client 1.1.1 can cache reads (2026-09-16).** `SiloCache`
  caches successful GET JSON responses only when a caller supplies a finite
  TTL. Its keys use the prepared URL and normalized final headers, including
  authorization; values are cloned on storage and retrieval. Non-GET calls
  clear before dispatch and after settlement, and pending-read tickets stop a
  stale response from repopulating after a write, clear or newer refresh.
  `bypass` and `refresh` select the two per-call cache modes. The first runtime
  dependency, `@isaacs/ttlcache`, remains external in both bundles (D71).

- **A collection can now say more than "required" (2026-09-16).** The visual
  schema builder wrote `type`, `enum`, `$ref` and a required list and nothing
  else, so every other rule JSON Schema can state had to be typed into Code
  view — and the entry form, which already knows how to draw those rules, had
  nothing to draw. `SchemaConstraints` is the set the builder now reads and
  writes: `format`, `minLength`, `maxLength` and `pattern` on a string,
  `minimum`, `maximum` and `multipleOf` on a number or integer, and `minItems`,
  `maxItems` and `uniqueItems` on a list, a reference list included. Each keyword
  earns its place twice, because the server asserts it *and* RJSF already renders
  it: a `format` picks the control outright (`date` a date picker, `date-time` a
  datetime-local, `email` and `uri` their typed inputs) and a range becomes the
  number input's `min`/`max`/`step`, which `BaseInputTemplate` now takes from
  RJSF's own `getInputProps` rather than deriving the type by hand. Only formats
  `ajv-formats` asserts on **both** sides are offered: `color` and `data-url` are
  registered by RJSF's validator and not by silo's server, and a form that
  accepts what the authority stores unchecked is worse than no control at all.
  The keywords are written as a **set** on every save rather than carried through
  by the `raw` spread, so a string retyped as a boolean cannot keep a `maxLength`
  the builder has stopped showing; they are held as the **text** that was typed,
  because a keystroke rebuilds the document and parsing `0.` back to a number
  would delete the dot somebody is still typing. All of it is validating shape,
  so a populated collection freezes it (D70), shows it read-only, and still
  round-trips a description-only save unchanged. The builder row and the entry
  form's hint line each name what a field will accept, and `noHtml5Validate` puts
  every refusal in the form's own error list in Ajv's wording — the browser's
  native bubble reached neither the banner nor the field, and answered a range
  differently from a length and differently again from the same rule refused by
  the server.

- **Two shapes the entry form would not draw (2026-09-16).** A list that declares
  no `items` is what the schema builder's `array` kind writes, and RJSF answers
  "Missing items definition" for it *before* a `ui:widget` is read — so the chips
  widget chosen for the field never ran and the form printed it as unsupported.
  `FormSchema` now writes what the schema already means, `items: {}`, which is
  the move it already makes for a property that declares nothing at all. And
  `format: "uri"` is a URL again: `buildUiSchema` and `MediaValue` counted it as
  media on its own, so the builder's new URL format would have drawn the media
  picker and written a `silo://media/<id>` for somebody who asked for a link. A
  media field says so with `x-silo-type: "media"`, which is what every importer
  writes and what the server rewrites on read; `cell-format.ts` already read the
  two apart this way, so the entries list and the entry form now agree. Related:
  `minItems` no longer seeds the form with that many blank rows
  (`arrayMinItems: { populate: 'never' }`), which on the chips widget drew an
  item with no text and would have saved a `null` into the list.

- **JSON Schema became a rule, not just a shape (2026-09-16).** Collections were
  built on JSON Schema, and it drew the forms and described the data, but it did
  not reliably decide what got stored. `EntryService` validated every API write,
  and plugins inherited that because they dispatch through the real routes. The
  importer did not: it built a validator only under `opts.validate`, which
  defaulted to **false** on `silo import --validate`, on `POST /api/import`, and
  on both copy routes. And `putSchema` never looked at the entries under a
  collection at all, so tightening a schema left rows behind that it rejects.
  Three rules now hold (D70). **Data in is always validated** — the flag and every
  surface offering it are gone, and an entry the destination refuses is skipped,
  counted in `ImportResult.rejected` and named in `rejections` (capped at 100,
  count exact) rather than aborting an otherwise good archive. **Data out is never
  validated**, so a tightening cannot make stored entries unreadable. **A schema is
  frozen while entries exist**: `SchemaChangeGuard` compares the incoming bundled
  document against the stored one and answers `409` with the collection name and
  its entry count. Only the *validating shape* is frozen — `SchemaShape` strips
  `x-silo-auth`, `x-silo-search`, `title`, `description` and `$comment` at every
  depth first, so publishing a populated collection or fixing a search path stays
  an ordinary edit, and the strip is schema-aware rather than key-name-aware
  because `title` under `properties` is a field called "title". Replace-mode
  import, a first create and a rename are exempt, each because it has no entries
  to invalidate at the moment it writes. The admin's editor is read-only in both
  representations while entries exist, with the per-field description and the
  privacy toggle the exceptions; `x-silo-search` has no control of its own and so
  is API-only on a populated collection. `SchemaDraft` also stopped adding
  `type: "string"` to an enum that never declared one, which had made such a
  collection unsaveable once frozen. Editing a
  schema over existing data is **deferred, not refused forever** — a later release
  is expected to allow it behind a migration plan that says what happens to those
  entries.

- **The Java client's README documented the concepts and left whole areas of
  the API without an example (2026-09-16).** It covered the entry shape, the
  filters, the pagination rule and the failure taxonomy, and a reader arriving
  wanting to create a collection, declare a variable, run a search or move a
  media folder found the classes named and never called. The README now opens
  with an end-to-end walkthrough — reach an instance, define a collection with
  its schema, write an entry, read it back, delete it — and gains sections for
  projects and environments (including a rename previewed and then bound to
  the record the preview described), collections and schemas, variables,
  search and a media section covering folders, usages, replace and bulk
  delete. The error section gains the catch ladder the taxonomy exists for.
  **Every example is a test.** `ExamplesTest` and `MediaExamplesTest` type each
  block out as the README types it and run it against the same OkHttp
  interceptor the rest of the suite uses, which is the split the TypeScript
  package already had in `examples.test.ts` and `media/media-examples.test.ts`.
  A documented call that stops compiling now fails the build rather than the
  reader, and the examples doubled as a check on the surface itself: the
  getting-started block is the reason the README can claim a `record` works as
  a field type, because `ExamplesTest` binds one. The suite is 83 tests.

- **A JVM consumer had no client, so it shelled out to the CLI or wrote the
  address into every call by hand (2026-09-16, D69).** `packages/silo-client-java`
  is the Java client, published as `in.org.quicko.silo:client`, on OkHttp and
  Jackson with Java 25. The default was to port D61 and D62 rather than to
  redesign: their decisions are about this API, not about TypeScript, and a
  consumer reading both clients should not meet two vocabularies for one
  service. So the object graph, the immutable handles, the absent default
  scope, the passed revision, the per-call raw-versus-resolved read, the
  window-driven pagination, the built filters, the four kinds of failure and
  `RouteInventory` all cross unchanged, and `RouteInventoryDriftTest` parses
  `packages/silo-client/src/transport/route-inventory.ts` and holds the two
  lists equal, so the Java inventory inherits the TypeScript one's check
  against the server's own route registrations instead of restating it. Three
  decisions could not cross, and each is a language fact. **An entry is
  split.** D62's row is the wire's own flat object, `Fields & EntryEnvelope`,
  and Java cannot name a type that is both the caller's `Post` and an envelope.
  A `Post` extending a client-supplied base class would be genuinely flat and
  would make every domain type in the consumer's codebase inherit from this
  library; a bare `Map<String, Object>` keeps every type out and gives up the
  typing that is most of the point; `Entry<F>` holding the envelope beside
  `fields()` gives up flatness and nothing else, so that is what it does, with
  `EntryMapper` the one place that splits the row and copies every other key
  across untouched. What D62 was actually protecting is intact: the row carries
  no transport, so it cannot print the instance's API key the way D61's active
  record did. Timestamps become `Instant` on the same reasoning, since the
  wire's strings were kept because a flat row went back out unchanged and this
  one never does. **Every call blocks.** A `CompletableFuture` twin of every
  method would double the surface for a concurrency model Java 25 supplies
  underneath, where a blocking call on a virtual thread costs a continuation;
  the cost is a caller on an older runtime writing their own executor, and
  adding the twins later is additive. `CancellationSignal` replaces
  `AbortSignal`, and it is consulted before the exception type because OkHttp
  reports a cancelled call as an ordinary `IOException`, indistinguishable by
  type from a host that was never reachable. **Filters are untyped**, because
  there is no Java equivalent of `keyof Post` and the shapes that approximate
  one need generated code from the consumer's own DTOs. Five names differ and
  every one is a collision rather than a preference: `isEqualTo` (a
  one-argument `equals` would override `Object.equals`), `CollectionCatalog`
  (against `java.util.Collections`), `RequestTimeoutException` (against
  `java.util.concurrent.TimeoutException`), `SiloException` (`Error` means
  something else in Java) and the `within`/`preview`/`matching` factories (a
  static and an instance method cannot share a signature with a record's
  accessor). Exceptions are unchecked, because `Iterator.next` cannot declare
  one and the paging streams are iterables. The tests run on an OkHttp
  application interceptor that records the request and answers a queued
  response without a socket, which is D61's recording stub fetch one layer
  down, and that suite immediately found a real defect: `TransportRequest`
  froze its query map with `Map.copyOf`, which answers an **unordered** map, so
  one call emitted `?rev=3&variables=raw` and `?variables=raw&rev=3` on
  different runs. Nothing functional depended on the order and everything human
  did. A `module-info.java` exporting every package but `transport` is written
  and deferred rather than skipped: `maven-compiler-plugin` reads module
  descriptors through an ASM that cannot parse a Java 25 class file, and
  shipping an unverified descriptor is worse than stating that `transport` is
  public in the Java sense because the other packages need it. Its release tag
  is `silo-client-java-v*` and it is absent from `tools/set-version.ts`, for the
  reason `packages/silo-client` is; the workflow behind that tag is not written
  yet, so the first publish to Maven Central is by hand.

- **The HTTP API had no machine-readable description (2026-09-16).** Every route
  was documented three times in prose — `resources/guide/http-api.md` for the shape,
  `resources/design/http-api.md` for the reason, the handler's own doc comment for the
  detail — and none of the three could be handed to Swagger UI, Redoc or a client
  generator. `resources/openapi.json` is OpenAPI 3.1 over all 83 operations: the
  `/api` surface, the public `/media/{id}` stream outside it, and the one handler
  `/api/ext/{name}/*` dispatches every plugin route through. What it adds over the
  existing table is per-operation *structure* — parameters with their types and
  defaults, request bodies, the `If-Match`/`?rev=` fence, the `?variables=`
  switch, and 43 named response schemas covering the entry envelope, the media
  catalog, the two-configuration settings views, the plugin view's five claim
  lists and the audit event's closed action union. The claim each operation asks
  for is in its description, because that is the half of this API a path table
  cannot carry and the half a caller gets wrong. Three decisions shaped it.
  **Hand-written, and named as such:** Hono registers routes as code, so nothing
  generates this file and no test can prove it current — it is a promise, so
  `CLAUDE.md` makes updating it part of any route change and the file carries an
  `x-maintenance` field saying the same to whoever opens it first, rather than
  leaving the rule somewhere the reader is not. **One spelling of the
  environment path:** `/environments` and `/envs` are one handler registered
  twice, and describing both would double the file to say one thing, so only the
  canonical form is described and `info.description` says the other exists.
  **JSON rather than YAML:** it is the form every viewer and generator takes
  without a parser choice, and there is no comment syntax to tempt anyone into
  putting the maintenance rule somewhere a tool would drop it. `resources/openapi.json`
  sits beside `context/`, `design/` and `guide/` rather than inside one, because
  it is not prose and has no single audience.

- **A content type made only of unresolvable components was offered as an
  importable list (2026-09-16).** `StrapiShapes.isEmpty` asked whether a shape
  had columns, media or children, and a component field whose every named
  component failed the table search is still a child: `StrapiShapes.children`
  pushes one with `shapes: []` and a non-empty `unresolved`, so that the field is
  carried rather than dropped. `children.length > 0` was therefore true for a
  content type that could write nothing. The case is
  `api::pro-quicko-workspace-expertise`, seen on a real export before
  `StrapiComponents.byFields` landed: exactly one attribute, a repeatable
  component, unresolvable — so the list appeared on the plan with count 1, the
  run reported one entry written, and the entry was `{ expertise: [] }`. The only
  warning was the panel's "No table could be proved for …" note, sitting beside a
  row that looked like every other row. `isEmpty` now counts a child only where a
  table was proved for at least one of the components it names, and
  `StrapiInventory.read` pushes the content type onto `skipped` — the same answer
  it already gave a content type with no importable fields at all. Three things
  decided the shape of it. **Skipped is reported, not omitted:** the design note
  on `StrapiInventory.skipped` warns that a content type vanishing from the plan
  is the one an operator notices after the import, and the panel renders every
  skipped entry with its reason, so the note argues for this rather than against
  it — what it is actually about is the silent loss, which is the empty import.
  **The reason names the component uid**, via a new `StrapiInventory.emptyReason`
  branching on `StrapiShapes.unresolved`, because the two skips are different
  mistakes fixed in different places: relations and bookkeeping are silo's model
  meeting Strapi's and have no remedy, where an unresolvable component is this
  export failing to name storage that exists. The count goes in the reason too,
  since skipping is what takes it off the plan and "1 empty entry" and "3400
  empty entries" are the same bug and not the same loss. **A shape that is itself
  empty still counts:** a resolvable component with no scalar columns writes
  `{}` per item, and how many items there were is a fact the export holds, where
  an unresolvable one writes `[]` and holds nothing. The third option — keep the
  list on the plan and default its step's `include` to false — was rejected
  because `include` already means "the operator narrowed this import"
  (`ImportStep.include`), so silo's own verdict would be indistinguishable from
  theirs in a forty-row table, and ticking the box would still import the empty
  entries. The fixture gains trap 7, a content type whose one field is a
  component with no table and no content-manager record, so neither the name
  search nor `byFields` reaches one; `strapi-inventory.test.ts` pins both sides
  of the line — that content type is skipped with the uid and the count in its
  reason, and the same content type with one scalar added stays on the plan and
  imports as `{ headline: 'Direct tax', expertise: [] }` with the note. The two
  existing `expect(inventory.skipped).toEqual([])` assertions now name that one
  content type instead, which is what they were asserting anyway.

- **A Strapi component whose category was renamed imported as an empty list
  (2026-09-16).** `StrapiComponents` searched for a component's table with four
  matchers over its name — exact, singularised, prefix, and the shortened
  spelling — and every one of them assumes the uid and the table still share a
  word. Strapi writes a component's `collectionName` once, when the component is
  created, and never again: rename its category in the admin and the uid every
  reference now uses has nothing in common with the table still holding its rows.
  In a live `pro-quicko-workspace` export, `nature-of-business.test` is stored in
  `components_test_tests`, and the search returned `null` for it. The failure was
  not an error. The list appeared on the plan, the import reported one entry
  written, and the entry was `{ expertise: [] }` — five nature-of-business items
  and their sixteen nested skills gone, with the panel's "no table could be
  proved" note the only thing between an operator and content that had not
  arrived. There is now a **fifth tier**, `StrapiComponents.byFields`, reached
  only when all four name matchers fail: it proposes *every* component table and
  proves one by the component's fields, which `StrapiFields` reads from the
  content-manager configuration — a table accounts for a field when it has a
  column of that name, when its own `_cmps` table names it as a child, or when it
  is a media field of that uid, which lives in `files_related_mph` and so is a
  column of no table at all. Every field must be accounted for and exactly one
  table may survive, because this tier is name-blind: the `cmp_id`s of the
  renamed component in the test fixture are held by three other component tables,
  so the row-containment proof that carries the other four tiers has four answers
  here and no way to choose. An export with no content-manager configuration
  still resolves to `null`, which is the answer the search gave before. Two
  supporting changes: the candidate list now excludes a `components_…_cmps` that
  is the join table of another candidate — recognised by the table it belongs to
  rather than by its suffix, since a component named `cmp` would pluralise into
  one — and `StrapiDatabase.joinTable` is the one place a `_cmps` name is
  derived, since `StrapiShapes` imports `StrapiComponents` and the two could not
  share it between themselves. `StrapiIdentifiers.column` is the camelCase →
  snake_case transform both readers need, moved out of `StrapiShapes`. The
  fixture gains trap 6 for it, and `strapi-inventory.test.ts` pins both halves:
  the renamed table resolves and its entry arrives full, and deleting the
  component's content-manager record puts it back to an honest `unresolved`
  rather than a guess.

- **`@org-quicko/silo-client` failed every request in a browser unless the
  caller passed its own `fetch` (2026-09-16).** `Transport` kept
  `options.fetch ?? fetch` in a field and called it as `this.fetchFunction(...)`,
  which is a method call, so `this` inside `fetch` was the `Transport`. Browsers
  enforce the receiver on WHATWG `fetch` and throw
  `TypeError: Failed to execute 'fetch' on 'Window': Illegal invocation`; Node's
  undici does not, so the whole server side, every unit test (all of which pass
  `StubFetch`) and the admin UI (which passes a fetch of its own to catch a 401)
  were unaffected, and only a browser consumer taking the default ever saw it.
  The default is now `globalThis.fetch.bind(globalThis)`, and a runtime with no
  global `fetch` is refused at construction with a message naming
  `SiloOptions.fetch` rather than crashing on the bind. `execute` reads the
  function into a local before calling it, so the `Transport` is never the
  receiver even if a caller hands over an unbound `window.fetch`.
  `NetworkError`'s message now carries the cause's own message in parentheses:
  the rejection was reported as "the request never reached the server", which
  was true and pointed at the network rather than at the call, and a `cause`
  chain is printed by some consoles and by no log line. Three tests in
  `test/transport/transport.test.ts` cover the receiver: the default's is the
  global, a supplied fetch that refuses any receiver but the global still works,
  and a runtime without `fetch` throws by name.

- **A Strapi import is one operator's, not the instance's (2026-09-16, D68).**
  The importer's panel kept one staged database, one plan and one job history for
  everybody, in one staging directory, so a second upload swept the first and
  `DELETE /files` reached a stranger's run. Worse, `POST /imports` re-reads the
  current inventory and `ImportSteps.read` only refuses a plan whose list ids are
  absent: two exports of the same Strapi share every id, so one operator's plan
  could validate against another's database and import their rows. `ImportSession`
  (`src/worker/`) now holds the `SourceStore`, `UploadStore`, cached inventory and
  `ImportJobs` of one caller, under `work_dir/sessions/<key>`, keyed by
  `request.caller.id` — the only identity a plugin is given, and the only one that
  outlives a panel reload, since the panel's iframe has an opaque origin and no
  storage. Two people sharing an API key share a session. `RunningTargets`
  (`src/import/`) claims every `project/env/collection` a run writes and refuses an
  overlapping run by name, with at most three imports at once; `ImportJobs` keeps
  one at a time per operator. New `session_ttl_hours` (default 24) with a
  half-hourly janitor deletes a session nobody returned to, skipping one whose
  import is in flight, and activation adopts the sessions on disk and removes the
  pre-session staging. The panel says the staging is yours and when it goes.

- **The Docker image builds the client, and each stage copies only the
  workspaces it needs (2026-09-16).** `docker build` stopped at the UI stage's
  install: `workspace "@silo/admin" depends on workspace
  "@org-quicko/silo-client" (packages/silo-client), which is listed in bun.lock
  but not on disk`. The stage now copies the client's manifest before
  installing, then its `src/`, both tsconfigs and `tools/emit-cts-types.ts`, and
  runs the client's own `build` before the admin's, since the admin resolves
  the client through its `dist/` exactly as the release build does. The runtime
  stage failed the same way, but only because it copied the admin's manifest to
  satisfy a rule Bun no longer has: 1.4 skips a workspace `bun.lock` lists and
  the context lacks — the two plugins were never copied and never broke
  anything — and aborts only when a workspace that *is* present depends on it.
  So each stage copies the manifests of what it installs and of what those
  depend on, and nothing else: the UI stage drops the server's and the
  scaffolder's, the runtime stage the admin's and the scaffolder's, and
  `--filter '!@silo/admin'` goes with the admin's manifest. The runtime installs
  the same 16 packages either way and holds no trace of the client. A new
  dependency of the admin's still needs adding to the UI stage; an unrelated
  workspace needs no Dockerfile change. Verified by replaying the Dockerfile's
  `COPY` and `RUN` steps on the host with Bun 1.4.0 and serving from the result
  (healthcheck `200`, admin UI served); no Docker daemon was available, so
  `docker build` itself has not run.

- **The client is built before anything resolves it (2026-09-16).** The
  v1.1.0 release failed in `verify`: `@org-quicko/silo-client`'s `exports`
  point at its gitignored `dist/`, which a fresh checkout does not have, so the
  two admin suites that import it at runtime (`variable-hints`, `search-api`)
  could not load it. It passed locally only because a `dist/` from an earlier
  build was lying around, and the admin's `tsc -b && vite build` in the
  `build` job would have failed on the same missing directory next. `verify`
  now builds the client before `bun test`, and `BuildBinary.buildUi` builds it
  before the admin, so `bun run build` still works from a clean clone and the
  release still runs the local recipe. The admin keeps consuming the built
  package, the same artifact a published consumer installs, rather than its
  source.

- **Environment copy can select and inspect its changes (2026-09-16).**
  `selection` narrows a copy to source collections or merge-only entry ids,
  with both route and service validation before writes. Scoped dry runs add a
  bounded `scope_copy` preview: schema action and totals per collection, then
  paged action-labelled entries. The importer supplies the decisions for both
  preview and apply, and destination deletion ids stay redacted without a
  destination read claim. The environment transfer UI states the fixed sidebar
  destination, offers one server-backed source-scope search and a compact
  selected-transfer list with exact-id lookup,
  and loads raw source payload only when a preview entry is opened.

- **Projects and environments have inline search in the server browser (2026-09-16).**
  Each column filters its loaded names through a compact `ColumnSearch`, with
  case-insensitive substring matching, a matching/total count, a clear button,
  and a distinct no-match message. Escape clears a nonempty field before the
  modal can close. Parent scope changes reset the relevant search and create
  form through keyed columns; creating an item clears its search to reveal it.
  Selection is independent of filtering, and no search request is made.

- **The file behind a media asset can be replaced in place (D67, 2026-09-15).**
  Changing the file a reference points at meant deleting the asset and
  uploading a new one, which breaks every reference and every URL — the one
  operation stable-id addressing exists to make possible. `POST
  /api/media/{id}/content` takes a multipart `file` and swaps the bytes:
  `size`, `hash` and `content_type` are re-derived, `rev` and `updated_at`
  move, and the id, the `silo://media/<id>` reference, the URL, the filename,
  the folder and the tags all stay, with no entry rewritten. **The blob key
  does not change**, which is what makes it cheap: silo's own route is
  `/media/<id>` and survives anything, but a bucket-backed instance addresses
  objects by key (D58), so re-keying would move the public URL out from under
  whoever already holds it — and staying put keeps the pre-D23 `blob:` usage
  token matching, leaves `reconcile` nothing to adopt or report, and leaves no
  second object to clean up, so there is no staged marker and no saga. The
  price is that the **extension may not change**: the key's suffix comes from
  the filename at upload and is the visible tail of a bucket URL, so a `.png`
  asset takes a `.png` replacement and converting a file is a new upload. The
  library's allowlist is checked here as it is at upload and at rename.
  **Authority is two asks.** `media:replace` is a new fixed claim because
  `media:create` is carried by the `write` preset, so gating on it would let
  every integration that uploads its own files overwrite anybody else's
  anywhere in the instance-global library; unlike `media:purge` (D65) it *is*
  in `manage`, because replacing a stale asset is ordinary content work and
  pricing it at `root` would put editors in the account D38 says to use least.
  On top of that, `entries:update` at every scope that actually refers to the
  asset — D49's gate reused rather than a looser one invented, since a
  force-delete resolves a reference to `null` and a replace resolves it to a
  different file, and the replace is the *less* visible of the two. So
  `MediaForceDeletePermissions` is now `MediaContentPermissions`,
  `RouteAuth.requireForcedMediaDelete` is `requireMediaContentAuthority`
  (with "with force" moved into the `operation` phrase its callers pass, since
  replace has no such flag), `MediaService.forceReach` is `contentReach`,
  `MediaForceReach` is `MediaContentReach`, and the admin's
  `MediaForceAvailability` is `MediaContentAvailability`. Bytes are written
  before the record, as an upload already does and for a sharper reason —
  `MediaReconciler` *prunes* a record whose blob is gone — so a crash in the
  window costs a stale `ETag` until a retry and never a lost reference.
  `FsBlobStorage.put` now writes a temp sibling and renames over the key: a
  plain `writeFile` truncates first, which was harmless while every key was
  written once and is a truncated *catalogued* asset once overwriting is
  ordinary, and `reconcile` checks that a blob exists rather than that it is
  the one the record describes. The read path needed no change at all —
  `/media/<id>` stopped being `immutable` back in D23 precisely because "what
  that id points at can be replaced", and its `ETag` is the record's hash.
  Client: `MediaAsset.replace()`, with `MediaFile` now holding the
  blob-and-filename derivation `Media.upload` had inline. Admin: a Replace
  action in the tile menu and on the list row (whose action column is sized
  for six now), `ReplaceAssetDialog` and `useMediaReplaceFlow`, which reads the
  referrers *up front* rather than after a refusal — a replace is never refused
  for being referenced, so there is no second dialog to learn it from — and
  `MediaExtension`, a describing-only restatement of the server's extension
  rule for the file picker's filter and label.

- **A media dialog reports its own refusal, inside itself (2026-09-15).**
  Renaming a file to a name the library will not take — dropping the extension,
  say — answered in the page's error banner *behind* the open dialog, which
  stayed open, unchanged, with the Save button live. From where the reader was
  looking, nothing had happened. `ModalError` (`components/modal/`, beside
  `ModalBody` and `ModalActions`) is now the one line a dialog says that in,
  and `DangerConfirm` uses it in place of the local `.error` it had. The
  library's dialog-driven writes stopped pushing into the banner and return the
  message instead: `rename`, `createFolder` and `moveItems` answer a
  `WriteOutcome` (`null` when it worked, the message when it did not), and
  `RenameFolderOutcome` became a tagged union so its `error` arm can carry one
  — `MediaRenameOutcome` gains `message` beside `closes` and `mergeOffer`, and
  a conflict still says nothing, because the merge offer is its answer.
  `useMediaRenameFolderFlow` and `useMediaMoveFlow` each hold an `error`
  cleared on open and on every attempt, the shape `useMediaPurge` already had.
  The banner keeps what belongs to the page: a listing that would not load, and
  the delete outcomes that outlive their dialog. A refused write now leaves the
  dialog open **with the reason in it**, and only a success closes one.

- **Copying a link says so in both layouts (2026-09-15).** The grid tile's copy
  button raised the toast and ticked itself; the list row's copied silently, so
  the same click looked like it had failed. The four lines behind that
  acknowledgement existed three times over and had drifted in the fourth place
  that needed them. `useCopyToClipboard` is now the single copy: it writes,
  toasts, and holds a tick for 1.5s, and `MediaCard`, `MediaRow` and
  `MediaPreviewDialog` (both its Copy URL and its Copy text) all read from it.
  The list row gains the tick it never had.

- **Renaming and moving are two actions in the media library, and a move is
  browsed (2026-09-15).** One dialog answered both questions for a file (a name
  field and a folder field) and both for a folder (a single New path field), so
  the only way to move anything without dragging it was to type a path — a path
  whose existence nothing checked, in a field that could not say a folder cannot
  be moved into itself. The two questions now have their own controls. Rename is
  one field and stays in place: `RenameAssetDialog` takes the file name,
  `RenameFolderDialog` takes the folder's *name* and rebuilds the whole path
  from the parent it keeps, so the merge-on-collision offer D49 added still
  fires on a sibling name and never on a typo elsewhere in the path. Move opens
  `MoveToFolderDialog` — the library's folder list as a tree, expanded on the
  branch the items are in, with a disclosure arrow and a name button per row
  rather than one nested in the other, since expanding a folder and choosing it
  are different answers. Every destination the move cannot take is disabled with
  the reason on the row, off the same `validateMove` a drop already used: a
  folder into itself, into its own subtree, or the folder the items are in
  already. `MediaFolderTree` (new, pure, tested) is the flat list shaped into
  that tree — each level sorted, an unnamed ancestor created rather than
  orphaning what sits under it — and `MediaPath.child` is the one spelling of
  "name inside parent" that rename, move and New folder now share instead of
  three copies of the same ternary. `useMediaMoveFlow` grew the second entry
  point rather than a second hook: `targetFolder` is a string for a drop
  awaiting confirmation and `null` for the picker, the same
  one-shows-at-a-time shape `useMediaDeleteFlow` and `useMediaRenameFolderFlow`
  already take. Drag and drop is untouched, and `MoveMediaDialog` stays what it
  was — a drop names its destination, so it is confirmed rather than chosen.
  Move is reachable from the tile menus, both list rows, and the selection bar,
  which is where a multi-item move lived only as a drag before. The list view's
  action column widens to 172px for the fifth button a file row now carries.

- **An entry form states its id whole (2026-09-15).** The ULID was elided in
  both places the page printed it — `Formatters.shortId` in the breadcrumb and
  again in the rail's SYSTEM block — so reading an entry's id meant hovering for
  a `title` or opening the network tab. The crumb now carries the whole ULID,
  and the rail states every fact in full: `Formatters.fullDateTime` gives
  `created` and `updated` an absolute local timestamp in place of `Sep 10` and
  `5d ago`, and each of the four rows gains a `CopyIconButton`
  (`components/buttons/`) — icon-only, 20px, because the labelled `CopyButton`
  would outweigh the value it sits beside in a 320px rail. What a timestamp
  *copies* is the ISO string the API stores, not the words on screen: that is
  the form a filter or a request takes, and the value's `title` carries it so
  the difference is never silent. The row keeps its one-line rhythm — the key
  holds its width, the value wraps rather than truncating — and a 26-character
  id still lands on one line at the rail's 276px of content. `Breadcrumb` gains
  `flex-wrap: wrap` — the one change outside the page, and the id is what forced
  it: an unbreakable 26-character crumb in a row that cannot hold it makes the
  *other* crumbs shrink, and `com-quicko-event` came apart into three stacked
  syllables at phone width. Everywhere else the rule is inert, since nothing
  wraps until a row would otherwise be squeezed. Deliberately local
  to this page: `shortId` remains on list rows, search results and the delete
  dialog's subject, where the collection and the row around it already name the
  entry, and this is the one screen where the id is the subject itself.

- **Emptying the media library needs a claim of its own (2026-09-15).** D65.
  `POST /api/media/purge` now asks for `media:purge` in addition to
  `media:delete`. D49 shipped purge behind `media:delete` alone, reasoning by
  analogy with the bulk delete it was built on top of, and the analogy does not
  hold at the claim level: `ClaimPresets.Fixed` hands `media:delete` to both the
  `write` and the `manage` preset, so the one request that ends every asset in
  the instance was behind the claim an ordinary upload integration is minted
  with. Purge is not a larger bulk delete — it takes no id list, has no undo,
  and reaches files the caller never uploaded. `media:purge` joins
  `FixedClaim`, `ClaimVocabulary.FixedClaims` and `ClaimWords.fixed`, and is
  carried by **no preset but `root`**: the fourth claim to take that shape after
  `media:configure` (D45), `settings:configure` (D47) and the
  `plugins:grant`/`plugins:enable` pair (D34), and the first of them that is not
  about writing `silo.toml`. A named claim rather than a hard-coded
  `Claims.Root` check on the route, because root-only-by-preset and
  root-only-by-construction are different promises — an operator can still
  delegate purge to one key instead of minting a second root credential, and the
  claim reference, the key editor's capability toggles and the audit trail all
  describe it with no second vocabulary. **Both claims, not one**, on
  `POST /api/media/reconcile`'s shape: purge *is* a delete, so `media:purge`
  alone purges nothing and cannot become a side door around `media:delete`;
  `media:delete` is checked first, so a key holding neither is told about the
  claim it more likely meant to have. The admin mirrors it exactly —
  `MediaLibraryView`'s `canPurge` is `canDelete && Claims.has(claims,
  Claims.MediaPurge)`, so the head menu's "Purge library" item is hidden from a
  key the route would refuse, which is the rule the admin already states for
  every delete button; the key editor gains a Purge toggle in its Media group,
  flagged for a second look like Delete and Configure storage are. `media:purge`
  is deliberately **not** added to `PluginForbiddenClaims`: a plugin holding
  `media:delete` can already end every asset one request at a time, so purge
  hands it convenience rather than reach, and that list is reserved for grants
  that do not mean what they say. The `media-purge.test.ts` case that proved the
  D49 force check now mints both claims, so what it refuses is still the force
  check and not this new gate.

- **A claim's scope segment can be a name prefix (2026-09-15).** D64.
  `collections:acme*/prod/*:entries:read` reaches every project whose name
  begins `acme`, including ones created later, so "this team owns the `acme-`
  namespace" is expressible without handing over `*`. That comparison is the
  whole case for it: a prefix pattern does not compete with enumerating the
  scopes you can see — the Presets tab's multi-scope list already makes that two
  clicks — it competes with `*`, which was previously the only claim covering a
  project that does not exist yet. On that framing it makes the *safer* grant
  expressible for the first time. Three or more literal characters then a
  trailing `*`, and nothing else: `a*` is `*` in disguise, and general globs
  would turn `canDelegate` from a prefix test into regex language containment,
  which is decidable and unreadable. The floor lives in
  `ClaimGrammar.PrefixSegment` rather than in a check after it, so an
  under-length prefix is unknown grammar rather than a valid-looking claim
  refused by a second rule elsewhere. Delegation is prefix containment: `ac*`
  covers `acme` and `acme*`, and neither `a*` nor `*`. `ClaimRewrite` gains a
  third branch — a pattern is never rewritten, and is reported as
  `patternAffected` only when the rename carries the entity **across the
  pattern's edge** (`dev`→`prod` loses it, `prod`→`devops` gains it,
  `dev`→`devel` moves nothing), because without it adding patterns would have
  reintroduced the silent authority move D51 exists to prevent. In the admin,
  patterns are refused by both guided tabs and live only in Custom, where
  `PatternPreview` says what each matches today beside the sentence that it also
  matches whatever comes later; summaries spell one out (`every project starting
  acme`) rather than printing it raw.

- **One `ClaimSegment`, six callers (2026-09-15).** D64, landed first and on its
  own, with no behaviour change. Matching a claim's scope segment was written
  out six times — `ParsedClaim.coversScope`/`matchesScope`,
  `SearchService.intersect`, `SqliteSearcher.accessPredicate`, `ScanSearcher`,
  the `/api/projects` visibility filter, and the admin's plugin-grant narrowing
  — and while a segment was only ever `*` or a literal, six copies of
  `held === "*" || held === value` were each trivially right. The prefix patterns
  above make the rule non-trivial, and six independently-written answers to a
  non-trivial authorization question is six chances for one to be wrong in the
  permissive direction. The codebase already refuses a second claim *parser* for
  this reason; a second claim *matcher* is the same hazard one layer down. The
  SQL fragment is built there too, so the search index cannot answer a matching
  question differently from `ParsedClaim` — a plan that reads one row too many is
  an authorization bug no 403 will ever reveal. It uses `GLOB`, never `LIKE`:
  `LIKE` is case-insensitive for ASCII, which would quietly widen every pattern,
  and its `_` wildcard is a character ids are allowed to contain.

- **An API key can be edited (2026-09-15).** D63. `PATCH /api/keys/{id}` takes
  `{label?, claims?}` and replaces the claim list outright, since a merge cannot
  express removal; `hash`, `prefix`, `owner` and `parent_id` stay unreachable,
  because an edit that could move any of them would be a way to mint a
  credential without minting one. Gated on `keys:create` rather than a claim of
  its own — whatever list it writes, the caller could have minted a key carrying
  it — and bounded by **two** `canDelegate` checks, against what the target
  holds *now* (revoke's bound, D37: without it the narrowest key holding
  `keys:create` rewrites the root key down to its own and locks the instance
  out) and against what it is being given (minting's). A key narrows itself
  freely and cannot widen itself, since a claim list always covers itself. A
  managed plugin key is refused, naming `silo plugin grant`. Descendants are
  **not** re-bounded when a parent narrows, because a minted key is bounded by
  its minter's authority at the moment of minting and by nothing afterwards
  (D38), and re-bounding here would make revocation and editing two different
  theories of `parent_id`. New audit action `key.update` carries
  `label_from`/`label_to` and `claims_from`/`claims_to` — both sides, because
  "what did this key lose when it stopped working" is the question an edit
  creates and nothing else answers, the holder having been told nothing.
  `KeyView` gains `updated_at`, the CLI gains `silo keys update`, and the
  client's `RouteInventory` gains the route (its contract test caught the
  omission).

- **The key form is three tabs, and does double duty as the edit page
  (2026-09-15).** D63. The form was a *sentence* — one reach, one role — and a
  sentence cannot say "acme/prod and beta/prod", so everything it could not say
  had gone behind an Advanced disclosure that was by now a wall of toggles with
  a raw editor at the bottom that paused the controls above it. The disclosure
  was the tell: a mode pretending to be a detail. Presets is a role over one *or
  more* scopes, Advanced is every leaf claim with the nine collection
  permissions per scope block and the unscoped capabilities kept outside them,
  Custom is CodeMirror plus a claim reference derived from `ClaimWords` and
  `HookNames`. `KeyReach` and the four-option reach control are gone: a scope is
  now a list of project/environment rows, which says everything the four
  reaches said (they were only ever the four combinations of two independent
  binary choices, D19) and also says the thing they could not. What makes three
  editors over one value honest is the part that did not exist before — the
  inverse. `KeyPlanReader` reads a claim list back into a tab's state,
  `KeyClaimFit` decides which tab can hold it, an existing key opens on the
  widest tab that reproduces it exactly, and a switch that would lose a claim is
  **refused with the claim named** rather than approximated. Hook claims and
  prefix patterns are the two shapes no control produces — a hook is a plugin
  authority a key gains nothing from, a pattern covers scopes no picker can list
  — so both live only in Custom. `NewKey.tsx`, `NewKeyReach.tsx`,
  `RawClaimsEditor.tsx`, `use-new-key-form.ts`, `new-key-plan.ts` and
  `key-reach.ts` are gone; `NewKeyCapabilities`, `NewKeyReview` and
  `NewKeySecret` are renamed to `InstanceCapabilities`, `KeyReview` and
  `KeySecret`, since none of them is about newness any more.

- **Issues arrive on a form (2026-09-15).** `.github/ISSUE_TEMPLATE/` adds
  `bug_report.yml`, `feature_request.yml` and `config.yml`, GitHub issue forms
  rather than the older Markdown templates, because a Markdown template is a
  suggestion and a form field is a gate. The bug form requires only what the
  first reply would have to ask for anyway and what the answer cannot be given
  without: steps, expected against actual, `silo version`, how silo was
  installed, the platform, and which area of silo it is. The storage driver,
  logs, a `silo.toml` with secrets removed, and screenshots are optional, so a
  report that has most of it still gets filed. The feature form asks for the
  problem before the solution, and links `IMPLEMENTATION.md` in its header:
  silo's stated bar is that it stays small, so a request that argues with a
  decision should say which one. The `Area` dropdown is duplicated across both
  forms because GitHub issue forms have no include; the two lists must be
  changed together. `config.yml` leaves **blank issues enabled**, which is the
  one place this set departs from what large repos do. They disable it and send
  everything else to Discussions; Discussions are off here, so disabling it
  would send a question or a documentation typo nowhere. Its contact links
  cover the exception that must never be a public issue, a vulnerability, which
  goes to private advisories (already enabled on the repo), and the general
  case, which goes to `resources/guide/`. The labels applied on submit, `bug` and
  `enhancement`, are ones the repo already carries: GitHub silently drops a
  label that does not exist, so a form is a bad place to name a new one.

- **The client's README documents the client that exists, and its examples are
  MovieSpace (2026-09-15).** The Errors section still called `draft.save()` and
  `draft.refresh()`, both deleted by D62 — the snippet a reader reaches for
  while something is already failing, and it would not have compiled. It now
  shows the conflict path the client actually has: catch `ConflictError`, read
  again for the current revision, `replace` with that. The examples move from
  `acme`/`posts` to `moviespace`/`movies`, a small film database, so the field
  names mean something as they are read (`year`, `genres`, `trailerUrl`)
  instead of standing in as nouns. `test/examples.test.ts` moves with them: its
  only reason to exist is that the README's blocks compile and run, so a domain
  it no longer shares is a claim it quietly stops making, and it now also pins
  the nested `director.name` path the filter section promises. The prose keeps
  the READMEs' rule against em dashes and splits the sentences that needed a
  second reading; the structure and the reasoning in it are unchanged.

- **A media hit in the search bar lands on the asset again, rather than merely
  near it (2026-09-15).** D49 gave `Routes.media` a `folder` argument, and the
  palette's media link was moved onto it — dropping the `?q=` that had been the
  address. The library has no per-asset URL, so the search *was* how the link
  pointed at one thing: opening `/media/brand` unfiltered put the reader back to
  hunting through everything beside the file they had just found, which is the
  hunt the palette had finished for them. The link now carries both —
  `/servers/:sid/media/brand?q=logo.png` — and `MediaFilter` ands the folder
  clause with the filename `contains` server-side, so the asset's own directory
  opens with the asset in view. The preview dialog wired in alongside the
  regression (`Shift`-`Enter`, or the row's Preview button) is component state
  and not a route, so it makes no asset addressable and replaces no link; the
  media route is still `{ view: 'media', serverId, folder, q }`. Found as a
  failing test rather than by reading the diff: the change rode into a commit
  about the client's release workflow, which is where a UI regression is least
  likely to be looked for. `palette-results.test.ts` had asserted the pre-D49
  href through `toContain('/media?q=logo.png')`, a fragment that stayed true
  while only the query mattered and said nothing about the folder; it now
  asserts the whole URL, like every other href assertion in that file.

- **An entry is the wire's own flat row, and a reserved field name is refused
  where data enters rather than deleted on the way out (2026-09-15, D62).**
  Found by printing a row: `console.log(entry)` showed the instance's API key,
  because `ResolvedEntry` held an `EntryContext` holding the `Transport` and
  TypeScript's `protected` is erased at runtime. **Client, 1.0.1:**
  `ResolvedEntry`, `EntryBase`, the `Entry` class, `EntryMapper` and
  `EntryPayload` are deleted; a read answers `Entry<Fields> = Fields &
  EntryEnvelope`, the response exactly as it arrived. `collection.editable`,
  `edit()`, `entry.save()`, `refresh()`, `delete()`, `toJSON()` and
  `entry.fields` go with them: writes are `posts.replace(id, rev, fields)` and
  `posts.delete(id, rev)`, and the raw read survives as `{ variables: "raw" }`
  on `get`/`list`/`all`/`pages`. **Server:** `EntryUtils.toApiResponse` stops
  deleting `id`, `rev`, `seq`, `created_at` and `updated_at`;
  `CollectionService.putSchema` refuses a schema declaring one and
  `SchemaValidator.validateEntry` refuses an entry carrying one. The second is
  what makes it a guarantee: Ajv runs `strict: false` and JSON Schema admits
  undeclared properties, so a schema-time check alone still let a plain `POST`
  store an `id` and make the entry unaddressable. `ReservedFieldNames` moves to
  `@silo/shared` as the single list, and the client's copy and its create-time
  `console.warn` are gone. The response is built envelope-last and ordered
  envelope-first so an entry stored before the guards stays addressable.
  **Admin:** the two reads move to `{ variables: 'raw' }`, `toJSON()` calls
  drop, and `EntryMapper.fromApiEntry` stops destructuring `collection` off
  the flat shape, which had been swallowing a user field legitimately named
  `collection` that read fine over curl.

- **The client publishes as `@org-quicko/silo-client`, matching the GitHub
  org its own `package.json` already named in `repository` and `homepage`
  (2026-09-15).** D61 shipped it unscoped; every place that has to agree with
  the published name moved with the scope — the package's own `name`, the
  workspace dependency in `apps/admin/package.json`, every import under
  `apps/admin/src/api/` and `ApiGuide.tsx`, the consumer snippets in
  `README.md` and `tools/packaged-tests.ts`, and the `npm view`/`npm install`
  lines in `release-silo-client.yml`. The directory (`packages/silo-client`),
  the release tag prefix (`silo-client-v*`) and the workflow's own file name
  are unaffected, since none of the three is the npm name.

- **The client releases on its own tag, to npm and nowhere else
  (2026-09-15).** `.github/workflows/release-silo-client.yml` publishes
  `packages/silo-client` from a `silo-client-v*` tag. It is deliberately not
  part of silo's release: the two versions answer different questions — one is
  what `silo --version` prints and what a formula and an RPM are named for, the
  other a compatibility promise to somebody's `import` — and tying them would
  churn a library version on every silo patch while making a client fix wait
  for a binary release to carry it. `v*` cannot match `silo-client-v*`, so
  `release.yml` never sees the tag and a client release builds no executables
  and touches no tap.

  The version gate reads the *package's* manifest, not the root's, and
  `tools/set-version.ts` leaves that one file alone — the single omission in
  its list that is a decision rather than a gap, now said so in the comment
  above it. A pre-release publishes under the `next` dist-tag, which is the
  rule `release.yml` already applies to the Homebrew tap and for the same
  reason: `npm install silo-client` must not hand somebody a release candidate.

  The gate before publishing is the package's own `test:packaged` rather than a
  second recipe that only exists on tags — build, `npm pack`, `publint`,
  `attw --pack`, then the tarball installed into throwaway Node ESM, Node
  CommonJS and Bun consumers (§14.8) — and `npm publish` runs the package's own
  `prepublishOnly`, so the artifact is built by the script a maintainer runs
  locally. The upload carries npm provenance, which is what `id-token: write`
  is for. A version already on the registry fails before the build with a
  message naming the fix, since npm's own refusal names nothing.
  `workflow_dispatch` runs the whole thing and stops at
  `npm publish --dry-run`: the rehearsal that matters for a package is npm
  accepting the tarball, and that is where a manifest it will not take should
  be found rather than after a tag is pushed. One secret, `NPM_TOKEN`.

- **A published TypeScript client, and a resolved read that cannot be saved
  (D61, 2026-09-10).** `packages/silo-client`, published as `silo-client`: a
  typed, object-oriented client for the data half of the API, zero runtime
  dependencies, one bundled artifact per module condition. The path is the
  object graph and every handle is a value object, so
  `silo.project("acme").environment("prod").collection<Post>("posts")` makes no
  request. No default scope: a client that guesses `default/prod` reads the
  wrong environment silently.

  The decision the rest is arranged around is that **a resolved read is not
  editable**. Resolving `{{NAME}}` is the default on the way out (D57) and must
  stay so, which makes the default read the wrong thing to write back, so
  `get` answers a `ResolvedEntry` with **no `save()`** and `edit` reads raw and
  answers an `Entry` that has one, with `collection.editable` holding that
  whole read surface for a tool editing more than one entry at a time. Writes
  always send `?variables=raw`, so a create echoes what was sent rather than a
  snapshot of what it meant today. There is no client-wide mode: the first cut
  threaded the choice as a type parameter from `Silo` down into
  `CollectionHandle<Fields, Mode>`, which made it the most prominent thing in
  the API in exchange for one construction-time setting, and a runtime option
  without the parameter would have `get()` claim a `ResolvedEntry` while
  holding raw data.
  An entry owns its revision, `save()` adopts the one it gets back, and a
  second overlapping save on one instance is refused locally.

  Pagination navigates by **the window the server answered**. This corrected a
  belief the plan had asserted and never checked:
  `QueryUtils.normalizeQuery` clamps a `limit` over 500 and replaces a
  nonpositive one with 50, silently, so paging by a requested 900 would have
  stepped over 400 entries a page. `entry.fields` was the other one: it
  prevents collisions with the client's members, not the wire's, because the
  server deletes user fields named `id`, `rev`, `seq`, `created_at` and
  `updated_at` before answering and no client can reconstruct them.

  **Three documentation gaps closed on the way through.**
  `resources/guide/http-api.md` was missing `GET /api/media/folders`,
  `POST /api/media/folders` and `GET /api/media/{id}/usages` from its route
  table, and `media_in_use` from its error list. That is why `RouteInventory`
  is checked against the server's own route registrations rather than against
  the guide: a drift guard reading a document that can be incomplete is false
  confidence.

  **Two broken artifacts that every unit test passed.**
  `"sideEffects": false` made `bun build` tree-shake a re-export-only entry
  point to nothing, emitting a 0.9 KB bundle that exported names it never
  defined and failed on `import()`; the field is now deliberately absent, since
  bun offers no way to ignore the annotation while bundling. And extensionless
  relative imports, fine under `bundler` resolution, emitted declarations that
  `node16` consumers reject outright, so every relative import in `src/` now
  carries a `.js` extension and `tools/emit-cts-types.ts` mirrors the whole
  declaration tree to `.d.cts` rather than copying the entry alone. Both
  conditions are now verified by typechecking a real `.mts` and `.cts` consumer
  against the packed layout with `skipLibCheck` off.

- **`base_url` names silo, so it always takes silo's route (D60, 2026-09-09).**
  D58 split a media URL into a host `[media] base_url` chose and a path shape
  the blob store chose. That reads well and is wrong in the ordinary case: the
  ordinary reason to set a base is to name *this instance*, behind a proxy or on
  a custom domain, and on a bucket-backed instance the split produced
  `<base_url>/<blob key>` — a well-formed URL for a path silo has no route for.
  Reported as `https://api.silo.quicko.company/01M22SYER7YVA4EVKGXPJBPPBV.jpg`,
  with every image in the media library broken.

  `base_url` alone now decides, and there are two shapes. Set, it is
  `<base_url>/media/<id>`, with whatever domain **and path** was given kept and
  `/media/<id>` appended, so an instance published under a prefix names that
  prefix. Unset with a bucket serving its own objects, it is
  `<bucket root>/<blob key>` — silo out of the read path, the one shape that is
  not `/media/<id>`. Unset otherwise, `<request origin>/media/<id>`. What this
  gives up is a CDN in front of the *bucket*, which `base_url` could express and
  no longer can; a CDN in front of *silo* still works, and a CDN over a bucket
  that rewrites nothing can be pointed at the bucket directly. The validator's
  doc comment claimed a base carrying a path was refused — it never was, since
  `new URL` rejects only a relative base — so it now says what the code does and
  what this relies on.

  **The admin stops writing the same rule four times.** `MediaFileUrl` was the
  only call site that checked whether `asset.url` was already absolute before
  joining it to the server URL. `CellValue` and `MediaPickerDialog` joined
  unconditionally, so `${server}${asset.url}` became
  `http://localhost:8090https://api.example.com/media/…` the moment a base or a
  bucket was configured, and `MediaValue.previewUrl` assembled its own
  `<server>/media/<id>`. All four now go through `MediaFileUrl`: `of` for a
  caller holding a catalog record, which uses the URL the server already
  answered with, and `forId` for the entry form, which holds a stored
  `silo://media/<id>` and no record — always silo's own route, since silo serves
  `/media/<id>` whatever it advertises. It has its own tests now, including the
  concatenation that was shipped.

- **A private bucket can decline the bucket URL it cannot serve (D59,
  2026-09-09).** D58 moved the shape of a media URL onto the blob store, which
  was right, but it treated the *derived address* as proof of a *granted read*.
  Those are different facts and only the first is in the client's options: a
  bucket policy is what allows an anonymous GET, and silo's credentials say what
  silo may write. So a deliberately private bucket got links resolving to S3's
  `AccessDenied` and no setting to refuse them.
  **`[blob_storage] public_read = false`** is that setting, and it is the only
  thing that keeps silo in the read path; it rides the same rails as
  `force_path_style` end to end (`SILO_BLOB_S3_PUBLIC_READ`, the
  `[blob_storage]` reader and writer, `MediaStorageSettings.Fields`, and a
  **Serve files from the bucket** toggle on Settings → Media Library), and
  `S3PublicUrl`'s four addressing forms are untouched.

  **It defaults to on**, so a configured bucket is linked to exactly as D58
  intended and an S3-backed instance needs nothing set to hand out S3 URLs. The
  first cut of this defaulted it *off*, reasoning that a wrong `true` breaks
  every link while a wrong `false` merely costs a hop through silo. That is
  sound about failure modes and wrong about intent: it made a configured bucket
  go on being proxied, which is what configuring it asked silo to stop doing,
  and it silently reverted D58 for every existing S3 instance. The toggle grants
  nothing either way, so the admin's help and the guide name the policy
  (`s3:GetObject` to `*`) rather than implying otherwise — a bucket with only
  Block Public Access switched off still refuses every read, which is the state
  this was reported from. Setting `acl: "public-read"` on upload was considered
  and refused: Bun exposes it, but a bucket with ACLs disabled (`Object
  Ownership: bucket owner enforced`, the modern default) answers
  `AccessControlListNotSupported`, trading broken reads for broken writes.

- **The schema editor's Code tab no longer blanks the admin (2026-09-09).** Two
  copies of `@codemirror/state` were reachable from one file: `SchemaEditor.tsx`
  imports `@uiw/react-codemirror`, which resolved to 6.7.2, and
  `@codemirror/lang-json`, which resolved through `@codemirror/language` to
  6.7.1. CodeMirror checks extension identity across that boundary, so
  `jsonLang()`'s facets were unrecognizable to the editor state that received
  them and `EditorState.create` threw on mount — which is why only that one tab
  died, and why it took the whole app with it. `node_modules` had also drifted
  from `bun.lock` (two `@uiw/react-codemirror` variants, `@codemirror/view` at
  both 6.43.9 and 6.43.10). Root `overrides` pin `@codemirror/state` and
  `@codemirror/view`, and a clean reinstall leaves exactly one of each; the built
  bundle now carries a single copy of the state module.

  Behind it, **`ErrorBoundary`** wraps the app in `main.tsx`, because a render
  error taking the whole screen white with no way back but a reload is a failure
  mode worth not having again, whatever throws next. It shows the thrown message
  and offers *Try again*, which remounts the subtree by changing its key, before
  *Reload*, which always works.

- **One media URL, derived from the store; `media:read` retired (D58,
  2026-09-08).** A media URL was assembled from two settings that could
  disagree, and they did. `[media] base_url_target` named whether `base_url`
  stood in front of silo (`<base>/media/<id>`) or in front of the bucket
  (`<base>/<blob key>`), which is a question `[blob_storage]` had already
  settled — so an instance moved to a bucket kept answering `server`, and
  `GET /api/media` listed a relative `/media/<id>` for the very asset
  `GET .../entries` answered a bucket URL for. The media library previewed one
  link and a consumer of the API followed another.

  The setting is gone. `BlobStorage` grows an optional **`publicRoot()`** — the
  URL root a blob key is appended to, or `null` where the store has no public
  face — because how an object is addressed is knowledge only the store has:
  `force_path_style` alone moves the bucket between the host and the path, and a
  driver a provider plugin contributed is not describable from outside it at
  all. `S3PublicUrl` (`adapters/blob/s3-public-url.ts`) derives it from the same
  options `S3BlobStorage` builds its client from, so the addressing silo hands
  out and the addressing silo writes to cannot drift; its own test pins all four
  forms, plus an endpoint with no scheme (read as https, the way every
  provider's documentation prints it) and one that names no host (no public
  root, rather than falling through to the AWS form and publishing links at a
  host the objects are not on). `ServiceContext.storeRoot` reads it through the
  same cell `blobStorage` is swapped in, so repointing the library at a bucket
  repoints every URL in the same assignment.

  `MediaLinks` then answers one way, and `base_url` swaps only the host:
  a store with a public root gives `<base_url or that root>/<blob key>`, one
  without gives `<base_url or the request's origin>/media/<id>`. It is built
  once per response and read everywhere a URL is produced —
  `MediaLinkResolver` for entries, `MediaUsageCounter.withCounts` for the
  library listing and asset detail, `MediaAssetService.save` for an upload's own
  201 — so those three cannot differ any more. A bucket-backed asset whose blob
  key is not to hand (past `MediaLinkResolver`'s lookup cap) still falls back to
  silo's own origin and never to `base_url`, for D35's reason: the CDN has never
  heard of `/media/<id>`. D35's other rule survives too, restated for the new
  shape — with no bucket, no base and no origin, a reference is left alone
  rather than rewritten into a host that resolves nowhere.

  **`media:read` is retired rather than narrowed.** `GET /media/<id>` has served
  bytes to anyone since D23, so a claim over the *catalog* was a lock on the
  index of an open shelf: it gated listing, an asset's record, its usages, the
  folder list and the extension menu, all of which describe files the same
  caller can already fetch. All five now need nothing; `media:create`,
  `media:delete` and `media:configure` are untouched. `transfer:export` loses
  its `media:read` requirement with it — D24 asked for it on the rule that an
  archive carries the library, and there is no longer a claim for it to ask
  for; D24's write halves stand. The claim is out of `FixedClaim`,
  `FixedClaims` and every preset, which leaves `read` carrying no fixed claim at
  all, and out of the admin's key form, claim words, key roles, sidebar gate,
  route guard and search bar — `SmartSearch` loses its `claims` prop with the
  last use of it. `ClaimVocabulary.RetiredClaims` keeps the string *known* so
  `ClaimGrammar.normalize` **drops** it instead of refusing the list: credentials
  outlive releases, and a key exported from an older instance still names it.
  Held on an existing key it grants nothing, which `ClaimAuthorizer` already
  handled — it skips a held claim it cannot parse.

  Also in the admin: the "What it points at" control is gone with the setting it
  wrote, and the Base URL row's help line now follows the provider in force. A
  bucket credential the *environment* supplies is shown filled and read-only,
  the way a stored one is (`MediaStorageDraft.suppliedElsewhere`) — an empty
  "Access key ID" beside a note saying one is in use read as *not set*, and a
  value typed there could never take effect while the variable outranks the
  file. The endpoint's help says "Leave empty for AWS S3", not "for AWS".

- **The Strapi import plugin survives a proxy, and lands in the library root
  (2026-09-08).** Four fixes around the panel's upload step. **Uploads retry.**
  Several hundred files back to back is a burst, and a proxy in front of silo
  answers some of them `503` rather than passing them on; every one of those was
  a lost file. `sendOne` now retries a file five times with a widening pause,
  and only for a failure worth repeating — a 400 silo wrote itself is final,
  while 408, 429, any 5xx and a relay rejection that never left the browser are
  not. **And the queue paces itself:** any strained attempt widens the gap
  before the *next* file up to 500 ms, closing it again over a run of clean
  sends, so the retries do not walk back into the limit that caused them. A
  folder that upsets nothing is never slowed. **A refusal says what it was.**
  `answer.json()` throws on an HTML body and a proxy refusing a request answers
  HTML, so a 503 the request never reached silo with was reported as
  `cw_1x1_89f37b78f7.svg: Unexpected token '<', "<html> <h"... is not valid
  JSON` — the panel naming its own parser. `refusal()` reads the status first
  and adds silo's message only when there is one. **"Remove staged files"
  appears on the first file, not after the run.** The panel updated its copy of
  the listing only from the reload at the end, so the button, the counter and
  the bar sat still through a five-hundred-file upload and the button appeared
  only on the next visit to the panel; `markStaged` moves each file across as it
  lands, and `loadFiles` still corrects it against the server afterwards. The
  button also follows a new `totals.inStaging` — everything in the staging
  directory rather than only what this import wants — because that is what
  `DELETE /files` removes. **`media_folder` defaults to empty**, the library
  root, in the manifest and in `PluginSettings` together: it defaulted to
  `strapi`, so clearing the box in the plugin's config form handed the default
  straight back and the folder could not be emptied at all.

- **1.0, and `format_version` reset to `"1"` (2026-09-08).** The stamp starts
  again from one rather than carrying D18's `"2"` forward, so a 1.0 instance and
  a 1.0 archive both read `"1"`. No guard is version-specific:
  `FsManifestStore.open` and `SqliteMigrations.guardFormatVersion` compare
  against the `FormatVersion` constant and refuse anything else, so a directory
  stamped `"2"` is refused exactly the way a `"999"` one always was, and the
  change needed no adapter logic. Two fs adapter tests had pinned the old
  literals and failed correctly on the constant change: the guard test's foreign
  stamp moves from `"1"` to `"999"`, since `"1"` is now the current one, and the
  fresh-dir test asserts `FormatVersion` instead of a literal. Alongside it the
  docs stopped saying pre-1.0. `IMPLEMENTATION.md` D14 and
  `resources/context/architecture.md` both named `"2"` as the current stamp;
  `resources/design/storage.md` and `resources/design/transfer.md` both rested a live
  policy on breaking changes being cheap before 1.0. Those now say what is true
  from 1.0: a bump is a major release, and the stamp exists so an older layout
  is refused rather than misread. Two source comments that named the old
  literals went with them, including one in `FsManifestStore` that described
  `"1"` as the *legacy* flat layout, which is the stamp it now writes.

- **The READMEs became landing pages, and their reference moved to
  `docs/guide/` (2026-09-08).** The root README was 1,687 lines and was the
  whole manual: the `silo.toml` reference, every CLI flag, the route table, the
  claim catalog, the plugin author's guide and the archive format were inlined
  in it, so the one document a newcomer opens first was also the one an
  operator scrolled through to find a flag. Seven files under `docs/guide/`
  now hold that material — `configuration.md`, `cli.md`, `http-api.md`,
  `claims.md`, `plugins.md`, `transfer.md`, `deployment.md`, with a `README.md`
  indexing them — and the root README is 313 lines carrying what silo is, how
  to install it, the concepts, the features, plugins and deployment in outline,
  and the links out. Nothing was dropped: the sections were moved whole, with
  their in-page anchors rewritten as cross-file links. Three things the old
  README never documented are now in the guide, having existed only in
  `docs/design/`: the three rename routes (D51), `GET /api/media/extensions`
  and `PATCH /api/media/{id}` (D55), and variables in full (D57) — the route
  table, a note on `?variables=raw`, and the claims each variable operation
  actually asks for. `apps/admin/README.md` was also stale in a way that
  mattered, since it still spelled the pre-restructure `ui/` paths and knew
  nothing of `store/` or `api/clients/`; it and both plugin READMEs are
  rewritten to the same rule, each deferring to its `docs/design/` counterpart
  for the rationale it used to restate. One error travelled in every copy and is
  fixed: the key presets were documented as `root`, `write` and `read`, and
  `ClaimPreset` has four, `manage` included, with `read` the CLI default. Prose
  in all eleven documents follows the house style: no em dashes, short
  sentences, one idea each, active voice. The seven guide files were moved
  verbatim first and restyled in a second pass, so a reader moving from the
  README into a guide does not change register halfway.

- **The Strapi importer can flatten a wrapper single type into one entry per
  item, and lay media out by collection (2026-09-08).** A single type whose
  only field is one repeatable component contributes nothing of its own, so
  none of the general lift's losses apply to it — the wrapper has no field to
  lose, the item's own children stay nested, and there is one component to name
  the collection after. `StrapiFlattenings.of` decides eligibility from the
  shape (a single type, no columns, no media, no open field, one repeatable
  child, one resolved component); a step opts in with `flatten: true`, checked
  against it at `ImportPlans.read` (moved, with the rest of a step's own
  validation, into a new `ImportSteps`); `StrapiRows.read` and
  `StrapiSchema.forList` both take the flag. Separately, `media_layout` lays
  every upload in one configured folder (`single`, unchanged) or gives each
  collection of the run its own folder underneath, with a `shared` folder for a
  file two or more collections reference — decided **exactly** by
  `StrapiMediaOwners.read`, from the rows the run is about to write, rather
  than approximated from a component uid that can itself be nested under two
  content types. `MediaFolders` decides one file's folder from that ownership,
  and `MediaLibrary` now declares each distinct folder once rather than the one
  it used to hold.

- **Content can reference an environment variable, and the API substitutes it
  (D57, 2026-09-07).** A string that has to differ between `staging` and `prod`
  and is otherwise identical everywhere — an API base URL, a support address, a
  CDN host — had to be written into every environment's entries and hunted down
  in all of them when it changed. A **variable** is now declared once per
  project and valued per environment, and every `{{NAME}}` in an entry is
  replaced on the way out. The storage shape is the decision: **one
  `_variables` document per declaration** (silo's eighth system collection, in
  `Scope.System`) holding `{project_id, name, description, values}`, with
  `values` keyed by **environment record id** — so D51's renames move nothing,
  where a name-keyed map would have to join the claim cascade — and with every
  environment's value inside the declaration, so resolving a scope is one
  filtered read and **no join**. A document per (variable, environment) pair was
  the alternative and makes "declared but unset here" indistinguishable from
  "never declared", which is the distinction the response depends on: an absent
  key leaves `{{NAME}}` **standing** in the response, as does a name nothing
  declares, while `""` is a value an operator chose and substitutes as empty.
  Blanking the text instead would silently delete content on the way out.
  Resolution sits where media resolution already sits —
  `EntryUtils.toApiResponse`, after `MediaResolver`, through a synchronous
  `VariableValues` built once per response, `MediaLinks`' counterpart — and
  costs **nothing when nothing is referenced**, since `VariableRefs.extract`
  walks the payload first and a response with no `{{` asks storage for no
  variables at all. The walk is deliberately **not** schema-driven, unlike
  media's: a field is media because the schema says so, but a template is a
  template because the author typed one, so gating it on a declared field kind
  would make the syntax work in the fields people remembered to mark and
  silently not in the rest. Object keys are never touched, only values.
  **`?variables=raw` answers the stored text and resolving is the default**,
  because a template only some callers see resolved is a feature nobody can rely
  on; the admin asks for raw on every entry it reads, which is not a preference
  but the thing that stops a form saving a resolved value back over the
  reference somebody typed. **No new claims:** reading needs `entries:read` on
  any collection in the environment (a value is already visible in every entry
  referencing it, so guarding it would guard a secret that is not one), setting
  a value needs scope-wide `entries:update` (it rewrites what every entry in the
  environment answers), and declaring and undeclaring ask at `{project}` / `*` /
  `*` for `create` and `delete` — what creating and deleting an environment
  already ask for. Paths follow that split rather than the page: declarations
  under the project, values under the environment, so one environment's settings
  screen is not quietly the place every environment's value disappears from. An
  initial value supplied at declaration time is held to both, and the check runs
  before anything is written. Not audited, following `AuditAction`'s own rule
  that the trail is authority changes and that entry writes stay out because
  `rev` and `updated_at` already record them. A rename rewrites **no content**,
  the deliberate opposite of D51's cascade: a claim naming a scope is authority,
  a template in an entry is text somebody wrote, and repointing it at a value it
  was never aimed at is the worse failure. `_variables` travels in the archive
  for the reason `_media` does — one carrying entries that say `{{API_URL}}`
  without the declaration behind it restores content whose references have all
  stopped resolving — and a round trip keeps the values because the archive
  carries each environment record's id; a scope-to-scope **copy** carries none,
  since the destination environment has its own id and its own values. In the
  admin the two reaches share one **Settings → Variables** page per environment,
  and in the entry form the reference **is a chip in the field itself**,
  carrying the name and the value, with a small popover on hover and a
  completion list on `{{`. Two cheaper shapes were built first and both failed
  the same requirement: a readout beside the field is not in the field, and a
  **mirror** — a layer above a real `<input>` with transparent text — can only
  work while the chip occupies exactly the token's width, since the invisible
  characters underneath still advance, and a chip showing `API_URL` *and*
  `https://api.example.com` is several times wider than `{{API_URL}}`. A chip
  wider than its token has to be a real element in a real flow, so the surface
  is a `contenteditable`; the cost is stated rather than discovered (`type`,
  `maxlength`, native validation and autofill do not apply, so only plain-text
  string fields are routed there), and what it does not cost is the part that
  matters — each chip is `contenteditable="false"`, which browsers treat as one
  atomic character, so caret movement, shift-selection, drag-select and
  Backspace-deletes-the-whole-chip are all native. `VariableDom` is the
  boundary: the string is the source of truth and the DOM a rendering of it, a
  chip reads back as `{{NAME}}` whatever it displays, `<br>` and block
  boundaries become newlines so the value does not depend on which one the
  browser chose, a trailing "bogus br" is ignored, and a single-line field
  strips newlines the way an `<input>` cannot hold one. The surface is
  uncontrolled between renders — re-rendering on every keystroke is what makes a
  `contenteditable` lose the caret — and the one case that needs a mid-typing
  re-render, a reference just finished so it becomes a chip, records the caret
  in the string's own coordinates and restores it after. A click on a chip
  places the caret at the nearer end, since a `contenteditable="false"` node is
  not somewhere a caret can go and a field that looks editable while swallowing
  keystrokes is worse than one plainly disabled. The value is shown and never
  editable there, because it belongs to the environment and to every other entry
  referencing it. Deleting a project or an
  environment takes its declarations or its values with it. Both adapters
  already seed system collections idempotently at open, so an existing instance
  needs **no migration and no format bump**.

- **Appearance joins the settings ledger (D56, 2026-09-07).** The last page
  still built from its own cards is now sections and rows like every other:
  *Theme* (a row of accent swatches, and a hex field), *Typeface* (a grid of
  specimens, each set in the family it offers, plus a field for any other
  Google font) and *Reset*. Two controls stay bespoke because their appearance
  *is* their label — a swatch is the colour and nothing else, and a type
  specimen has to be shown in its own face — and `font-fallback.ts` gives each
  specimen a fallback matching its category, since a serif card briefly drawn
  in a sans is a card showing the wrong answer. There is still no Save and now
  no scope chip either: nothing here reaches the server, the breadcrumb says
  "This browser", and every row on the page has that same answer. The mockup's
  light/dark *Mode* section was again not adopted.

- **Data Transfer's Export tab counts the whole instance, and its Import tab
  takes a drop (D56, 2026-09-07).** `useArchiveContents` walks projects →
  environments → collections to report what an export actually carries —
  collections by name, entries, schemas, media, and the archive's filename.
  The panel previously showed the *current environment's* collection count
  under the words "what the archive contains", which is the wrong number on
  any instance with a second environment; there is no manifest route to ask
  instead, so this is one request per scope and it runs only while the Export
  tab is open. `ArchiveName` is now the single source of the download's
  filename, shared by the anchor and that row. The Import tab's file picker
  becomes `ArchiveDropzone`, which accepts a real drag-and-drop rather than
  only saying "drop" beside a button. Alongside: the Projects icon moves from
  `FolderGit2` — a git-branch folder, implying version control silo projects do
  not have — to a plain `Folder`, which stays quiet beside `Layers` for
  Environments at nav size;
  settings nav groups and the workspace sidebar's `Collections` label drop
  their all-caps; `DataTable`'s shared heading style is Title Case, with
  Entries' schema-property headings drawn through a new `ColumnLabel`; and the
  scope chips come off the pages whose scope was never in doubt.

- **The settings surface is one ledger, not a stack of cards (D56,
  2026-09-07).** Nine shared primitives in `apps/admin/src/views/settings/parts/`
  — `SettingsPageHead`, `SettingsSection`, `SettingsRow`, `FactList`,
  `SettingsList`/`SettingsListRow`, `SettingsAlert`,
  `DestructiveSection`/`DestructiveRow`, `ScopeChip` and `RenameableTitle` —
  replace the `.card`/`.inputGrid`/`.diagnosticsGrid`/`.dangerItem` block each
  settings page had grown its own copy of. A section is now a hairline and a
  label; a row is name-left, control-flush-right on one grid, so a page of
  unrelated fields scans down a single edge. Read-only ids and paths are
  copy-on-click mono rows instead of disabled inputs. What a page's changes
  reach is a chip in its header (server / this browser / `project` /
  `project/env`) rather than prose under every section, and every settings
  breadcrumb is rooted at the server's own name. Renaming a project or
  environment is now an inline edit of the page title, replacing a form that
  came pre-filled and therefore sat disabled until you typed; the two-step
  dry-run preview (D51) is unchanged. Danger zones become a quiet trailing
  *Destructive* section. Converted: Project General, Environment General,
  Connection, Configuration, Media Library, Projects, Environments, Data
  Transfer, plus the page heads of API Keys, Plugins and Appearance.
  Per-section Saves stay as D46/D47 set them — the redesign's global save bar
  and its light/dark toggle were deliberately not adopted, and Appearance
  keeps its own layout. `tokens.css` is re-cut to the new neutrals and gains
  `--panel-3`, `--text-4`, `--accent-line`, the soft semantic pairs and an
  `--r-1…--r-4` radius scale. Data Transfer's three jobs (export, import, copy
  from another silo) move off a three-card grid onto one page behind a
  `Segmented` tab, each tab now `ExportPanel`, `ImportPanel` or the restyled
  `CopyServer`; the settings nav's `.navDivider` rule between groups is gone
  too, since `.group + .group`'s own margin already carried the same spacing.

- **The media library gets a Type and a Modified filter, and the admin gains
  one global snackbar instead of a one-off `Toast` (D55, 2026-09-03).** Two new
  `MediaQuery` fields need no new filter operator: `ext` is `contains` on
  `$.data.filename` with the leading dot, `modifiedAfter`/`modifiedBefore` are
  `gte`/`lte` on `$.updated_at` — the envelope field, not `$.data.updated_at`,
  which a first pass got wrong and silently matched nothing. `GET
  /api/media/extensions` (new, behind `media:read`) answers every distinct
  extension actually in the library, off the same unbounded catalog scan
  `MediaFolderService.list` already takes for folders, so the Type menu is
  built from what is really there and renders nothing while that list is
  empty. The Modified menu reduces every preset and a custom date range to the
  same `{after, before}` ISO-8601 bounds before either reaches the query.
  `ToastManager`/`ToastHost` (a pub-sub singleton beside a host mounted once in
  `App.tsx`) replace the ad-hoc local `Toast` the Appearance page held alone,
  built against the Material Design 3 snackbar guideline: one on screen at a
  time — a new call replaces whatever is showing — no icon, at most one
  plain-text action, and it auto-dismisses only when it carries none. Wired
  into media (copy link, rename, folder create/rename/delete, bulk delete,
  purge), entries (create, update, delete) and key revoke; the copy-link
  action also flips its icon to a checkmark for 1.5s, since M3's own web
  accessibility note asks for inline feedback near the trigger too, not only
  the snackbar. The library's overflow menu (`MoreVertical` beside Upload:
  Storage settings, Purge library) reverses D49's explicit choice to keep
  purge low-key and off `.head-actions`, done on direct request rather than a
  re-litigation of that reasoning.

- **`SqliteStore.close()` now releases the database file, and the test suites
  stopped hiding it when it does not (2026-09-03).** `close()` stopped using the
  database but did not let go of it, so on Windows the data directory could not
  be deleted or moved afterwards.

  bun:sqlite finalizes a statement only if it is still in `Database.query`'s own
  cache when the database closes, and that cache holds exactly **twenty**: the
  twenty-first distinct statement evicts the first, and an evicted statement is
  never finalized. `Database.prepare` is not cached at all. Either way the
  unfinalized statement keeps the file open, and `close(true)` does not help —
  it throws `database is locked`, which is the same fact stated louder. The
  adapter prepared upwards of twenty distinct statements, so it leaked whichever
  fell off the end; writing an entry was the first operation that reliably did.

  The fix is a `SqliteConnection` (new) that owns the `Database` and every
  statement prepared against it: `query` caches without a bound, `once` prepares
  and finalizes in a `finally` for SQL whose text varies per call, and `close()`
  finalizes the lot before closing. Every class in the adapter holds one of these
  instead of the raw `Database`; the call sites did not change, only the type.

  The same leak existed test-side, where `sqlite.test.ts` read a database back
  with `db.prepare(...)` and closed without finalizing.

  This had been invisible because 55 files under `apps/server/test/` removed
  their temp directory as `fs.rm(...).catch(() => {})`, and the swallowed error
  was this one — `observability-api.test.ts` was the one suite that did not
  swallow it, and so the only one that failed. Those catches are gone: 53 of the
  55 now let the failure through, which is what turned one visible failure into
  336 and then back to none. The two that keep it are `detached-serve` and
  `compiled-detach`, which remove a directory held by a detached OS process they
  cannot wait on — a start that loses the port race deliberately writes no run
  file, so its pid is never recorded — and each says so on the line above.

  A test in `test/adapters/sqlite.test.ts` now opens a store, writes, closes and
  removes the directory with no `catch`, so a returning leak fails there.

- **A collection listing stopped shipping every schema, and counting entries
  stopped costing a request each (2026-09-03, D54).** Opening a scope of forty
  content types cost about four megabytes and forty-odd requests before the
  sidebar could be drawn, and both halves of that were the same mistake in two
  places. `GET .../collections` returned each collection's full JSON Schema to a
  surface that renders names, and the counts beside those names were read by
  listing every collection with `limit=1` — which transfers a whole entry to
  learn a number, and where the entries are tabular reference data that entry is
  a hundred kilobytes.

  Neither is a tuning problem, and the store landed the day before is precisely
  what would have hidden it: a cache makes the second visit free and leaves the
  first exactly as expensive. So this is a change of shape.

  **The listing answers summaries.** `{id, name, entries, requires_auth,
  created_at, updated_at}`, and no schema. `requires_auth` rides along because
  it is read off the schema that is no longer there, and both the route's own
  visibility filter and the admin's public/private badge need it.

  **The schemas have their own route.** `GET .../schemas` answers every schema
  in the scope, for a caller that genuinely reads across all of them;
  `.../collections/{name}/schema` still answers one. It is a **sibling** of
  `collections` rather than a path beneath it, because `schemas` is a legal
  collection name and `/collections/schemas` would have shadowed that
  collection's own entry list — a test pins exactly that.

  **And one schema is enough, because the single-collection route bundles on
  the way out.** `putSchema` already embeds every referenced collection's
  schema into `$defs`, transitively — that is what `SchemaBundler` is for — but
  only as of that save, so a referenced collection whose shape had changed
  since was embedded as it was then. `getBundled` re-resolves at read time, and
  is deliberately *not* on `CollectionService.get`, which the entry routes call
  on every request to check access and which needs the record and nothing else.
  `SiloRefs.resolveForForm` now reads the document's own `$defs` and takes no
  collection list at all.

  **Counting is a storage question now.** `Storage.countEntries(scope)` is a new
  port method: one `GROUP BY` in SQLite, one directory listing per collection on
  the filesystem, a collection with no entries absent rather than zero, and the
  conformance suite holding both adapters to the same answers. Same reasoning as
  `countMediaUsages` (D23) — a per-item loop over a port is a port missing a
  method — and `ScopeService.collectionsIn` drops its own copy of that loop,
  where nothing about the admin was ever involved.

  In the admin the shell now asks **one** question per scope, and a page asks
  for **the one collection it draws**. `useCollections` carries the counts, so
  `use-entry-counts` and `entry-counts` are gone. `useCollectionSchema` is a
  store key per collection, so the entries list warms it and every entry opened
  out of that list is a cache read — the entry form included, which is the part
  that looked like it needed more and does not. The schema editor is the same
  story from the other side: choosing a ref target writes a `silo://` URL, and a
  list of names is all that needs.

  So `useCollectionSchemas` survives for exactly one caller — the search bar
  matching a collection by one of its *field* names, the only thing in the app
  that genuinely reads across every schema. It is gated on somebody having
  typed, and until the schemas arrive the bar matches by name, which is the same
  answer minus the field group.

  The cost accepted is two shapes where there was one — `Collection` and
  `CollectionSummary` — and a reader having to know which route answers which.
  The alternative, a `?schema=true` switch on the listing, keeps one route and
  makes its response shape depend on a query parameter, which is what makes a
  client's types dishonest.

- **The entries list keeps its place when you open a row and come back
  (2026-09-03).** Scrolling a long way down a collection, opening an entry and
  going back put you at the top of the list again, with no way to find where you
  had been. The pane's offset is now remembered per URL (`ScrollMemory`,
  `views/entries/use-scroll-memory.ts`), which is what makes page, sort, filter
  and search each keep their own place and none inherit another's — and what
  makes paging land at the top of the *next* page rather than halfway down it,
  which it did not before either.

  Recorded on every scroll rather than on the way out, because a reader leaves a
  list by a row click, the breadcrumb, `Enter` on the cursor or the browser's
  own back button and none of those is one place to hang a save. Restored in a
  layout effect once the rows are rendered, so the list does not visibly jump —
  which the store makes ordinary rather than lucky, since a page already
  answered renders from the cache on the first frame. Held in memory and capped,
  not written to storage: this is about a navigation within one session, and
  dropping somebody into the middle of a list whose contents may have moved
  since a reload is worse than starting at the top.

- **The admin UI reads its server state from a store, and a waiting state is a
  loader (2026-09-02, D53).** Every read was a `useState` and a `useEffect`
  inside the view that wanted it, and the loading behaviour was the symptom of
  that shape rather than a bug on top of it. The shell blocked on
  `Connecting to <server>…` on every full load *and* on every return from
  settings, because the session and the collection list were fetched from
  scratch whenever the shell mounted although nothing about them had changed;
  the entries table re-fetched a page it had answered a moment before; and that
  table had to **ticket its own responses**, because typing fires several
  searches that can land out of order and the last one *asked for* has to win.

  `apps/admin/src/store/` is the replacement. `Store` holds one
  `ResourceState` per cache key — value, in-flight, last error, last success —
  and `useResource` subscribes to a key through `useSyncExternalStore` and
  dispatches the load from an effect, so **a read renders the cache and the
  request goes out behind it**. The ticketing is gone outright: each distinct
  query is its own key, so a response can only write the key it was asked for.
  It is hand-rolled for the reason `router/router.ts` is — the UI ships inside
  the executable, the design principle is a fast first load, and the whole
  store is under two hundred lines; a query library would have been larger than
  the code it replaced.

  Four rules in it are load-bearing. A key is rooted at the **saved
  connection's id**, not the server's URL: two saved servers can address one
  instance with different API keys and a key's claims decide what every answer
  contains, so caching by URL would let a read-only key's shell be drawn from a
  root key's answers. Keys are `/`-separated so `invalidatePrefix` can take one
  collection's whole subtree after a write, matching on the separator so a
  collection named `city` does not invalidate `cities`. Each key carries an
  **epoch**, and a request settling behind its key's epoch writes nothing —
  without it a read that started before a save puts the pre-save answer back
  when it lands, which is the one way a cache is worse than none. A **failure
  is state and `dispatch` never rejects**, since it is called from effects
  where nothing would catch, so a failed reload keeps the value it had. And
  `keepPrevious` is opt-in: the paged entries table keeps the last answer while
  the next loads, a form must not, and it is off entirely when the URL's
  `?filter=` cannot be read, since an unfiltered list under a filtered URL is
  the one wrong thing that page can show.

  One behaviour changed deliberately: a 401 and a failed request are no longer
  the same event. A revoked key still sends the app back to the gate; a request
  that merely failed does so only when there is nothing cached to show, because
  a server that blinked should not cost a reader their place. The store is
  emptied on disconnect and when a connection's API key changes.

  The store is **additive** rather than a rewrite — it sits between `api/` and
  the views, so the shell's session, the instance version, the collection list,
  the per-collection counts, one entry and one page of a collection's entries
  go through it today, and a read site that has not adopted it works exactly as
  it did with no caching.

  Alongside it, **one waiting state**: `components/feedback/LoadingState` over
  `Spinner` — a circular loader in the theme's own colours (`--line-2` track,
  `--accent` arc, so a custom accent or light mode retints it with no second
  definition) beside a sentence naming what is being waited for, with
  `prefers-reduced-motion` answered in the one place, where the arc breathes
  instead of turning. A state that *is* the screen centres in the viewport,
  which is what the connecting message never did: it used the shared
  `center-wrap` utility and its `min-height: 60vh`, so it sat a third of the
  way down an otherwise empty page. Every centred loading state in the app now
  goes through it, and `ServerManager`'s bespoke ring is the shared one.

  Two smaller UI fixes ride along. **`Ctrl`/`⌘` `,` goes to Settings**, from
  anywhere in the workspace and to the same page the sidebar's own Settings
  item opens; it joins `?` in `views/shell/use-shell-shortcuts.ts`, since both
  belong to the shell rather than to a page, and it is listed in the shortcuts
  dialog. `?` stands down while somebody is typing because it is a character
  they meant to write; the modified press does not, for the same reason `⌘K`
  does not. And **an array item card opens from anywhere on its row**: the
  header owned the padding while the disclosure button was one line of text
  tall, so the space above and below a title looked clickable and was not — a
  thirty-seven item list being exactly where that is felt. The padding is the
  button's now and the button stretches to the row, with the title taking the
  remaining width so its ellipsis lands at the row's edge.

- **Importing and copying an archive no longer have to fit in memory either
  (2026-09-02).** The entry below made export streaming and left the receiving
  side as the same problem mirrored: `/api/import` did
  `Buffer.from(await c.req.arrayBuffer())`, and `HttpSiloClient.exportArchive`
  did the same to the source's response — so `/api/copy` had a source that
  streamed and a destination that undid it, allocating as much memory as the
  source instance's media library.

  `Importer.importTarGzStream` is the counterpart to `exportTarGzStream`. `tar.x`
  with no `file` is a writable parser, so extraction is a pump: write each chunk,
  wait for `drain` when it asks, and finish on the `end` it emits only once the
  input has ended *and* its pending-write count has reached zero — that last part
  is what guarantees `importDir` never walks a half-extracted tree. No
  intermediate `.tar.gz` is written, which also removed the one the old `Buffer`
  branch wrote and deleted; that branch now goes through the same extraction as a
  single chunk, since a `Buffer` is already whole and has nothing left to stream.
  The *extracted* tree still lands in a temp dir, because `importDir` walks a
  directory and an archive is not ordered for a single pass.

  A tar-level failure is recorded and rethrown rather than raced as a rejection.
  This is load-bearing, not tidiness: on a truncated upload the correct pump
  fails with `zlib: unexpected end of file` and extracts nothing, while dropping
  that error surfaced an ENOENT on a `manifest.json` that was never written — a
  downstream symptom that says nothing about the upload being truncated. The test
  asserts the gzip message for exactly that reason; a bare `rejects.toThrow()`
  passed against both.

  `/api/import` hands the request body straight through, and **the admin sends
  the archive as a raw body instead of a `FormData` part**. That is what makes
  the admin's own import stream: a form has to be parsed before the archive
  inside it can be found, so the multipart branch is still bounded by whatever
  the runtime does with a large upload. It stays for callers already posting one,
  and now takes the part's own `stream()` rather than a second full copy of it.
  A request with no body at all is a 400 rather than an empty-archive tar
  failure.

  `exportArchiveStream` replaces `exportArchive` on the copy client. The one
  thing the buffered version got for free was seeing that an archive was empty,
  so that check is kept by pulling the first chunk before answering and putting
  it back at the head of the stream the caller gets — a peek that forgot to
  restore it would corrupt every copy, which the copy tests and a byte-for-byte
  unit test both catch. Zero-length chunks are skipped rather than mistaken for
  the end of the stream.

  `TransferService.importTarGz` also stopped lying about its parameter: it was
  typed `ReadableStream | any` and a `ReadableStream` was the one thing it could
  not take. It is `string | Buffer` now, with the stream case on
  `importTarGzStream` beside it.

- **A whole-instance export no longer has to fit in memory (2026-09-02).**
  `GET /api/export` read the finished tarball into one `Buffer` and answered
  with it. An archive is assembled in a temp tree that holds a copy of every
  media byte, so the response cost as much memory as the media library takes on
  disk: an export that should have been merely slow on a small host failed
  outright instead. The design doc's "streams (no full-dataset buffering)" was
  true of `silo export --out`, which hands its path to `tar.c`, and aspirational
  on the one surface where it mattered most.

  `Exporter.exportTarGzStream` is the new shape — gzip `tar.c` straight into a
  `ReadableStream`, write no intermediate `.tar.gz` at all, and let the route
  return it as the response body. The pack is paused as soon as its `data`
  listener is attached and resumed on `pull`, so the consumer's backpressure
  reaches the tar walk rather than the archive piling up ahead of it, and peak
  memory is one gzip chunk. The temp tree is the stream's to clean up, on `end`,
  on `error`, and on `cancel` — the last being a client that disconnects
  mid-download, which the old route could not represent.

  What did *not* change is where errors land. `exportDir` is awaited before the
  stream is returned, so the walk that touches storage and blobs still completes
  before a single byte is sent: a failing export is an error response, not a
  truncated archive. Only a later gzip-level failure can truncate. The bytes are
  identical — the same reproducible tarball `--out` writes.

  `exportTarGz` keeps both of its branches and buffers in neither. A string path
  still goes to `tar.c` directly; any other writer is now drained from
  `exportTarGzStream` a chunk at a time, each `write` awaited, and is not closed
  by the exporter since the exporter did not open it. Its dead arm is gone:
  `if (w.write)` followed by `else if (typeof w === "object" && "write" in w)`
  tested the same thing twice, so the second was unreachable and the
  `"unsupported writer type"` throw beneath it was only ever reached for a
  falsy `write` — a `null` writer hit a `TypeError` first. The check is
  `typeof w?.write !== "function"` now, and that error is reachable.

  Tests cover what a buffered implementation would pass: that the stream and the
  writer both deliver more than one chunk, that no `silo-export-*` temp tree
  survives the stream, and that `GET /api/export`'s body is a gzip archive that
  imports.

- **An entry form shows how deep it is (2026-09-02).**
  A component three levels down was drawn exactly like a top-level one. RJSF
  tells a template nothing about where in the tree it sits, so every array item
  card carried the same surface and the same edge as the card holding it, and a
  nested object was a dim mono label with its fields flush under it: on a real
  imported entry, `connection_method.oauth.url` read as three top-level fields,
  and an array of components inside an array of components was a stack of
  identical cards.

  `NestingDepthContext` is the missing notion of position — a labelled object
  group and an expanded array item each add one level — and the two templates
  that draw containers publish it to CSS as `--nest-depth`. From there it is one
  rule in each stylesheet: a card's surface and border step one shade lighter per
  level, and a labelled group's fields sit in an indented rail whose line steps
  the same way. Both hold at four levels, because a ladder that keeps lightening
  ends up brighter than the text on it.

  The group label goes from `--text-3` to `--text-2` and sits closer to what it
  names, since it is now the head of a visible block rather than a hint floating
  above unindented fields. An array's title states its length in the slot a
  scalar field states its type in (`2 items · required`), so a subtree is no
  longer labelled exactly like a text box.

- **The entries table's columns can be dragged, and a page's actions moved down
  to the page (2026-09-02).**
  A column was whatever fraction of the row the schema's shape gave it. A
  `sub_category` holding `senior_citizen_self_or_dependent` was an ellipsis in
  all sixteen rows, and no amount of choosing *which* columns to show fixed the
  one that was too narrow.

  Every column's right edge is a handle now. `ColumnWidths` is the pure half —
  the `grid-template-columns` for a set of widths, and the clamp that keeps a
  drag between a 72px floor and whatever still leaves every other column its
  own; `useColumnWidths` keeps them in `localStorage` per (server, project, env,
  collection). Deliberately not in the URL, which carries everything else on
  screen: a width is one reader's ergonomics on one screen, and a shared link
  should open the same *view*, not impose the sender's column widths. A
  double-click hands one column back to the table's own sizing.

  `Updated` has no handle and the actions cell is fixed, so whatever the others
  are set to, the row still fills the width it was given rather than trailing an
  empty strip. The drag itself never re-renders a page of rows: `--cols` moved
  onto the card, where it inherits, so a pointer move writes one property on one
  element and only the release reaches React state. A heading narrowed past its
  own name now ellipsises rather than painting over the column beside it — it
  always could, the resize just makes it easy to reach.

  **The visual builder had the same defect in a worse place.** A field's summary
  line printed every enum value it had, so a seventeen-value `sub_category` was a
  ten-line paragraph inside a row meant to be one line, and its longest value —
  one unbreakable 88-character token — overflowed the summary and painted over
  the `enum` and `optional` badges. `SchemaFieldSummary` leads with the count
  past four values (`Enum · 17 values · …`), because the count is the half that
  survives an ellipsis; the row's name and summary clip to one line each, with
  the full text as the summary's tooltip; and the type badges stop shrinking.
  Inside the open editor a long value wraps within its own chip rather than
  clipping: there it is the thing being edited.

  Two more things about that row. **It is the control now** — a click anywhere on
  it opens the field, with the gear left as the affordance rather than a second
  tab stop, since a 14px target sat on a row whose every other pixel looked just
  as clickable. And **the grip drags**: it had `cursor: grab` and no handler
  behind it, so pulling on it selected text instead. `SchemaDraft.reorder` moves
  the field and `reorderIndex` keeps the open editor on its own field through the
  move; the list reorders as the dragged row passes over another, so there is no
  drop target to find. Property order is the order every generated form and table
  reads, which is what makes this a schema edit rather than a view preference.

  Alongside it, **the top bar is the search's**. The entries list already kept
  its actions under the bar; an entry and a collection's schema put Save and
  Discard *in* the bar, so the same two buttons lived in two different places
  depending on the page. Both pages now carry every action they have — Save,
  Discard or Cancel, and Delete — as one block in their right rail, under the
  facts that rail already stated: a rail that lists what a thing is, and then
  what can be done to it. `CollectionRail` therefore renders for a collection
  that does not exist yet, where it is the actions alone. Both rails run the full
  height of the view (`min-height: 100%` on the shell) rather than stopping where
  their content does. A page with no search (settings, keys, a plugin) still
  keeps its actions in the bar, which is otherwise not drawn at all.

  **The keycap beside the search field said `⌘K` on Windows**, and the sidebar
  filter's tooltip said `⌥F` — labels for keys those keyboards do not have,
  though both handlers have always accepted either modifier (`metaKey ||
  ctrlKey`, and `altKey` for the filter). `PlatformKeys` reads the platform
  through `userAgentData` with the deprecated `navigator.platform` and the UA
  string behind it, and the labels take the platform as an argument so the rule
  is testable without a DOM.

  **And the heading stopped moving between pages.** The entries list put the
  collection name 105px down; an entry put `Edit entry` at 127 and the schema
  editor `Edit collection` at 123, because in those two the breadcrumb and the
  heading were separate flex items and took the column's gap between them as
  well as the breadcrumb's own margin. Pairing them in one block puts all three
  headings in the same place, which is the whole of what stops a page from
  looking like it jumped. The collection name field went from 340px to 560px in
  the same pass: an imported name runs to 55 characters and was being clipped
  inside its own editor.

- **The entries list, and the way out of an editor, from the keyboard
  (2026-09-02).**
  The table was a mouse-only surface: rows were `div`s with an `onClick`, the
  sortable headings were `span`s with one too, and nothing on the page could be
  reached with Tab except the row menus and the pager.

  **A row cursor.** `↓`/`j` and `↑`/`k` move it, `Home`/`End` jump it, `←`/`h`
  and `→`/`l` change page, `e` opens the row under it, `⌫` deletes it, and `n`,
  `f`, `c` reach New entry, the filter builder and the column picker. `Esc`
  closes whatever is open and only gives up the cursor when nothing was — a
  press that shuts a popover should not also lose your place. The cursor row is
  the focused element, not a highlight painted over one: the browser scrolls it
  into view, a screen reader reads the row it lands on, and a roving `tabindex`
  keeps the table at one tab stop instead of fifty. `EntriesShortcuts` is the
  whole map as a pure lookup, so what a key does is a test rather than a
  reading of an event handler; `Enter` is deliberately not in it, because the
  focused row is a button and already activates itself.

  **The headings are buttons now**, which is what puts sorting on the keyboard
  at all. The padding moved from the cell to the button inside it (through a
  doubled class, since `DataTable`'s own `.header > span` is more specific than
  one), so the whole heading is the target and the resize handle still anchors
  to the cell's edge.

  **`?` opens a shortcut list**, from the shell rather than from the page, since
  half of what it lists is scope-wide; the sidebar carries the same dialog as an
  item under Settings, because a shortcut nobody can find is not a shortcut.
  **`Esc` discards an entry form or a schema editor**, exactly as their Discard
  and Cancel buttons do. It stands down for a press something else already
  claimed — the search bar calls `preventDefault` on its own Escape — so leaving
  a search never throws away the form behind it.

- **Imported content is readable in the admin, and a Strapi enumeration
  survives the trip (2026-09-02).**
  The importer's own mapping was right; what the admin did with it was not. Five
  things, all of them visible on the first collection a real import produces.

  **The entries table titled an entry by `String(value)`.** A collection whose
  only property is a repeatable component is ordinary in Strapi, so the heading
  column read `[object Object],[object Object],[object Object]`. `EntryLabels`
  now summarises the way `CellValue` already does in every other cell: a list of
  objects is its length, a list of scalars is itself, an object is its first
  filled field or a key count. It also *picks* better — a property that can carry
  a name wins over a list that happens to be declared first, the rule `Columns`
  already applies to the default columns — and the id stops appearing on both
  lines of a row when it is the fallback title as well as the subtitle.

  **A property that declares nothing rendered as nothing.** `{}` is the honest
  schema for a Strapi `json` column, and RJSF returns `null` for a schema with no
  keywords *before* `ui:field` is read, so an entry whose only field was a JSON
  column opened as a blank page: not editable, not visible, not reported missing.
  `FormSchema` marks such a property with the widget the form already
  understands, which makes it non-empty in the same stroke, and `JsonField` reads
  as "any JSON value" rather than as a subtree it failed to draw.

  **Widget selection stopped at the first nested component.** `buildUiSchema`
  compared `type` against `'object'` and `'array'` while every imported property
  is `["object", "null"]`, and it never descended into an array's `items` at all.
  So the fields inside a component got no widget: a media reference two levels
  down was a text box holding `silo://media/<id>`. It reads types through
  `SchemaType` now and walks item schemas, which is what puts the picker and the
  thumbnail on the 1646 attachments that live down there.

  **The breadcrumb inside an entry stopped at the collection**, and the
  collection crumb linked nowhere. It is `Collections / <collection> / <id>` now,
  with the middle crumb going back to the list. The `Collections` crumb itself
  forwarded to `collections[0]`, so leaving an entry moved you to a collection
  you had not asked for; the index resolves through `CollectionVisits` instead
  and lands on the last one opened in this scope.

  **A Strapi `enumeration` imported as free text.** Strapi stores one as a plain
  `varchar`, so the declaration is the only evidence it exists, and `StrapiEnums`
  carries it — but only after confirming it against the column, because Strapi
  enforces an enumeration on write and never on the rows already stored, and a
  value dropped from a content type stays in the table it was written to. `null`
  is a member of the emitted `enum`, not merely of the `type`: an unfilled
  enumeration column is `NULL`, and one instance had 2 such rows beside 108
  filled ones. That exposed a latent bug in the visual schema builder, which
  wrote `["string", "null"]` beside `["draft", "live"]` — a field whose type
  permits a null its `enum` refuses — so `SchemaDraft` now rebuilds both halves
  from the one nullable flag, `SelectWidget` offers the null member as "Not set"
  and addresses options by index (a DOM attribute turns `null` into `"null"`),
  and `FilterFields` ignores it rather than falling back to a free-text box.

- **The Strapi importer carries components, single types and long table names
  (2026-09-02).**
  Three failures against a live 45-content-type export, and one of them was the
  mapping rather than a bug in it.

  **Components are nested inside the entry now**, at whatever depth the source
  has them, instead of each repeatable component being lifted into a collection
  of its own. The flattening read well on the one shape it was designed against
  and had no answer for the rest: a component holding a component became a
  collection of rows whose children were nowhere (`validation.item` imported its
  `entity` and dropped all 988 `validation.issue` rows under it), a component
  with no scalar columns of its own became a collection with an empty schema
  (`com-quicko-app-store.connection`, which holds nothing but an `oauth`), one
  component reached from two content types became two collections fighting over
  one proposed name, and a collection type's components were split away from the
  entries that own them. A **single type is now a collection with one entry**
  holding its components, which is what Strapi itself does with it. `StrapiShape`
  is the new artifact: one description covering a content type and a component
  alike, since Strapi stores them the same way, read recursively from the tables,
  the `_cmps` join tables and `files_related_mph`. `StrapiEntries` walks it
  breadth-first — one query per level per field, not one per row — and
  `StrapiSchema` turns it into nested objects and arrays. Dynamic zones come
  across as one array whose items carry Strapi's `__component`, and **not** as a
  `oneOf`: every branch is an open object, so more than one matches and `oneOf`
  would fail exactly when the data is right.

  Media moved with it. A media field is no longer a key on the entry but a *path*
  into it, because most of a real export's attachments are on a nested component
  — this one had 1646 of them two levels below the content type that owns them,
  and the previous version never reached that component, so it never asked the
  operator for those files either. `StrapiMediaSlot` carries
  `["items", 3, "issues", 11, "mobile_icon"]` and `MediaLibrary.attach` follows
  it.

  **A content type whose `collectionName` is over 55 characters was reported as
  missing from an export holding every one of its rows.** Strapi caps a database
  identifier at 55 and shortens anything longer to its first 50 plus a digest, so
  `com_quicko_it_file_2026_incomes_bnp_settlements_templates` is stored as
  `…_settlements_teec0f2` and the schema keeps the long name. `StrapiIdentifiers`
  resolves the two spellings. The digest is **shake256**, which is worth writing
  down because the four better guesses are all wrong: sha256, sha1, md5 and
  sha3-256 each produce five plausible characters and none of them produce
  Strapi's. `StrapiComponents` gained the same as a last search tier, narrowed by
  the surviving prefix since the name it would have to hash is the pluralised
  table name it is looking for.

  Last, `StrapiFields` reads the content-manager's per-component configuration —
  the only place an export names a component's fields, since component *schemas*
  live in the project's `src/components/*.json` and never travel. A field
  declared there and never filled has no rows to be read from, so it lands in
  the collection as an untyped property rather than as a field an operator can
  see in Strapi and not in silo. What no source in the export can say is that
  field's kind, so nothing guesses at it.

- **A staged Strapi upload can no longer overwrite the one before it
  (2026-09-02).**
  `SourceStore.put` named each staged `.db` `source-<Date.now() in base 36>.db`.
  Two uploads inside the same millisecond therefore produced one path: the second
  `writeFile` landed on the first file, `put` returned a path its caller already
  held, and the sweep — which keeps exactly the name it was handed — left one
  file where there should have been two. It surfaced as a flaky
  `source-store.test.ts` (`second.path` equal to `first.path` whenever the clock
  did not tick between the two calls), but the failure was the store's, not the
  test's: the millisecond gap the names depended on was only ever supplied by
  whatever work happened to sit between two uploads.
  `SourceStore.nextName` replaces the bare clock read. The stamp is carried
  forward by a tick when `Date.now()` has not moved, so names are strictly
  increasing within a process, and four random base-36 characters follow it, so
  a restarted process cannot land on a name the previous one used. Ordering is
  the reason the stamp still leads and stays fixed-width: `recover` picks the
  newest staged file by sorting names, and that is the only thing standing
  between a restart and adopting a stale export. The `source-` prefix and `.db`
  suffix are untouched, so `sweep` and the recovery pass still match every file
  they own.
  The tests changed with it. A new case puts fifty times with no sleep and
  asserts fifty distinct paths — deterministic against the old code, where all
  fifty collapsed to one. The `Bun.sleep(2)` in the sweep and recovery tests is
  gone: those sleeps were working around the bug, and without them both cases now
  exercise same-millisecond writes, which is where the ordering `recover` needs
  is actually at risk.
  `put`'s doc comment was rewritten in the same pass, having described a
  write-then-rename removed some time ago: it claimed the upload was staged under
  a temporary name and moved into place, that the destination was deleted first
  to dodge `fs.rename`'s `EPERM` on Windows, and that `staged` was cleared for
  the duration — none of which the body did, and an inline comment two lines
  below already contradicted the first two. It now says what happens (a fresh
  name, a direct write, a best-effort sweep) and why the mid-upload window is
  safe: the previously staged file is readable until the sweep, so no reader is
  handed a path that is briefly missing. The Windows history that justifies a new
  name at all stays where it belongs, on the `Prefix` block, rather than being
  restated.

- **Operating metrics are a bounded core snapshot, drawn by an ordinary
  first-party plugin (D52, 2026-09-01).**
  `GET /api/observability` reports what the process has done — API counters
  grouped by Hono's *registered route pattern*, status classes, latency
  histograms, sixty one-minute chart buckets, memory and cumulative CPU, and
  cached local storage sizes — behind a new read-only `observability:read`
  claim carried by `manage` and `root`. `apps/server/src/observability/` is the
  accumulator: `RequestMetrics` over `LatencyHistogram`, plus `StorageMetrics`
  for the directory and filesystem probes. `LoggingMiddleware` feeds it from the
  point it already owned — one completed request, one timer — but on a switch
  independent of `[log] requests`, so an operator gets metrics without an access
  log and either without a restart. It measures `/api/` only, and reads
  `c.req.routePath` *after* `next()`, which is what makes `/entries/01ABC…` and
  `/entries/01XYZ…` one series and an unmatched path `/api/*` rather than
  itself.
  `plugins/silo-plugin-observability/` is the second first-party package and
  holds **no** privilege a third-party one could not ask for: one declared
  `GET /snapshot` that calls the core endpoint through `ctx.fetch`, and a
  sandboxed panel that calls only that route. A remote dashboard can use the
  same endpoint and the same claim. The panel's charts answer the pointer —
  a minute on the traffic chart, a latency band, a status class — through one
  shared tooltip positioned `fixed`, because an in-flow tooltip would grow
  `body.scrollHeight`, which is the number the admin sizes the frame from, so
  pointing at something would move it. The status mix gained real bars beside
  its proportion strip, the traffic chart re-fits its `viewBox` to the box the
  card gives it rather than letterboxing a fixed aspect into it, and every
  panel carries an `i` explaining its own numbers in two lines.
  The bounds are the product, not an implementation detail: route patterns keep
  ids and project names out of the series space, endpoints past 256 collapse to
  one `* <other>` row, the chart prunes to sixty minutes, latency is a fixed
  histogram rather than retained requests, directory walks follow no symlink and
  stop at 50,000 entries, and remote-provider capacity is `null` rather than
  guessed. No request parameter, query string, caller, body, credential, content
  or filesystem path enters the accumulator — the API test asserts the snapshot
  does not contain the path it was configured with.
  Three defects were fixed in review before this landed. A **percentile could
  read above the maximum beside it**: `LatencyHistogram.percentile` returned the
  bucket's upper boundary unclamped, so ten 3ms requests answered
  `p95 = 5, max = 3` — and since a healthy silo puts nearly every request in the
  1–5ms buckets, that was the *normal* display rather than an edge case, printed
  side by side in one endpoints row. The bound is clamped to the slowest request
  actually observed; where the maximum is the looser of the two, the boundary
  still wins. The **media library was counted twice**: `[blob_storage] path`
  defaults to `<storage.path>/media`, so the data-directory walk already
  contained every media byte, and the panel drew the two as peer cards a reader
  would add — a 40 GiB library showed as "data 42 GiB" beside "media 40 GiB".
  `StorageMetrics.directory` now takes a subtree to skip and `sample` passes the
  media root when it is strictly nested, which keeps `files` and the truncation
  cap honest as well as `bytes`; a library pinned outside the data directory is
  unaffected, and one pointed at the data directory *itself* is left alone
  rather than reported as empty. And the plugin shipped a **hand-written 49-line
  `silo:api`** instead of silo's own 319-line file: its `SiloPluginDefinition`
  was a bare `[name: string]` index signature, so a mistyped route key or a
  wrong handler arity typechecked clean, and `ValidationError`/`ForbiddenError`
  were not declared at all. It carries the canonical file now, and
  `first-party-plugin-drift.test.ts` holds **both** first-party plugins to it,
  byte for byte, the way `create-silo-plugin-drift.test.ts` already held the
  scaffolder's copy.

- **The visual schema editor round-trips every shape `type` can take, so a save
  no longer rewrites an imported collection (2026-09-01).**
  `SchemaDraft` was the reader the entries-view change above deliberately left
  alone, and the only one of them that also *writes* — which is what made it
  the damaging one rather than the cosmetic one. Two halves had to line up for
  the corruption: `kindOf` matched `property.type` against `SchemaFieldLabels`
  as a scalar, so `["integer", "null"]` hit no label and fell through to the
  `'string'` default, and `build` maps **every** field through
  `toProperty`/`applyKind` — not just edited ones — whose default branch did
  `property.type = field.kind`. So opening an imported collection in the visual
  editor and saving *anything*, a description typo included, rewrote every
  column from `["integer", "null"]` to `"string"`, and the collection then
  refused the nulls it already stored: content that imported fine became
  content that would not save. `kindOf` reads through `SchemaType.of` now.
  Writing it back needed somewhere to put the fact, because `toProperty`
  spreads `field.raw` and then `applyKind` assigns over `type` — so `raw`
  cannot be what carries it. `SchemaField.nullable` is that place, read by
  `toField` through the new `SchemaType.isNullable` and applied by a `setType`
  helper every branch of `applyKind` goes through (`media`, `enum` and
  `ref-array` write a type too, and a nullable one of those is just as real).
  Kind and nullability stay **independent**: switching an imported integer to a
  string writes `["string", "null"]`, because the dropdown says what the column
  holds and the rows underneath still say it may be blank. `ref` is the one
  branch that cannot honour it — a `$ref` carries no `type` — so the fact stays
  on the field and reappears if the author picks a drawable kind again. The
  third scalar read in the same file went with them: `toField` detected a
  reference *list* with `property.type === 'array'`, so a nullable one
  (`["array", "null"]` with `items.$ref`) read as a plain string field and
  saved as one, losing the `items` subtree along with the union.
  The default branch was reached by two other shapes as well, and both got an
  answer of their own rather than the shared fallback that was the whole
  defect. A property declaring **no** type — what `StrapiColumns.schemaFor`
  writes for a `json` column, where the honest schema is "anything" and
  narrowing to `object` would refuse the arrays that are just as common — is
  now the **`any` kind**, read by `SchemaType.isUntyped` and written back as no
  `type` at all. It is a real entry in `FieldKindSelect` rather than a
  construct, because unlike `oneOf` it *is* drawable and has no subtree to
  preserve: an author can widen a typed column to `any` and narrow a `json` one
  to `object` without leaving the visual editor, which the Code-view escape
  hatch would have denied them. An **array form naming anything other than one
  real type** is the case that genuinely cannot be drawn, and joins
  `oneOf`/`anyOf`/`allOf` as a `construct`: `SchemaType.isUnresolved` feeds
  `constructOf`, so `["string", "number"]` — and a degenerate lone `["null"]` —
  keeps its original subtree and is labelled `type union · edit in Code view`.
  Guessing a winner there would throw the other type away, which is the shape
  of the bug being fixed. The three readers are deliberately **total** over the
  keyword: `of` answers when it resolves to one type, `isUntyped` when there is
  none, `isUnresolved` for the rest, and a test asserts exactly one of them
  claims any given shape — that totality is what leaves no path back to a
  fallback. `schema-draft.test.ts` pins the cases the report named
  (`["integer", "null"]`, `["string", "null"]`, `["string", "number"]`) plus
  the ones that would regress quietly: a plain `"string"` must stay a bare
  scalar, a bare `{}` must stay bare, and a whole imported document — nullable
  columns and a `json` one — must come back unchanged from a save that edits
  one description.

- **A property's `type` is read as the union JSON Schema allows, so an imported
  nullable number is a number again (2026-09-01).**
  `type` is a string *or an array of them*, and the array form is what content
  from an import carries: `StrapiColumns.schemaFor` writes `["integer", "null"]`
  for every integer column, because a field left blank in Strapi's admin is a
  `NULL` and refusing those would refuse most real content. Three readers in the
  entries view compared it against `'integer'` — `EntriesTable`'s own
  `isNumeric`, `FilterFields.valueType` and `Columns.isAutoSafe` — so each was
  false for exactly the fields a real import produces, and nothing looked broken
  enough to name: `org-quicko-countries` drew `numeric_code`'s **values**
  right-aligned, because `CellValue` decides that from `typeof value` per row,
  under a heading still aligned left, which is the "two different columns" the
  header comment already warned about. The quieter half was the filter builder,
  which offered the column the *string* ops: `FilterModel.coerce` would then have
  sent `"290"` for a field holding `290`, a filter that draws correctly, sends
  correctly, and matches nothing. The keyword now has one reader,
  `schema/schema-type.ts` — `SchemaType.of` drops `"null"` and answers `null` for
  a genuine two-type union (`["string", "number"]`), because no cell, op list or
  input can render two types as one thing and guessing which one wins is how the
  original defect got written. Alignment moved with it: a numeric column is
  right-aligned end to end (`.numericCell` beside `.numericHead`), the heading is
  `row-reverse` rather than merely pushed right so the *label* is what lines up
  with the numbers instead of the sort icon, and the em-dash an absent value
  shows sits with the numbers rather than on the far side of its own column —
  which a nullable column has plenty of by construction. Deliberately left
  alone: the readers in `forms/` (`BaseInputTemplate`, `build-ui-schema.ts`,
  `media-value.ts`), `ApiGuide`'s sample value, and `SchemaDraft`. That last one
  is the one worth fixing next and is not cosmetic — `kindOf` reads a nullable
  integer as a `string` kind and `build` rewrites *every* field on save, so one
  visual-mode save of an imported schema collapses `["integer", "null"]` to
  `"string"` and the collection then rejects the nulls it already stores.

- **The `⌘K` command palette is gone; the smart bar is the only search UI
  (2026-09-01).**
  The rework that moved results into a dropdown beneath the bar left
  `views/search/CommandPalette.tsx`, its CSS Module and `palette-seed.ts` in
  the tree with nothing mounting them. `SmartSearch` had already absorbed the
  whole of what the overlay did — the same `api.search.run` call, the same
  `PaletteResults`/`SnippetView` pipeline, the same keyboard walk — and `⌘K`
  focuses the bar now rather than opening anything. All three are **deleted
  rather than re-mounted**: the alternative was two UIs answering one question
  from one pipeline, free to drift apart on every later change to it, and the
  overlay's own reason for existing is gone — it searched the whole instance
  because it had no page to sit on, where the bar is already in the scope the
  sidebar and breadcrumbs put the reader in. `PaletteSeed` went with them; it
  existed only to carry the typed text and the scope chip *across* to the
  overlay, and an in-place dropdown reads both from the state it already
  renders from. The `Palette*` names in `views/search/palette-results.ts`
  stay — that file is the bar's result builder and always was; only the second
  consumer it once had is gone. The sidebar's `⌘K` trigger is struck from
  `resources/design/admin-ui.md` too: that button became the `⌥F` collection filter
  earlier and the doc had not caught up.

- **The top-bar search reaches the whole scope again, and lists the collections
  it promised (2026-09-01).**
  Two defects in the same day's search rework, one of them a silent one.
  **The text stopped arriving.** The admin had been changed to send its query as
  `?query=`, but §5.5 names that parameter `q` and that is what the routes read.
  A server process started before the rename therefore saw *no text at all* —
  and a search with no text is a legitimate filter-only search (§5.5), so it
  answered with every entry the key can read, ordered `-$.updated_at`. The first
  page of that is whichever collection was written last, which is why a
  scope-wide search for "United" came back as a page of Indian states. **That is
  the failure direction D19/D30 exists to prevent**: a parameter the far side
  does not recognize *widened* the search rather than failing it, and no error
  said so — the reason the reach lives in the path is that a forgotten parameter
  must not be able to do this. Renaming a wire parameter also silently coupled
  the admin to a server restart, which is what turned a same-tree change into a
  bug. The wire name is `q` on both sides again, `SearchQuery.query` stays the
  only field the admin's own call sites name, and `search-api.test.ts` pins the
  built request URL so the rename cannot come back unnoticed.
  **Collections are results now.** The bar says "Search collections, entries,
  media…" and listed only the last two. `PaletteResults.build` takes ranked
  `ScopeMatch`es and emits them as a **leading** group: they are navigation
  rather than content, and there are at most a handful. They are matched from
  the session's own collection list through the same `ScopeMatcher.rank` the
  `@`-mention popup uses — no second request, and no second definition of what
  "matches a collection" means, including its field-name matches, which the row
  names (`field: gst_code`) since the collection's own name does not explain why
  it is on screen. Capped at five so the entry hits stay above the fold, and
  suppressed entirely while a chip is set: the reader has already narrowed to
  one collection, and offering a list of collections would undo that. The
  `Searching…` row now waits on the entry search alone, since a matched
  collection fills the list before the request returns.

- **Projects, environments and collections became ULID-keyed records, so all
  three can be renamed (D51, 2026-09-01).**
  A typo in any of the three names was permanent, and the cause was that none
  of them was a keyed entity: `entries`, `schemas`, `media_references` and
  `entry_search` each repeated the names as literal columns. All three are now
  records with a ULID primary key and a mutable `name`, every internal
  reference is by id, and a rename is one `UPDATE` of a `name` column — no
  entry, index row or blob moves, and `seq`, `rev`, timestamps and entry ids are
  all preserved. `PATCH /api/projects/{p}`, `PATCH .../environments/{e}` (both
  spellings) and `PATCH .../collections/{c}` take `{name}`, are bound to
  `?expected_id=` so a request delayed in flight cannot rename whatever took the
  name meanwhile, and answer a preview under `?dry_run=true`. Authority is a new
  `RenamePermissions = [collections:create, collections:delete]` at the
  subject's own reach, checked at **both** names.
  **`collections` replaced the `schemas` table** rather than joining it — two
  tables would give "does this collection exist" two answers that can drift —
  and its `schema` column is `NOT NULL`. That costs two things, both stated
  rather than discovered: an archive carrying `content/<name>/` with no
  `schemas/<name>.schema.json` is **refused by name** instead of having a
  permissive schema invented for it, and `Storage.put` **refuses an entry whose
  collection has no record** (a project and an environment are pure containers
  and are still created implicitly; a collection is not). The seven system
  collections are named once in `SystemCollections` and seeded into both
  adapters with `{"x-silo-system": true}` and the reserved names as their ids.
  Together those rules retire the `listSchemas ∪ listEntryCollections` union in
  `CollectionService`, `ScopeService.collectionsIn`, `Exporter`, `ScopeCopier`,
  `ScanSearcher` and `SqliteSearcher.reindex`.
  SQLite relationships are composite (`environments(project_id, id)`,
  `collections(project_id, env_id, id)`, entries referencing that triple,
  `media_references`/`entry_search` referencing the entry pair
  `ON DELETE CASCADE`), `PRAGMA foreign_keys` is on, `foreign_key_check` runs at
  open, and DDL, seeding and the format stamp are one transaction. Resolution is
  per adapter on purpose: SQLite caches name→id and drops it whole on any write,
  the fs adapter caches nothing and reads markers per operation, because that
  adapter exists for `rsync` and `git checkout` (D23's argument). On disk the
  layout still uses names — it is the export format and is meant to be read —
  so ids live in `.silo-project`, `.silo-env` and a new
  `schemas/.<collection>.silo-collection`, which `Exporter` writes and
  `ImportWalker` reads, minting when absent and keeping the destination's id
  where the name already exists. Two long-standing transfer bugs go with it: a
  project holding no environment is finally exported (`listScopes()` answers
  pairs and could never name one), and replace-import stops deleting a schema
  before re-putting it, which under record keying destroyed the record and
  reminted its id. `FormatVersion` resets to `"1"` and there is **no
  migration** — both adapters refuse an older directory with the message they
  already had.
  **Claims stay name-based**, because a ULID fails the claim grammar's id
  pattern and ULID claims would be unreadable and would break the
  cross-instance key portability `--with-keys` exists for. So the one cascade
  records do not remove is the claim rewrite, and it turns on a single
  distinction: **a literal segment is a reference and is rewritten; a wildcard
  segment is a pattern over names and never is.** `collections:*/dev/*` already
  matches scopes that do not exist yet, which is what per-segment wildcards are
  for (D19), so rewriting it to `*/prod/*` would silently change authority in
  every project — and leaving it alone genuinely changes what the key reaches.
  Both readings are correct and neither is a rewrite, so the answer is
  disclosure: `ClaimRewrite` (pure, in `shared`) reports those separately, and
  the route, the response, the audit `detail` and the admin's confirm dialog all
  print both lists. Completeness is a correctness requirement rather than a
  nicety, because D34 checks `hooks:` claims before an event crosses into a
  worker, so a missed rewrite stops hook delivery with no error anyone sees. The
  cascade covers `_keys` and `_plugins`, staged behind a `_scope_renames` marker
  carrying the **enumerated record ids** — a bounded worklist, not a re-derived
  query, which would rewrite the wrong records if a new project took the freed
  name first — and the marker **doubles as a name reservation**, which is what
  makes `resumePending` safe to be non-fatal. It runs before plugins load,
  unlike the two media resumes, since a plugin boots on the authority its record
  holds; one whose grant moved is restarted onto it. `silo.toml`'s
  `[[plugins]] claims` half is **refused rather than rewritten**, on D34's own
  reasoning that an API able to write that file is a code-execution primitive
  wearing a management claim.
  A **collection** rename additionally rewrites the schema graph: `$ref`
  strings including self-references, and the `$defs` keys `SchemaBundler`
  derives from collection names — stripped and re-bundled rather than patched,
  validated before anything is written, and asking for
  `collections:schema:update` on every referrer up front. On the filesystem it
  is the one rename that is not a single syscall, so the destination marker
  carries `moving_from` and `FsCollectionStore.resumePending` finishes it at the
  next open; recovery is decidable because the id is in both places — a
  destination marker holding this id is this rename half-done, any other id is a
  real collision. `SqliteSearcher` keeps its claim predicate as a name
  comparison in the same statement as the match, over record tables joined
  through subqueries that **rename their columns**, because all three carry
  `id`/`name`/`created_at` and the shared compiler emits envelope columns
  unqualified. `Meta` gains `defaults_initialized`, so `initDefaults` seeds once
  per instance and a renamed or deleted default is not resurrected at the next
  start. D20's derived existence rule is **superseded**: a scope exists exactly
  when its record does, and emptying one no longer removes it.

- **The Strapi importer's target is the plan's, its uploads land in the folder
  that was configured, and the package is a directory per subject (2026-09-01).**
  Three bugs from one live run, and none of them was in the importing.
  **The target scope was configured *and* chosen**, which is two answers to one
  question: `[plugins.config]` carried `project` and `env`, `GET /plan` proposed
  them, and the panel rebuilt its two selects on every `render()` — after staging
  the uploads, on every 700 ms poll of a running import — putting them back to the
  proposal each time. An operator who retargeted a plan and then sent their files
  watched the import go to `default`/`prod` without being told. Both keys are gone
  from the config schema; `SiloTargets` (new, in `src/silo/`) reads the projects
  and environments the grant can see, `GET /plan` now answers with those targets
  beside the plan so the selects and the proposal cannot disagree, and the panel's
  `change` handlers write into `state.plan` so a re-render restores the operator's
  choice rather than overwriting it. A plan with no scope on it is refused by
  naming the two selects — `SiloTargets.defaultOf([])` proposes nothing rather
  than the plausible `default`/`prod`, because a guess is what produced an import
  that went somewhere instead of one that said it had nowhere to go.
  **`media_folder` was documentation.** Silo validates `[plugins.config]` against
  the manifest's JSON Schema and hands it over as written — `PluginConfigValidator`
  compiles Ajv without `useDefaults`, and nothing else fills a `default` in — so
  the manifest's `"default": "strapi"` never reached the worker, and the plugin's
  own fallback said `""`. Every import put several hundred hashed Strapi filenames
  in the root of a library whose owner had been told otherwise. `PluginSettings`
  (new, in `src/worker/`) is now the one place a default takes effect and states
  each of them beside the manifest's, and `MediaLibrary` declares the folder with
  `POST /api/media/folders` once per run before the first upload — the upload's own
  `folder` field is what files the asset, but the explicit record is what makes the
  folder visible in the library tree from the first import and what keeps it there
  once every file in it is deleted.
  **And the package was twenty files in one directory.** It is now `src/` with a
  directory per subject — `routes/`, `worker/`, `strapi/`, `staging/`, `silo/`,
  `panel/`, `types/` — and a `test/` tree with one file per subject beside a
  `support/` holding the synthetic export. `index.ts` went from 393 lines of route
  bodies to `activate`, `deactivate` and four `Routes.handlers()` spreads;
  `ImportRuntime` holds the state those routes reach through. The panel stays one
  inlined HTML file, because `contributes.ui` allows one (D41).
  The collection name the plan proposes was the fourth report and needed no
  change: `SiloNames.forList` already carries a component uid whole, so
  `org-quicko.bank` proposes `org-quicko-bank` and not `bank`. That was fixed the
  day before, in `refactor: improve naming conventions and validation`, and the
  screen showing `bank` was a worker that had not been restarted since.

- **The settings APIs check that they can write `silo.toml`, say why when they
  cannot, and a container can name the file with `SILO_CONFIG` (D50, 2026-09-01).**
  An instance deployed to Railway from this repo's Dockerfile answered `500 internal error` to
  `PUT /api/media/storage` and `PUT /api/settings/log` while `GET` on both reported
  `writable: true` and `config_path: "silo.toml"`. That path resolves inside `/app`, which the
  image owns as root while the server runs as `bun`, so `ConfigScaffold` creating the file was
  `EACCES` and the HTTP handler's last branch turned it into a body with no reason in it.
  `CliOptions.configPath` now reads `SILO_CONFIG` below `--config` and above the default, since an
  image someone else built has no argv to edit; it deliberately does not make a missing file an
  error the way `--config` does, because a fresh volume has none and the first save creates it. The
  Dockerfile sets `SILO_CONFIG=/data/silo.toml`, on the volume with the database and the media,
  `/app` being both unwritable and replaced on every deploy. `ConfigFileAccess` (new, in
  `settings/`) probes the path for the view — the file's own write access, or the nearest ancestor
  directory that exists, since the scaffold creates the rest — so `writable` stops meaning "was I
  handed a path", and `MediaStorageView`, `MediaPolicyView` and `ConfigSettingsView` carry a
  `read_only_reason` the two admin pages print in place of the sentence they used to assert.
  `ConfigFileAccess.writing` wraps all three table writes: it restores the file on any failure and
  turns a recognised errno (`EACCES`, `EPERM`, `EROFS`, `ENOSPC`, `ENOTDIR`, `EISDIR`, `ELOOP`,
  `ENOENT`) into a `ValidationError` naming the path and the remedy, while anything with no errno
  keeps its own type and its `500`. `TomlTableEdit`'s three refusals became `ValidationError`s for
  the same reason: they are sentences an operator has to act on, not faults. The probe is advisory
  and the write is the authority, because permissions change and volumes fill between a `GET` and a
  `PUT`.

- **Folder merge no longer leaves a duplicate `_media_folders` record, and the
  merge dialog names its own verb (D49 audit fix, 2026-08-31).**
  `MediaFolderMoveService` writes folder records put-then-delete so a crash leaves a duplicate
  rather than losing one, and `putFolder` mints a fresh id to make that true. Under `merge: true`
  the destination can already hold an explicit record for the same path, and putting a second one
  there left two records naming one folder — permanently, on a *successful* merge, and invisibly,
  since `MediaFolderService.list` dedupes through a `Set`. Each merge into the same destination
  added another. The put is now skipped when the destination path already holds a record: the
  record the delete would be racing already stands, so there is no loss window to protect and the
  put only duplicated it. A crash is once again the only thing that can leave a duplicate behind.
  `DangerConfirm` gains an optional `busyLabel` (defaulting to the delete wording every original
  caller wants), because it hard-coded "Deleting…" while busy — so `MergeFolderDialog`'s button
  read "Deleting…" mid-merge, and its own `busy` label was dead code. Its copy now says the merge
  cannot be undone rather than that the two subtrees cannot be told apart.
  `.folderOpen` also missed the `border: 0; background: none;` its sibling `.rowNameButton` has,
  so a folder tile’s open region rendered with the browser’s default button chrome.

- **A media force-delete now additionally requires `entries:update` at the
  scopes it reaches, folders gain a rename (with an opt-in merge past a
  collision) and a recursive delete, and the library gains a purge (D49,
  2026-08-31).**
  D48 shipped force gated on `media:delete` alone, an acceptance this supersedes: a
  force-deleted asset's referring entries are not rewritten in storage, but the read path changes
  what every one of them *resolves to*, which is a bulk `entries:update` wearing a `media:delete`
  claim — the same rule `ForcedDeletePermissions`, `TransferPermissions.Replace` and
  `ScopeCopyPermissions.Replace` already state, the fourth place it is true. New
  `MediaForceDeletePermissions.All = [entries:update]`, checked at every scope the force actually
  reaches. Unlike its three siblings the reach is **data-derived**: `RouteAuth.
  requireForcedMediaDelete` (async, unlike `requireForcedDelete`, because it queries usages)
  enumerates the distinct referring scopes via `MediaUsageScopes.reach`, which pages
  `Storage.listMediaUsages` up to a 2000-row cap and checks against the **true** referrer set,
  never the claim-filtered one a refusal's body shows the caller — filtering first would let a key
  force-delete *because* it cannot see the referrers, and a key that cannot read a scope
  necessarily lacks `entries:update` there too, so refusing it is self-consistent. The `403` takes
  the same hidden-versus-visible split the `409` does — it names only the missing scopes the key
  may already read and counts the rest — so checking against the true reach does not become the
  one place that discloses it. Past the cap,
  only a key holding `*` may proceed; a `Storage.listMediaUsageScopes` port method would make the
  cap unnecessary and was declined for now, since port growth needs its own justification. Applied
  to all four force paths, including the two new ones below. The admin mirrors it:
  `MediaForceAvailability.unavailable` hides `AssetInUseDialog`'s force checkbox and button
  whenever the server would refuse it — `visible_capped` (too many referrers to enumerate),
  `visible_count < usage_count` (a referrer this key cannot read at all), or a visible referrer's
  scope is missing `entries:update`. `visible_count` is `MediaAssetService.usages`' true count of
  readable referrers, counted up to the same `MediaUsageScopes.EnumerationCap` rather than
  `items.length` — a page size is not the same question as how many this key may read.

  `PATCH /api/media/folders` (`{from, to, merge?}`, `media:create`) renames or moves a folder, its
  descendant folders and every asset within — no entry touched, no blob moved, the same D23
  property a single asset's rename has always had, one level up. Refuses on collision with `to`
  (an explicit record or one implied by any asset's folder) unless the caller opts in with
  `merge: true`, and refuses moving a folder into its own descendant regardless. No cap on subtree
  size, and no transaction across the record writes, so the rename is **staged** the way a
  deletion is: a `_media_folder_moves` marker written before the first record write and
  cleared after the last, replayed idempotently at the next start by `resumePending` (it
  selects by "still within `from`", so a half-moved subtree converges rather than doubling;
  a completed move's marker clears without writing; a marker naming nothing is dropped).
  The marker is exported with the catalog, so an archive taken mid-rename restores to an
  instance that finishes the job. A crash cannot destroy anything either:
  each folder record now writes **put-then-delete** rather than delete-then-put, so a crash
  between the two calls leaves a harmless duplicate (`MediaFolderService.list` already dedupes
  through a `Set`) rather than losing the folder, and each asset is a single `putAsset` to its own
  id, so a crash mid-loop there only ever splits the subtree across `from` and `to`, both already
  existing per D20's rule. `merge: true` (D49 amendment) is what turns that unfinished state into
  a finished one — a plain retry after a crash meets exactly the collision merge is for — and it
  legalizes a colliding filename inside the merged folder on purpose, since a filename is display
  metadata, never addressing (D23). The admin offers merge only after a plain rename refuses with
  a `409`, gated on `DangerConfirm`'s typed confirmation rather than a checkbox
  (`MergeFolderDialog`, `useMediaRenameFolderFlow`) — a merge cannot be undone by renaming back, the
  same non-reversibility `DangerConfirm` is reserved for elsewhere. `DELETE
  /api/media/folders?recursive=true&force=true` deletes everything inside a folder: without
  `recursive` the route is exactly what it was (still refuses a non-empty folder), except that
  `force=true` on its own is now a `400 ValidationError` rather than a silently discarded flag —
  without `recursive` nothing in the request deletes anything, so there is nothing to force. With
  `recursive`, every asset in the subtree goes through `MediaDeletionService.delete` via the same
  per-id outcome loop `POST /api/media/delete` uses, now factored into a shared
  `MediaDeleteBatch`; folder records are removed only once every asset in the subtree is confirmed
  gone. `POST /api/media/purge` (`{confirm: "purge", force?}`, `media:delete`) empties the whole
  library — the literal confirmation word is required, or a `ValidationError` — paging the catalog
  in fixed-size batches via `MediaPurgeService` rather than loading it all, its offset advancing by
  each page's *surviving*-failure count (excluding `not_found`, whose row is already gone and
  shifts nothing) so a page of successful deletes cannot shift an untried row out of view. `force`
  is checked once, over every id the whole catalog enumerates, before the first delete runs —
  never per page, which would have let earlier pages finish deleting before a later page's
  refusal aborted the request with a `403` that could not say what had already vanished. Both
  answer `200` with the same `{deleted, failed}` shape plus `folders_deleted`. The admin gets
  rename/delete actions on folder rows and tiles — `FolderRow`/`FolderTile` restructured off a
  `<button>` wrapping the whole tile into a clickable name/open region plus a separate actions
  cell, since rename and delete are buttons of their own now — through the same two-dialog flow
  files use (`useMediaDeleteFlow`'s subject is now a `DeleteSubject` union rather than an asset
  list alone), and a low-emphasis "Purge library" action in the library's page head, deliberately
  not beside Upload, through `DangerConfirm` with the force opt-in inside the same dialog.
  `RenameFolderDialog` takes `busy` like every other dialog in this flow, threaded from a new busy
  cell in `MediaLibrary.tsx` around its `onSave` — without it a double click while the async
  `PATCH` was in flight sent a second one, which 404s on a `from` the first already renamed.
  `RenameAssetDialog` had the identical gap (an audit finding folded in here rather than left for
  a follow-up) and gets the same fix: `busy`, an `editingBusy` cell around `MediaLibrary.tsx`'s
  `onSave`, and its Save button and both inputs disabled while the request is in flight. Purge's
  own state (`purging`/`busy`/`error`, and the confirm handler) moved out of `MediaLibrary.tsx`
  into a new `use-media-purge.ts`, beside `use-media-delete-flow.ts`; selection state
  (`selected`, `toggleSelected`, `selectMany`, and the page-boundary clear rule) moved out of
  `use-media-library.ts` into a new `use-media-selection.ts` — both were doing more than one job,
  and D49 had made both worse (a code-design audit fix, no behaviour change).

- **A media delete can force past a live reference, singly or in bulk, and a
  reference that no longer resolves reads back `null` (D48, 2026-08-31).**
  D23's `media_in_use` was terminal: the only way past it was editing every referring entry by
  hand, which does not scale and is not always possible. `MediaDeletionService.delete(id, { force
  })` now skips only the usage check — the saga and its write lock are otherwise unchanged —
  reachable as `?force=true` (strict: only the literal string `"true"`) on
  `DELETE /api/media/{id}` and as the new `POST /api/media/delete`, which takes `{ids, force}` up
  to 100 ids, deletes each sequentially through the same saga (one write lock per id, never one
  over the batch), and **always answers `200`** with a `deleted`/`failed` body — never `204`,
  never a `207` — because each id's outcome is data the caller reads out, including the
  claim-filtered referrers a `media_in_use` failure carries. `ids` are deduplicated preserving
  first-seen order before the loop runs, and a malformed id — a path separator, a NUL byte,
  `.`/`..`, or over the 255-byte segment cap — is its own failure code, `invalid_id`, rather than a
  `ValidationError` that would 400 the whole request after earlier ids in it were already deleted.
  No new claim was added, as an acceptance rather
  than because force grants nothing new: `media:delete` is already
  instance-global and unscoped, but force does add reach, and the `failed`
  body's referrer filtering governs what a caller learns, not what it may
  destroy. The exposure is a plugin already holding `media:delete`, which
  is not on `PluginForbiddenClaims`; a root-only `media:force_delete` is
  the fix if it bites. Entries are **not rewritten** and their usage rows are **not
  deleted**: those rows are derived state `reconcile` re-derives from entries regardless, and
  rewriting content on a delete is a mass mutation D23 never does. No audit action was added
  either — `core/audit/audit-action.ts` audits authority changes, and entry/content writes are
  deliberately outside that trail.

  What makes force safe to ship is the read path. `MediaLinkResolver.forPayload` now consults the
  catalog for **every** reference in a response, not only when `base_url_target = "store"`, so a
  force-deleted asset's field answers `null` instead of a URL that 404s, in `server` mode as well
  — one `catalog.findAsset(id)` point read per distinct reference, in a bounded loop, capped at
  200, never one filtered query over the whole catalog (`FsEntryStore.list` reads and parses every
  document in `_media` before filtering, by design — §6.3 — so an `in` query over `$.id` would
  cost the entire catalog per response). `MediaLinks` tracks an `asked` set alongside its `keys`
  map, so a reference is `null` iff it was asked about and not found; one past
  `MediaLinkResolver`'s 200-lookup cap, or a pre-D23 legacy value, was never asked and resolves
  exactly as before. `MediaResolver.resolveMediaFields` needed no logic change for this — its
  array `.map` already never shortens the array, so an unresolvable element was already `null`
  **in that slot**. The cost is half of D46's `EntryUtils.toApiResponse` purity property: the
  function itself stays synchronous, but the zero-I/O case D46 carved out for `server` mode is
  gone, since the lookup now always runs, on all five read paths that build one.

  The reference is not rewritten, only answered as `null` on read, so a client that fetches such an
  entry, edits an unrelated field and PUTs the whole object back sends `null` for the media field —
  `MediaRefs.canonicalize` passes `null` through, so that write really does destroy the reference,
  and for the ordinary media schema `null` also fails ajv8/the server validator's own check, failing
  the save on a field nobody touched. `EntryForm`'s submit path now runs `MediaValue.omitUnresolved`
  first, which drops a media field that reads `null` from what gets sent rather than sending it, so
  an optional field saves clean and a required one fails with an honest "required" error instead.

  The admin's delete flow is one dialog when nothing selected is in use and two when something is,
  never three: `DeleteAssetDialog` now takes a list (one file is a list of one) and calls the bulk
  route; if the server refuses any of them, that dialog is replaced by `AssetInUseDialog` — now
  showing every still-referenced file with its claim-filtered referrers, an opt-in checkbox, and a
  Force delete button disabled until it is checked — which retries only the still-refused ids,
  forced, and closes. Selection is assets only, never folders; a checkbox on each row/card, a
  header "select page" checkbox in list view, and a selection bar (count, Clear, Delete) that
  clears on folder/page/query change and after a successful delete. `MediaDeleteOutcome` is the
  pure half of the two-dialog decision, so it is testable without a DOM. `not_found` and
  `invalid_id` failures get their own dismissible state in `useMediaLibrary`, on the same pattern
  `media_delete_stalled` already used — a state `reload` never clears — because folding them into
  `error` meant the reload every successful delete triggers wiped the message a few milliseconds
  after it appeared.

- **The rest of `silo.toml` becomes editable from the admin (D47, 2026-08-31).**
  D45 and D46 put two tables behind the API and left four where they were, so an operator on a
  managed platform could point silo at a bucket but could not raise the log level. New
  `GET /api/settings` and `PUT /api/settings/{table}` cover `[log]`, `[search]`, `[schema]` and
  `[auth]` behind a new **`settings:configure`** claim, with a **Settings → Configuration** page
  of one card and one Save per table.

  Two things make it unlike its predecessors. It is **spec-driven**:
  `apps/server/src/config/config-sections.ts` states each field once — TOML key, type, the
  `SILO_*` variable that beats it, whether it needs a restart, and the admin's own label — and
  `SectionTable`, `ConfigSectionSettings`, the override report and the admin's form all read
  that one statement. Four more hand-written trios would have been twelve files whose only real
  content is that mapping, and the way that goes wrong is a field appearing in the form and in
  the writer while nothing reports the variable quietly winning over both. The spec travels to
  the admin in the response, so a new setting appears on the page with nothing to change there.

  And it is the first that **cannot always apply what it saves**. `MediaStorageSupervisor` swaps
  a store; a tokenizer rebuilds an index at boot and a log file is a handle opened once. So
  `ConfigSupervisor` keeps the config the process *started on* separate from the file, updates it
  only where something genuinely applied, and reports the difference as a restart owed — kept out
  of `in_force` rather than echoed back into it, which would be worst exactly where it matters,
  since `[log] file` is what somebody reads when they are already lost. `Logger` became mutable
  in its threshold, format and access-log switch and stayed immutable in its sinks;
  `LoggingMiddleware` is now always installed and asks the logger per request, because an access
  log you must restart to enable is one you cannot turn on to watch a problem you are having.

  Two settings are reported rather than freely written. **`[storage]` is read-only**: changing
  the driver or the data directory does not configure this instance, it names a different one,
  and doing that from a browser means watching the content vanish at the next restart with the
  file saying you asked for it. **`[auth] disabled` may be set to `false` and never to `true`**,
  because an API able to switch off the authentication protecting it is a lock whose key opens
  itself; the tightening direction stays open, since an instance running with auth off is one
  where every caller is already root. `settings:configure` is root-only by preset and joins
  `PluginForbiddenClaims` — `[schema] allow_remote_refs` alone turns every schema validation into
  an outbound fetch of the holder's choosing. Changes are audited as a new `settings.configure`
  action. `[[plugins]]` stays out on purpose: it decides what code runs, and the grant model
  exists to keep that a reviewed decision rather than a text field.

- **Media URLs and the upload allowlist become configuration (D46, 2026-08-31).**
  Two gaps D45 left. Media URLs were rooted at whatever host a request arrived on, so an
  instance behind a CDN — or one serving an email CMS, whose readers cannot authenticate — could
  not hand out a stable public link at all; and any file whatever could be uploaded, because
  nothing between the multipart parser and the blob store asked what it was. Both are now a new
  `[media]` table (`apps/server/src/config/media-config.ts`): `base_url`, `base_url_target`,
  `extensions`, read by `ConfigLoader`, overridable by `SILO_MEDIA_*`, and edited on the same
  **Settings → Media Library** page behind the same `media:configure` claim through a second
  route, `GET`/`PUT /api/media/settings`, with its own Save. Two routes rather than one because
  they are two tables with two failure modes: a bad allowlist is a typo, a bad bucket cannot be
  opened at all, and folding them together would make correcting the first depend on the second
  still working.

  `base_url_target` is the part with consequences. `server` keeps silo in the read path and
  addresses an asset by catalog id, which is what has always let `EntryUtils.toApiResponse` stay
  a pure synchronous function: `silo://media/<id>` resolves from the reference alone. `store`
  addresses the **blob key**, since that is what a bucket serves, and the key lives on the
  catalog record — so `MediaLinkResolver` resolves it once per response, before the entries are
  mapped, and never inside the mapping; in `server` mode it does no I/O at all. An asset whose
  key was not resolved falls back to silo's own origin rather than to the configured base,
  because the CDN has never heard of `/media/<id>` and a link rooted there would 404 (D35's
  judgement about a base that resolves nowhere). `MediaResolver` kept the schema walk and handed
  the URL policy to a new `MediaLinks`; `toApiResponse` takes that object instead of a base
  string, at five call sites.

  The allowlist is checked on the **extension**, not the declared content type: a multipart part
  carries whatever `Content-Type` the client chose, so trusting it lets the caller decide whether
  the caller is allowed. Only the last extension counts, so `invoice.pdf.exe` is an `.exe`. It is
  checked before any bytes are written, so a refused upload leaves nothing for `reconcile` to
  find, and on **rename** as well — `PATCH /api/media/{id}` is the other way a filename enters the
  library, and without it `report.png` becomes `report.exe` afterwards and the check is
  decoration. An empty list is refused at parse; `["*"]` is how "accept everything" is said out
  loud. **This is a behaviour change on upgrade:** an instance with no `[media]` table now gets
  the default allowlist (images, video, audio, PDF) and will refuse file types it accepted
  before. `svg` is in the default with a caveat recorded in the scaffold and the docs: it can
  carry script and `/media/{id}` serves it inline from silo's own origin.

  `ServiceContext` gained a `mediaConfig` cell with `useMediaConfig` beside `useBlobStorage`, so a
  save applies to the running process in one assignment. `BlobStorageTable`'s text mechanics moved
  to a shared `TomlTableEdit` — the edit is text so comments outside the table survive, the result
  is parsed before it is written, and the write is abandoned unless the rest of the document reads
  back identical — with `MediaTable` as the second user. `MediaStorageOverride` became
  `SettingsOverride`, now that two pages report one.

  **D23 is untouched.** Mirroring media folders into S3 was considered and refused: S3 has no
  rename, so a move would become a copy-and-delete of the bytes and would break every URL already
  published for that file, which are the two costs D23 exists to avoid. Blob keys stay flat and
  folders stay catalog metadata, in `store` mode as well.

- **Media storage is configurable from the admin (D45, 2026-08-31).**
  Where the media library keeps its bytes was reachable only through `silo.toml`, the
  `SILO_BLOB_*` variables or `--blob-path`, so an operator on a managed platform with no shell
  could not point silo at a bucket at all. New `GET`/`PUT /api/media/storage`
  (`apps/server/src/http/routes/media-storage-routes.ts`, registered before `MediaRoutes` so
  `storage` is never read as an asset id) and a **Settings → Media Library** page in the admin,
  both behind a new `media:configure` fixed claim. New `apps/server/src/settings/` holds the two
  halves: `MediaStorageSettings` decides which value wins (parse a body, merge over *the file*,
  name the fields the file does not decide) and `MediaStorageSupervisor` applies it.
  New `apps/server/src/config/blob-storage-table.ts` reads and rewrites the `[blob_storage]`
  table as text the way `PluginBlockWriter` handles `[[plugins]]`, parsing the result before
  writing it and abandoning the write unless the rest of the document reads back identical.

  A save is ordered by D42/D43's rule — the file must never describe a state the next `serve`
  cannot reach: the driver is checked against `ProviderRegistry` before anything is written, the
  file is written, the config is re-read through the same `reload` closure `PluginSupervisor`
  holds (flags and environment back on top), and the store is opened from *that* rather than from
  the posted body. A configuration that cannot be opened restores the file byte for byte and
  answers 400. `ServiceContext.blobStorage` became a cell behind a getter with
  `useBlobStorage` beside `useHooks`, so the swap is one assignment and every media call site
  picks it up on its next call; `SiloService.blobStorage` is now a getter over it.
  `SiloRuntime` retains the `ProviderRegistry` it opened storage with, so a provider plugin's
  blob driver stays selectable. Changes are audited as a new `media.configure` action.

  The API reports `file` and `in_force` as two configurations with an `overrides` list between
  them, and the page edits the first. Both halves are load-bearing: the fs media path is
  `<data dir>/media` *precisely while nobody has named one*, so a form seeded from what is in
  force would save that back as a literal and break `--data`, and an operator would otherwise
  type a bucket that `SILO_BLOB_S3_BUCKET` was quietly beating. The secret is write-only —
  the read carries `secret_access_key_set` and never a value, an omitted secret keeps the file's
  and `""` clears it, and the merge base is the file so a credential held in the environment is
  never copied into it. `media:configure` is carried by no preset but root and joins
  `PluginForbiddenClaims`. Switching provider moves no bytes, and the page says so.

  The secret's field follows from being write-only rather than working around it: a stored one
  shows as a fixed-width mask in a box that takes no keystroke, and **clearing it is what opens
  the box** for a replacement, so the two states are set together rather than exclusively.
  `MediaStorageDraft.payload` therefore reads the typed value *before* the clear flag, since the
  other order would discard what was just typed and leave the instance with no credential at all.
  The endpoint placeholder names a self-hosted gateway, not `s3.<region>.amazonaws.com`, which
  above the words "leave empty for AWS" read as an instruction to fill it in.

- **An install with no `silo.toml` now writes one (2026-08-27).**
  `POST /api/plugins/install` and `silo add` used to install, start and grant a plugin and then
  warn that it would not come back at the next start, because the path they were started with named
  no file. New `apps/server/src/config/config-scaffold.ts` owns the annotated default config
  (`render` moved off `InitCommand`, which now holds only the `--force` refusal) and adds `create`,
  a `wx` write that answers whether it made the file. `PluginInstallation.list` and
  `AddCommand.register` call it before appending the block; `add` calls it *after* the claim
  confirmation, so a declined grant writes nothing. A process with no config path at all keeps its
  warning rather than guessing `./silo.toml`. `PluginBlockWriter.exists` is now used only by the
  uninstall path.

- **The Strapi importer proposes the whole source name (2026-08-27).**
  Naming moved out of `ImportPlans` into new
  `plugins/silo-plugin-strapi-import/silo-names.ts` (`SiloNames`), which owns silo's id rule
  (`^[a-z][a-z0-9_-]{0,63}$`), the proposal derived from a Strapi uid, and the uniqueness and
  length trimming around it. `nameFor` shortened a component uid to its last segment, so
  `org-quicko.bank` proposed `bank` — the name every other Strapi export also proposes, in an
  instance where collections are flat. `SiloNames.forList` carries the uid whole
  (`org-quicko-bank`), drops `api::`, and drops a segment that only repeats the one before it so
  `api::article.article` still proposes `article`. Hyphens survive now, because the plugin had
  been validating against a stricter underscore-only regex of its own instead of silo's rule;
  `unique` also keeps a proposal inside 64 characters once the configured prefix and any `_2`
  suffix are on it.

- **Plugins uninstall from the API and the admin (D43, 2026-08-27).**
  `DELETE /api/plugins/{name}` removes a plugin's `[[plugins]]` entry, worker, record, managed key
  and package, behind `plugins:enable`. New:
  `apps/server/src/plugins/registry/plugin-uninstallation.ts`,
  `apps/admin/src/views/plugins/UninstallPluginModal.tsx`,
  `apps/admin/src/api/types/plugin-uninstall.ts`. `PluginBlockWriter` gains `remove` (text edit,
  parsed before it is written, takes its own `AddedNote` comment with the block and never an
  operator's), `PluginGrantService` gains `forget`, `PluginInstaller` gains `installed`,
  `RouteAuth` gains `findExpectedRev`, and `plugin.uninstall` joins the audit vocabulary.
  The order is D42's reversed, on the same rule: un-list first and fail hard (a block naming a
  package that is gone fails the *process*, not the plugin), stop the worker, forget the record so
  a re-install comes back approved for nothing, delete the files last and forgive it. The audit
  entry outlives the record. §13.22 in `resources/design/plugins.md`.

- **A plugin's page is a summary plus four sheets, and its panel gets the page (D44, 2026-08-27).**
  The grant, routes, config and trail sections moved into a new right-hand `Sheet`
  (`apps/admin/src/components/modal/Sheet.tsx`), opened from `PluginSectionButton`s that carry each
  section's state. `PluginGrantCard`/`PluginRoutesCard`/`PluginConfigCard`/`PluginActivityCard`
  became `Plugin*Section` and lost their card chrome. Three panel bugs fixed in
  `plugin-panel-preamble.ts`: the height was measured from `documentElement.scrollHeight`, which is
  at least the viewport, so a panel could only grow; the frame's canvas was white behind a
  transparent document; and the `ResizeObserver` was never retained, so it was collected and
  stopped reporting. `PluginPanelFrame` gains a `fill` mode for full screen. §10/§10a in
  `resources/design/admin-ui.md`.

- **Plugins install from the API and the admin, and the block they get carries no claims (D42, 2026-08-27).**
  `POST /api/plugins/install` acquires a package — npm spec, git URL, HTTPS tarball, local path, or
  an uploaded `.tgz` — checks it, starts it, grants it and appends its `[[plugins]]` block, behind
  `plugins:enable`. New: `apps/server/src/plugins/registry/plugin-installation.ts`,
  `apps/admin/src/views/plugins/InstallPluginModal.tsx`,
  `apps/admin/src/api/types/plugin-install.ts`. `PluginSupervisor.install` delegates to the first the
  way `rescan` delegates to `PluginRescan`; `PluginInstaller` gains a public `uninstall`.
  D34 had reserved `/api/plugins/*` for grants and lifecycle, on the argument that an API able to
  write that block is a code-execution primitive wearing a management claim. The argument holds and
  the conclusion had been overtaken: since D39 `rescan` starts arbitrary code named by the file on a
  `plugins:enable` key, so that claim already *is* the primitive, and withholding the install cost an
  operator on a managed platform a terminal without buying a guarantee. What the split still buys is
  kept — the block is written **`claims = []`** and every claim goes in the `_plugins` record.
  Effective authority is the file unioned with the record and only the record half passes
  `assertGrantable`, passes `canDelegate`, is audited and can be withdrawn, so a block carrying
  claims would be a grant no check ever sees, on this install and on every start after it.
  **The order is the security property, and the first cut had it inverted** — side effects ran, then
  checks — which measured on a running instance as three separate breaks: a key holding only
  `plugins:enable`/`plugins:read` installed a plugin with three claims it could not delegate and read
  a 403 while the block sat on disk with all three, the worker ran, and the route answered 200; a
  manifest requiring `keys:create`, which `assertGrantable` says no plugin may ever hold, got it the
  same way; and a *default* install of any package declaring routes or hooks failed at
  `assertServable`, because the default read `permissions.required` rather than
  `PluginGrantResolver.request().required` and so omitted the derived `http:route` and per-hook
  claims — leaving a block for a package the next `serve` refuses to start, which `loadExtensions`
  does not catch, so a failed API call became an unbootable server. `PluginInstallation` now refuses
  what needs no manifest *before fetching*, refuses what the manifest decides *before running*,
  spawns ungranted, grants, and writes the block **last**, with `PluginInstaller.uninstall` undoing
  the package on any earlier refusal. Also fixed in the same pass: a provider-only package has no
  worker and therefore no record (§13.7), which was dereferenced into a 500 and is now reported with
  the reason it waits for the next start; an uploaded archive is capped at 64 MiB, checked from
  `Content-Length` before the body is read and from the part's own size after; `timeout_ms` and
  `on_error` are validated and no longer dropped when there is no config file; the route's two body
  shapes share one field reader; `installArchive` throws the same `ApiError` as every other admin
  call, so a 401 still routes the session back to the gate; and the modal's Cancel button was a bare
  `<button>` inside a `<form>`, so cancelling installed. See §13.21 in `resources/design/plugins.md`.

- **Media thumbnails in the entries grid resolve against the active server's base URL (2026-08-27).**
  In `apps/admin`, `CellValue.tsx` rendered media thumbnails using `src={asset.url}`. Because
  `MediaAssetView.url` is server-relative (`/media/<id>`), browsers resolved thumbnail URLs against
  the admin UI's origin rather than the configured silo instance. This worked only when the admin UI
  happened to be hosted on the same origin as the silo server, and failed with 404s when pointed at
  remote servers or running under the Vite dev server (`http://localhost:5173`). The server's base
  URL is now threaded through `EntriesView` -> `EntriesTable` -> `CellValue` and prefixed to `asset.url`
  identically to `MediaCard`, `MediaRow`, and `MediaWidget`.

- **The Strapi importer carries media as silo media, and the uploads reach it one
  file at a time (2026-08-27).** §13.20 in
  [../design/plugins.md](../design/plugins.md), under "Media, and the transport a
  database export cannot carry". All of it inside
  [`plugins/silo-plugin-strapi-import`](../../plugins/silo-plugin-strapi-import) —
  silo itself is unchanged — but two of the findings are silo's.
  - **A media field is now `x-silo-type: "media"` on a string**, which is silo's
    media type (D23) rather than a shape resembling it. It previously imported as
    an object mirroring Strapi's own — `{ url, name, mime, width, height, size,
    alt }` — and that **validated, read back correctly and was inert**: every
    behaviour silo has for media keys off the keyword, so the admin rendered a
    nested form instead of the picker, `MediaRefs.extract` found no reference and
    counted no usage against a delete, and a read never rewrote the URL. Nothing
    failed. Caught by asking what silo would *do* with the value rather than
    whether the value was faithful.
  - **`strapi_id` is gone, and so is the special case that forced `document_id`
    in beside it.** Both were carried as provenance; silo mints its own id (D2) and
    nothing on either side resolves a Strapi one, so both were fields that looked
    like keys and were not.
  - **The uploads arrive one file per request** — `GET /files` lists what the
    import references and what has arrived, `POST /files?name=` takes one file's
    bytes, `DELETE /files` clears them. The obvious alternative was a zip of
    `public/uploads` through the same bytes route the `.db` uses, and it fails on
    the number that decides it: `PluginRouteBodies.Ceiling` caps **one request** at
    64 MiB and a real uploads directory is routinely larger, so an archive route
    could not carry the case it exists for. Per file the cap is 64 MiB *per file* —
    the unit silo's media library stores in — with no archive reader inside a
    plugin, and progress, retry and resume fall out of `/files` saying what is
    still missing. Matched by **filename**, because Strapi hashes an upload's name
    and writes it flat, so the basename of the `url` column and the name in the
    operator's folder are the same string; the panel offers a directory picker and
    sends only the names the import wants, which is what keeps Strapi's generated
    thumbnails out of silo.
  - **Bytes going *into* silo were reachable through `ctx` all along.** §13.20 said
    "§13.6 puts media bytes out of `ctx`'s reach" as part of why a plugin could not
    be handed a file, and that is true only of *reading*: `/media/{id}` is one of
    the two routes §13.13 confines `ctx` away from, while `POST /api/media` is
    inside `/api/` and takes a multipart body. The asymmetry is right — reading
    that route is unauthenticated, writing is `media:create` — but the sentence
    read as absolute and is now stated precisely. `MultipartBody` encodes the form
    by hand because `ctx.fetch` takes `string | Uint8Array` and nothing else, which
    is the property that keeps a plugin's request a structured-cloneable value.
  - **`POST /api/media` deduplicates nothing.** It mints a new id per request, so a
    `replace` re-import — the thing `replace` exists to let an operator do —
    doubled the media library and left the previous copies as unreferenced assets
    only `silo media reconcile` would ever mention. Measured on a live re-run. The
    plugin now asks whether silo already holds those exact bytes before uploading,
    matched on silo's own **sha256** and not on the filename: Strapi's content hash
    in a name is a convention, a digest is a fact, and the digest is already in the
    catalog record. Whether silo should dedupe on `hash` itself is deliberately
    left open — a plugin cannot decide that two operators uploading the same logo
    want one asset.
  - **Two new optional claims**, each with what its absence costs. `media:create`
    puts the uploads in the library; without it every media field keeps its Strapi
    URL, and a 403 is read as an *answer* — stop uploading, say so **once** in the
    run's report — rather than one refused request per file. `media:read` is the
    dedupe lookup; without it the import still runs and still uploads, and
    duplicates on a re-run. New config `media_folder` (default `strapi`) keeps a few
    hundred hashed filenames out of the library root.
  - Verified live against the 1.6 MB export this was developed against: 530 files
    staged through the route in 2.5 s, 367 entries into 6 collections, every media
    field resolving to a `/media/<id>` silo serves, all 40 then all 530 assets
    carrying a counted usage, and a full re-run reporting **530 matched, 0
    uploaded** with the library unchanged. The ungranted path was measured too, by
    revoking `media:create` and re-importing: one refused request, one message, 28
    fields keeping their URL.

- **Plugins gained byte bodies, admin panels, and silo's first first-party
  plugin (D41, 2026-08-27).** §13.20 in
  [../design/plugins.md](../design/plugins.md). Not a phase — §13.11 was
  complete — but what writing a real plugin found.
  [`plugins/silo-plugin-strapi-import`](../../plugins/silo-plugin-strapi-import)
  imports a Strapi 5 SQLite export into silo collections from a screen in the
  admin, and three of these exist because it could not be written without them.
  **Breaking, once:** a plugin that declares routes moves to `needs_review` on
  the first start after this, because its route surface has joined the digest and
  had never been part of an approval.
  - **A route may be handed bytes.** `ExtRequest` decoded every body as UTF-8 and
    capped every route at one global mebibyte, and `ctx.media` is metadata only —
    so a plugin whose job is ingesting a file was **impossible**, not merely
    awkward. A route now declares `"body": { "kind": "bytes", "max_bytes": n }`,
    `SiloRequest` gained `bytes` beside `body` with at most one ever filled, and
    the cap is the author's to state and silo's to bound at
    `PluginRouteBodies.Ceiling` (64 MiB). A route that declares nothing gets
    D36's behaviour exactly, so nothing already written changed.
  - **The route surface joins the manifest digest.** `http:route` is one claim
    however many routes there are, so the claim list could not see the surface
    change — a package could add `"auth": "public"` to a route in a patch release
    and publish everything it was granted at an unauthenticated URL against an
    approval nobody was asked to reconsider. `routes` now sits in the `_plugins`
    record beside `hooks`, canonicalised as
    `POST /source auth=key body=bytes:67108864` so a `needs_review` diff says
    *which* route changed.
  - **`contributes.ui`: the iframe contract §12.8 deferred.** A package declares
    one inlined HTML file; `GET /api/plugins/{name}/ui` serves it as **JSON**
    behind `plugins:read` with `nosniff` and a `default-src 'none'` CSP, and the
    admin makes it a document inside `sandbox="allow-scripts"` with no
    `allow-same-origin`. Serving it as a document was measured, not assumed, to
    be a credential-exfiltration primitive: the API shares an origin with the
    admin SPA, which keeps an API key per configured server in that origin's
    `localStorage`. A panel's only capability is asking the admin to call **its
    own plugin's** routes with the operator's key — so the panel spends the
    operator's authority and the handler spends the plugin's, and no route here
    needs `auth: "public"`. `readPanelMessage` is that whole boundary, pure and
    tested without a DOM; paths are normalised before they are checked, because
    `/api/ext/x/../../keys` starts with the prefix and resolves to `/api/keys`.
  - **D33's guarantee had a hole.** "A plugin never hears about a write it
    caused" was implemented by copying the causal chain off the *waiter*, which
    exists only while its dispatch is open — so a plugin doing background work
    and declaring a hook was delivered its own writes once that work outlived the
    dispatch. `WorkerHost.serveRpc` now gives an uncorrelated call
    `cause: [name]` rather than `[]`, which is what an equivalent hook-caused
    write already carried.
  - **Three reporting fixes the plugin surfaced.** `POST /collections` is an
    upsert answering 201 either way, so the importer's "created, therefore empty"
    inference made `skip` and `replace` both degrade into `append` and every
    re-import overwrite the schema — existence is now asked through the
    `schema:read` claim the manifest already requested for it. `silo plugin
    doctor` printed hooks and nothing else, so a routes+runtime+panel package
    read as `(no hooks)`. And `PluginApiContract`'s summary for `projects.list`
    promised "each with its environments" where the route answers bare ids —
    wrong in the `silo:api` declarations every plugin author reads, and caught by
    the contract's own drift test.
  - **`create-silo-plugin` can scaffold all of it.** It refused an extension with
    no hooks — `ManifestReader`'s rule before D36, three phases stale — so a
    routes-only plugin was unscaffoldable and an author had to name a hook they
    did not want. It now enforces the real rule ("would anything call it?") and
    emits routes, a runtime and a panel: `--routes "POST /source+bytes:64"`,
    `--runtime`, `--panel`. The body ceiling and the route methods it copies are
    drift-tested against silo's own like every other fact it holds.

- **Appearance settings gained colour mode and a themed sidebar; silo's first
  light mode (2026-08-26).** `Settings → Appearance` was fonts plus a flat
  accent-colour grid; it is now a light/dark/system toggle and a grouped theme
  gallery (Featured, Single colour, Vision assistive) where each entry bundles
  an accent with the sidebar tint it ships with — new `--sidebar`,
  `--sidebar-hover`, `--sidebar-text`, `--sidebar-dim` tokens, wired into
  `Sidebar.module.css` in place of the generic `--panel`/`--text` tokens it
  used before, so a theme now visibly retints the sidebar rather than only the
  accent. Light mode is new: `tokens.css` gained a `[data-theme='light']`
  block, `ThemeManager` resolves `system` against `prefers-color-scheme` live,
  and dark mode's per-theme sidebar hex gives way in light mode to a wash of
  the current accent (hand-tuning a light pair per theme would double the
  palette for a difference light mode already gets for free). Five CSS Modules
  had hardcoded a literal copy of the default accent's hex instead of reading
  `var(--accent)`/`var(--accent-soft)` — exactly the spots a custom accent or a
  light background would expose — and are fixed. Landed alongside it:
  `--text-3` (dark mode's "muted" text token) was ~3.5–4.1:1 against
  `--bg`/`--panel`/`--panel-2`, under WCAG AA's 4.5:1 for normal text; it is
  now `#8890a0` (~5–6:1). Light mode's own `--ok`/`--warn`/`--bad` are darkened
  from their dark-mode values for the same reason — the originals read under
  3:1 on white. See §9 in [../design/admin-ui.md](../design/admin-ui.md).

- **Contributions replace kinds, and every claim carries a reason (D36, completed,
  2026-08-25).** The rest of D36 — the half phase 6 deliberately left — plus
  D37's F6, which was parked on it. §13.19 in
  [../design/plugins.md](../design/plugins.md). **Breaking:** every plugin
  manifest changes shape, and the five retired keys refuse the start by name.
  - **A package is not one thing or the other.** `kind` was an enum, so the two
    restrictions it imposed were arbitrary in both directions: it forced a
    package that only wanted a background timer to **invent a hook merely to be
    called**, and it forbade a storage provider from registering the hook that
    keeps its own derived data in step. `contributes` is any of `hooks`,
    `routes`, `runtime` and `providers`, none exclusive.
  - **Each provider names its own entry module.** Not tidiness — a provider is
    imported into the host before storage is opened, because it *is* the storage,
    while hooks and routes run in a `Worker` afterwards. Sharing the package's
    main module means importing the worker half at the one moment when there is
    no store for it to reach. It also lets one package register two drivers,
    which the singular `provider` block could not express.
  - **`activate(ctx)` is capability without authority.** It costs no claim, and
    the parallel with `http:route` is resisted deliberately: a route is reachable
    by a stranger and runs with the plugin's grant, which is the confused deputy.
    Nobody calls `activate` but silo, it is told about nobody else's data, and its
    `ctx` is the same claim-checked surface a hook's is — what it adds is
    *uncaused* work, not new reach. It runs as a **step after the app is
    attached**, because at the moment a worker starts the surface a `ctx` call
    dispatches against does not exist: `serve` attaches, activates, then binds.
  - **The default grant is `required`.** A flat `claims` array could not say
    whether a plugin is broken without a permission or merely does less, and a
    default has to pick something — approving everything makes `optional`
    meaningless, approving nothing trains an operator to press *Select all*. So
    the CLI, `PUT .../grant` with no body, and the boxes a form opens ticked all
    changed together. `required` is stored **in the record**, because D38's rule
    is that the management API acts on the record and never on the filesystem.
  - **`required` joins the manifest digest; the reasons do not.** Promoting an
    optional claim to required changes what "approve the default" approves
    without changing a single claim in the list. The `reason` strings stay out:
    a package fixing a typo would otherwise move every instance to
    `needs_review` for a decision nobody changed, and re-prompting for nothing is
    how a review prompt stops being read.
  - **A blank reason refuses the start.** Three voices now speak on every grant
    row — the claim is the grammar, `ClaimWords.phrase` is what silo says it
    means, and the reason is what the *author* says the plugin wants it for. Only
    the last answers "should I allow this". `http:route` joined the hook claims
    as **derived** rather than written by hand.
  - **`collection.afterDelete` closes D37's F6.** A forced collection,
    environment or project delete erased every entry underneath it and dispatched
    nothing, so auditing and mirroring plugins saw entries appear and never saw
    them go. One event per collection — carrying how many entries went and a
    `cause` of `collection`, `environment` or `project` — rather than a 100k-event
    fan-out for a fact one sentence long. It dispatches **outside the write
    lock**, which is the whole of the implementation: `CollectionEraser` runs
    inside it, so it returns a count and the caller raises the event after. No
    `before` counterpart, on purpose.
  - **A failing `activate` named neither the plugin nor activation.** Found live.
    `HookBus.run` has always wrapped a failing hook; activation had no equivalent
    because until now there was nothing to activate, so a refused start reported
    only the plugin's own error — `silo: collection "default/prod/mirrors" not
    found`, with nothing tying it to the package that caused it.
  - **A live narrowing below `required` was silent.** Found live. The start warns
    and `PluginLifecycle.reapply` did not — and phase 4 made narrowing a live
    operation while phase 5 made it a checkbox, so the operator who narrows a
    grant was the one person who never saw the consequence. The grant screen now
    says it too.
  - **`silo plugin list|info` reported the record's raw state.** Found live. The
    `_plugins` record describes only the *store* half of a grant, so a plugin
    granted entirely through `silo.toml` sits at `pending` there forever — and the
    CLI printed `[pending]` on the line directly above the `claims:` line listing
    what that plugin was running on. This is D40's `/api/plugins` defect exactly,
    in the other caller of the same fix. Worth recording as a pattern: when a
    defect is a surface reading the wrong one of two sources, the next question is
    which *other* surfaces read the same thing.

- **Plugins serve their own HTTP routes (D36, phase 6, 2026-08-25).** A plugin
  declares routes in its manifest and silo serves them under
  `/api/ext/{name}/*`, gated by a new `http:route` claim. §13.18 in
  [../design/plugins.md](../design/plugins.md).
  - **Reaching a route is reaching the plugin's grant.** A handler gets the same
    `ctx` a hook does, so it acts with **the plugin's** authority and never the
    caller's — which is what a plugin route *is*, since a handler bounded by the
    caller's claims could only do what the caller could have done directly. That
    is the confused deputy, and it shapes everything else: `http:route` is a
    claim so exposure is a decision, `auth: "public"` is declared per route and
    called out wherever routes are shown, and the caller's `authorization`,
    `x-api-key` and `cookie` are **withheld** from the handler — it gets an id, a
    label and claims, so it can be stricter than its route's `auth` and can never
    act as whoever called it.
  - **Routes are data silo matches, not registrations.** One
    `app.all("/api/ext/*")`, looked up through `PluginSupervisor` per request.
    `RouteManager` already documents that registration order is load-bearing for
    Hono's matcher, so letting plugins into that list is letting them break entry
    reads by accident. Interpreting instead means a plugin cannot shadow a silo
    route, cannot reorder one, and **phase 4 applies to routes**: enable,
    disable, revoke, restart and rescan mean here what they already mean for
    hooks.
  - **A route cannot become a loop.** `ctx.fetch` is confined to `/api/` and
    `/api/ext/` is inside it, so a plugin can reach its own route. Refused by
    D33's causal chain rather than by a new counter — a plugin in the chain is one
    whose own work caused the request — and refused rather than skipped, because
    a request has to answer something.
  - **A handler returns a value and never a status.** Nothing is a 204, a string
    is text, an object is JSON, and `{ status, headers, body }` sets one;
    normalised inside the worker, because those forms only exist on that side of
    the clone boundary. A thrown `ValidationError` is a 400 through
    `SiloServer.onError`, so there is one error mapping and not a second one for
    routes. Only the timeout is caught here, as a 504 naming
    `POST /api/plugins/{name}/restart`.
  - **One narrow piece of `contributes`, taken early.** `ManifestReader` refused
    an extension that declared no hooks because "nothing would ever call it",
    which routes make false — and which is D36's own complaint about `kind`:
    it made a package that wanted to serve a route invent a hook to be loaded.
    The check now asks whether *anything* would call it. Declared routes with no
    `http:route` refuse the start, matching `assertDeliverable`.
  - **`HEAD` on a declared `GET` route answered 405,** found on a running
    instance where `HEAD /api/health`, `/api/projects` and `/api/plugins` all
    answered 200. `HEAD` is `GET` without content (RFC 9110 §9.3.2) and the
    callers that send it are caches, proxies, link checkers and uptime monitors —
    none of them anything a plugin author tests with, and a plugin route
    answering differently would be the one route on the instance that does.
  - **`http:route` summarised as a raw string under "Also".** `ClaimWords` named
    it and the per-claim lookup spoke it, but the grant summary's section list
    was hand-written and no prefix matched `http:`. D40 fixed the version of this
    that *dropped* hook claims; its guard asks "was this claim rendered by
    anything", which guarantees a claim is **shown** and not that it is shown in
    words. Families are now derived from the catalogue, and the new test asks
    whether a claim is *spoken* rather than whether it is *known*.
  - **Still open:** D37's F6 — a forced delete dispatches no hooks, so auditing
    and mirroring plugins see entries appear and never see them go. It was parked
    on this phase, and a collection-level hook is a new name in the hook
    *vocabulary*, so it belongs with the rest of the `contributes` restructure
    rather than with the namespace.

- **A post-commit hook's refusal no longer reaches the caller (2026-08-25).**
  Found verifying phases 4 and 5 on a running instance: a plugin granted hook
  delivery but not the claim its `ctx` write needs made an ordinary entry write
  answer **403 on a request that had already succeeded**, quoting a claim the
  *plugin* lacked to a caller who neither needed nor lacked it. `HookBus.run`
  asked what class the error was before it asked whether the hook was terminal,
  so `HookNames.Terminal`'s own rule — "a fault in one of these can never fail
  the request" — held for faults and not for refusals. Swapping the two
  questions is the fix. §13.9 in [../design/plugins.md](../design/plugins.md).
  - **The operator gained a log line, not just the caller a correct status.** A
    `ForbiddenError` was rethrown *before* reaching the logger, so the one party
    who could act on it — an operator who had narrowed the grant a moment
    earlier — saw nothing at all, while the party who could not saw the wrong
    thing. It is now `outcome=dropped` carrying the plugin's own message.
  - **It dates from D31 and nothing newer was needed to reach it**, but nothing
    newer made it ordinary either: it took a hand-edited partial grant and a
    restart, where phase 5 offers it as the second checkbox on the grant screen
    and phase 4 applies it live. Shipping a UI for an operation changes how
    often that operation's edge cases are reached, and the suite had covered the
    rejection path and the fault path without ever crossing either with
    `Terminal`.
  - **A knife-edge assertion in the D35 fetch-budget test went with it.** Adding
    one test tipped `expect(elapsed).toBeLessThan(1200)` into failing about one
    run in five: the call rejects at `timeout_ms - MarginMs` = 1150, so 50 ms
    had to cover a worker round-trip, an ajv pass and a SQLite write. It also
    asserted nothing — the line above it already proves the *call* was bounded
    rather than the worker, because a hook that returns a value is one whose
    dispatch was not killed. §13.10's "assert the clock" holds where duration is
    the **only** symptom; here it is not, so the bound is now coarse enough to
    catch a real hang and nothing else.

- **The grant screen: plugins get an admin UI (D40, phase 5, 2026-08-25).**
  `Settings → Plugins` lists what has a record; each plugin's page is where a
  grant is approved or narrowed, withdrawn, paused, restarted, reconfigured and
  read back. Phase 4 is what makes it worth building — before the supervisor
  every control here would have ended in "restart the server to find out", which
  is not a management surface but a form for editing a file badly. §13.17 in
  [../design/plugins.md](../design/plugins.md).
  - **Hook delivery leads the grant, everywhere.** D34 made it a claim because a
    plugin handed `entry.beforeValidate` rewrites everything written to a
    collection, which no `entries:*` permission grants. A screen listing the two
    as peers would undo that in the one place an operator weighs them, since the
    shorter-looking string is the larger authority. So hook groups come first,
    an intervening hook is flagged where it is ticked, and every claim is
    described by what it lets the plugin *do* rather than by its event name.
    `HookNames.Intervening` was defined in D34 for this and had no caller until
    now.
  - **The claim summary was dropping hook claims entirely.** It asked whether a
    claim parsed as a collection permission or as a known fixed one, and a hook
    claim is neither — so it fell through both branches and out. Measured:
    `hooks:blog/prod/posts:entry.beforeValidate` and
    `hooks:*/*/*:entry.afterWrite` beside one `entries:read`, summarised in full
    as *"read entries"*. The fix is the **question**, not the missing branch: the
    old guard asked "is this an unrecognised *fixed* claim", which catches the
    next fixed claim and nothing else, and it now asks *was this claim rendered
    by anything* — the only form that survives a new claim **kind**. `ClaimGroups`
    moved to `apps/admin/src/claims/` with its vocabulary split into
    `ClaimWords`, and has a test file.
  - **A grant written in `silo.toml` was invisible to the API.** D34 made
    effective authority the union of the file and the record, and `/api/plugins`
    reported the record. Measured on a running instance: a plugin answering
    `ctx.fetch` with `200` was reported `state: "pending"`, `granted: []`, and
    everything it asked for still to approve — every one of those false. The
    startup log had it right the whole time, through `PluginGrantResolver`; the
    view read `record.state` directly. It now carries `config_claims` and
    `effective` beside `granted`, and takes `state` from the resolver.
  - **The view now carries what the manifest declares** — `kind`, so a provider
    is not offered a restart it has no worker for, and `config_schema`, which
    the settings form is generated from. D31 put that schema in the manifest and
    said why: carried at 1.0 "even though nothing renders it, which is what lets
    the admin settings form arrive later through RJSF with no manifest change".
    `PluginInspector` reads the package once per plugin, preferring a running
    plugin's own copy and falling back to disk — which is what lets a *disabled*
    plugin still show its config form.
  - **Holding a request is three-valued.** A manifest asks wide and an operator
    grants narrow, and with a boolean a narrowed grant reads as *not granted*:
    seconds after approving `mirror` at `default/prod`, the form redrew with
    every box clear and the summary reading "Nothing. It stays loaded and
    receives no events." about a plugin that was mirroring at that moment.
    `granted | narrowed | none` fixes the form and the listing count, and the
    scope selects are now read back off what is granted — otherwise saving an
    unchanged form would silently widen it. The server's `not_granted` is left
    alone: it is an exact set difference and it is true, and the UI counts its
    own question.
  - **`MergePatch` moved to `@silo/shared` and gained `diff`.** The form edits a
    whole document and the endpoint takes a delta, so a patch has to be
    *computed* — sending the edited document instead looks right and cannot
    express a deletion, so a nested key the operator cleared would silently
    survive. Two implementations of one RFC either side of a single endpoint
    agree until exactly that day, so there is one.
  - **A live pass found what the suite did not, for the third phase running.**
    The activity trail rendered *nothing* for the action it exists for: it read
    `detail.claims`, which is what `key.create` writes, while `plugin.grant`
    writes `granted` and `plugin.revoke` writes `withdrawn`. One field name
    across seven actions, and the one that mattered was not it.
  - Also: `/servers/{id}/settings/plugins[/{name}]` in the router, a `PluginsApi`
    and `AuditApi` on `SiloApi`, and `POST /api/plugins/rescan` behind a button
    that reports what it did — including a `silo.toml` that does not parse, whose
    message D39 made sure survives the trip.

- **The supervisor: plugin authority and lifecycle change without a restart
  (D39, phase 4, 2026-08-25).** Every management verb used to end in "restart to
  find out". None of them does now, and §13.11's acceptance test is a file
  rather than a plan. §13.16 in [../design/plugins.md](../design/plugins.md).
  - **The fix for live revocation is a box, not a reload engine.** A
    `ResolvedGrant` was captured *twice* at load — on `PluginRuntime`, where
    `HookBus` decides whether an event may cross into a worker, and inside
    `PluginContext`, where it becomes the injected principal. Two copies of one
    fact was the whole bug. `PluginAuthority` holds one, both readers hold the
    box, and `set` is the entire operation: nothing is torn down, because
    changing what a key may do has never meant restarting whoever holds it. The
    discipline it demands is small and absolute — read the cell at the decision
    point, never into a local — which is why `PluginRuntime.authority` is a
    getter.
  - **The acceptance test proves the two halves separately,** because a test
    asserting only "the plugin stopped doing anything" would pass just as
    happily against the half-fix D35 refused to ship. Narrowing the grant to the
    hook claim alone leaves the plugin *still delivered* and *no longer able to
    read*; only then does the revocation stop delivery too. Same worker
    throughout, asserted, or it would be a test of `PluginLoader` instead.
  - **One ordering rule, and it does not point the same way twice:** *the record
    must never describe a state the next `serve` cannot reach.* Enabling starts
    the worker **before** writing, because `PluginLoader` refuses the whole
    start for a plugin it cannot load — so a record saying `enabled: true` for a
    broken package turns one failed API call into a server that will not boot,
    and undoing a start is a stop, which cannot fail. Disabling writes
    **before** stopping, because a refused write would otherwise leave a stopped
    plugin whose restoration is a restart, and a restart can fail. D38 answered
    the same question inside `grant` with mint → write → discard.
  - **`restart_required` is deleted, not set to `false`** — a flag that is
    always false is noise. `runtime` replaced it, and answers something the
    record never could: `enabled` and `state` are what an operator *decided*,
    and a granted, enabled plugin whose worker died on a dispatch timeout is
    still not running. `running | stopped | failed`, with a sentence saying why.
  - **Config is an override, not a union.** Claims union the two grant paths
    because claims are a set; two config *documents* have no such join, and
    merging would leave `required` and `additionalProperties` judged against a
    value neither source wrote. So the stored document replaces `silo.toml`'s
    block whole, `DELETE .../config` is the way back, and `config_source` says
    which won. The patch is [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396)
    merge-patch, because inventing a shape would be a proprietary field language
    in the one project that advertises having none.
  - **A bug only wiring it could find.** The restart precedes the write, so at
    that moment the record still holds the *previous* override — and a worker
    started from `PluginGrantUtils.configFor(record, …)` came up on the config
    the operator had just replaced. The effective document is now passed into
    `PluginLoader.start` and validated there, which also closed a gap the boot
    path had: a stored override was reaching a worker without ever meeting the
    manifest's schema.
  - **`POST /api/plugins/rescan` reads the operator's own file,** which is the
    distinction that keeps D34's split intact — an API that could *write* a
    `[[plugins]]` block would be a code-execution primitive wearing a management
    claim. It applies additions, removals, reorderings, in-place upgrades and
    config changes; leaves a plugin nothing changed alone rather than bouncing
    every worker; skips providers, which are the storage; and **reports** a
    plugin that fails to load rather than refusing itself, because refusing
    would abandon every other change in the file to a plugin the operator may
    not have touched. It is `doctor` that takes effect.
  - **A dead worker is still never respawned automatically — it is just no
    longer silent.** §13.9's reasoning survives: a plugin that missed its budget
    is usually still spinning, so a respawn walks into the same wall while
    hiding that anything happened. `runtime.state` is `failed` with the reason,
    and `POST .../restart` is the deliberate way back.
  - **No filesystem watch.** A server that reloaded on its own would make what
    is running depend on an editor's save timing, and would turn a half-written
    config file into an outage.
  - **A failed start needed a response shape,** which is a thing only this phase
    could discover: before it, every start happened at boot, where a plain
    `Error` refusing the process is right. Through the API that renders as
    `internal error` and throws away the one useful sentence, so
    `PluginStartError` carries the loader's words out as `plugin_start_failed`
    — a 500 with a `remedy`, in `MediaDeleteStalledError`'s shape.
  - **A smoke test found the second bug too.** A `silo.toml` that does not parse
    answered `500 internal error` on rescan, because `ConfigLoader` throws a
    plain `Error` and the HTTP layer discards its message — which is exactly the
    message somebody who mistyped a `[[plugins]]` block needs. It is a 400
    naming the line now, and the regression test says where it was found. That
    is two phases running where the suite was green and a running instance was
    not.
  - Also: `PluginRegistry` is a mutable ordered set that only `PluginSupervisor`
    mutates; `HookBus` reads it through a supplier, and the empty-registry
    `NoOpHooks` shortcut is gone, because a registry that can *stop* being empty
    cannot substitute a null object for the bus `SiloService` was handed at
    boot. New audit action `plugin.configure`, recording the config's **keys**
    and never its values. New claim in use: `plugins:configure`, defined in D34
    and unused until now.
  - **Breaking:** `restart_required` no longer appears on any
    `/api/plugins/{name}/enable|disable` response.

- **`ctx` becomes the HTTP API, dispatched in-process (D35, phase 3,
  2026-08-25).** A plugin's `ctx` call is now a request against the same Hono
  app a network request hits, so the guard a plugin meets is the guard a key
  meets. §13.15 in [../design/plugins.md](../design/plugins.md).
  - **`PluginContext` went from five methods to one.** The five hand-rolled
    claim checks are *deleted, not widened to forty*: widening would have
    re-implemented `requirePublicOrClaim`, the transfer permission lists and the
    media-usage disclosure rule as a second evaluator free to disagree with the
    first, which is exactly what `@silo/shared/claims` exists as one facade to
    prevent. The surface now grows for free — a route added in 1.x is a plugin
    capability with no plugin work.
  - **The principal is attached, never presented.** It travels on
    `app.request`'s `env` under a module-private symbol, which nothing arriving
    over a socket can reach: `env` is the runtime's bindings object, and no
    header, query parameter or body shape becomes a symbol-keyed property. That
    is why `ctx.fetch` drops `Authorization` and `X-Api-Key` outright — a worker
    never holds its own secret, so **the channel is the credential**.
  - **The middleware reads the injected principal before the `--no-auth`
    branch**, closing D37's fifth finding. `--no-auth` gives every request
    `["*"]`, which is right for what it means and becomes wrong the instant
    `ctx` dispatches through the same middleware: every plugin on every
    development instance would have silently held root, which is precisely where
    plugins are written and tested. The test asserts both halves on one
    instance — the anonymous request still gets 200, the plugin beside it 403.
  - **`ctx` is confined to `/api/`,** by resolving the path against a fictional
    origin and requiring the result to still be that origin. One check catches
    three shapes: `..` is normalised away before the prefix is tested,
    `//example.com/api/x` lands on another origin, and an absolute URL never had
    a chance. The SPA fallback and `/media/{id}` sit outside the auth middleware
    entirely, so reaching them would mean reaching *unauthenticated* routes with
    a principal nothing reads.
  - **D33's causal chain rides the same slot as the principal,** because they
    are one fact: who is asking, and what caused them to ask. Write routes read
    it back through one `RouteAuth.getWriteContext`. The new `selfwriter`
    fixture writes into the collection it hooks, so a dropped chain is an
    immediate loop rather than a bounded one.
  - **A `ctx.fetch` is bounded by what is left of its dispatch's budget,** minus
    a margin. Bounded by exactly the remainder it loses the race to
    `WorkerHost`'s dispatch timer every time, and the worker is killed for the
    dispatch running long instead of the plugin being told which call did it —
    which, until phase 4's supervisor, is permanent and silent. A call outside
    any dispatch gets the full `timeout_ms`, because it had no deadline at all.
  - **One contract, two emitters.** The plugin-facing surface was mirrored by
    hand in three places — the host's method switch, the worker bootstrap, and
    the `silo:api` declarations — with nothing but review keeping them in step.
    `PluginApiContract` is the one description; `PluginClientSource` emits the
    worker's client at start (so there is no second copy to drift) and
    `PluginTypesSource` emits the `SiloContext` members, which a test pins
    because `tsc` reads files.
  - **A dispatched request has no origin, so it writes no media URLs.** Found by
    the smoke test: a route expands `silo://media/<id>` against the request's
    `Host` header, and a dispatched request's only host is the fictional one
    paths resolve against — so a plugin was handed
    `http://plugin.silo.internal/media/…` to store or forward. `getBaseUrl`
    returns `""` for one, leaving the reference exactly as stored, which is what
    `ctx` handed plugins before this phase.
  - **The access log names the plugin.** It now contains lines no client sent,
    and without `plugin=<name>` an operator reading one sees traffic from
    nobody.
  - **Breaking, for plugin authors:** `ctx.entries.list` returns the route's
    body, so its rows are under `data` rather than `items`. The client mirrors
    the HTTP API wart for wart — entries and search page under `data`, media and
    collections under `items` — because smoothing it over would cost the
    property the design is for: the same client running against a remote silo.
  - **Left to phase 4, and closed by it (D39):** revoking a grant destroyed the
    managed key immediately while the running plugin kept acting on the claims
    it loaded with. Measured live. Half-fixing it would have been worse than
    leaving it — hook delivery reads the same in-memory grant, so a plugin whose
    `ctx` is dead while its hooks still fire is a new inconsistent state. That
    "same in-memory grant" is what made the eventual fix one cell rather than a
    reload.

- **Plugin management gets an API, and authority changes get a trail (D38,
  phase 2, 2026-08-25).** `/api/plugins/` stops being a reserved 404 and becomes
  the management surface; a fourth system collection, `_audit`, records who
  changed what.
  - **The management API manages the record, not the package.** `GET
    /api/plugins`, `GET /api/plugins/{name}` (with an `ETag`), `PUT`/`DELETE
    .../grant` and `POST .../enable|disable`. Everything reads and writes
    `_plugins`; nothing reaches the filesystem, which is D34's
    registration/authorization split holding one layer up — an API that could
    add a `[[plugins]]` block would be a code-execution primitive wearing a
    management claim. `PUT` and not `POST` on the grant, because the body is the
    complete granted set, so narrowing is expressible without first revoking.
  - **`If-Match` is required on every mutation, and on a grant it is the
    mechanism rather than ceremony:** approving means approving *what you read*.
    Without the fence, a package whose request changed between the operator
    reading it and approving it is approved on the strength of the older one —
    `needs_review`'s substitution arriving through the API instead of through an
    upgrade.
  - **The obvious ordering inside `grant` was wrong, and it shipped briefly.**
    Rotating the managed key before writing the record meant a refused write —
    a stale `If-Match`, the common case — discarded the *live* key and left the
    record pointing at one that no longer existed, plus an orphan in `_keys`.
    Write-then-rotate is worse the other way: the previous, possibly wider key
    stays live after the record says it was narrowed. Only mint → write →
    discard is safe at every step. `revoke` now checks the revision before
    discarding, for the same reason.
  - **Found by an end-to-end smoke test, not by the suite** — the second time in
    three phases. The regression test now reaches past the record into `_keys`,
    because "the record is unchanged" was exactly the assertion that passed
    while a credential was being destroyed.
  - **`reconcile` no longer writes when nothing changed.** It runs for every
    plugin at every start, so an unconditional write bumped every revision on
    every restart and invalidated every outstanding `If-Match` for a change
    nobody could point at. Measured on a running instance: four restarts walked
    one plugin from rev 1 to rev 7.
  - **`enabled` is orthogonal to the grant.** A disabled plugin keeps its claims
    and its managed key — pausing is not un-approving, and an operator who had
    to re-approve after every pause would learn to approve widely. Guarded by
    `plugins:enable` rather than `plugins:grant`. Until phase 4 it takes effect
    at the next start and **every surface says so**: `restart_required: true` in
    the response, a warning from `PluginLoader`, `[granted, disabled]` in
    `silo plugin list`, and a non-zero exit from `silo plugin doctor`.
  - **The trail.** `_audit` joins `_keys`, `_media` and `_plugins` as a reserved
    system collection, so it gets every adapter and query for free and is
    excluded from archives and the entries API by rules that already existed.
    Only authority changes go in — entry writes are what `rev`, `updated_at` and
    the hook stream already are. The **services** append rather than the routes,
    so `silo keys create` and `silo plugin grant` are in it too; an append that
    fails is logged at `error` and does not undo the change, because telling a
    caller its change failed when it succeeded invites a retry against state
    that has already moved. Retention is unbounded on purpose: an authority log
    grows with decisions, not with traffic.
  - **Audit event ids are monotonic ULIDs**, unlike every other id in silo.
    Plain `ulid()` re-randomises its suffix per call, so two events in the same
    millisecond sorted either way — and `at` ties there too, leaving "newest
    first" undefined for exactly the burst a trail most often records: a grant
    and the key rotation it causes. A flaky test found it. The factory is local
    to the trail, since entry ids have no ordering requirement.
  - **The admin UI stopped silently dropping claims it had no words for.**
    `ClaimGroups` renders a claim set as readable sentences so someone can
    catch a mistake before minting a credential — and it omitted anything
    missing from its table, so between D34 and D38 a key holding
    `plugins:grant` (the authority to hand running code a claim set)
    summarised as **nothing at all**. The five plugin and audit claims are
    named now, and an unrecognised fixed claim falls into an `Also` group
    flagged as a warning rather than vanishing — which fixes the *next* claim,
    not just these. They are also selectable on the guided key-creation page,
    where the `plugins:*` claims had never appeared.
  - **New fixed claim `audit:read`**, carried by `manage` and `root`. No
    `audit:write` — nothing updates or deletes an event, and a claim guarding
    that would imply a capability that does not exist.
  - **D37's fourth finding is closed.** `POST /api/keys` records `parent_id`,
    and revoking a key revokes everything descended from it, transitively. Not
    behind a `?cascade=true` flag: putting the correct behaviour behind an
    argument nobody passes is the same as not having it. The response stays 204;
    what went is in the trail, `silo keys revoke` prints it, and `KeyView`
    exposes `parent_id` so a caller can see what a revocation would take first.
  - **Two supporting changes with teeth.** `KeyService.authenticate` now returns
    an `AuthenticatedKey` carrying the record id — which `granted_by`,
    `parent_id` and the audit actor all needed and none could get. And
    `GrantRequest.keyId` became a **required** `actor`, so no call site can
    change a grant without saying who: the one thing an audit trail may never
    contain is an anonymous entry, and a field that defaults quietly is a field
    that will.
  - **Deliberately not shipped:** `POST /api/plugins/rescan` and `PATCH
    .../config`. Both need a manifest read from disk and both only take effect
    once phase 4 can reload without a restart, so shipping them now would be an
    API whose whole answer is "restart to find out". §13.14 in
    [the plugin design](../design/plugins.md) has the detail.

- **The route-authority audit, and three holes it closed (D37, 2026-08-25).**
  D35 made this audit the gate on phase 3, because `ctx` becoming an in-process
  dispatch of the HTTP API turns every route guard into a plugin guard. It found
  live bugs in the *shipped* API, not hypothetical ones in the planned one.
  **This tightens authorization on three routes.**
  - **A forced delete now asks for the authority to destroy what it destroys.**
    `DELETE .../collections/{name}/schema?force=true` required
    `collection:delete` and nothing else, and erased every entry underneath;
    `DELETE /api/projects/{p}?force=true` did it across every environment.
    Measured: one claim over one collection deleted three entries and returned
    204. Without `force` these routes refuse while content exists, so
    `collection:delete` alone is honest — the caller is removing an empty
    definition. With it, the same request is a bulk `entries:delete` wearing a
    lifecycle claim, dispatching no hooks and asking for no revision. `force`
    now also requires `entries:delete` at the reach it erases, through one
    `RouteAuth.requireForcedDelete`. This is the rule `replace` mode already
    applies to transfer and scope copy; forced deletion was the third place the
    same thing was true and the only one where nobody had written it down.
  - **The admin UI gates on the same list, not a copy of it.** The pair lives
    on `Claims` as `ForcedDeletePermissions`, following `TransferPermissions`
    and the rule `RouteAuth.requireInstanceWide` already states — an
    affordance the server will refuse is worse than no affordance. Three
    delete buttons moved to it, and two of them were *already* looser than
    their route: the environment and project pages asked
    `hasAnyCollectionPermission`, which is "delete on some collection here",
    to authorize deleting all of them. Their hint text named the wildcard
    claim the route wanted, so the message had been right and the check
    wrong. Both now use `hasScopeWide`. The keys page gained the matching
    per-row rule, and stops offering Revoke on a managed plugin key — a
    button that has 400d since D34 phase 1.
  - **Revoking a key is bounded the way minting always was.** `POST /api/keys`
    has checked `Claims.canDelegate` since D12; `DELETE /api/keys/{id}` checked
    `keys:revoke` and stopped. Measured: a key holding *only* `keys:revoke`
    revoked the root key, after which the root secret returned 401 and the
    instance had no administrative credential at all — unrecoverable without
    filesystem access. Not an escalation, and worse than one in the way that
    matters operationally. The bound is now the same predicate: **if you could
    not mint a key this powerful, you may not destroy one.** A key still revokes
    itself, since a claim list covers itself.
  - **Three more claims a plugin may never hold.** `keys:import` is the
    sharpest: an import writes `_keys` rows verbatim — system collections skip
    validation — so an archive can carry a key record whose hash the author
    chose and whose claims are `*`. Measured: the planted record authenticated
    as root on the next request. `keys:create` mints an **unmanaged** key, a
    credential with no `owner` that `silo plugin revoke` therefore does not
    withdraw. `keys:revoke` destroys other principals' credentials. All three
    joined `PluginForbiddenClaims`; `keys:read` and `keys:export` deliberately
    did not, because they disclose the authority map rather than change it.
  - **Why D34's forbidden set missed them.** It was reasoned as "a plugin must
    not widen its own grant", which names `plugins:grant|enable|configure`
    exactly and misses `keys:import` completely — because `keys:import` does not
    widen the record, it makes the record irrelevant. A security predicate
    stated as an intent does not enumerate its own membership; the question has
    to be asked mechanically, per claim. That is what an audit is for, and it is
    the reason this one was worth doing before phase 3 rather than after.
  - **Four findings recorded and not fixed**, each with the phase that owns it:
    a minted key still outlives its minter (phase 2, with the key audit trail);
    `--no-auth` sets `claims: ["*"]` and would hand every plugin root once `ctx`
    dispatches through the same middleware, so phase 3 must read the injected
    principal *before* the `authDisabled` branch; `CollectionEraser` dispatches
    no hooks, so bulk erasure is invisible to auditing plugins (phase 6, as a
    collection-level hook rather than a 100k-event fan-out); and `/api/copy`'s
    outbound fetch to an operator-supplied URL, accepted because a Worker holds
    `fetch` regardless.
  - **What it pinned as much as what it changed.** The system scope is
    unaddressable over HTTP because `Scope.of` refuses a `_`-prefixed id — the
    single boundary that makes "a plugin is an API key with code attached" safe
    to say. And all four hook dispatch sites sit **outside** `withWriteLock`, so
    a hook writing back through the HTTP surface takes a free lock rather than
    waiting on the one its own caller holds. `AsyncMutex` is not reentrant, so
    that is D33's deadlock waiting to return if a dispatch ever moves inside the
    lock. Both are now assertions in
    `apps/server/test/http/route-authority.test.ts`, the second one measured on
    the clock rather than on a count, for the reason D33 recorded.
  - The phase-3 requirements the audit produced are in §13.13 of
    [the plugin design](../design/plugins.md).

- **Plugins become granted principals (D34, phase 1, 2026-08-25).** Hook
  delivery is now a claim, grants live in the store, and each approved plugin
  gets a managed API key. **This is a breaking change to `silo.toml`.**
  - **The two holes it closes.** `HookBus` dispatched to any runtime that
    declared a hook, with no claim check at all — a plugin granted *nothing*
    could declare `entry.beforeValidate` and rewrite every entry write in the
    instance. And `PluginLoader.assertGranted` enforced `requested ⊆ granted`
    but never the converse, so a config could grant past the manifest.
  - **A third claim shape.** `hooks:<project>/<env>/<collection>:<hook>`, in
    `@silo/shared` alongside the other two, with `ParsedClaim` gaining a `hook`
    kind. No collection permission satisfies it and it satisfies none — being
    handed a value before validation is not reading a committed one. The check
    runs *before* the event crosses into the worker, so an event a plugin may
    not have never leaves the host. The hook segment takes no wildcard (D19).
  - **Requests are derived, grants may narrow.** A manifest does not restate
    hook claims; they come from its declared `hooks` at `*/*/*`, and a grant may
    narrow the scope. It may not be absent — a declared hook nothing delivers
    refuses the start, printing the line to add. That is D30's rule about absent
    declarations, applied here.
  - **`_plugins`, and the split that matters.** Grants live in a reserved
    system collection; `silo.toml` still says which plugins load and in what
    order. *If grants lived in config, revoking would need a restart; if
    registration lived in the store, whoever could write the store could execute
    code.* `[[plugins]] claims` survives as a declarative grant for immutable
    deployments, and effective authority is the union, both halves bounded by
    the request.
  - **Managed keys.** Approving mints a `_keys` record owned by the plugin,
    carrying exactly the granted claims; its secret stays host-side. Three
    places had to learn about them: `keys revoke` refuses one (silo re-mints
    it, so revoking by hand undoes itself), `bootstrap` does not count one (an
    instance whose only keys were managed would have no way in and would report
    itself bootstrapped), and `--with-keys` leaves one out of the archive.
  - **Pending is a state, not a failure**, and needs no code path: it is an
    empty claim list, which every check already refuses. It does not refuse the
    start — approving needs a server to approve through — so it is loud instead:
    a warning per start, `[pending]` in `plugin list`, non-zero from
    `plugin doctor`.
  - **New:** `silo plugin grant <name> [--claims a,b]` and `silo plugin revoke`,
    both offline against the data directory; claims `plugins:read|configure|
    grant|enable`, with the last two in `root` only; `/api/ext/` reserved for
    plugin routes so `/api/plugins/` can be the management surface (D36).
  - **Migrating:** every `[[plugins]]` block needs a `hooks:*/*/*:<hook>` claim
    per declared hook, or the start refuses and names them. `create-silo-plugin`
    emits them, and `silo plugin grant` writes them for you.
  - 668 tests pass. A CLI smoke test caught what the suite did not: `--claims`
    was read from the positionals, where `parseArgs` had already consumed it, so
    a narrowed grant and a refused over-grant both silently granted everything
    requested.

- **A hook that writes through `ctx` no longer deadlocks and kills its own
  plugin (D33, 2026-08-25).** Plugin causality became a chain instead of a
  counter, and the per-plugin dispatch lock is gone.
  - **The bug.** `PluginRuntime` held an `AsyncMutex` for the length of a
    dispatch so that `PluginContext.depth` — one mutable field serving
    callbacks *during* a dispatch — could say which dispatch a callback
    belonged to. A hook calling `ctx.entries.create` re-entered `EntryService`,
    which dispatched `afterWrite` back into the **same** runtime, which blocked
    on the lock its own caller was still holding while awaiting the worker.
    The dispatch ended only at `timeout_ms`, and `WorkerHost` then killed the
    worker with no restart (D31 chose that deliberately). So the first `ctx`
    write from a hook was also the last: three entries created against the
    `mirror` fixture produced **one** mirror.
  - **Why the suite was green.** `EntryService` writes to the store before
    dispatching `afterWrite`, so the entry the assertion looked for had already
    landed. The only symptom was duration — 5.53 s against `timeout_ms: 5000`,
    1.56 s against `timeout_ms: 1200`, tracking the budget exactly.
  - **The fix.** `WriteContext` and `HookEventBase` carry `chain` — the plugins
    whose hooks are above this write — and `HookBus` skips any plugin already
    in it, so a plugin never hears about a write it caused and a cycle is
    unrepresentable rather than bounded. The worker tags each callback with the
    dispatch id it came from; `WorkerHost` looks the chain up in its own record
    of that dispatch and hands it to `PluginContext.call`, which is now
    stateless. The mutex is deleted rather than made re-entrant — a re-entrant
    lock would have unblocked the direct case and still allowed `A -> B -> A`.
  - **What plugins see.** Nothing new. The chain stays host-side and reaches a
    plugin as `event.depth`, its length, so the drift-tested `silo:api`
    declarations moved only in a doc comment: the advice to check `origin` for
    your own writes became a description of what the host now does for you.
    `MaxDepth` survives as a cap on how many *distinct* plugins may chain off
    one request.
  - **Tests.** The `mirror` fixture is now deliberately naive — its manual
    `origin` guard is gone, because a fixture that guards tests the guard
    rather than the host — and its test asserts three writes, three mirrors,
    **and** an elapsed time under the timeout, since either alone would have
    passed. A new `pinger`/`ponger` pair pins the indirect cycle no `origin`
    check could ever catch. 635 tests pass.
  - **Designed alongside it:** D34–D36 (plugins as granted principals with a
    managed API key, `ctx` as the in-process HTTP API, contributions replacing
    kinds, `/api/ext/` reserved for plugin routes). None of it is built; see
    §13.11.

- **The repository is restructured around a workspace layout (2026-08-25).**
  Nothing about silo's behaviour changed; where its code lives, and how much of
  it is in any one file, did. The full suite (634 tests) passes at every step
  of the move, which is what made a change this wide safe to make at all.
  - **The tree.** `server/` → `apps/server/{src,test}`, `ui/` → `apps/admin/`,
    `shared/` → `packages/shared/`, `create-silo-plugin/` →
    `packages/create-silo-plugin/`, `scripts/` → `tools/`, and a new
    `plugins/` for first-party plugins. The root `package.json` is now a
    workspace root with no runtime dependencies: the server's moved to
    `apps/server/package.json` (`@silo/server`), and `silo-ui` became
    `@silo/admin`. What the root keeps is the `version`, because D28 makes it
    the single source of truth and the release workflow checks the tag against
    it.
  - **Why the root was asymmetric before.** `server/` *was* the root package —
    root `main`, root dependencies, root scripts — while the other three were
    workspace members beside it. That is a fine shape for one deployable and a
    library; it has no room for a plugins directory, and every new sub-package
    added another top-level entry next to `packaging/` and `silo_data/`.
  - **`Service` is gone, and `SiloService` took its place.** 1,590 lines
    covering projects, environments, collections, entries, search, keys,
    transfer and the whole media subsystem became a facade over seven services
    with one subject each, plus a `media/` directory of six. Call sites read
    `service.entries.create(...)` and `service.media.save(...)`. The shared
    collaborators — the two ports, the schema cache, the instance write lock,
    the hook bus — moved onto a `ServiceContext` that each service holds,
    which is also what keeps the write lock a single object (D25 depends on
    that).
  - **Both storage adapters split per table.** `FsStore` (668 lines) and
    `SqliteStore` (625) are now `Storage` implementations that compose
    per-concern stores: scopes, schemas, entries, media references, and — on
    SQLite — the FTS document table. `FsLayout` holds the on-disk path grammar
    in one place, which matters because that layout *is* the export format
    (D5). The cascading deletes stayed inside their transactions.
  - **The CLI split three ways.** `Cli` parses argv and answers `help` and
    `version`; `CliOptions` owns the flag table and the config overrides;
    `CommandRouter` routes in the three tiers the old `run()` already had
    implicitly (before config, before storage, against the data dir); and
    `SiloRuntime` does the dependency wiring. The 106-line usage text is its
    own file, because it is documentation and is edited when a flag changes,
    not when the routing does.
  - **`Claims` became a facade.** The 488-line class is now
    `ClaimVocabulary` (the strings and the completeness tables),
    `ClaimGrammar` (parse, validate, normalise), `ClaimPresets`,
    `ClaimAuthorizer`, `ClaimSummary`, and the two permission-list classes.
    `Claims` extends the vocabulary and delegates the rest, so
    `@silo/shared/claims` is unchanged for every caller and there is still
    exactly one evaluator of the claim grammar.
  - **The admin UI.** `ApiClient`'s 45 methods became `SiloApi` over eight
    resource clients sharing one `HttpTransport`, so the bearer header, the
    error shape and the 401 redirect are stated once. `components/` grouped
    into seven directories. `ServerManager` (670) became a shell over three
    column components and a `useScopeBrowser` hook; `MediaLibrary` (616),
    `SchemaEditor` (624), `NewKey` (476), `Entries` (479), `Workspace` (400)
    and `ConnectionPage` (398) each gave up their state to a hook and their
    panels to components. Pure logic left the components entirely —
    `SchemaDraft` is the JSON Schema ↔ field-list translation, `MediaFilter`
    compiles a media search, `EntryLabels` decides what an entry is called.
  - **`storage-conformance.ts` (1,049 lines) became seven suites** over a
    shared `StorageTestContext`, registered by one entry point. Same 634
    tests; the count is the check that nothing was lost in the split.
  - **`seed.ts` (1,254) and `build.ts` (274) became directories.** The seeder
    documented itself as deliberately one file so it could be copied to a
    remote machine; that property now comes from
    `bun build tools/seed/main.ts --target=bun --outfile seed.js`, which is one
    command and buys twenty-one readable files.
  - **Names and comments.** `svc`→`service`, `cfg`→`config`, `opts`→`options`,
    `err`/`e`→`caught`, `res`→`response`, `st`→`store` and the rest, across
    every package. Essay-length doc comments were cut to what a reader needs at
    the call site, with the rationale moved into `docs/design/`; the longest
    remaining non-usage block is 21 lines, down from 37, and comments are 15%
    of source lines.
  - **The docs split.** `CONTEXT.md` was 2,326 lines, almost all of it this
    changelog; it is now a short index and the log lives in
    `docs/context/changelog.md`. `IMPLEMENTATION.md` keeps the vision, the
    decisions log and the v1 scope, and §4–§13 moved to `docs/design/`, one
    topic per file. Section numbers are unchanged, so every `§13.5` in the code
    still means what it said.
  - **What did not change.** No route, no claim string, no on-disk layout, no
    `format_version`, no config key, no CLI flag. The one visible rename is
    `MediaQuery.q` → `MediaQuery.text`, an internal DTO field the HTTP layer
    maps `?q=` onto.
  - **Two things to know about the move.** Bun 1.3's default install linker is
    isolated rather than hoisted, so a workspace's dependencies resolve from
    its own `node_modules` — stricter, and the reason
    `validation-error.test.ts` now names the three real install roots instead
    of the repo root, which no longer depends on `@silo/shared`. And the
    Dockerfile's `COPY` list must name every workspace manifest: adding a
    member without adding it there breaks the image build and nothing else.

*Last updated: 2026-08-24*

- **`silo add` installs plugins (2026-08-24, D32/§13.8).** The thing D31
  deliberately did not ship. `silo add <spec>` takes five source kinds — a
  local directory, a local `.tgz`, an npm name and range, an https tarball URL,
  and a git repository — unpacks one package into `<data dir>/plugins/<name>/`,
  and appends a `[[plugins]]` block to `silo.toml`. `silo plugin add` is
  accepted as the same command, because §12.8 called it that for months before
  it existed. There is no `remove`: unlisting a plugin is deleting its block,
  which is a thing an operator can already see how to undo.
  - **It is additive because it sits *above* the load path, not inside it.**
    `PluginInstaller` calls `ManifestReader` and `PluginLoader` to judge what
    it fetched; neither knows it exists. What lands on disk is the directory
    the resolution rule D31 froze ahead of exactly this — so `serve`, `plugin
    list|info|doctor` cannot tell an installed plugin from a copied one, and
    every 1.0 refusal still holds. The install path only *adds* refusals.
  - **`apps/server/src/plugins/install/` is the fifth submodule**, and the only one the
    load path never calls. One artifact per file: `SourceParser` (the spec
    grammar), a `PackageFetcher` port with five implementations,
    `PackageExtractor` (the security core), `Integrity`, `NpmRegistry`,
    `TarballDownload`, `PluginLock`, `PluginInstaller`.
  - **Verification is graded by source rather than flattened, and says which
    it got.** npm is checked against the registry's own `dist.integrity` before
    unpacking — the one case where the digest and the bytes come from different
    places. A URL is checked only against `--integrity` if the operator has one,
    and warns when it does not. A local tarball gets a digest computed on the
    spot, so the *second* install of the same file is checked. A directory
    transferred nothing. A git checkout is pinned by resolved commit. A single
    "verified" claim covering all five would have been the dishonest
    simplification.
  - **`--integrity` is honoured by every source with bytes to hash, and refused
    by the two without.** It was originally wired to `url` alone and silently
    dropped everywhere else — the worst handling available for a security flag,
    since the operator types the argument meaning "check this", the install
    proceeds unchecked, and no output separates that from a verified one. It
    now applies to `tarball` and `npm` as well, and `directory`/`git` say why it
    cannot. On npm it is **not redundant**: the registry supplies both the
    tarball and the digest it is checked against, so an independently known
    digest is the one thing a compromised registry cannot satisfy. The two are
    joined into a single SRI string rather than checked in sequence, because
    `Integrity.verify` already requires *every* digest it is handed to match —
    no second code path, and the check still lands before a byte is written.
    Applicability and shape are both settled in `PluginInstaller` before any
    network or disk work, so a typo costs a millisecond instead of a download.
  - **Extraction is the part that had to be right.** §13.8 named one
    requirement of any installer — reuse `EntryUtils.assertSafeSegment` — and
    that is where it happens: every path component of every entry, through the
    same check the fs adapter puts a collection id through. Absolute paths,
    `..`, symlinks, hard links, device nodes and **setuid/setgid/sticky mode
    bits** are refused, and the archive is **validated in full before a byte is
    written**, so a hostile package leaves nothing behind rather than half a
    package and a warning.
    `apps/server/test/plugins/hostile-archive.test.ts` builds those archives by hand
    (tar's own packer refuses to write an escape, which is why it is no use
    here) and pins both halves: refused, *and* nothing written.
  - **The mode bits are the one weapon that needs no plugin to ever load**, and
    they were missed on the first pass — found by the security review. `tar`
    carries an entry's mode through to the mode it creates the file with,
    keeping all twelve bits, and the umask masks only the low nine, so a
    `0o4755` entry becomes a setuid file during *extraction* — before the
    manifest is judged, before the claims prompt, and even under
    `--no-register`, where the operator has said they do not want the thing to
    run. Everything else about installing a plugin is the operator's decision;
    that would have been a privilege granted by a tar header. Refused rather
    than stripped, matching the rest of the class: no good-faith plugin ships a
    setuid binary, so silence would be the wrong answer — and stripping would
    leave silo betting on `tar` never changing how it applies modes. An
    ordinary `0o755` script is untouched; the check is about privilege, not the
    executable bit.
  - **Two fail-open bugs, both caught rather than reasoned about.** Throwing
    from inside tar's `onentry` escapes into the stream and settles it neither
    way — the archive that most needed refusing would instead have hung the
    command refusing it; violations are now recorded and thrown after the walk
    completes. And an empty `--integrity` (`--integrity "$UNSET_VAR"` in a CI
    script) used to pass three gates at once: falsy where a malformed digest is
    rejected, falsy again where the comparison happens, and `!== undefined`
    where `add` decides whether to warn that nothing checked the download — so
    an empty digest was *quieter* than no digest, and recorded `""` in the
    lockfile instead of the computed pin. `UrlFetcher` now validates once, in
    its constructor, on **presence rather than truthiness**, so past that point
    `expected` is either absent or a digest and every downstream reading of it
    agrees. `TarballDownload` tests presence too, which makes
    `Integrity.verify`'s own empty-string refusal reachable instead of dead.
    The lesson both share: a truthiness test standing in for a presence test is
    how a security check turns itself off.
  - **Nothing is executed, and no lifecycle script ever runs.** The manifest is
    judged statically (§13.2), the `silo` range is checked against this binary,
    and a provider is refused a reserved driver name — all before the package
    could import a line. The package stages *inside* the plugins directory so
    the final move is a rename rather than a cross-device copy, and a failure
    after the move rolls back, empty scope directory included.
  - **The lockfile is a record, not a resolver.**
    `<data dir>/plugins/silo-plugins.lock.json` holds name → source, spec,
    resolved version/commit/path, digest, timestamp. Nothing reads it at
    startup, `serve` still loads exactly what `silo.toml` names, and deleting it
    breaks nothing — a lockfile that gated loading would be a second source of
    truth beside the file D31 made the whole management surface. What it buys
    is the question a `[[plugins]]` entry cannot answer six months later:
    which version is this, where did it come from, were the bytes the published
    ones.
  - **The config is appended to, never re-serialised** (`PluginBlockWriter`,
    in `apps/server/src/config/`). `silo init` writes a file that is mostly comments on
    purpose, and a TOML round trip would produce a semantically identical file
    with all of them gone. Appending is also *correct* for this array
    specifically: its order is hook dispatch order, so a new plugin dispatching
    last is the only default silo can defend. Duplicates are detected through
    the real parser, not a regex over the text.
  - **The claims prompt is the CLI's only interactive question, and is not a
    UX preference.** §13.6's distinction is that a manifest *requests* claims
    and an operator *grants* them; an installer that copied the request through
    would have collapsed the two and let a package author its own permissions.
    So `add` prints what would be granted and asks. A non-interactive stdin is
    a **no** — `silo add` in CI fails naming `--yes` rather than granting what
    nobody was watching. `--claims` overrides the grant, and a grant that does
    not cover what the manifest requests is refused *here*, since `serve` would
    refuse to start on it anyway.
  - **Routed before storage is opened**, with `init`/`stop`/`status`/`logs`: it
    writes a directory and a config file and opens neither the database nor a
    plugin, so it is safe against a data dir a live server owns. What it
    changes takes effect on that server's next restart — §13 loads plugins once
    at startup and nothing reloads them, which `add` says out loud when it
    finishes.

- **`S3BlobStorage` runs on Bun's built-in `S3Client` (2026-08-24).**
  `@aws-sdk/client-s3` is gone from `package.json`, taking 24 transitive
  `@aws-sdk`/`@smithy` packages with it. The minified server bundle drops from
  **937 KB to 450 KB**, which is the whole argument: the `BlobStorage` port is
  six methods over a five-verb subset of S3, and the SDK charged half the
  binary for it on a runtime that already has a signed S3 client compiled in.
  Nothing about the port, the config keys, the archive format, or the driver
  names changed — `[blob_storage] driver = "s3"` resolves exactly as before.
  - **`force_path_style` is inverted, not renamed.** Bun states addressing as
    `virtualHostedStyle` — the positive of the AWS SDK's option — and defaults
    it to path-style, the opposite of the SDK. An unmapped option would
    therefore have repointed every existing AWS deployment at path-style URLs,
    and Bun accepts a stray `forcePathStyle` key without complaint, so the
    mistake would have been silent. The adapter maps it explicitly
    (`virtualHostedStyle: !(forcePathStyle ?? false)`) and two tests pin the
    resulting request path in both directions.
  - **`list()` now follows continuation tokens, fixing a silent truncation.**
    `ListObjectsV2` caps a response at 1000 keys and the previous adapter
    issued exactly one, so an instance with more media than that exported a
    truncated library — `Exporter.exportDir` walks `list()` to decide which
    bytes go into the archive. This was a pre-existing bug, not a migration
    artifact; the rewrite is just where it became visible.
  - **`get()` reports the content type its key implies, matching
    `FsBlobStorage`.** Bun exposes the stored `Content-Type` only through
    `stat()`, which is a second round trip per read *and* a HEAD that a bucket
    policy granting `s3:GetObject` alone will refuse — so reading it would turn
    reads that work today into failures. Blob keys carry an extension
    (`<ulid><ext>`, D23), the fs adapter has always answered this way, and
    every caller in `Service` reads the catalog's `content_type` first and
    falls back to exactly this lookup. `close()` is now a no-op: Bun's client
    holds no pool to destroy.
  - **The SDK double is replaced by a mock S3 server.** `S3Client` has no
    `send(command)` seam, so `apps/server/test/adapters/s3-mock-server.ts` serves
    the real protocol over a real socket instead. That is an upgrade rather
    than a workaround — the old double could only prove the adapter *called*
    the SDK as expected, while the mock exercises signing, addressing, XML
    parsing and pagination, which are precisely the parts the adapter no longer
    owns and can no longer be trusted to have got right by inspection.
  - **Only this dependency was worth removing.** `tar`, `semver`, `ulidx`,
    `ajv`/`ajv-formats` and `hono` were all assessed against Bun 1.4 and kept:
    `Bun.semver` has no `validRange` and treats an unparseable range as a
    *match*, which inverts the invariant `VersionRange` exists to hold;
    `randomUUIDv7` is not a ULID and D2 is a format commitment, not a library
    choice; Bun has no JSON Schema validator; and `hono` costs 18 KB. `tar`
    could move to a devDependency once `Importer` uses `Bun.Archive` — the
    blocker is `tools/build/`, where `Bun.Archive.write` cannot set an
    executable bit and would ship a non-runnable `silo` in the release tarball.

- **`create-silo-plugin` ships (2026-08-24).** `npm create silo-plugin` (or
  `bunx create-silo-plugin`) scaffolds a plugin: the `package.json#silo`
  manifest, a runnable stub per hook the author picks, the `silo:api` type
  declarations, a tsconfig for editor support, and a README carrying the `cp`
  line and the `[[plugins]]` block to paste. It is a **standalone npm package**
  in `create-silo-plugin/` — a fourth workspace of the root — and deliberately
  **not** a `silo plugin new` subcommand: the person authoring a plugin is a
  developer who may have no silo binary at all, and the binary is a root-owned
  file on a server, so making authorship depend on the runtime is backwards. It
  changes nothing D31 froze; it emits files, reads no config and touches no
  port, which is why it needed no new decision.
  - **The value is the three things that refuse the start.** A plugin has no
    installer and no dependencies, which is a good deal that leaves exactly
    three first-time mistakes, none of which degrade: a manifest silo rejects,
    a missing `silo-api.d.ts` (the README's instruction was literally "copy this
    file by hand"), and a hook written the wrong way round — mutating after
    validation. The scaffolder removes all three by construction.
  - **Zero runtime dependencies, and Node-targeted.** `bun build --target=node`
    produces `dist/cli.js` behind a `#!/usr/bin/env node` shebang, because
    `npm create` / `npx` is Node and only Node is guaranteed to be there — so
    nothing under `src/` may reach for a `Bun.*` global. `@types/node` and
    `typescript` are devDependencies; the published package declares no
    dependencies at all, the same property it gives the plugins it emits.
  - **Every copied fact is drift-tested against the original.** The five hooks,
    the reserved driver names (`sqlite`/`fs`/`s3`), the two provider ports, the
    `Storage`/`BlobStorage` method lists and the `silo:api` `.d.ts` are all
    copies — the price of zero dependencies — and
    `apps/server/test/plugins/create-silo-plugin-drift.test.ts` asserts each against
    the file silo actually enforces. A sixth hook fails the change that adds it,
    not a stranger's scaffold months later. The test lives in silo's suite, not
    the scaffolder's, because what it protects is silo's contract.
  - **The `"silo"` range is derived, not hard-coded.** Every example in §13.2
    and the README says `"^1"`, and every one is right *about 1.0*; a plugin
    scaffolded today against a 0.2 build and pinned `^1` fails
    `silo plugin doctor` on its first run. So `SiloRange` derives it from the
    scaffolder's own version — `0.2.0` → `^0.2`, `1.4.2` → `^1` — and
    `tools/set-version.ts` now rewrites `create-silo-plugin/package.json`
    along with the others. That entry is load-bearing where `shared`/`ui` are
    inert: leave it behind on a release and every plugin created afterwards
    declares a range one version too narrow, and this gate refuses the start
    rather than degrading. `apps/server/test/version.test.ts` pins it.
  - **The generated `config` schema is extension-only.** It is one key,
    `collection`, because every hook stub opens by asking "is this the
    collection I care about?". A provider has no such question — its config is a
    bucket, an endpoint, a token — so `--config` against `--kind provider` is an
    *error* rather than a silent no-op, and the provider template says where a
    schema of the author's own goes instead.
  - **A provider scaffold is a checklist that compiles.** `Storage` has ~20
    methods and none of the domain types is published (§12.8), so every
    parameter is typed `any`, every method throws `not implemented`, and
    `ProviderPorts` carries the one sentence per method the signature cannot —
    `derived` landing in the write transaction, `listEntryCollections`
    deliberately differing from `listSchemas`. Better than a scaffold that
    returns empty lists and reads as an empty instance.
  - **It never edits anyone's `silo.toml`.** The config file is the whole
    management surface at 1.0, so the `[[plugins]]` block is *printed* and put
    in the generated README, not appended to a file the tool did not create and
    cannot safely reformat.
  - **The end-to-end test is split out on purpose.**
    `create-silo-plugin.test.ts` reads the scaffold through `ManifestReader` and
    imports the module into the host realm; `create-silo-plugin-worker.test.ts`
    loads it through `PluginRegistry` into a real `Worker`, which is what
    `serve` does. The split earned itself immediately: it was written against
    Bun 1.3.13, where `WorkerHost`'s `data:` bootstrap fails outright (see the
    Bun 1.4.0 entry below), so the worker file was red for a reason none of the
    generated code was responsible for.

- **Bun 1.4.0 across the board (2026-08-24).** `ARG BUN_VERSION` in the
  Dockerfile, `BUN_VERSION` in the release workflow, and `@types/bun` in both the
  root and `ui/` manifests — the four places the runtime is named — moved from
  1.3.14 together. The paired comments in the first two exist to prevent exactly
  the drift of bumping one: the binary users install and the image they deploy
  must not be built by different runtimes.
  - **It unblocked the plugin suite.** On 1.3.13 every worker-hosted plugin test
    failed. `WorkerHost` boots from a ~4 KB `data:` URL, and that Bun rejected
    any `data:` worker source over roughly 1 KB with `NameTooLong` — a 30-byte
    one started, so the failure was the *size*. Extension plugins therefore did
    not load at all on macOS; providers, which never reach the worker host, were
    unaffected. 1.4.0 accepts it, and `bun test` is **543 pass, 0 fail**: the 7
    pre-existing `plugins/` failures and the 3 new `create-silo-plugin-worker`
    ones all cleared on the upgrade, with no code change.
  - §13.10's timings were **not** re-taken and still read "Bun 1.3.14, win32
    x64". What was re-verified on 1.4.0 is the mechanisms, which the suite
    covers, and the section now records the `data:`-size coupling — a bootstrap
    that grows is a bootstrap to re-measure.

- **Plugins are documented in the README (2026-08-24).** M5 built the feature;
  this is what ships it. Until now `README.md` did not contain the word
  "plugin" once, which at 1.0 makes the feature unusable by anyone outside this
  repo — D31 ships **no installer**, so the entire user story is "hand-write a
  directory and list it in `silo.toml`", and that story only exists if it is
  written down. Added a `## Plugins` section (between claims and portability,
  because granting a plugin claims presumes the claim grammar), the three
  `silo plugin` subcommands in the CLI table, and a commented `[[plugins]]`
  stanza in the config reference — which `InitCommand` now writes too, matching
  §10's canonical TOML, so the array is discoverable from a fresh
  `silo init` rather than only from the spec. The Roadmap bullet that promised
  "a documented, versioned extension surface plus a published conformance
  suite" as future work was half-true after D31 and is now split: the surface
  shipped, `@silo/conformance` and the installer are what is left.
  §13.3 also claimed `@silo/plugin-types` "exists" — it does not; the types are
  `apps/server/src/plugins/host/silo-api-types.d.ts`, copied by hand, and publishing the
  package is §12.8.

- **A D7 sweep over the plugin code (2026-08-24).** D7 says "no speculative
  interfaces with zero implementations", and the first pass shipped four things
  that failed it. Removed: the **inline plugin host** and the `isolation`
  parameter threaded through `PluginRegistry.load`/`ExtensionLoadOptions` to
  reach it — nothing ever passed `"inline"`, and both of its stated consumers
  disclaim it in their own comments (`PluginLoader.loadProviders` says providers
  never go through `PluginHost`, and `plugin-hooks.test.ts` says an inline load
  would pass a plugin whose worker cannot start); `WriteContexts.Import` and
  `.Cli`, neither of which anything raised; and `"cli"` from `HookOrigin`, which
  had no producer and no reservation argument, and which the frozen `silo:api`
  types were advertising to plugin authors as a branch worth checking.
  `HookOrigin`'s `"import"` **stays** — it is reserved exactly as
  `/api/plugins/` is, so §12.8 can reach the transfer paths without changing a
  payload shape 1.0 froze. `PluginHost` also stays a port on one adapter: what
  is worth naming is the contract that spans a clone boundary, not the count of
  things implementing it. The same pass folded `ProviderRegistry`'s local
  `StorageFactory`/`BlobFactory` declarations back onto the dedicated files they
  had been shadowing — the second-source-of-truth shape that got
  `BlobStorageFactory` deleted a change earlier.

- **Plugins are in (2026-08-24, D31/§13).** Two kinds and no more:
  **providers** implement `Storage` or `BlobStorage` and run inline;
  **extension** plugins register hooks and run in a `Worker`. A plugin is a
  directory under `<data dir>/plugins/` named in an ordered `[[plugins]]` array
  in `silo.toml` — there is no installer, and `silo plugin list|info|doctor` are
  read-only and offline. Everything else plugin-shaped (an installer, HTTP
  interceptors, plugin routes, format plugins, UI contributions) is §12.8 and
  additive; `/api/plugins/*` is **reserved and returns 404** so 1.x can mount
  there without a collision.
  - **`apps/server/src/plugins/` is four submodules, one artifact per file:** `manifest/`
    reads and validates `package.json#silo` *without running anything* (so
    `silo plugin info` can show what a package wants before its code loads),
    `host/` executes plugin code behind the `PluginHost` port, `runtime/` is
    what a running plugin can see and do, and `registry/` is the single explicit
    wiring site `Cli` goes through. Import from `server/plugins` (the index),
    not from a file inside.
  - **Plugins import the host through a virtual module, `silo:api`**, and
    therefore declare **no runtime dependency on silo at all**. `SiloApi`
    registers it in the host realm and `WorkerSource` registers a matching one
    inside each worker; `silo-api-types.d.ts` is the types-only half (named so
    rather than `silo-api.d.ts` because TypeScript ignores a `.d.ts` shadowed by
    a same-named `.ts`). This is what stops every plugin carrying its own copy
    of the shared package and re-creating, once per plugin, the cross-realm
    identity problem `ValidationError.is` already exists to work around.
  - **Five hooks in `apps/server/src/core/hooks/`, dispatched by `Service`:**
    `entry.beforeValidate` (the only mutating one — it runs *before* validation
    so the schema still judges exactly what gets stored), `entry.beforeWrite`
    and `entry.beforeDelete` (veto-only), `entry.afterWrite` and
    `entry.afterDelete` (observe, best-effort, at-most-once). `Hooks` is a port
    with `NoOpHooks` as the null object, so `Service` has one dispatch path
    rather than five null checks. `Service.useHooks()` is a deliberate second
    wiring step: a plugin's context calls back into the same `Service`, so the
    two cannot both be constructed first.
  - **The transfer paths do not dispatch, on purpose.** `Importer` and
    `ScopeCopier` write through `Storage.put` directly. Left that way because an
    import must reproduce an archive faithfully — a mutating hook would make
    export→import non-idempotent and break the property D5 exists for — and
    because import already treats schema validation as opt-in (`--validate`).
    `HookOrigin` carries `"import"` already, so wiring it later changes no
    payload shape.
  - **A plugin is an API key with code attached.** It never receives `Storage`
    or `Service`; it calls `ctx.entries.*`, and every call is checked against
    the operator's granted claims with the ordinary `Claims`/`ParsedClaim`
    machinery. D31 adds **no new claim strings**. A manifest requesting a claim
    the config does not grant refuses the start, naming the claim — rather than
    surfacing later as a 403 from inside a hook on someone else's request.
  - **The `Worker` bounds faults, not malice** — it contains crashes, spins and
    memory, not a plugin reading the database. A runaway plugin is timed out,
    faulted and torn down, and is **not** restarted into the same wall on the
    next write; `apps/server/test/plugins/hostile-plugin.test.ts` pins both halves.
    The trust boundary is installing the plugin, as with npm and VS Code.
  - **Testing note that cost an afternoon:** `await expect(p).rejects` in
    `bun:test` starves the `Worker` message callback, so a dispatch that really
    answers in ~20 ms instead sits until its timeout and the assertion sees a
    `PluginTimeoutError` rather than what the plugin threw. Worker-crossing
    rejections go through the local `rejection()` helper instead.

- **The Entries page — and the search model around it — is redesigned
  (2026-08-22):** one smart search bar replaces the three fields that all said
  "search" (an instance `⌘K` trigger, an in-memory sidebar filter, and a
  per-collection search box), filters render as removable sentence chips
  instead of a count badge, every JSON Schema type has one defined table-cell
  rendering, and the long-standing cell-overlap defect's fix (2026-08-22,
  below) is now load-bearing rather than incidental. Built from a design
  handoff (`.claude/design_handoff_entries_redesign/`); ships across both the
  connected workspace shell and the settings shell, not just the Entries page,
  because the search bar's home is the top chrome on every page.
  - **`SmartSearch` (`apps/admin/src/views/search/SmartSearch.tsx`) is the one field.**
    A scope chip prefills from the page's collection (`null` off the
    workspace) and can be typed away with `@` — `MentionToken`
    (`mention-token.ts`) tokenises `@name` only at a token start (position 0
    or after whitespace), so an email in the query can never summon the
    popup, and commits by consuming the run and, when the named collection
    differs from the one on screen, navigating there with whatever text was
    left over. `ScopeMatcher` (`scope-match.ts`) ranks the popup's matches —
    collection-name hits before *field*-name hits (`orders — customer_id`),
    recency of visit (`utils/collection-visits.ts`, a `Workspace`-level
    effect that fires on every route landing, not only a mention commit)
    before alphabetical. Chip on and a `listQuery` prop (only the Entries
    page passes one) drives an in-table search exactly as before; chip off,
    or a page with nowhere to show in-table results, hands off to
    `CommandPalette` once per typing session — after that, DOM focus has
    moved into the palette's own field, so further keystrokes land there
    instead of re-seeding this one.
  - **`CommandPalette` takes a seed now**: `initialQuery` and an optional
    `reach` (`{ collection }`) that narrows its search — and skips the media
    group, which is not "inside" any one collection — instead of always
    searching the whole instance. `Workspace` and `SettingsView` each own one
    `PaletteSeed | null` and mount the palette from it; the old bare
    `showPalette` boolean and the sidebar's `⌘K` trigger button are gone; the
    chord is now caught by whichever `SmartSearch` is mounted on the page,
    and every page has one.
  - **Breadcrumbs moved out of `TopBar` and into the page body**
    (`components/Breadcrumb.tsx`, extracted from what was `TopBar`'s own
    rendering) — the top chrome is now the search bar, page-specific action
    buttons (`children`, unchanged), and the session pill. Every one of the
    ~20 views that mount `TopBar` moved with it, workspace and settings alike.
  - **Filters are chips, not a count badge** (`views/entries/FilterChips.tsx`):
    one chip per condition, read as a sentence (`title · is · "Guide"`),
    click the body to reopen `FilterBuilder` focused on that row (a
    `focusRow` prop, a subtle highlight — the panel already shows every row,
    so "focused" does not need to scroll), click `×` to drop just that
    condition. `FilterBuilder` gained a `Match [all|any] of these` header
    (`Segmented`, writing the root `and`/`or`), a type glyph per field, and
    the resolved JSONPath under each row.
  - **Ops narrow by JSON Schema type now** (`filter-fields.ts`:
    `FilterFields.valueType` reads `enum` and `format` as well as `type`;
    `FilterOpsByType` is the label table). `FilterValueType` grew `enum` and
    `date-time`; `FilterRow.op` grew a client-only `'between'` that
    `FilterModel` compiles to a `gte`+`lte` pair (there is no range op in the
    AST, and does not need to be one) and reads back as that same pair — two
    ordinary rows, not the one control it was entered with, which is a
    deliberate, documented trade: still correct, still editable, just a
    different shape after a reload. **Array fields are deliberately scoped
    down to `includes` only** — `excludes` would need `not(eq(...))` and "is
    empty" would need `not(exists(...))`, and `FilterModel`'s rows are flat
    leaves with no `not`; a `neq` on a `[*]` path does not mean "excludes"
    either (§5.3: it means *at least one* element differs). Offering a label
    the AST cannot back correctly would be worse than offering fewer labels.
    For the same reason the handoff's *"or the field is missing"* second line
    on `is not` is **not** built: it compiles to `or(not(exists(p)),
    neq(p, v))`, which nests and negates, so `fromFilter` would refuse to
    redraw it and the condition would reopen as a read-only advanced filter —
    a worse outcome than not offering it.
  - **`CellValue` now has one rendering per JSON Schema type**
    (`cell-format.ts` holds the pure shaping — `isMediaField`, `formatUri`,
    `matchBranch` for `oneOf`/`anyOf`, number formatting from `multipleOf`,
    a week-cutoff smart date). Boolean is a check glyph or a dash, never the
    word; `format: uri` drops the scheme and shows host+path with a link
    glyph; an array of objects is a count pill, never a preview; a plain
    object is `{ n keys }`, never its first field's value. `x-silo-type:
    media` resolves through a `mediaById` map the Entries page fills by
    batching `getMediaAsset` for whatever ids are on screen (never the raw
    stored `silo://media/<ulid>`) — deliberately **not** `x-silo-ref`, which
    the handoff describes but which does not exist as a schema keyword
    anywhere in this codebase yet.
  - **Extra columns are chosen, not just the first three**
    (`views/entries/columns.ts`, `ColumnsMenu.tsx`): a schema's scalar
    properties in order, capped at three by default (objects and
    arrays-of-objects excluded from the *default* but still pickable by
    hand), overridable through a new `cols` URL param
    (`ListQuery.cols`/`Routes`) so a chosen set of columns is linkable.
    Reordering is not implemented — toggling visibility is what the default
    cap needed most.
  - **The grid's fractional tracks are `minmax(0, …fr)` now**, not bare `fr`
    — a bare fractional track's minimum is its content's min-content width
    regardless of the cell's own `min-width: 0`, which is exactly the gap the
    2026-08-22 cell-overlap fix (below) did not close on its own.
  - **A self-review after the first pass caught eight defects, and one of them
    was live in the verification run.** Worth recording because most were
    invisible on screen:
    - **A filtered list re-requested itself forever.** `UrlFilter.parse`
      returns a fresh object, `parsed.filter` is a dependency of the loader
      effect, and dropping the `useMemo` it used to carry meant every response
      re-rendered, every render minted a new filter identity, and the effect
      fired again. The first verification pass captured four identical
      filtered requests and it was read as "a couple of duplicate calls"
      rather than as the runaway it was. Re-measured after the fix: **zero
      requests in five idle seconds** on a filtered view. This is the same
      identity-of-a-derived-object trap as the P3 `scope` prop — cheap to
      reintroduce, and only ever visible in the network panel.
    - **Four CSS classes were referenced and never defined** —
      `.toolbarDivider`, `.resultSummary`, `.searchStatus`,
      `.searchStatusAction`. A CSS-module miss is `className="undefined"`: no
      error, no warning, just unstyled markup that reads as a design choice.
    - **The advanced-filter pill became a `<button>` without losing the UA
      border** — there is no global button reset here, only a `font-family`
      inherit.
    - **`⌥F` never opened the sidebar filter on macOS.** Option is a compose
      modifier, so the event arrives as `key: "ƒ"`; the check now reads
      `e.code === "KeyF"`.
    - **The instance overlay opened once and then never again** — the
      once-per-session latch was never released when the palette closed, so a
      second search silently did nothing until the field was cleared. Released
      on refocus now.
    - **Walking from a searched list to a settings page popped the overlay by
      itself**: the bar kept its text, the new page had no in-table search to
      hand it to, and the settle timer treated that as "search everywhere".
      Navigation now resets the bar to whatever the page it landed on says.
    - **Escape while the `@` popup was open blurred the whole field**, because
      the popup's own handler and the window-level one both ran.
    - **The columns picker accepted a seventh column** that `Columns.parse`
      then dropped on the next load; the cap is enforced in both places now.
    Also: the access badge was rendering a status dot *and* a lock/globe
    glyph (the design canvas draws the glyph alone), the engine tag was stated
    twice on one screen, `@`-mention removal left a double space mid-sentence,
    and five now-dead rules were still in `Entries.module.css`.
  - Split for size along the way: `use-entries-data.ts` (the loader,
    ticketed exactly as before), `EntriesTable.tsx` (header/rows/empty
    state), `DeleteEntryModal.tsx` — `Entries.tsx` was 565 lines and doing
    substantially more before this.
  - Tests: `mention-token.test.ts` (token-start rule, one-chip-at-the-caret,
    consume), `scope-match.test.ts` (name-before-field ranking, recency),
    `filter-model.test.ts` gained the `between` compile/decompile pair,
    `routes.test.ts` gained `cols`. 508 pass across the repo (`bun test`),
    `tsc -b` and `oxlint`/`stylelint` clean.
  - Verified end-to-end against a live server seeded with ~5,000 entries
    (`tools/seed/main.ts`): `@`-mention navigation across collections and
    projects, the instance overlay opening mid-type with cross-scope
    grouping, a `between` filter compiling to the exact `gte`/`lte` pair and
    reopening as two chips, the Columns picker adding a live column and
    writing `cols=`, boolean/uri/date/number/array-of-string cell rendering,
    and the settings shell's pages (Keys, a project's General page) with
    their own smart bar and breadcrumb.

- **There is a data seeder now (2026-08-22):** `tools/seed/main.ts`, one file, run
  with `bun run tools/seed/main.ts --key "$SILO_KEY"`. It writes ~5,000 entries
  across 2 projects × 3 environments (`dev`/`uat`/`prod`), 5–20 collections per
  environment drawn from a 24-blueprint catalogue, 20–100 entries each — the
  size at which paging, ranking and the scope switchers behave like they do for
  a real user, and which nobody reaches by hand.
  - **It speaks the HTTP API and imports nothing from this repo.** That is what
    "self-contained" buys: it runs against any reachable instance, and it
    exercises the same validation, media-reference and index paths a client
    does instead of a private back door into `Storage`. It is also why one file
    holds a dozen classes against the one-artifact-per-file rule below — a
    seeder you cannot copy on its own is not self-contained. Deliberate, and
    limited to this file.
  - **A collection's schema and its entries come from one field list.** Each
    blueprint is a list of `FieldSpec`s; `SchemaFactory` derives the JSON
    Schema (including `x-silo-search` labels and exclusions, and `x-silo-auth`
    on the four private collections) and `ValueFactory` derives values from the
    *same* list. Two hand-written halves drift the first time a field changes,
    and the drift arrives as a `400` several hundred entries into a run.
  - **`--seed` alone was not reproducible, and the gap was invisible.** Two
    instances seeded from one seed compared byte for byte differed only in date
    fields: generation read `Date.now()`. Dates now come from a `Calendar` over
    an explicit `--epoch` (default now, printed on every run as the pair that
    reproduces it), and the same seed and epoch produce an identical corpus at
    any concurrency — verified across two instances at `--concurrency 8` and
    `3`. What stays non-deterministic is the order writes land in, and so which
    entry gets which id and `created_at`.
  - **Refusals, not partial runs:** a `4xx` stops the run with the server's own
    message, because thousands of quietly skipped entries under a summary that
    claims success is the worse failure; `5xx` and connection errors retry.
    Preflight checks health and `/api/session` before the first write, and a
    non-localhost URL needs `--yes`.
  - Verified on a live instance: 4,979 entries stored against a plan of 4,979,
    `engine=fts5` search across scopes, `cafe` → `[Café]` and a CJK term both
    matching, an excluded field never appearing in a snippet, `x-silo-auth`
    collections `401`-ing anonymously while public ones serve, and a filtered
    and sorted list query over the seeded rows. 488 tests still pass.

- **A long cell no longer paints over the column beside it (2026-08-22):**
  `.cell` in `apps/admin/src/components/DataTable.module.css` could shrink
  (`min-width: 0`) but nothing clipped what overflowed it, so a long string in
  an entries column ran across the ones next to it — the body column over
  views and draft. The cells that looked right were the ones inside
  `.primary`: `.title`/`.subtitle` are flex items, so their own
  `overflow: hidden` applied. `CellValue`'s `.text` is an inline span, where
  `overflow` does nothing at all and only its `white-space: nowrap` took
  effect — which is exactly what pushed the line past the column edge. The
  shared primitive truncates now (`overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap`), so every table built on it gets one line ending in an
  ellipsis. Two consumers opt back out where they mean to: the entries
  empty-state message (`.noResults`) borrows `.cell` for its padding but is a
  paragraph, so it restores `white-space: normal`; the keys table's `.label`
  truncates itself, because `.cell`'s ellipsis belongs to its block box and
  not to a flex item inside `.labelCell`. Wrapping chips (`CellValue`'s
  `.tags`) are untouched — `white-space` does not govern flex line breaking —
  and the entries row menu hangs off `.actions`, not `.cell`, so nothing clips
  it. Pre-existing; older than the P3 search work, and left out of it because
  it is shared by every table.

- **The admin UI reads search now (2026-08-21):** P3 of **D30**, and the last
  of it. Collection search with snippets, a `⌘K` instance-wide palette, and a
  filter builder over the path AST (§9, views 2 and 3).
  - **The entries view searches instead of pretending to.** Typing used to
    compile a `contains` on whichever column looked like a title, so a word in
    a body was unfindable and a collection without a string field could not be
    searched at all. It now calls the collection-reach `/search`, shows the
    snippets that say *which field* matched, and states the engine that
    answered — `fts5` or `scan`, the same badge on both.
  - **A snippet is three strings now, not one with markers in it.** The wire
    shape changed from `text: "…our [pricing] page…"` to `{ before, match,
    after }`. P3 was its first consumer and the reason: the very first fixture
    with a markdown link — `See [our docs](https://silo.dev) — the new pricing
    page` — would have highlighted *our docs* for a search for `pricing`,
    because a highlighter reading in-band brackets cannot tell the engine's
    pair from the content's. Verified in a live run that the highlight now
    lands on `pricing`. §5.5 and D30 record it; both engines and every
    assertion moved with it.
  - **An absent `sort` in the URL means nobody chose one.** `ListQuery.sort` is
    `string | null`, and the router writes nothing for the default. Without
    that distinction the view would always send a sort, §5.5 would honour it,
    and relevance ranking would be unreachable from the UI that asked for it.
    Sort, text, filter and page all live in the URL, so any view is linkable.
  - **The filter builder writes the Query AST (D29).** Fields come from the
    schema (an `array` property is offered as `$.data.tags[*]`, since a path to
    the array itself compares against the whole list and matches nothing), the
    value type comes from the property's JSON Schema type — so `views ≥ 500`
    sends `500` and not `"500"` — and the ops come from **`@silo/shared`**:
    `Filter` and `FilterOps` moved there beside the path parser, because a menu
    offering an op the validator refuses is a `400` the reader cannot act on.
  - **What the builder cannot draw, it refuses to redraw.** A nested or
    hand-written filter is shown read-only and still applied, rather than
    silently simplified into the flat shape (`FilterModel.fromFilter` → `null`).
    And an unreadable `?filter=` refuses to list anything instead of dropping
    the filter — dropping it widens the page to everything while the URL still
    claims to be filtered, which is the one failure direction that misleads
    rather than interrupts.
  - **`⌘K` searches the whole instance**, not the scope on screen, because the
    key already bounds it: `searchAccess` compiles the caller's `entries:read`
    claims, so asking for everything returns exactly what that key can see.
    Verified with a key holding one collection claim: the palette showed that
    collection and nothing else — no other scope, no media group.
  - **Media is merged in the UI and nowhere else.** The server keeps it out of
    the entry index (its own `media:*` claims, D23/D24); the palette adds it as
    a separate group and links each asset by the search that found it, since
    the library has no per-asset URL.
  - **Two defects found by running it, not by testing it.** Every collection
    search fired **twice** per load — the effect depended on the `scope` prop's
    identity, which the parent rebuilds on every render. And `Escape` closed
    the palette only while focus stayed inside it, unlike every other overlay
    in the shell. Both fixed.
  - Tests: `apps/admin/src/query/filter-model.test.ts` (16 — both directions of the
    AST round trip, including the five shapes the builder refuses),
    `path-label.test.ts` (`$.database` must not shorten to `base`),
    `views/search/palette-results.test.ts` (grouping, cross-scope links, media
    as its own group), `snippet-view.test.ts`, and the list-URL grammar in
    `router/routes.test.ts`. 488 pass.
  - Verified on a running server across both engines: snippets and their field
    paths, `x-silo-search` exclusion (an excluded note never appears in a
    snippet), relevance order and an explicit sort overriding it, the filter
    builder's typed values, a `not(...)` filter shown as advanced and still
    applied, an unreadable filter refusing to list, cross-scope navigation out
    of the palette, media landing on the library pre-searched, and the `scan`
    badge with search switched off.

- **The FTS5 engine, and the port change that feeds it (2026-08-21):** P2 of
  **D30**. `SqliteSearcher` matches and ranks in SQL; `ScanSearcher` stays the
  fallback. Both face the *same* API suite — `search-api.test.ts` runs twice,
  once per engine — which is the parity contract made executable.
  - **`Storage.put(e, { usages, search })`.** The port change D30 deferred out
    of P1 lands here, with the engine that stores the text. Both adapters, all
    call sites and the conformance suite moved; the fs adapter ignores
    `search` for the reason it ignores usages (D5, and an index that goes stale
    under a `git checkout`).
  - **`entry_search_documents` + `entry_search_fts`** (external content, three
    sync triggers), written **inside** `put`/`delete`/`deleteProject`/
    `deleteEnvironment`'s existing transactions. `docid` is an explicit
    `INTEGER PRIMARY KEY`: `VACUUM` renumbers the implicit rowid of a
    composite-PK table, which would point the index at the wrong rows without
    a single error. The upsert is `ON CONFLICT DO UPDATE`, so it survives a
    rewrite.
  - **The external-content trap is closed and pinned.** Update and delete
    triggers use FTS5's documented `'delete'` command with `old.*`, or terms
    for text that no longer exists keep matching. Verified on a live server:
    renaming an entry stopped it matching its old title.
  - **FTS5 is probed, never assumed** — Bun links a different SQLite per
    platform and the shipped build sets `OMIT_LOAD_EXTENSION`, so a build
    without it cannot be repaired, only degraded from. `createSearcher()`
    returns null and `Service` falls back to the portable engine.
  - **Opening with search disabled drops nothing** — it clears the version
    stamp instead. This was a real bug found in a live run: every CLI
    subcommand opens the store, so `silo keys list` from a build without FTS5
    would have deleted the index a running server was maintaining on the same
    data dir. A cleared stamp already forces the rebuild correctness needs.
  - **The stamp covers engine, extractor and tokenizer.** The tokenizer is
    fixed into the virtual table at creation, so changing it is a rebuild —
    which runs **before the bind**, because a half-filled index answers with a
    subset and nothing says so.
  - **Snippets come from the shared builder on both engines**, not FTS5's
    `snippet()`. Only two concatenated columns are indexed, so `snippet()`
    could not name the field a match came from; re-extracting over one page
    removes an engine difference rather than adding one.
  - **`[search]` config** (`enabled`, `tokenizer`, `max_entry_bytes`,
    `scan_limit`, `scan_time_budget_ms`), in `silo init`'s scaffold, with
    `SILO_SEARCH_ENABLED` / `SILO_SEARCH_TOKENIZER` overrides.
    **`silo search reindex [--check]`** and `POST /api/search/reindex` rebuild
    and validate; the route asks for the instance-wide read authority an export
    does, since a rebuild reads every entry.
  - **Two integrity checks, because one is not enough.** FTS5's built-in check
    compares the index to its content table and is blind to a document whose
    entry has gone — the second anti-join catches that in both directions.
  - Verified on a running server: `engine=fts5`, label-weighted ranking,
    diacritic folding (`cafe` → `[Café]`), `x-silo-search` exclusion, FTS5
    operator words searched for rather than obeyed, stale-term removal on
    update, trigram substring search after a tokenizer change, and the scan
    fallback when disabled. 450 tests pass.

- **Search works on every adapter, before FTS5 exists (2026-08-21):** P1 of
  **D30** (§5.5). A `Searcher` port with one implementation so far —
  `ScanSearcher`, which reads entries through `Storage` and matches in memory,
  so it answers on SQLite and fs alike and will answer on any future adapter.
  FTS5 is P2 and makes this *fast*, not *possible*.
  - **Three reaches, addressed by path** (D19): `GET` on
    `/api/projects/{p}/envs/{e}/collections/{name}/search`,
    `/api/projects/{p}/envs/{e}/search`, and `/api/search`. `GET` is the only
    method — see D30 for why `POST` was specified and then dropped. The routes
    register **before** `EntriesRoutes`, or `/collections/{name}/search` is
    captured as an entry whose id is `"search"`.
  - **Authorization is a compiled plan, not a claim string.**
    `Service.searchAccess` turns a key's `entries:read` claims into concrete
    `SearchTarget`s, intersected with the reach the route took from its path —
    a `*` claim narrows *to* the reach instead of escaping it — and the engine
    applies them before rank, count and paging, so `total` and every page
    boundary are right rather than post-filtered. An unparseable stored claim
    is skipped, not thrown: one bad record must not 500 every search.
  - **Anonymous search reaches public collections only**, and a collection
    with **no schema** is not public — an import archive can carry entries with
    no schema, and nobody declared those readable.
  - **`x-silo-search`** (`packages/shared/src/schema/search-fields.ts`) selects the
    corpus with D29 paths: `label` weights, `include` replaces the default,
    `exclude` subtracts a subtree. Validated on schema save, so a mistyped path
    is a `400` instead of a field that quietly stops being searchable. It is
    **not** an access control — an excluded field is still returned on read,
    and there is a test that says so.
  - **What is indexed by default:** every string and number leaf under
    `$.data`. Not field names (a search for "title" would match everything),
    not booleans or nulls, not `silo://media/...` references, and not past a
    byte cap.
  - **The tokenizer is pinned to measured FTS5 behaviour**, not to a
    description of it: `apps/server/test/core/search-tokens.test.ts` holds fixtures
    read out of SQLite with `fts5vocab` — `foo_bar` splits on the underscore, a
    ULID stays one token, a URL splits into seven, `Café` folds to `cafe`, and
    `日本語のテキスト` is **one** token. P2's engine has a target to match
    rather than prose to interpret. Snippets fold to match but quote the
    original, so a search for `cafe` returns `[Café]`.
  - **The scan is bounded and says so.** A visit cap *and* a time budget, both
    checked per entry — at page granularity one page overruns the cap by its
    whole size, which a conformance test now pins. `truncated: true` means
    `total` counts what was examined.
  - **The port change is deliberately not here.** `Storage.put(e, { usages,
    search })` lands in P2 with the engine that stores the text; `ScanSearcher`
    extracts at query time, and a required argument every caller computes and
    every adapter ignores is the speculative interface D7 rejects. D30 and §5.5
    were corrected to say this.
  - `EntryNodes` (`apps/server/src/core/query/entry-nodes.ts`) now owns in-memory path
    selection and value ordering — `FsFilter` and `ScanSearcher` both needed
    it, and a second copy would be a second definition of what a path selects.
  - Tests: `search-tokens.test.ts` (parity fixtures), `search-text.test.ts`
    (corpus, `x-silo-search`, keyword validation), `http/search-api.test.ts`
    (20 tests — reaches, claim boundaries, anonymous, snippets, filters, sort,
    paging, rejections), plus a portable-engine section in the storage
    conformance suite that runs on **both** adapters. 407 pass.
  - Still to come in P2: the FTS5 engine, the port change, `silo search
    reindex`, and a `[search]` config block — the scan caps are constants on
    `ScanSearcher` today.

- **Queries address entries with JSONPath now, and `contains` means one thing
  (2026-08-21):** filter and sort fields were a private dot-grammar
  (`author.name`, `$id`) that every client had to learn. They are RFC 9535
  paths over a virtual entry document — `{ id, rev, created_at, updated_at,
  data }` — parsed once in `packages/shared/src/query/path/` and read by the UI, the
  validator, the SQL compiler and the in-memory evaluator (**D29**, §5.3).
  `Filter.field` is now `Filter.path`, and `SortKey.field` is `SortKey.path`.
  This is P0 of the search work (**D30**, §5.5); nothing of the `Searcher` port
  exists yet.
  - **The subset is closed and refused by name.** Root, name selector, array
    index (negative included) and the child wildcard are in. Recursive descent,
    slices, index unions, filter selectors and function extensions each raise a
    `400` that names the construct — a selector that parsed and was then
    dropped would answer a different question and return a wrong result, which
    no test written with well-formed paths would catch.
  - **`project`, `env`, `collection` and `seq` are unaddressable**, derived
    from §5.1 hiding them rather than from a second allow-list. `$.seq` returns
    "not part of the entry document" and names what is addressable.
  - **ANY over zero nodes is false, for every op.** A leaf is true when any
    selected node satisfies it, so `neq` on a *missing* field returned true
    before and returns false now; "absent, or not equal" is
    `or(not(exists(p)), neq(p, v))`. `not` compiles to `NOT COALESCE(cond, 0)`
    and never a bare `NOT` — SQL three-valued logic drops NULL rows, so a bare
    negation disagreed with the fs adapter on exactly the missing fields a
    negation is usually asked about (measured: 0 rows vs 2).
  - **`contains` is substring-on-a-string only.** Array membership is `eq` over
    `$.data.tags[*]`, which deleted the `json_type(...) = 'array'` CASE from
    the SQL compiler and the array branch from `FsFilter`. `Service.listMedia`
    moved its tag filter accordingly — and stopped matching "newsletter" for a
    search of "news" as a side effect. A wildcard selects children of an array
    or object and never a scalar, on both adapters.
  - **`exists` and `not` joined the op set**; leaf values are now required to
    be scalars, because an object has no consistent answer (the evaluator
    compares by reference and says false; SQLite cannot bind it at all).
  - **This is an API break with no shim and no detection**, per the pre-1.0
    stance D18 set. `?filter={"field":...}` and `sort=-$updated_at` return
    `400`. The admin UI ships in the same binary (D13) and moved with it; the
    one thing that outlives a binary is a *bookmarked* list URL, so
    `Routes.decodeQuery` maps an old sort key to a path client-side — the
    server stays clean, and shared links keep working.
  - `shared/test/json-path.test.ts` (17 tests) pins the subset and every
    refusal; the storage conformance suite pins the semantics on **both**
    adapters, including the wildcard, the negative index, nested wildcards,
    presence, and that `neq` no longer matches a missing field;
    `apps/server/test/http/entries-api.test.ts` pins the wire behaviour and the
    rejections.
  - **Two things this turned up.** `entries-api.test.ts` built a bare `Hono`
    instead of `SiloServer`, so it had no `onError` and reported every rejected
    query as a `500` — it now builds the app the way every other HTTP test
    does. And a new directory under `packages/shared/src/` needs `bun install` before
    the UI can import it: the workspace link mirrors `shared/src` as real
    directories with per-file symlinks, frozen at install time.

- **The version has one home now: the root `package.json` (2026-08-21):** it
  had four — `package.json`, `shared/package.json`, the literal in `Cli`, and
  the fallback in `Exporter` — plus `ui/package.json`, which had quietly sat at
  `0.0.0` since the project began and was found by the test written to check
  exactly this. `bun run set-version 0.2.0` now moves every one of them
  (**D28**).
  - **`apps/server/src/version.ts` imports the manifest rather than restating it**, which
    is what deletes the copies instead of adding a rule about keeping them in
    step. `bun build --compile` bundles the JSON, so a binary reports the right
    version from any working directory with no file to read and no build flag
    required — verified from source, compiled, and compiled with the define.
  - **`-dev` survives on purpose.** `SILO_VERSION` no longer supplies the
    version, only the fact that this build is a *release*: a release passes the
    tag it was cut from, everything else appends `-dev`. Collapsing both onto
    one number would lose the distinction that matters most often — whether a
    binary is the published artifact or something built on a laptop — which is
    how a bug report ends up filed against the wrong one.
  - **The release refuses a tag that disagrees with the manifest**, naming the
    command that fixes it. A `workflow_dispatch` rehearsal only warns, because
    building a version the tree does not declare is the point of a rehearsal.
    Exercised locally against a matching tag, a mismatched tag, a mismatched
    dispatch, and a non-semver tag.
  - `set-version` rewrites the `version` field by text rather than reparsing:
    `JSON.parse` then `JSON.stringify` preserves key order but not indentation
    or the trailing newline, and a version bump that reflows three manifests is
    a version bump nobody can review. It commits and tags nothing — staging in
    this repo is the author's.

- **`dnf install silo` works on Amazon Linux 2023, and the release now
  publishes a signed yum repository (2026-08-21):** Homebrew covers laptops;
  the machines silo actually runs on are EC2 instances, and there was nothing
  for them but a tarball. A `rpm` job now builds a signed RPM per architecture
  with [nfpm](https://nfpm.goreleaser.com/) (`packaging/rpm/nfpm.yaml`,
  `tools/build-rpm.ts`), and a `dnf-repo` job indexes the last
  `DNF_REPO_RELEASES` releases with `createrepo_c` and publishes the result to
  GitHub Pages (**D27**).
  - **One RPM covers the whole RHEL family, and that is a measured claim.** The
    released Linux binary references no symbol newer than `GLIBC_2.17` and links
    no libstdc++ — Bun statically links nearly everything — while AL2023 ships
    glibc 2.34. So the package is built per architecture, not per distribution,
    and the same file installs on RHEL 8/9 and Fedora.
  - **It is a service package, not a binary drop.** A `silo` system user,
    `/etc/silo/silo.toml` marked `config|noreplace`, `/var/lib/silo` at
    `silo:silo 0750`, and a systemd unit. `%post` runs `systemctl preset` rather
    than `enable`, which on RHEL-family hosts leaves the unit **off** — a
    package manager must not open a port on a host nobody has configured yet —
    so installing prints how to start it and where the one-time root key will
    appear (`journalctl -u silo`).
  - **The unit sets `MemoryDenyWriteExecute=false` explicitly.** It is the
    obvious next line of hardening to add to a unit that already has a dozen
    `Protect*` directives, and it stops silo from starting at all: Bun's engine
    JITs, which means mapping pages writable and then executable. Absent, the
    setting invites someone to add it; present and commented, it does not.
  - **nfpm expands environment variables in scalar fields but not in content
    globs** — `src: ${SILO_BINARY}` made it search for a directory of that
    literal name. `build-rpm.ts` stages the binary at the fixed path the config
    names instead, which is also where the executable bit is restored: a CI
    artifact round trip loses it.
  - **Pages holds no state.** Every deploy replaces the whole site, and the
    packages it serves are downloaded back out of recent GitHub releases — the
    release assets are the durable copy, the repository is a derived index.
    That is what keeps Pages' 1 GB soft limit from becoming an unwritten
    retention policy at ~60 MB of RPMs per release, and it means the index can
    be rebuilt from scratch at any time. A release cut before dnf support has no
    RPMs to download, which is tolerated; an *empty* index is not, and fails the
    job.
  - **Both signatures are checked, and the second is the one that matters
    less obviously.** `gpgcheck` verifies each package; `repo_gpgcheck` verifies
    the index that lists them. Without the latter, whoever serves the index
    still chooses which signed packages you are offered — including an old one
    with a known bug. This is the apt/rpm use the release key was chosen for
    (D26): RSA-4096 precisely so the oldest verifier in the family can read it.
  - Verified before shipping: RPMs built locally and their headers parsed
    directly — ownership, modes, `config|noreplace` (file flags 17), all four
    scriptlets, and `Requires: shadow-utils` for the `useradd` in `%pre`; the
    signed and unsigned builds differ by exactly the `RSAHEADER`/`PGP` signature
    tags. CI goes further and does the real thing: `dnf install` inside an
    `amazonlinux:2023` container, running silo as the packaged user, then
    `dnf remove` and an assertion that `/var/lib/silo` survives it. The
    `dnf-repo` job repeats it against the assembled index over `file://` with
    both gpg checks on, before anything is published.
  - **Two rounds of that container test were wrong, and neither was the
    package's fault** — the `v0.2.0` run reached it twice with the RPM itself
    verifying, installing, and reporting the right version each time. First
    `runuser` is absent from the minimal `amazonlinux:2023` image, so the step
    now installs `util-linux` as test scaffolding, commented as such: nothing
    silo needs arrives any way but through the RPM's own `Requires`. Then
    `silo status` was asserted to succeed on a data directory with no server —
    the exact opposite of its contract, which is to **exit non-zero so a shell
    can branch on it**, the way `systemctl status` does. The test now asserts
    the failure, and does the check that was actually wanted alongside it: the
    silo user mints a key through `/etc/silo/silo.toml`, which passes only if
    the packaged config is readable at `0640 root:silo` by a member of that
    group and the packaged data directory is writable. `silo status` never
    touched either.

- **silo is installable — `brew install org-quicko/tap/silo` — and a release is
  one tag push (2026-08-21):** there was no CI, no tag, and no artifact anyone
  could install; `bun run build` produced a binary for the machine that ran it
  and nothing carried it further. `.github/workflows/release.yml` now builds
  four targets on a `v*` tag, checksums them, signs the checksum file twice,
  publishes the release, and rewrites the formula in `org-quicko/homebrew-tap`.
  The runbook and key setup live in Notion (moved 2026-08-21 — package
  managers accumulate, and a per-manager doc belongs somewhere that isn't a
  code review); `packaging/` in this repo now holds only what CI reads:
  `homebrew/silo.rb.tmpl` and the public half of the signing key.
  - **The compiled binary had to start carrying the admin UI first, and that was
    the real blocker.** `SiloServer` served `./ui/dist` *relative to the working
    directory*, so a `silo` on `$PATH` answered every UI route with "Admin UI
    not built" unless the user happened to be standing in a source checkout.
    `UiAssets` (`apps/server/src/http/ui-assets.ts`) now brokers it: a release build hands
    it a route→path map through `useEmbedded`, everything else reads the
    directory as before. IMPLEMENTATION.md §9 had claimed a self-contained
    binary since the Go era; this is the first build for which it is true.
  - **The embedding is generated, not written.** `tools/build/` emits
    `.build/entry.ts` — a `with { type: "file" }` import per file in `apps/admin/dist`,
    the map, then `Cli.run()` — and compiles *that* instead of `apps/server/src/main.ts`.
    Those imports survive `--compile` as `/$bunfs/root/…` paths that `Bun.file`
    reads from any cwd (verified: 200s and byte-exact bodies with correct MIME
    from a binary run out of `/private/tmp`). The names are content-hashed, so
    something has to hold the map; and the entry cannot be `apps/server/src/main.ts`,
    which calls `Cli.run()` on import and would start the server before there
    was anything to hand it.
  - **`bun run build` is now the only build path.** Same script, same flags:
    `--target`, `--version`, `--out`, `--archive`, `--skip-ui`. A release
    artifact is reproducible locally, and CI runs nothing that a developer
    cannot. The version stops being the `0.1.0-dev` literal in `Cli` — a release
    passes `--define SILO_VERSION='"1.2.3"'` and `typeof` picks the fallback
    everywhere else, which is what lets Homebrew's `test do` assert on it.
  - **Both Darwin targets are built on the macOS runner because `codesign` only
    exists there.** Cross-compiling the x64 half from the arm64 runner is fine —
    `codesign` signs a foreign-arch Mach-O quite happily, measured — and this
    sidesteps the retirement of the Intel `macos-13` image entirely. What cannot
    move is the signing: an unsigned arm64 Mach-O is not slow or warned about,
    it is SIGKILLed at exec.
  - **`compiled-detach.test.ts` was failing on macOS arm64 before any of this,
    for exactly that reason** — it compiles a binary and never signed it, so
    every assertion in it died behind a bare exit code 137. It now applies the
    same ad-hoc sign the build does. It is the one other place in the repo that
    compiles, which is why it is the one other place that has to.
  - **Signing is two signatures over one checksum file, not one per artifact.**
    Sigstore keyless (`SHA256SUMS.cosign.bundle`) means no private key exists in
    the repository at all — the identity is the workflow's OIDC token — and a
    GPG detached signature (`SHA256SUMS.asc`) is there for verifiers that want a
    fingerprint to pin, and because apt and rpm will both need that key later.
    Neither can be Apple's or Microsoft's: those trust only certificates they
    issued, which is the one thing a "common signing key" cannot span. The
    Darwin builds stay ad-hoc signed, which is sufficient for Homebrew — a
    formula's tarball comes down over curl and is never quarantined.
  - The GPG step warns and skips when `GPG_PRIVATE_KEY` is unset, so the first
    release can precede the key. `HOMEBREW_TAP_TOKEN` has no such fallback: the
    tap is another repository and `GITHUB_TOKEN` cannot write to one.
  - **The first tag pushed, `v0.1.0`, failed at the last step: `gh` could not
    tell which repository it was releasing into.** Every job before it passed —
    four artifacts built, checksummed, and signed both ways — and then
    `gh release create` exited on `failed to run git: fatal: not a git
    repository`. The release job deliberately checks nothing out, having no work
    for a source tree, and `gh` falls back to reading the repository off a git
    remote for commands that "otherwise operate on a local repository". It now
    passes `GH_REPO: ${{ github.repository }}` instead, which is the documented
    way to say so; cloning the repo to let `gh` read a remote URL back out of it
    would be the other fix and a worse one. Reproduced outside a git directory
    before and after, against the real `gh`.
    - **A re-run will not pick this up.** GitHub runs a workflow from the file
      at the commit being built, so the fix has to be committed and the `v0.1.0`
      tag moved onto it (or a fresh tag cut) — re-running the failed job replays
      the broken file.
  - **The actions were pinned at majors that target Node 20**, which GitHub has
    been force-running on Node 24 since the September 2025 deprecation and will
    eventually stop accommodating: `checkout` v4→v7, `upload-artifact` v4→v7,
    `download-artifact` v4→v8, `attest-build-provenance` v2→v4. Every input the
    workflow passes was checked against the new majors first — `merge-multiple`,
    `pattern`, `subject-path`, `if-no-files-found` all survive. `setup-bun@v2`
    and `cosign-installer@v3` were never flagged and stay put: the first already
    resolves to a Node 24 build, the second is a composite action with no Node
    runtime of its own.

- **`serve --detach` worked from source and failed from the compiled binary
  (2026-08-21):** every detached start of a built `silo` died instantly with
  `unknown command "B:/~BUN/root/silo"`, its usage dump landing in the log file.
  `Daemon.relaunchArgs` forwards argv[1] to the child because under `bun run`
  that is the entry script and the child needs it; a compiled binary's argv[1]
  is instead a path inside Bun's virtual filesystem, and the child already has
  its own, so the forwarded copy arrived as argv[2] — where the CLI, reading
  `argv.slice(2)`, took it for a subcommand. The guard meant to separate the two
  tested `fs.existsSync(argv[1])`, which **answers `true` inside a compiled
  binary** (so does `statSync`): Bun serves the virtual path from the embedded
  filesystem. It now resolves the path instead — `fs.realpathSync` throws
  `ENOENT` there and succeeds from source — which keeps the check independent of
  how Bun spells its virtual root, the property the original was reaching for.
  - **From source the bug is invisible, and that is why it shipped.** Outside a
    compiled binary `B:/~BUN/root/silo` is absent from the filesystem, so the
    broken check and the correct one return the same answer; the existing
    `detached-serve.test.ts` round trip runs the entry script and passed
    throughout. `apps/server/test/runtime/compiled-detach.test.ts` closes that by
    doing the only thing that reaches it: `bun build --compile` into a temp dir,
    then a real detached start, stop, and an assertion that the log holds no
    usage dump. It costs about 1.4s and a ~100 MB temporary file, which is why
    it is one test — and it was confirmed to fail against the old check rather
    than merely pass against the new one.
  - `Daemon.relaunchArgs` is now public and takes `(argv, execPath)` with the
    process values as defaults, so `relaunch-args.test.ts` can exercise the argv
    shaping directly. That suite deliberately does not assert on the virtual
    path: such a test passes with the bug present, which is worse than no test.
  - This is a Bun behavior the fix depends on, not a specification. If a future
    Bun resolves virtual paths through `realpathSync`, the discriminator goes
    quiet again — the compiled test is the thing that would notice.

- **`bun run build` is platform agnostic (2026-08-21):** the root build script
  was `bun build … --compile --outfile silo && codesign -s - silo`, and the
  second half is macOS-only — on Windows and Linux `codesign` does not exist, so
  the script always exited non-zero *after* having produced a perfectly good
  binary. The compile is now `tools/build/` (`BuildBinary`), which runs the
  same compile and applies `codesign` only when `process.platform === "darwin"`.
  - **The signing is not incidental on macOS and could not simply be dropped.**
    `--compile` appends its payload to a copy of the Bun executable, which
    invalidates the signature that Mach-O shipped with, and macOS refuses to
    run a binary whose signature does not match — so the ad-hoc re-sign is what
    makes the artifact runnable there. Nothing to do on the other platforms;
    they run the compiled file as it lands.
  - The re-sign now passes `--force`, which replaces an existing signature
    instead of failing on one. Without it the step is only correct while Bun
    leaves its output unsigned, and that is a Bun implementation detail, not a
    guarantee.
  - **The output name needs no branching:** Bun writes `silo.exe` on Windows
    from `--outfile silo` on its own. The script derives the artifact path the
    same way, for the signing target and the size it reports, and `/silo.exe`
    joins `/silo` in `.gitignore`. Verified on Windows: build exits 0 and
    `./silo.exe --help` runs.

- **`ui/` is a Bun workspace of the root, not its own install root
  (2026-08-21):** adding `packages/shared/src/media/media-ref.ts` broke `bun run build`
  in `ui/` with an unresolved import of `@silo/shared/media-ref`, while `tsc -b`
  in the same script passed. The cause was the `file:../shared` protocol: Bun
  mirrors such a dependency as **per-file** symlinks taken at install time, so
  the UI's copy had `src/{claims,errors,keys,schema}` and no `src/media` at all,
  and the package's own `exports` map pointed at a file that was not there. The
  root `package.json` now declares `"workspaces": ["shared", "ui"]` and `ui`
  depends on `@silo/shared` via `workspace:*`, which symlinks the directory
  itself — one entry, `node_modules/@silo/shared -> ../../shared` — so a file
  added under `packages/shared/src/` resolves from every member with no reinstall.
  `ui/bun.lock` is deleted; the root lockfile is now the only one.
  - **The failure was invisible to `tsc` by construction.** TypeScript follows
    the symlink to the package's real path and type-checks against the true
    source tree, so a subpath missing only from the mirror still type-checks;
    the bundler resolves the mirror and does not. Any check that runs before
    the bundle — `tsc -b`, `oxlint` — will stay green through this class of
    breakage, which is why `bun run build` was the first thing to notice.
  - **Bun aborts the install if a declared member is absent**, with
    `error: Workspace not found "ui"`. That governs the Dockerfile: both stages
    now install from the workspace root with every member's manifest copied in,
    and the runtime stage copies `ui/package.json` for no other reason.
    `--filter '!silo-ui'` there keeps the UI's dependencies (React, Vite,
    CodeMirror) out of the runtime image, which otherwise grows from 25 MB of
    `node_modules` to 95 MB for packages the server never imports — it serves
    `apps/admin/dist` as static files. Stage 1 inverts the filter (`--filter silo-ui`)
    and skips the server's tree instead.
  - Hoisting does not flatten the pinned versions apart: root and `ui` disagree
    on TypeScript (7.x vs `~6.0.3`) and on `@types/node`, and Bun nests each
    member's own copy, so `bun run --cwd ui build` still compiles on
    TypeScript 6. Verified after the change: the full `bun test` suite passes,
    both type-check targets are clean, and the UI bundle hashes identically to
    the pre-change build.

- **A running server names itself `silo` in the process list (2026-08-21):**
  a detached server was named after whatever binary was executing it, so a
  source deployment showed up in `ps` and `top` as `bun`, and finding silo
  meant recognising it by its arguments. Every `serve` now sets its process
  title to `silo <listen>` (`ProcessTitle`, `apps/server/src/runtime/`), immediately
  after the bind and for the same reason the run file is written there — a
  start that lost the port race must not announce that address anywhere.
  - **The address is in the title because the title replaces argv.** On Linux
    and macOS this is the process title proper: it overwrites the argv the
    kernel reports, which is what makes `pgrep silo` work and what takes the
    flags off the `ps` line, so the one detail worth seeing there had to move
    into the title. Several instances on one host stay distinguishable.
  - **On Windows it does not rename the process, and cannot.** An image name
    comes from the executable file; nothing a process does at runtime changes
    it. The assignment reaches `SetConsoleTitle` instead, which renames a
    foreground run's console and does nothing for a detached one — measured:
    a detached child is still `bun.exe` in Task Manager afterwards. Naming a
    process on Windows means shipping the compiled binary, whose image name is
    already `silo.exe`.
  - Cosmetic by design, so it never fails a start: the assignment is wrapped,
    and `silo status`/`silo stop` find a server through `silo.run.json` and a
    pid, never by name. Tests: `apps/server/test/runtime/process-title.test.ts`.

- **Collection editing now has the same management surface as entry editing
  (2026-08-21):** the schema editor uses the workspace top bar for cancel/save
  actions and, for an existing collection, shows a right-hand metadata rail
  with its scope, field and entry counts, and read-access mode. An editor that
  also holds the collection `delete` claim can delete it there through a
  typed-name confirmation; the confirmed action removes the schema and all
  of its entries, refreshes the sidebar, and navigates to the next collection.

- **silo runs as a service now: logs to a file, `--detach`, and one server per
  data directory (2026-08-21):** `silo serve` occupied the terminal it was
  started from and printed everything to it, so running silo meant `nohup`, a
  redirect, and no way to ask whether it was up. Four things changed
  (**D25**).
  - **Logging is configurable** — a `[log]` block (`level`, `file`, `format`,
    `requests`, `max_size_mb`, `max_files`), with `SILO_LOG_*` env vars and
    `--log-file` / `--log-level` flags on top. `Logger`
    (`apps/server/src/logging/logger.ts`) writes through `LogSink`s: `ConsoleSink` and a
    size-rotating `FileSink`. `text` is human-readable; `json` emits one object
    per line for a log shipper.
    - **Destination rule, stated once:** no `[log] file` → the console,
      always, so `silo serve > out.txt` keeps working. A `[log] file` → that
      file, *plus* the console only when stdout is a TTY. Someone watching a
      foreground server still sees it come up; a detached run has nobody
      watching, so the file is the only copy and there is no double write.
    - **`[log] file` has no default**, exactly like the fs media path: the
      console is right for a container, whose supervisor owns the stream, and a
      literal default here could not be told apart from a chosen path. Only
      `--detach` derives one, at `<data dir>/silo.log`.
    - Only `serve` logs. Every other subcommand keeps writing to stdout with
      `console.log`, because `silo keys list` emits *program output* — data a
      caller pipes somewhere — and routing that into a log file would take the
      answer away from whoever asked for it.
  - **`silo serve --detach` (`-d`)** spawns a detached child with its stdio
    redirected into the log file. The redirect is not how normal lines get
    there — `Logger` writes those itself — it is the net for everything that
    never reaches a logger: an uncaught stack, a Bun panic, a native crash.
    Losing those is how a background process becomes undebuggable.
  - **`silo stop`, `silo status`, `silo logs [-n N] [--follow]`.** `stop` sends
    SIGTERM and escalates to SIGKILL after `--timeout` (default 10s). `status`
    answers two separate questions — the OS says the process exists,
    `/api/health` says it is serving — because a wedged server is a different
    problem from a dead one. It exits non-zero when nothing is running, so a
    shell can branch on it.
  - **One server per data directory, enforced.** A running server records
    itself in `<data dir>/silo.run.json` (`RunFile`, `apps/server/src/runtime/`), and
    every `serve` — foreground or detached — refuses to start over a live one.
    This is not tidiness: two processes on one data dir silently corrupt it.
    The fs adapter holds `last_seq` in memory, so both hand out the same `seq`
    values (measured: two instances on one fs data dir produced `seq`
    2,2,3,3,4,4), and `seq` is the instance-global cursor a change feed will
    depend on. `Service`'s write mutex is process-local, so optimistic
    concurrency stops being sound too. No adapter can defend against this from
    where it sits, so the guard lives at the process boundary.
    - **Staleness is decided by asking the OS**, not by trusting the file:
      `kill(pid, 0)`. A server that was SIGKILLed or power-cut leaves its
      record behind, and that must never lock its own data directory out of
      use. The residual hazard is pid reuse, the same trade every pid-file
      daemon makes.
  - **The parent waits for the child's own run file, matched by pid** — never
    for `/api/health`. Probing health cannot tell "my child came up" from
    "something is on that port": a start that lost the port to another
    instance was reported as a success, with a pid that had already exited.
    Found while verifying the feature, fixed, and pinned by
    `apps/server/test/runtime/detached-serve.test.ts`, which starts two real
    servers on one port and asserts the second fails and says why.
  - **Multiple instances** work and always did — one `--data` and one
    `--listen` each. What was missing was the guard above and the management
    commands; sharing *one* data directory between processes remains
    unsupported. See the roadmap note below.
  - New: `apps/server/src/logging/` and `apps/server/src/runtime/`. `SiloServer`'s constructor
    now takes an options object (`SiloServerOptions`) rather than four
    positional arguments, two of them bare booleans. Tests:
    `apps/server/test/logging/logger.test.ts`, `apps/server/test/runtime/run-file.test.ts`,
    `apps/server/test/runtime/detached-serve.test.ts`, plus `[log]` layering in
    `apps/server/test/config/config-loader.test.ts`.

- **`silo init` scaffolds a config file (2026-08-21):** silo was configurable
  by TOML but shipped no TOML — you had to copy the sample out of the README
  and know which keys existed. `silo init` writes a `silo.toml` holding every
  setting at its default, each with a one-line comment and its alternatives
  beside it (`driver` sqlite|fs, the whole s3 block, `auth.disabled`,
  `allow_remote_refs`), so the file doubles as the reference.
  - **Rendered from `ConfigLoader.defaultConfig()`, not hand-written**
    (`InitCommand`, `apps/server/src/cli/commands/init-command.ts`). The scaffold
    therefore cannot drift from what silo does with no file present, and
    `apps/server/test/cli/init-command.test.ts` pins it by loading the written file
    back and comparing it to `defaultConfig()`.
  - **Settings with no default are written commented out.** The fs media path
    is the one that matters: unset means "follow the data dir", so a literal
    `path` here would look like a chosen value and silently stop `--data`
    relocating media — the exact bug the 2026-08-21 derived-default change
    fixed. The s3 credentials are commented for the same shape of reason plus
    one more: a config file is not a secret store, so the comment points at
    `SILO_BLOB_S3_*` instead. The README's sample block was carrying a literal
    `path = "./silo_data/media"` and now matches.
  - **Routed before the config is loaded and before storage is opened**
    (`cli.ts`), unlike every other subcommand: `--config` naming a file that
    does not exist yet is `init`'s normal case rather than `loadConfig`'s
    error, and writing a config must not create a data dir as a side effect.
  - Refuses to overwrite an existing file unless `--force`, creates a missing
    parent directory for `--config a/b/silo.toml`, and is the only subcommand
    that touches neither the data dir nor a running server.

- **Media gets a catalog, folders, search, and reference integrity
  (2026-08-21, D23/D24):** media stays instance-global — one library for the
  whole server, `media:*` still unscoped — but it now has a **record**, not
  just bytes. `listMedia` used to reconstruct metadata by string-splitting
  blob keys, so there was nowhere to put a folder, a tag or a reference, and
  no way to page or filter without stat-ing every blob.
  - **Catalog.** `_media` in `Scope.System`, one document per asset
    (`filename`, `folder`, `blob_key`, `size`, `content_type`, `hash`,
    `state`, `tags`), plus `_media_folders` for folders made before anything
    is filed into them. `BlobStorage` is untouched and stays byte-only at six
    methods. Both collections are **always** exported, never gated on
    `--with-keys` — bytes without their filenames restore a library with no
    organisation in it.
  - **Entries reference an asset by id**, `silo://media/<ulid>`
    (`MediaRef`, `@silo/shared/media-ref`), never by path. Renaming or moving
    a file is a catalog-field update that rewrites no entry and touches no
    blob. Blob keys stay flat (`<ulid><ext>`), so the archive's `media/`
    layout is unchanged and D23 needed **no `format_version` bump**.
  - **Usages are adapter-owned derived state, not a collection.**
    `Storage.put` now takes the entry's complete usage set and replaces it in
    the same operation; `delete`/`deleteProject`/`deleteEnvironment` drop
    matching usages; `listMediaUsages`/`countMediaUsages` answer the guard.
    SQLite writes `media_references` inside `put`'s existing seq transaction —
    an entry and its references land together or not at all. The fs adapter
    keeps **no index** and scans entry files, which writes nothing into the
    frozen layout and has no window where an rsync or `git checkout` under a
    running process makes the answer stale. Conformance pins
    delete-while-referenced on both.
  - **Why not a decorator.** A `Storage` wrapper can intercept
    `deleteProject`, but cannot be atomic with that method's bulk SQL delete,
    so entries would vanish while their usages survived and a file would stay
    blocked by referrers that no longer exist. The `usages` argument is
    **required**, not optional: an omitted set has no safe reading, so
    forgetting it is a type error at all four call sites (`Service`,
    `Importer`, `ScopeCopier`, test fixtures).
  - **Extraction is structural** (`MediaRefs.extract`), not schema-driven:
    §7.2 lets an archive carry content with no schema and import validation is
    off by default, so a schema-driven walk would find nothing in exactly the
    data nobody looked at. Over-capture blocks a delete (visible);
    under-capture orphans a live file (silent).
  - **Canonicalised on write** (`MediaRefs.canonicalize`). Reads resolve media
    fields into absolute URLs, so a client that fetches an entry, edits one
    field and PUTs it back returns `<base>/media/<id>` where
    `silo://media/<id>` went out — which would quietly turn a counted
    reference into an uncounted string. The write path rewrites it back before
    validating, so the schema judges exactly what gets stored. A
    `/media/<segment>` URL is disambiguated by shape: a catalog id is a bare
    ULID, while a blob key carries a dot (`<ulid><ext>`) or an underscore
    (pre-D23 `<sha256>_<name>`).
  - **Deletion is a saga** in `Service` under `writeMu`, because the catalog
    and a remote object store cannot share a transaction: refuse at non-zero
    usages, else commit `state: "deleting"`, delete the blob, delete the
    record. `ServeCommand` retries anything left staged at startup
    (`resumePendingMediaDeletions`), and `Service` refuses new references to a
    `deleting` asset. **No force-delete.**
  - **A failed blob delete explains itself.** `MediaDeleteStalledError` →
    `500 media_delete_stalled`, with `media_id`, `blob_key`, the underlying
    `reason`, and `remedy: "silo media reconcile"` in the body. Deliberately
    not a `409`: `media_in_use` is a refusal the caller fixes by editing
    entries, this is a storage failure they fix by fixing the blob store, and a
    client should tell them apart by code alone. The admin UI renders the
    explanation as a banner and badges the card `stuck deleting`, so the state
    is legible without reading server logs.
  - **The abort, automatic and reported.** A blob delete that fails
    permanently would strand an asset in `deleting` forever, so
    `silo media reconcile` **attempts** the delete and, when that throws,
    returns the asset to `active` (`aborted` in the result) and says so. It
    judges by the attempt, never by whether the blob is still there: a crash
    between the blob delete and the record delete leaves the bytes in place
    too, and that case must *complete*. Startup only ever retries — reversing
    a deletion is an operator decision — and counts failures rather than
    throwing, so a misconfigured blob store cannot stop the server booting
    over a deletion staged days ago (it prints a warning naming the fix). An
    aborted asset's bytes stay `claimed`, so it is not also reported as an
    orphan on the same pass. Verified live against a read-only blob directory:
    delete → `500` and `state: deleting`; restart → warning, server still
    boots; reconcile → returned to active; permissions restored → delete
    succeeds and both the catalog and the disk end up empty.
  - **The 409 is claim-aware.** `MediaInUseError` carries the *true* count;
    the route enumerates only referrers the key may read
    (`RouteAuth.canReadEntries`). Media is instance-global but referrers are
    scoped, so a project-confined key learns a file is in use without learning
    where — verified live: `usage_count: 1, visible_count: 0, referrers: []`.
  - **Search is the existing Query AST** over `_media` (`contains` on
    `filename`/`content_type`/`tags`, `eq` on `folder`) — **no new operator**,
    so §5.3's "every op is forever" cost is zero. Recursive folder filtering
    is done after the fact rather than adding a `prefix` op both adapters
    would carry forever.
  - **`silo media reconcile`** (`MediaCommand`, and `POST
    /api/media/reconcile`) backfills records for pre-D23 blobs, finishes
    staged deletions, prunes records whose bytes are gone, and *reports*
    orphans without deleting them. Pre-D23 entries holding `/media/<key>` are
    dual-read into a `blob:<key>` token and counted, so a partly backfilled
    instance still refuses to delete a referenced file.
  - **D24 closes D21's media deferral:** `/api/export` also needs
    `media:read`; `/api/import` and `/api/copy` also need `media:create`, plus
    `media:delete` in `replace` mode (which clears every blob first). The
    scoped copy (D22) touches no media and needs none.
  - **Cache header changed:** `/media/<id>` is no longer `immutable` — an id
    is stable while what it points at need not be — so it serves
    `max-age=3600` with an `ETag` of the content hash and honours
    `If-None-Match`.
  - Admin UI: the media library gains a folder rail, debounced server-side
    search, paging, rename/move, and a refusal dialog that lists the referrers
    it may show. `MediaWidget` writes `silo://media/<id>`, fetches the one
    asset it points at so a field shows a filename rather than an id, and
    searches the catalog server-side instead of filtering a local array.

- **`--data` now moves the media directory with it (2026-08-21):**
  `silo serve --data /tmp/foo` put SQLite at `/tmp/foo/silo.db` and uploads at
  `./silo_data/media` — one instance split across two locations, silent until
  somebody went looking for the files. `cli.ts` did guard the relocation on
  `!cfg.blob_storage.path`, but `ConfigLoader.defaultConfig()` filled that path
  in with `"./silo_data/media"`, so the guard could never fire.
  - **The default is now absent rather than literal.** `defaultConfig()` leaves
    the fs blob path unset, which is what tells "the user chose this" apart
    from "nobody said" — the distinction the old code needed and did not have.
    `ConfigLoader.resolveDerivedDefaults()` fills it in from `storage.path`
    **after** every layer of §10's flags > env > file hierarchy has been
    applied; a `[blob_storage] path`, `SILO_BLOB_PATH` or `--blob-path` is
    truthy by then and is left alone. Order matters, so the derivation is its
    own named step rather than a line inside `loadConfig` (which runs before
    flags) — anything applied after it can no longer tell derived from chosen.
  - **`--blob-path` is new**, so the flag layer can name the media directory
    the way the file and env layers already could.
  - Flag application moved out of `Cli.run` into `Cli.applyFlagOverrides`, a
    pure config→config step that `apps/server/test/config/config-loader.test.ts`
    can drive without booting a server; the tests pin the reported case and
    each explicit source that must survive it. Verified live: an upload to a
    server started with `--data <dir>` lands in `<dir>/media` and creates no
    `silo_data/` beside it, and `--blob-path` overrides both the env var and
    the file.

- **The first-boot root key gets a real banner (2026-08-20):**
  `BootstrapBanner` (`apps/server/src/cli/bootstrap-banner.ts`) replaces the `=`-rule
  block `ServeCommand` printed inline. It draws the admin UI's barrel mark
  beside a block `SILO` wordmark under a vertical indigo→lilac fade off
  `--accent`, then boxes the secret with a `ROOT API KEY` / `shown only once`
  header. The box is a selection guide as much as decoration — this is the one
  moment silo hands over a credential it can never show again (§8), and it
  lands mid-startup where it is easy to scroll past.
  - **Two renderings, chosen by whether anything is watching.** A TTY gets the
    coloured box; a pipe, a log file or a CI transcript gets the *original*
    flat ASCII, unchanged, so existing greps and captured logs keep working and
    no escape codes or box-drawing characters reach a dumb console. `NO_COLOR`
    (any non-empty value) wins over `FORCE_COLOR`.
  - Written with `process.stderr.write`, not `console.error`: Bun tints the
    latter red on a TTY, which would sit underneath the banner's own colours.
  - Box width is derived from the key length, and
    `apps/server/test/cli/bootstrap-banner.test.ts` pins that every box row renders
    the same visible width once escapes are stripped — the padding arithmetic
    counts characters the colour codes are not part of, which is the sort of
    thing that rots silently.
  - `silo keys create` still prints its plain one-liner; only the first-boot
    key is decorated.

- **The key creation page is rebuilt around projects and environments
  (2026-08-20):** `/servers/:sid/settings/keys/new` was written before D18–D20
  and had never caught up. It read its scope from `ScopeMemory` and showed it
  only as a `<code>` in the subtitle, with `SettingsView` substituting a
  hardcoded `{project: 'default', env: 'prod'}` when nothing resolved — a pair
  that need not exist on the instance. Minting a key for a scope you were not
  currently working in meant navigating elsewhere first to change what the page
  would silently inherit.
  - **The page is now label → reach → role**, with everything else behind one
    Advanced disclosure. The Standard/Custom segmented switch is gone: Custom
    started from an empty claim set, so "read and write, plus media upload"
    meant rebuilding an eight-column matrix by hand.
  - **Reach is an explicit control** (`NewKeyReach`, `KeyReach`) naming the
    project and env segments separately, so all four shapes the claim grammar
    allows are reachable — including `*`/`prod`/`*`, every project's `prod`,
    which the old three-option "Environment / Project / All Projects" could not
    express. The env is a picker when the project is concrete and free text
    when it is not, because that reach names an environment *id* that may exist
    in projects the current key cannot list.
  - **`manage` is a real preset in `@silo/shared`** (`ClaimPreset`,
    `Claims.presetPermissions`), not a UI-only bundle, so
    `silo keys create --preset manage` means the same thing. It is `write` plus
    `create`, `schema:update`, `access:update` and `delete` — collection
    lifecycle, previously reachable only one collection at a time through the
    matrix. `fromPreset` now derives from two `Record<Exclude<ClaimPreset,
    "root">, …>` tables, so a future preset that forgets to say what it grants
    is a compile error rather than a preset that silently grants nothing.
  - **A `transfer:*` toggle now carries D21's prerequisites with it.**
    `NewKeyPlan.transferRequirements` composes `Claims.TransferRead`/`Write`/
    `ReplacePermissions` at `*`/`*`/`*` into the requested set, shows them
    inline, and blocks the toggle when the minting key cannot delegate them.
    The old page named the requirement in a sentence of help text and did
    nothing about it, so it would happily mint a `transfer:import` key that
    403s on every import. Replace authority is a separate nested opt-in rather
    than riding along with Import.
  - **Delegation shapes the controls, not just the final banner:** reaches and
    roles the current key cannot grant are disabled with the reason, computed
    from the collection half of the plan only, so an undelegatable instance
    capability greys out its own toggle instead of every reach at once.
  - **Advanced holds a raw claim editor** seeded from whatever the controls
    produced, validated live through `Claims.normalize`/`canDelegate`. While it
    is open the guided controls are disabled behind a visible "Return to guided
    controls" — no attempt at bidirectional sync, which is what lets the guided
    layer stay small without trapping anyone.
  - **The review reads as grouped sentences** (`ClaimGroups`) with a live
    access-level pill in the top bar's vocabulary, and the raw list one
    disclosure away. The success screen shows the same grouping.
  - New files under `apps/admin/src/views/keys/`: `key-reach.ts`, `new-key-plan.ts`,
    `claim-groups.ts`, `NewKeyReach.tsx`, `NewKeyCapabilities.tsx`,
    `NewKeyReview.tsx`, `NewKeySecret.tsx`. `NewKeyView` no longer takes a
    `collections` prop — it lists its own, for the scope it is actually
    targeting — and takes `scope: ScopeRef | null` plus `projects`.
  - The settings scope now seeds the reach through an effect rather than
    `useState`'s initial value: it resolves over two round trips and is still
    `null` on first paint, so reading it once produced empty segments and a
    `collections://*:schema:read` that `Claims.normalize` threw on. Composition
    yields no collection claims until the reach is answerable.

- **Transfer write claims now cover the schema writes an import performs
  (2026-08-20, D21):** `Claims.TransferWritePermissions` listed only
  `entries:create`/`:update`/`:delete`, but `Importer.executeScopedImport` calls
  `putSchema` for every collection an archive carries — in *both* modes — and
  `deleteSchema` in `replace`, besides creating the projects, envs and
  collections the archive names. A key holding `transfer:import` plus those
  three entry permissions at `*/*/*` could therefore overwrite or delete every
  collection schema in the instance while holding `schema:update`, `create` and
  `delete` at no scope at all — the grant of unheld authority D21 exists to
  deny.
  - **The write list is now `create` + `schema:update` + `entries:create` +
    `entries:update`, and deletion moved to a new
    `Claims.TransferReplacePermissions` (`delete` + `entries:delete`) checked
    only when `mode=replace`** — by `POST /api/import` and `POST /api/copy`
    alike. This mirrors D22's existing `ScopeCopyWritePermissions` /
    `ScopeCopyReplacePermissions` split, and is what the apply stage actually
    exercises: `merge` deletes nothing, so requiring delete authority for it was
    the mirror-image error. An unrecognised `mode` is not `replace`, so it
    clears the write guard and is then rejected as a `400` by
    `Importer.executeImport` rather than being treated as one.
  - **The UI gates on the same two constants.** `ExportImport.tsx` adds
    `canReplaceAll` beside `canWriteAll`; a merge-capable key keeps the Export,
    Import and Copy panels and only loses the **Replace** option in both mode
    selects (disabled, labelled *needs instance-wide delete*), rather than
    losing the whole panel or being offered a button that 403s.
    `CopyServerPanel` takes it as a `canReplace` prop.
  - Media is still the outstanding half of D21's deferral: the import path
    writes blobs, and clears them in `replace`, without requiring
    `media:create`/`media:delete`. `media:*` is instance-global and unscoped, so
    closing it is a separate change and is now called out in D21 rather than
    implied.

- **Top bar session pill now states scope access, not the key's name
  (2026-08-20):** the pill read `key label · server name`
  (`${sessionInfo?.label || Claims.label(claims)} · ${server.name}`), and both
  halves were already on screen — the server name is the sidebar's scope
  switcher heading, and a key's label is chosen by whoever minted it, so it
  tends to echo the server it was made for (`read · silo-read`). Neither half
  changed as the user moved around, so the pill cost topbar width to repeat the
  sidebar.

  It now shows what the current key can actually do **in the scope on screen**:
  *Full access* / *Read & write* / *Read-only* / *No access*.

  - **Why this and not the label.** The level is *derived*, so unlike a label it
    changes with the route: one key scoped to `default/prod` reads `Read-only`
    there and `No access` in `default/dev`. It is also the only chrome that
    answers "why is there no New entry button here?" — the claims that hide an
    action and the pill now come from the same place.
  - `Claims.accessLevel(claims, project?, env?)`
    (`packages/shared/src/claims/claims.ts`) returns the `AccessLevel` band
    (`packages/shared/src/claims/access-level.ts`). Bands are widest-first: **any** write
    permission anywhere in the scope — entries, collection create/delete, schema
    or access update — makes it `write`, because a pill claiming read-only
    beside a live create button is the more misleading of the two errors.
    Omitting the scope asks the same question instance-wide, which is what
    settings needs when no scope has resolved. `shared/test/claims.test.ts`
    pins the bands, including that non-collection claims (`media:*`, `keys:*`,
    `transfer:*`) grant no scope access on their own.
  - **The key's identity moved to the tooltip** — `buildSessionBadge`
    (`apps/admin/src/views/shell/build-session-badge.ts`) puts label, prefix and scope
    in `SessionBadge.detail`, with the full record still at Settings →
    Connection. `TopBar`'s `session` prop is a `SessionBadge`
    (`apps/admin/src/views/shell/session-badge.ts`) rather than a string, so the 14
    views that forward it are typed rather than formatting their own.
  - Only the dot is tinted (`--session-tone`): accent for root, `--ok` for
    write, `--text-3` for read-only, `--bad` for none. This is a standing fact
    about the session, not an alert, so the label stays `--text-2`.
  - Fixed alongside: the stored key prefix already ends in an ellipsis
    (`KeyFormat.displayPrefix`), so the Connection page's `${keyPrefix}…`
    rendered `silo_uTNaCEf……`.

- **Consolidated server/scope switcher & modal Server Browser (2026-08-20):**
  - Removed redundant ways to navigate back to the servers view (topbar Globe "Servers" button, topbar Lock icon button, and settings nav Globe icon).
  - The left sidebar below the Silo logo/version is now the single scope switcher (`silo-server-name \n project · env`), displaying up/down chevrons (`ChevronsUpDown`).
  - Clicking this switcher opens the 3-column `ServerManager` component in a modal dialog on the same page with the active server, project, and environment pre-selected and highlighted, making switching fast and seamless without leaving the workspace.
  - The Silo brand logo in the sidebar links directly to the current workspace collections view (`Routes.collections(serverId, scope.project, scope.env)`).
  - `ServerManager` supports modal mode when `onClose` is provided, with a backdrop overlay, header close button ('×'), click-outside dismissal, and Escape-key listener.

- **Settings split by scope, and env→env data transfer (2026-08-20):** settings
  was one flat, unscoped list (`/servers/:id/settings/:section`) covering
  General, Projects, Environments, API Keys, Data Transfer and Connection &
  Status. That predated D18–D20: a collection is identified by
  `(project, env, collection)`, so most of what settings configures belongs to a
  particular project or environment, not to the server. It is now three nav
  groups with scope nested inside them, and every page lives at a URL that says
  which scope it configures.

  ```
  SERVER
    API Keys                                       /servers/:sid/settings/keys  (+ /keys/new)
    Data Transfer                                  /servers/:sid/settings/transfer
    Connection                                     /servers/:sid/settings/connection
  PROJECTS
    Projects                                       /servers/:sid/settings/projects
      [ project switcher ▾ · New project ]
      General                                      /servers/:sid/projects/:p/settings/general
      Environments                                 /servers/:sid/projects/:p/settings/environments
        [ environment switcher ▾ · New environment ]
        General                                    /servers/:sid/projects/:p/environments/:e/settings/general
        Data Transfer                              /servers/:sid/projects/:p/environments/:e/settings/transfer
  APPLICATION
    Appearance                                     /servers/:sid/settings/appearance
  ```

  - **Ordered outside-in, and nested the way the data is.** The server hosts
    everything, so it comes first; then the projects it holds; then this
    browser. One project's pages hang off the project index and one
    environment's off that project's environment list — neither is a peer of
    the list it belongs to, because neither exists outside it.
  - **Both nested blocks start collapsed** and open when the route enters them,
    so the nav reads as seven rows until you are actually working inside a
    scope. A parent row's disclosure control is a **sibling** of its link, not a
    child: nesting a button inside an anchor is invalid, and expanding a parent
    must not navigate to it. Navigating out leaves a block as the user left it —
    collapsing under the cursor would be its own surprise.
  - **The way out of settings returns to the scope you were in.** The nav header
    is a back control to that scope's workspace
    (`Routes.collections(serverId, project, env)`), with the gate demoted to a
    small icon button beside it. Before, the only exit was the gate, so leaving
    settings meant re-picking the project and environment you were already
    working in. `Workspace` redirects a bare collections URL to the scope's
    first collection, so the button lands on real content rather than an index.
    With no scope resolved — a server holding no project — the control falls
    back to the gate and says so. Ancestor breadcrumbs are links too, so a page
    two levels deep has a one-click way up as well as out.
  - **An index row is the link to that item's own page.** Projects and
    Environments are indexes, not control panels: a row opens that project's or
    environment's settings, and **delete lives only on the single-item page**,
    where the danger zone can say what is about to be lost and gate it on typing
    the id. A delete button in a list is one stray click from taking a whole
    project's environments with it.

  - **The scope prefix is the workspace routes' prefix, with `settings` as the
    tail** — identical to the HTTP API's
    `/api/projects/{project}/environments/{env}/…` — so a workspace URL becomes
    its settings URL by swapping that tail, and switching context swaps one path
    segment. Server-level pages deliberately take **no** scope prefix: a key or
    a connection belongs to the instance, and prefixing them would let one page
    be bookmarked at as many URLs as there are scopes.
  - **The nested rows still need a scope to point at** while an unscoped page is
    open, so the nav's shape does not change under the cursor as you move
    between scoped and unscoped pages.
    `useSettingsScope` (`apps/admin/src/views/settings/use-settings-scope.ts`) resolves
    one from the route, else the remembered scope, else the server's first
    project and env. `ScopeMemory` (`apps/admin/src/utils/scope-memory.ts`) persists it
    per server in `localStorage` (`silo_active_scope`); `Workspace` writes it,
    since that is where a scope is known for certain.
    - `ScopeMemory.pick` checks the remembered id against what the server still
      lists, deferring while the list loads. Without that, deleting the
      environment you were last in left the switcher displaying it and linking
      to pages that 404 — which is exactly what happened before the check went
      in. `apps/admin/src/utils/scope-memory.test.ts` pins it.
  - **Scope-bound pages are keyed on their scope** in `SettingsView`. Without
    the key, switching environment on the Data Transfer page kept the previous
    environment's copy result on screen and re-labelled it with the new
    environment's name — reporting a copy that never happened.
  - **`Routes.parse` grew three settings views** (`server-settings`,
    `project-settings`, `env-settings`) and `Routes.legacy` rewrites the old
    URLs (`settings/general` → `settings/appearance`; `settings/environments`
    and `settings/envs` → the project-scoped environment list; a bare
    `settings` → the project index; `/status` → `settings/connection`), running
    in `App` before `parse`, which knows nothing about the aliases. `apps/admin/src/router/routes.test.ts` pins the grammar,
    round-trips every builder, and asserts no alias target is itself an alias —
    the loop that would otherwise be a redirect cycle.
    - `ServerRoute` had to stop being `Extract<Route, {project, env}>`:
      `env-settings` has both fields and would have been silently pulled into
      the union `Workspace` consumes. It lists its five views explicitly now.
  - **Deleting a project or an environment is gated on typing the id back**
    (`apps/admin/src/components/DangerConfirm.tsx`, built on the existing `Modal`
    primitives). Forgetting a saved *server* is not — it destroys nothing on the
    instance — and keeps a plain confirmation.
  - **Project deletion moved into Project → General**, and the project index
    stayed a real page at `/servers/:sid/settings/projects` — it is what the
    project block nests under. Server → General is gone, though:
    it held the appearance settings, which are `localStorage` and browser-wide,
    so they became their own APPLICATION group, and Connection already reports
    the version, key and claims a server-info page would have.
  - **Two long-standing scope bugs fell out of having a scope in the route.**
    `NewKeyView` was mounted with `scope={{project: 'default', env: 'prod'}}`
    hardcoded and `collections={[]}`, so its collection chooser was always empty
    and its claims always named the wrong scope; `ExportImportView` got
    `collectionCount={0}` and a no-op `onImported`. Both now receive the
    resolved scope and its real collection list.
  - **`StatTile`/`StatRow` (`apps/admin/src/components/`) replace three identical local
    copies** of the same result-count tile — `ExportImport`'s `StatTile`,
    `CopyServer`'s `CopyStat`, and the one the new transfer page needed. Their
    CSS moved out of `Transfer.module.css` with them. The nav CSS moved from
    `SettingsView.module.css` to `SettingsNav.module.css`, and that file's
    hand-rolled modal and project-tab rules are deleted, since the pages use the
    shared `Modal` primitives now.
  - `apps/admin/src/**/*.test.ts` are their own TypeScript project
    (`ui/tsconfig.test.json`), because they need both DOM and Bun types: the app
    project must not see Bun globals and the repo-root project must not see DOM
    globals. They run under the same root `bun test` as the server suites.

- **Environment-to-environment copy, no archive (2026-08-20, D22):** promoting
  `dev` to `staging` needed a whole-instance archive round trip, and — because
  D21 requires instance-wide authority for `transfer:*` — a key with rights over
  every other tenant to do it. `POST /api/projects/{project}/environments/{env}/copy`
  copies one scope of an instance onto another, destination-driven like
  `/api/copy`: the route names the destination, the body names the source
  (`{from: {project, env}}`) with the same `mode`/`prefer`/`validate`/`dry_run`
  options an import takes. Both `/environments` and `/envs` are registered from
  one handler.
  - **It owns no merge logic.** `Importer.executeImport` already accepted
    `{manifest, scopes}` in memory rather than a directory, so `ScopeCopier`
    (`apps/server/src/core/transfer/scope-copier.ts`) only reads the source scope out of
    `Storage` into the same `ScopedImport` shape `ImportWalker` builds from an
    archive, re-enveloping each entry onto the destination — the same rule D18
    gives an archive, where the address is authoritative and the entry's own
    `project`/`env` are overwritten. Merge/replace/prefer/dry-run therefore have
    one implementation and copy cannot drift from import. `ParsedImport` is
    exported for it; `Service.copyScope` wraps it in the write mutex like
    `importDir`.
  - **No `transfer:*` claim is required, and that is the point.** A scoped copy
    reaches nothing the caller could not already reach by listing the source
    through the entry API and writing the destination through it, so the guard
    asks for exactly the permissions that loop would need:
    `Claims.ScopeCopyReadPermissions` at the source,
    `ScopeCopyWritePermissions` at the destination, and
    `ScopeCopyReplacePermissions` there in `replace` mode — all via the new
    `Claims.hasScopeWide` / `RouteAuth.requireScopeWide`, the scoped
    counterparts of `hasInstanceWide` / `requireInstanceWide`. A key confined to
    one project can move data between that project's environments and no others.
    Requiring a fixed claim on top would reintroduce the coupling D21 exists to
    prevent.
  - Copying a scope onto itself, or naming `Scope.System` on either side, is a
    `400`. `_`-prefixed collections (`_keys`) are never carried. Media is
    instance-global and unscoped, so a scope copy moves none — the UI says so.
  - Because both sides share an `instance_id`, the importer's last-resort
    tiebreak (`manifest.instance_id > local`) is false, so an entry identical in
    `updated_at` and `rev` is `skipped`. That is the right answer: nothing
    distinguishes the two copies.
  - `apps/server/test/http/scope-copy.test.ts` covers merge/replace/prefer, dry-run
    writing nothing, the self-copy and malformed-source `400`s, a
    project-scoped key succeeding within its project and 403-ing outside it,
    replace without delete authority, `_keys` never travelling, and the `/envs`
    spelling authorizing identically.

- **Expandable sidebar and in-memory collections search (2026-08-20):** the
  sidebar in the connected workspace shell (`apps/admin/src/views/shell/Sidebar.tsx`) is
  now user-resizable and provides in-memory search filtering for collections.
  - **Expandable / Resizable Sidebar:** A drag handle along the right edge of
    the sidebar allows smooth click-and-drag horizontal resizing between 190px
    and 500px (default 248px), preventing text selection and displaying a resize
    cursor while dragging. The chosen width is persisted to `localStorage`
    (`silo_sidebar_width`). Double-clicking the resizer handle resets the width
    to the 248px default. Long collection names use ellipsis truncation with
    tooltips.
  - **In-Memory Collections Search:** A search input field under the Collections
    group header allows filtering collection names in real-time. Features
    an instant clear button, Escape-key clearing, and a dedicated empty state
    when no collections match the query.

- **Entries could only be saved once — `rev` is now in the API response
  (2026-08-20):** `PUT`/`DELETE` on an entry require the expected revision as
  `If-Match`/`?rev=` (§8), but `EntryUtils.toApiResponse` returned only
  `id`, the user fields, and the timestamps — no client could ever learn a
  revision. `EntryMapper` filled the gap with `rev ?? 1`, which is right
  exactly once: the first edit of an entry succeeded, bumped the stored rev to
  2, and every later save 409'd with `rev mismatch: expected 1, current is 2`.
  The admin UI could not update the same entry twice.
  - `toApiResponse` now emits `rev` beside `id`, and deletes a user field of
    that name from the data first, so the envelope value can't be shadowed —
    the same treatment `id` already had. `collection`, `seq`, and the scope
    stay hidden; those are internal and no client is asked for them back.
  - Re-fetching the entry before each save was the alternative and is worse:
    blindly adopting the current revision is precisely the lost-update the
    `If-Match` rule exists to prevent.
  - `apps/server/test/http/entries-api.test.ts` pins the new shape: a list item
    carries `rev` (and still no `seq`/`project`/`env`), two consecutive
    updates using each returned rev both succeed while a stale rev still
    `409`s, and a collection with a user field named `rev` reports the
    envelope revision. 159 tests pass across 17 files.
  - IMPLEMENTATION.md §5.1 said the response hides `rev` "exactly like
    `collection`/`seq`" and README documented `If-Match` without saying where
    a revision comes from; both now describe the response as it behaves.

- **Expand/collapse all on an array field (2026-08-20):** the array header
  carries a toggle whenever it holds more than one collapsible item. Items
  report their open state up through `ArrayItemsContext` and the header names
  the action that would actually change something ("Expand all" unless every
  item is already open) rather than guessing from its own last click. The
  instruction travels back down the same context as `{open, nonce}`; the nonce
  is what makes a second "Collapse all" reach an item the user reopened in
  between. A nested array only ever answers its own toggle, since each
  `ArrayFieldTemplate` provides the context its own items read.

- **Reference-list items are collapsible (2026-08-20):** an array of `$ref`
  items rendered every item's fields inline, so a five-question FAQ list was
  five stacked forms, each headed by RJSF's `faqs-1`/`faqs-2` — a label that
  repeats the array's name and a position and says nothing about the item.
  Array items whose schema is composite (an object, or an unresolved-ref
  marker) now render as a collapsed card: a header row with a disclosure
  chevron, the position as mono metadata, the item's own title, and the
  move/copy/remove actions, with the fields in a collapsible body. Scalar
  items (media arrays, enums) keep the flat row layout — there is nothing to
  summarize. UI-only: no schema, API, or server change.
  - **The title is the item's first filled field.** `ValueTitle`
    (`apps/admin/src/utils/value-title.ts`) walks the value's fields in render
    order — `ui:order`, else `x-silo-ui.order`, else the schema's property
    order, falling back to the value's own keys when the schema declares none
    (an unresolved-ref marker carries no `properties`) — and takes the first
    non-blank scalar, truncated at 90 characters. Nested objects and arrays
    are skipped rather than stringified into the header. It lives under
    `utils/` rather than `forms/` because the entries table needs the same
    rule (below), and that table is not a form.
  - **RJSF hands item data to the item's `SchemaField`, never to
    `ArrayFieldItemTemplate`**, which is exactly where the header needs it, so
    `ArrayFieldTemplate` publishes the live array through `ArrayItemsContext`
    and each item reads its own slice by `index`. The title tracks typing in
    the first field rather than only the loaded value.
  - **An item with no title opens; a titled one starts collapsed.** Nothing to
    show in the header means the user still has to fill it in — a just-added
    item — and RJSF exposes no "this item was added just now" signal, so the
    same answer is derived from the data.
  - **The duplicate label is suppressed at its source.**
    `ArrayItemHeaderContext` carries the id of the field an item header already
    names; `ObjectFieldTemplate` (object items) and `JsonField` (raw-JSON
    items, which render their own label row rather than going through
    `FieldTemplate`) skip their label when it matches. Objects nested deeper
    inside the item still get their group label.
  - **Errors inside a collapsed item surface on its header.** The body is
    hidden with the `hidden` attribute rather than unmounted, so the error is
    still in the DOM and
    `.item:not(.open):has(:global(.field-error))` lights a marker in the
    header. `.body[hidden]` needs an explicit `display: none`, because the
    module's own `display: flex` otherwise beats the UA's `[hidden]` rule.
  - `ArrayFieldTemplate`'s `<fieldset>` gained `min-inline-size: 0`: a
    fieldset's UA `min-content` floor plus a one-line header title meant the
    array refused to narrow below its widest untruncated title and pushed the
    form into horizontal overflow on a narrow viewport.
  - `ObjectFieldTemplate` detected the root object with `props.idSchema?.$id`,
    a v5 prop name that is always `undefined` under RJSF v6 — so the root was
    rendering the group label the check exists to suppress. It reads
    `fieldPathId.$id` now.
  - **The entries table showed `[object Object]`.** `CellValue` rendered array
    elements with `String(v)`, so a reference-list column was a row of
    `[object Object]` chips. Chips (and a plain object cell, which showed a
    bare `{…}`) are now labelled with the same `ValueTitle` rule the form
    headers use, capped at `24ch` with the full text on `title`; a value with
    no scalar to show still falls back to `{…}`.
  157 tests still pass (no server surface changed).

- **Array of reference types in schema (2026-08-19):** a schema property can
  now be `type: array, items: { $ref: "silo://collections/<name>" }` end to
  end, not just a single-item `$ref`. Server-side this already worked — AJV
  follows `$ref` inside `items`, `SchemaBundler.collectRefs` walks `items`,
  and `Service.findSchemaReferrers` already matched array-items refs for the
  delete-conflict check — so no server domain/service/bundler change was
  needed. Three UI gaps were fixed:
  - **Visual schema editor:** a new `ref-array` field kind ("Reference list"
    in the Type dropdown) emits `type: array, items: { $ref }`, round-trips
    through `propToField`/`fieldToProp`, and reuses `RefTarget` (with an
    `isArray` flag so the hint reads "Each array item must match the
    collection's schema"). `SchemaEditor.tsx` is the only place the kind
    list lives.
  - **Entry form rendering:** `buildUiSchema` mis-routed arrays whose
    `items` is a `$ref` into the tags widget (the condition `!p.items?.type`
    matched `{ $ref }`), so the entry form showed a chip input instead of
    nested object fields. Arrays with `items.$ref` (or an
    `x-silo-unresolved-ref` marker on `items`) now fall through to RJSF's
    stock `ArrayField`, which renders each item through the referenced
    collection's schema after `SiloRefs.resolveForForm` has rewritten
    `items.$ref` to an internal `#/$defs/...` pointer. The resolved-item
    branch recurses into the target so widget selection applies inside
    referenced collections too; the marker branch routes each item to the
    raw-JSON fallback field. The tags branch gained a `!p.items?.$ref`
    guard so a `{ $ref }` items never silently matches it.
  - **Field constraint hint:** `FieldTemplate.constraintHint` now reports
    `array<reference>` when `items` carries a `$ref` or the unresolved-ref
    marker, instead of the bare `array` it produced before.
  - **Array templates:** the slate RJSF theme now supplies array-specific
    templates (`ArrayFieldTemplate`, `ArrayFieldItemTemplate`,
    `ArrayFieldItemButtonsTemplate`, `ArrayFieldTitleTemplate`,
    `ArrayFieldDescriptionTemplate`) and a slate `ButtonTemplates` set
    (`AddButton`, `MoveUpButton`, `MoveDownButton`, `CopyButton`,
    `RemoveButton`) built from the shared `Button` component and Lucide
    icons. Previously, reference-list arrays fell back to RJSF's default
    Bootstrap templates, so the add button and item toolboxes rendered with
    `btn btn-info`, `glyphicon`, and `col-xs-*` classes that do not exist in
    the Slate CSS, breaking the form visually. Each array item is now a
    card with the object fields on the left and move/copy/remove actions
    on the right; the add action is a full-width dashed button. These
    templates live under `apps/admin/src/forms/templates/` and are wired into the
    theme in `apps/admin/src/forms/theme.ts`.
  Tests: `apps/server/test/core/schema-refs.test.ts` gained three cases pinning
  array-of-refs validation, bundling (items `$ref` preserved + `$defs`
  populated), and the delete-conflict check. 157 tests pass across 17 files.

- **READMEs rewritten (2026-08-18):** `README.md` restructured along
  conventional open-source lines (why, quick start, concepts, configuration,
  CLI, HTTP API, auth/claims, portability, deployment, development, roadmap,
  contributing) and `ui/README.md` replaced (it was still the stock Vite
  template). Documentation only, no behavior change. Writing them against the
  code surfaced four drifted claims in the old README, now corrected: entry
  list responses are `{"data": ...}`, not `{"items": ...}` (collections,
  projects and envs *do* return `items`); key creation lives at
  `/servers/:serverId/settings/keys/new`, not `/s/:serverId/keys/new`; the
  "HTTP API stays flat, every request runs against a default scope" paragraph
  predated D19/D20; and `default_project`/`default_env`, `SILO_DEFAULT_*`,
  `serve --project/--env`, the `X-Api-Key` header, and the media endpoints were
  undocumented. Two facts are documented as they behave rather than as
  IMPLEMENTATION.md describes them: the admin UI is served from `./ui/dist`
  relative to the process working directory (no `go:embed` equivalent, so a
  compiled binary is not self-contained — no longer true as of the release
  work at the top of this file, where the binary gained the UI), and
  `EntryUtils.toApiResponse` omits
  `rev`, so the `If-Match`/`?rev=` requirement on entry `PUT`/`DELETE` is
  documented without claiming the API hands clients a revision to send.
  (That second one was a bug, not a documentation nuance — fixed 2026-08-20
  below, and the README now says the response carries `rev`.)
  Neither README links CONTEXT.md or IMPLEMENTATION.md any more: they are
  working docs for contributors, not part of the public front door, so the
  conventions and format-stability points the README needed are now stated
  inline. The roadmap section names MCP support, third-party storage/blob
  adapters against a published conformance suite, and richer backup options
  (scheduled and incremental exports, retention, remote targets), with the
  older designed-for work (sync, tombstones, key expiry, relations, search)
  kept as one closing line.
  The pitch was then reframed (2026-08-18, same day): the README used to lead
  with portability, which is a *consequence*, not the reason to pick silo. The
  opening and the "Why silo" section now lead with four pillars, simple,
  lightweight, standard, and customizable, each stated concretely (one process
  and no user accounts; six runtime deps and no sidecar services; JSON Schema,
  JSON, REST, ULID, RFC3339, tar, S3, TOML; ports plus per-key claims plus
  `x-silo-*` keywords plus a replaceable admin client), with portability
  presented as what those four add up to. The one-line pitch is "A small,
  standards-based headless CMS. Define collections in JSON Schema, get an admin
  UI with generated forms and a REST API, and swap out any part of it."
  `package.json`'s `description` and the CLI usage banner still carry the older
  "minimal portable headless CMS" framing and were left alone.

- **Project/env review fixes (2026-08-18):** review of the project/env work
  found the two adapters had drifted apart on the new port surface, and that
  scoping had opened holes the flat namespace never had. All fixed in this
  change set.
  - **A scope exists when it was created explicitly *or* still holds content**
    — both halves, both adapters, now stated on the `Storage` port and pinned
    by conformance. SQLite already answered this from its `projects`/
    `environments` rows; the fs adapter had only directories, which are
    ambiguous (nothing prunes the tree when a scope's last schema and entry
    go), so it answered "content only". Two bugs fell out of that single
    divergence, and neither was reachable by the test suite because the only
    coverage for the six new port methods lived in `projects-api.test.ts`,
    which runs on SQLite alone:
    - **Empty projects and envs were dropped from every fs export.**
      `Exporter` enumerates `listScopes()`; fs reported nothing for a
      registered-but-empty scope, so `silo export` on the fs driver silently
      lost it. The existing round-trip guard passed only because it ran on
      SQLite.
    - **Ghost projects on fs.** Deleting the last schema/entry of a scope that
      was never created explicitly left it listed by `listProjects()` and
      `listEnvironments()` forever, where SQLite dropped it.
    `FsStore` now writes a `.silo-project`/`.silo-env` marker on create — the
    directory equivalent of the row — and derives all three listings from
    "marker or content". The six methods are covered in
    `storage-conformance.ts`, so both drivers are held to one answer.
  - **`initDefaults` validates its ids** (`--project`/`--env`,
    `default_project`/`default_env`, `SILO_DEFAULT_*`). Unvalidated, a typo
    such as `SILO_DEFAULT_ENV=PROD` created a project that `GET /api/projects`
    listed, no scoped route could address (`Scope.of` rejects it at the
    boundary), and `deleteProject` refused to delete for the same reason —
    unreachable and unremovable. `serve` now fails at startup instead.
  - **`force` guards collections, not just entries.** `deleteProject`/
    `deleteEnvironment` counted rows only, so an un-forced delete destroyed
    every schema in a scope and reported `204` — the normal state of a project
    right after it is modelled. `deleteProject` also now inspects every env
    before erasing any of them, so a conflict in a later env can't leave
    earlier ones already emptied.
  - **Project enumeration is claim-scoped.** `GET /api/projects` treated any
    *fixed* claim as instance-wide visibility, so a key holding only
    `media:read` could list every tenant's project name. Visibility now comes
    from collection claims alone, matching what the env listing already did.
  - **`transfer:*` no longer escapes a key's scope (D21).** An archive spans
    every project and env, so `transfer:export` alone let a project-scoped key
    read every other project (and `transfer:import` overwrite them). Export
    now also requires `collections:*/*/*` `schema:read` + `entries:read`;
    import and copy require `collections:*/*/*` `create`/`schema:update`/
    `entries:create`/`entries:update`, plus `delete`/`entries:delete` in
    `replace` mode (the write list first shipped as the three `entries:*`
    permissions alone, which missed the schema writes the apply stage
    performs — corrected in the entry at the top of this file). Media stays
    instance-global and unscoped — a known deferral, now called out as one
    rather than implied.
  - **Anonymous project/env discovery is cached.** It has to know which scopes
    expose a public collection, which means reading every schema in the
    instance — an unauthenticated request walking every project × env × schema
    on every call. `Service.publicScopes()` derives it once and drops it
    alongside the compiled-validator cache.
  - **`ProjectRegistry` deleted.** D20's dedicated tables superseded D19's
    `_projects` collection; nothing had written it since, and the docs
    described it as live in four places while contradicting themselves in a
    fifth.
  - `Scope.validateProject`/`validateEnv` replace `Scope.of(project, "prod")`
    as the project-only validator, and the `/environments` + `/envs` route
    pair is registered from one handler so authorization can't drift between
    the two spellings.
  - 153 tests pass across 17 files.

- **General Settings Tab & Theme Customization (2026-08-18):**
  Added a **General** tab to the Settings view for personalized typography and accent color theming.
  - **Google Fonts Support:** Users can pick from curated Google Fonts (Hanken Grotesk, Inter, Outfit, Plus Jakarta Sans, Poppins, DM Sans, Space Grotesk, Montserrat, Playfair Display, JetBrains Mono, Syne, etc.) or type any Google Font name to dynamically inject and apply `--font-ui`.
  - **Accent Color Customizer:** Preset color swatches (Indigo, Violet, Sky, Cyan, Emerald, Teal, Amber, Coral, Rose, Magenta, Sunset, Lime) plus native color picker and HEX input updating `--accent`, `--accent-soft`, and `--accent-ink`.
  - **Persistence & ThemeManager:** `ThemeManager` (`apps/admin/src/utils/theme-manager.ts`) persists user preferences in `localStorage` (`silo_appearance_settings`) and initializes them on app bootstrap (`apps/admin/src/main.tsx`) with zero flash of unstyled content.
  - **Live Previews & Reset:** Real-time preview card for typography and UI elements, along with a "Reset to Defaults" action.

- **Decoupled Projects & Environments Architecture (2026-08-18):**
  Decoupled `Scope` into individual `Project` and `Environment` entities (D20 in IMPLEMENTATION.md).
  - **SQL Tables:** Dedicated `projects` (`id, created_at, updated_at`) and `environments` (`project, id, created_at, updated_at, PRIMARY KEY (project, id)`) tables.
  - **Server Defaults:** Defaults to `project: default, env: prod` on startup via `Service.initDefaults(...)`. Configurable via `--project` and `--env` CLI flags, TOML configuration, and environment variables `SILO_DEFAULT_PROJECT` and `SILO_DEFAULT_ENV`.
  - **Individual Storage & REST APIs:**
    - `createProject(project)`, `listProjects()`, `deleteProject(project, force)`
    - `createEnvironment(project, env)`, `listEnvironments(project)`, `deleteEnvironment(project, env, force)`
    - Endpoints: `GET /api/projects`, `POST /api/projects`, `DELETE /api/projects/:project`, `GET /api/projects/:project/environments`, `POST /api/projects/:project/environments`, `DELETE /api/projects/:project/environments/:env`.
  - **Key Scoping:** Keys can be scoped to an entire project (`project/*/*`), a specific environment (`project/env/*`), or specific collections.
  - **Multi-Pane UI:** The `/servers` UI has been expanded into a 3-pane macOS column / Ranger file manager browser (Pane 1: Server, Pane 2: Project, Pane 3: Environment) with inline creation and deletion.
  - **In-App Navigation & Deep URLs:** In-app scope switching was removed in favor of navigating back to the `/servers` multi-column browser. Application URLs are strictly scoped as `/servers/:serverId/projects/:project/environments/:env/...`.
      single mutex acquisition rather than through `deleteCollection`, since its
      per-collection entry and `$ref`-referrer checks are moot when every
      referrer in the scope is being deleted too.
  - **`Storage.listEntryCollections(scope)`** (new port method, both adapters +
    conformance) reports collections that hold entries but no schema. An import
    archive can carry `content/<collection>/` with nothing under `schemas/`;
    those entries are invisible to every schema-derived listing. Two separate
    bugs came from that blind spot, and both are fixed:
    - `DELETE /api/projects/...` returned `204` and changed nothing, leaving a
      scope that `listScopes()` kept reporting and no API call could remove.
      `CollectionEraser.erase` now treats a missing schema as success.
    - `Exporter.exportScope` enumerated content collections from `listSchemas()`
      alone, so those same entries were dropped from **every** archive. It now
      unions schema names with `listEntryCollections()`, which also removes the
      need to name the system collections explicitly — `skipCollection` still
      decides what is allowed out, so `_keys` stays behind `--with-keys`.
  - **`deleteProject` enumerates via `store.listSchemas()`, not
    `Service.listCollections()`.** That helper hides `_`-prefixed names, and
    `Storage.putSchema` has no name validation (only `Service.putSchema` applies
    `Claims.isCollectionName`), so an archive carrying
    `schemas/_secret.schema.json` plants a system-named schema in a *user*
    scope — the schema-side mirror of the entry-only hole above, with the same
    "204 that deletes nothing" outcome. A caller-supplied scope can never be
    `Scope.System` (its ids cannot start with `_`), so erasing `_`-prefixed
    collections found this way cannot reach `_keys`.
  - **Admin UI Multi-Pane Architecture:**
    - The `/servers` manager is now a 3-pane macOS column / Ranger file manager style browser:
      - Column 1: Servers list with add/remove server modals and connection state.
      - Column 2: Projects list within the selected server with inline project creation and deletion.
      - Column 3: Environments list within the selected project with inline environment creation and deletion.
    - Connecting opens the workspace at `/servers/:serverId/projects/:project/environments/:env/collections`.
    - In-app scope switching was removed in favor of navigating back to the `/servers` view.
    - Deep application URLs carry `:serverId`, `:project`, and `:env`.
    - Key management (`/keys/new`) allowed selecting Scope Level: Environment, Project, or All Projects. *Superseded 2026-08-20* by the explicit reach picker, which names the project and env segments separately and adds the fourth shape (one environment across every project).
    - `ApiClient` methods explicitly scope operations with `project` and `env`. Claim checks in the UI pass the active scope.
    `Claims.hasAnyCollectionPermission(claims, perm, project, env)` and
    four-argument `Claims.collection(project, env, name, perm)` — and `NewKey`
    mints collection claims targeting the active scope rather than `*/*/*`.
    `Claims.isScopeId` (shared) is what the UI validates typed ids against, so
    the grammar isn't restated a third time.
  - 129 tests pass across 17 files.

- **Projects & environments, storage-layer scoping (2026-08-18):** a
  collection is now identified by **(project id, env id, collection name)**,
  not name alone — D18 in IMPLEMENTATION.md, superseding D15's revert.
  Projects and envs are plain string-pair containers with no metadata and no
  registry: `Scope` (`apps/server/src/core/domain/scope.ts`) validates ids against the
  same grammar as collection names (`^[a-z][a-z0-9_-]{0,63}$`, defined once,
  not shared with `@silo/shared/claims`), exposes `Scope.System`
  (`_system`/`_system`) and `Scope.Default` (`default`/`default`), and a scope
  "exists" only because it has content — `Storage.listScopes()` derives the
  list from what's actually on disk/in the table, sorted, excluding
  `Scope.System`. There is no `_projects` registry collection.
  - **This phase is storage/domain only.** The HTTP API stays flat: every
    route in `collections-routes.ts`/`entries-routes.ts` passes `Scope.Default`
    explicitly (no default parameter on `Service` methods — the constant is
    the grep target for the API phase that scopes routes from the URL path).
    `@silo/shared/claims` is untouched — the claim grammar does not yet
    encode scope. Media storage stays instance-global. Export/import stay
    instance-wide (no `--project`/`--env` flags yet). All of these are
    explicit deferrals to later phases, not oversights.
  - `Entry` gained `project`/`env` fields alongside `collection`; `Storage`,
    `Service`, `SchemaValidator`/`SchemaBundler`, and the export/import engine
    all take an explicit `Scope` (except key/media/export-import methods,
    which use `Scope.System` internally or stay unscoped). `CollectionEraser`
    and `Service.findSchemaReferrers` are scope-aware, so a `$ref` referrer
    check or a collection delete only ever considers the same scope.
  - **On-disk/export format is now `format_version` `"2"`** (breaking,
    pre-1.0, no migration): the fs layout and export tree moved from flat
    `schemas/`+`content/` to `projects/<project>/<env>/{schemas,content}/...`,
    with `_keys` living at the reserved `projects/_system/_system/...` pair —
    no branch in the adapter, it's stored exactly like any other scope. The
    SQLite `schemas`/`entries` tables gained `project`/`env` columns in their
    primary keys. Both adapters guard against opening a data dir stamped with
    a different `format_version`: `SqliteStore.open` checks `meta.format_version`
    before running DDL and, since that row alone can't rule out a pre-D18 db
    with old-shaped tables and no such row, also inspects `schemas`/`entries`
    directly via `PRAGMA table_info` for a missing `project` column;
    `FsStore.open` checks `manifest.json` before creating anything (a
    refused dir gets no stray `projects/` directory). Both throw an
    actionable message rather than crashing on a missing column or silently
    reading nothing. `seq` stays instance-global and monotonic across every
    scope. `Storage.put`/`get`/`delete`/`list` validate `collection`/`id`
    (and, on `put`, `project`/`env` read off the entry) as safe path segments
    via `EntryUtils.assertSafeSegment` — a port contract both adapters
    enforce identically, not an fs-only concern, because `ImportWalker`
    builds an entry's `id` from archive file *contents*, not the trusted
    archive path. The length cap is **255 bytes** (`Buffer.byteLength`, not
    `.length`): the fs adapter turns these values into filenames, so a looser
    or character-counted cap would let SQLite accept a value that fs rejects
    mid-write with a raw `ENAMETOOLONG` — a divergence the whole point of the
    contract is to prevent, and one a multi-byte unicode id would slip
    through. `listScopes()` on both adapters only reports a scope that
    still holds a schema or an entry (fs actively checks directory contents
    rather than trusting that a directory pair exists) and both skip any
    `_`-prefixed project/env and any row/directory pair that fails `Scope.of`
    instead of throwing and taking the caller down with them.
    `ExportManifest.collections` is now keyed by
    `"<project>/<env>/<collection>"`. `ImportWalker` walks the scoped tree
    only (the flat walkers are gone, not kept alongside); scope and collection
    name come from the archive path, which wins over whatever an entry file's
    own `project`/`env` fields say. Replace-mode import deletes archive
    collections within their own scope only. The fs adapter applies the same
    rule to its own reads: `FsStore.parsedToEntry` takes `project`/`env`/
    `collection`/`id` from the path that located the file and never from the
    envelope inside it. A forged `id` there is not cosmetic — it produced an
    entry `list` returned but `get`/`delete` could not find, which left the
    collection permanently undeletable, since `CollectionEraser` lists and
    then deletes each id it was handed.
  - **Imports are not atomic** (documented in IMPLEMENTATION.md §7.2): a
    rejected segment or a disk error mid-walk leaves prior writes in place
    and returns the error instead of an `ImportResult`. A failed import means
    "unknown state", not "no-op"; `--dry-run` is the way to vet an untrusted
    archive first.
  - Tests: `apps/server/test/core/scope.test.ts` (new) covers id validation,
    `key()`, `equals()`, and `System`/`Default` identity. The storage
    conformance suite (`apps/server/test/conformance/`, run
    against both adapters) gained scope-isolation, cross-scope `seq`
    monotonicity, `listSchemas`/`listScopes` scoping (including pruning a
    scope once its last schema/entry is deleted), the same entry id staying
    distinct across two scopes, system-scope visibility cases, and a
    port-contract case asserting both adapters reject the same malformed
    `collection`/`id`/`project`/`env` values identically.
    `apps/server/test/adapters/fs.test.ts` and `sqlite.test.ts` each gained a
    `describe` block exercising that adapter's data-dir format-version guard
    directly (including, for SQLite, old-shaped tables with no
    `format_version` row at all). `apps/server/test/http/export.test.ts` covers
    an export/import round trip that keeps two scopes' same-named
    collections distinct on both adapters (not SQLite-only), plus rejecting
    a hand-crafted archive whose entry `id` is a path-traversal string and
    confirming nothing is written outside the destination data dir. 113
    tests pass (up from a pre-scoping baseline of 83).
- **Shared claims package (2026-08-17):** claim names, collection permissions,
  validation/normalization, wildcard matching, delegation, presets, and UI
  capability discovery now have one runtime-neutral implementation in the
  local `@silo/shared` package under `shared/`. Both the Bun server and React UI
  depend on that package. The former `apps/server/src/core/keys/ClaimUtils` and
  `apps/admin/src/auth/Claims` implementations were removed, and shared behavior is
  tested under `shared/test/`. Docker copies the local package into both build
  stages before their frozen installs.
  - The root `package.json` declares `"workspaces": ["shared", "ui"]` and every
    consumer depends on `@silo/shared` via `workspace:*`. This matters: with the
    `file:` protocol Bun does not symlink the package directory. At the root it
    **copied**, so the server kept running a stale snapshot after every edit to
    `shared/` while `shared/test/` (which imports by relative path) tested the
    new code — one `bun test` run could report green on two different versions.
    From `ui/` it mirrored the package as **per-file** symlinks, an install-time
    snapshot: edits to an existing shared file propagated, but a newly added one
    stayed invisible until a reinstall. Workspaces symlink the directory itself,
    so every member always sees the same source, new files included.
  - Errors that cross this boundary are identified by **brand, not
    `instanceof`**. `ValidationError` carries a `brand` field and a static
    `ValidationError.is()` guard, and every catch site uses it. `instanceof`
    would compare prototype identity, which holds only while exactly one copy of
    the module is loaded — the same install-layout assumption the two bullets
    below describe. A guard test asserts `@silo/shared` resolves to one on-disk
    copy from every install root, so a regression fails loudly instead of
    silently turning 400s into 500s.
  - Whole claims are typed. `Claim` (`packages/shared/src/claims/claim.ts`) is the union of
    root, `FixedClaim`, and `CollectionClaim`, and it is what `Claims.has`/`any`/
    `canDelegate` and `RouteAuth.requireClaim` accept. The `Claims.Collection*`
    constants are bare `CollectionPermission` fragments (`"entries:read"`), not
    claims; before this typing they satisfied a `string` parameter and turned
    into a silent permanent deny. Scope them with `Claims.collection(name, perm)`.

- **Production container refreshed (2026-08-14):** the Docker build pins its
  Bun version alongside the release workflow's (one number, two files, and a
  comment in each saying so), installs from the committed root `bun.lock` with
  `--frozen-lockfile`, and runs as the unprivileged `bun` user. The
  default filesystem blob path is `/data/media`, so an explicit runtime mount
  at `/data` persists both SQLite data and media (including Railway Volumes;
  the Dockerfile intentionally has no `VOLUME` instruction because Railway
  rejects it). The runtime image also exposes a Docker health check backed by
  `GET /api/health`; the build context excludes root dependencies and server
  tests.
- **Repo restructure (2026-08-13):** `src/` and `test/` are gone. Server code
  now lives under `server/` (sibling to `ui/`), tests under `apps/server/test/`.
  The move was purely mechanical — one exported artifact (class, interface,
  standalone function, React component) per file, grouped into feature
  directories (`packages/shared/src/claims/`, `apps/server/src/core/{domain,ports,query,errors,schema,keys,media,transfer,service}/`,
  `apps/server/src/adapters/{storage/sqlite,storage/fs,blob,http}/`, `apps/server/src/http/{routes,auth,middleware}/`,
  `apps/server/src/cli/{,commands}/`, `apps/server/src/config/`; `apps/admin/src/{api,api/types,schema,components,forms,router,styles,utils,views/*}/`).
  No behavior changed. See the Repo map and Code Design Rules sections below
  for the new layout.
- **UI styling is owner-scoped (2026-08-13):** the former 2,859-line
  `apps/admin/src/styles.css` monolith is deleted. React components, RJSF artifacts,
  and feature views now own colocated `*.module.css` files; shared visual
  primitives such as buttons, segmented controls, modals, and data tables live
  under `apps/admin/src/components/`. Only tokens, the document reset, cross-screen
  page/form primitives, feedback, and a short utility list remain global under
  `apps/admin/src/styles/`. Stylelint runs as part of `bun run lint` and catches invalid
  CSS, duplicate declarations, selectors, and keyframes.
- **Dead code removed (2026-08-13):** `apps/admin/src/views/keys/KeyGate.tsx`, the old
  single-key login gate, is deleted — nothing imported it since multi-server
  support replaced it with `ServerManager` (`apps/admin/src/views/servers/ServerManager.tsx`),
  which is the welcome screen shown on first visit and after any `401`.
  IMPLEMENTATION.md's key-gate mentions (§8 auth, §9 layout/view 1, M3) now
  describe the server manager. KeyGate's orphaned styling was removed; the
  welcome screen is fully owned by `ServerManager.module.css`.
- **Phase: Pluggable Blob Adapter Pattern & S3 Support Complete.**
  - Media/file storage is fully abstracted behind a pluggable `BlobStorage` interface (`apps/server/src/core/ports/blob-storage.ts`).
  - **Blob Storage Adapters:**
    - **Filesystem Adapter (`FsBlobStorage`):** Stores media files locally in a directory that follows the data dir (`<data>/media`) unless one is named explicitly. Default behavior.
    - **S3 Adapter (`S3BlobStorage`):** Uses Bun's built-in `S3Client` to support AWS S3 and S3-compatible providers (MinIO, Cloudflare R2, DigitalOcean Spaces, etc.). Path-style addressing is opt-in via `force_path_style`; `list()` follows continuation tokens.
    - **Driver selection (`ProviderRegistry`, D31):** Configured via `[blob_storage]` in `silo.toml` or `SILO_BLOB_*` environment variables.
  - **Export/Import Media Portability:** `Exporter` and `Importer` use `BlobStorage` to seamlessly export and import media files across any backend.
- **Direct server copy is available:**
  - A key with `transfer:copy` can pull a complete export from another running silo through `POST /api/copy` or the admin UI's **Data transfer** view.
  - The source URL and a source key with `transfer:export` are required. Copy composes the existing export/import engines, supports merge or replace with a dry-run preview, and includes schemas, entries, and media.
  - **Data only** preserves destination API keys. **Data + API keys** exports the source `_keys` hashes; replace mode replaces destination keys and the UI switches its saved destination credential to the supplied source key after success.
  - Data-plus-keys additionally requires `keys:export` on the source and `keys:import` on the destination.
  - `apps/server/src/adapters/http/http-silo-client.ts` owns source HTTP access. Source credentials are held only for the request and are never persisted by the destination server.
- **Phase: TypeScript/Bun/Hono migration complete, plus multi-server support.**
  - The Go backend has been fully migrated to TypeScript, running natively on **Bun** and using the **Hono** web framework.
  - Storage is pluggable via a common `Storage` interface in TypeScript:
    - **SQLite adapter** uses `bun:sqlite`.
    - **Filesystem adapter** stores collections and schemas in a flat layout on disk.
  - **Multi-Server Support:** The backend projects nesting has been reverted in favor of flat collections namespaces (API endpoints `/api/collections...` without route prefixes). The frontend UI dynamically manages a list of active servers in the browser's `localStorage` and lets users switch between them.
  - API keys carry explicit capability claims; the old role/collection-allowlist key format is intentionally unsupported.
  - Export `format_version` is `"1"` (flat on-disk layout: `schemas/...`, `content/...`).
  - The Admin UI has a clean welcome screen with server configuration forms, letting users manage, delete, and connect to multiple silo instances.
  - A comprehensive conformance test suite translated to `bun test` ensures matching behavior across storage backends, blob adapters, and export/import round-trips.

- **Schema references (`$ref`) are supported end to end:**
  - Schemas can reference other collections via `silo://collections/<name>` (every collection schema is registered in Ajv, so refs — including recursive ones — resolve locally) or remote `http(s)` URLs.
  - **Schema Bundling (`SchemaBundler`):** Upon saving or updating schemas, `Service.putSchema` automatically fetches referenced local and remote schemas and embeds them into `$defs`. The property's original reference URL (`silo://collections/<name>` or remote URL) is preserved, making the schema document self-contained.
  - Remote refs are **rejected by default** with an actionable error naming the fix; the `[schema] allow_remote_refs` config key (env `SILO_SCHEMA_ALLOW_REMOTE_REFS`) opts in. When enabled, `SchemaValidator` compiles with `ajv.compileAsync` and `RemoteSchemaLoader` fetches missing refs (http/https only, 10s timeout, in-memory cache cleared on schema change).
  - Deleting a collection that another schema `$ref`s fails with `409` unless forced (`Service.findSchemaReferrers`).
  - The visual schema builder offers a **Reference** field type: a local-collection dropdown or a remote-URL input. For entry forms, `SiloRefs.resolveForForm` (`apps/admin/src/schema/silo-refs.ts`) inlines referenced collection schemas under `$defs` keyed by their silo URL and rewrites refs to internal `#/$defs/...` pointers, because RJSF's renderer and ajv8 validator only follow internal pointers. Remote, unknown-collection, and cycle-closing refs become permissive marker nodes (`x-silo-unresolved-ref`) rendered as the raw-JSON fallback field — the server stays authoritative for those.
