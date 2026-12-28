# silo — Living Context

> The entry point for anyone, human or AI, working in this repo. It says what
> exists **now**, in short. Keep it short: the detail belongs in the files it
> links to, and the history belongs in
> [resources/context/changelog.md](resources/context/changelog.md). Update it
> in the same change set as any change to behaviour, architecture or layout.

## What is silo

A minimal, self-hostable headless CMS. You define collections with JSON Schema
and get generated admin forms and a CRUD API. You can move all the data
anywhere with export/import. What sets it apart is **portability**: standard
schemas, pluggable storage, and one command to clone an instance. The vision
and every decision (D1–D121) are indexed in [IMPLEMENTATION.md](IMPLEMENTATION.md).

## Where things stand

*Last updated: 2026-12-15. Version 1.9.0 (root `package.json`, D28).*

**Stack.** Bun + TypeScript in one workspace: `apps/server` (CLI, Hono HTTP
API, core, adapters), `apps/admin` (React, embedded in the executable),
`packages/shared`, three published clients, first-party plugins in
`plugins/silo/`, and the Framer plugin in `plugins/framer/silo/` (npm,
outside the workspace). The internal docs are in `resources/` (`context/`,
`design/`, `guide/`, `openapi.json`, and `release-notes/` for a release that
needs one); `docs/` is the public Mintlify site.
[repo-map.md](resources/context/repo-map.md) says where everything lives.
[architecture.md](resources/context/architecture.md) says how it fits together.

**What is built:**

- **Core.** Entries are JSON documents in an envelope (ULID `id`, `rev`, `seq`),
  addressed by project / environment / collection. Projects, environments and
  collections are ULID-keyed records that can be renamed (D51); a collection
  name may have 128 characters, a project or environment 64 (D104). The schema is
  enforced on every write path, and a populated collection's schema can
  change only to one every entry satisfies (D70); imports and transfers in
  merge mode still refuse any change of shape over entries. Filters use a JSONPath subset (D29). Environment
  variables are substituted as `{{NAME}}` on read (D57). Entries also support
  revision-checked partial updates (`PATCH`) via RFC 7396 `MergePatch` over
  stored raw data, preserving untouched `{{NAME}}` templates and valid media
  references while requiring both `entries:read` and `entries:update` (D115).
- **Storage.** SQLite (default; scans run on a read worker, D81), plain files
  (whose layout *is* the export format, D5) and Postgres (D93–D96: pool,
  retries, owner lock, TLS, native search; hardened by a stress review in
  D102–D103: a pool Bun broke is replaced, only the owner shapes the index).
  All three pass one conformance suite with a strict query contract (D92).
  Search is FTS5, `PgSearcher`, or `ScanSearcher` for any other store.
  SQLite and Postgres can also commit many writes as one, behind
  preconditions (`AtomicStorage`, D107); the fs adapter cannot.
- **Auth.** API keys with claims (`collections:<p>/<e>/<name>:<perm>`, prefix
  segments like `acme-*`, D64; media writes per folder,
  `media:<folder>:<perm>`, D117). Reading the server log needs `logs:read`,
  which no preset but root carries (D118). A root key is printed at first boot. Keys are
  editable (D63). [resources/guide/claims.md](resources/guide/claims.md) has
  the grammar.
- **Media.** A catalog (`_media`) over fs or S3 blob storage (D23, D45).
  References are `silo://media/<id>`. Blob keys are `media/<id>` (D88). Media
  is streamed with `Range` support (D80) and sandboxed on serve (D83).
  `?download=true` sends any type as an attachment (D100). `/media/*` allows
  any origin to read (D101). Force delete, purge and in-place replace exist,
  each behind its own claim. Upload, delete and replace can be confined to a
  folder and its subfolders (`media:/a:create`, D117); the plain `media:*`
  claims still mean the whole library, and a folder rename audits the folder
  claims it moved rather than rewriting them. The admin uploads a whole folder, from a picker
  or a drop, and recreates its subfolders (D105). A selection downloads as
  itself (one file) or as streamed ZIP parts of up to 2 GiB behind a ticket,
  at most 5000 files and 5 GB, three parts at once, all three settable in
  `[media]`; `GET /api/media/stats` totals the library for the admin's
  stats modal (D106). A JPEG, PNG, WebP or AVIF record carries its upright `width`
  and `height`, measured on upload and replace; `silo media measure` fills
  in older ones. `?w=512|1024|2048|4096` answers a WebP copy that wide (or
  `lossless=true`), made with sharp, or `Bun.Image` where sharp is not installed
  (the binaries, which serve AVIF as uploaded, D121), on first request and kept in
  `<data>/cache/images/`, outside the blob store and held under 1 GiB on
  every write; at most 2 resizes run at once. Each record carries a
  ready-made `srcset` on silo's own route, every URL versioned `&v=<hash8>`
  (D120).
- **Trash.** Deleting a project, environment, collection, entry, media asset
  or folder moves it to the trash instead of destroying it (D113). `_trash`
  holds one receipt per thing deleted on purpose and `_trash_items` the
  records, so no DDL changed; a media folder is one receipt with its folder
  records and files. A restore puts content back by id and refuses a
  missing container or a taken name; receipts expire after
  `[trash] retention_days` (30). Reading the trash follows the origin's read
  claim, restoring needs write claims at the destination, both at the names
  the origin has today and for every container a `chain` restore brings back,
  and only purging has a claim of its own
  (`trash:purge`, root only). `DELETE` on an entry, an asset or a media folder
  answers `X-Silo-Trash-Id`; the admin's undo toast uses it after an entry
  delete. Imports, transfer applies and a whole-instance move do not touch the
  trash.
- **Webhooks (D116).** Durable outbound webhooks stored in `_webhooks`,
  `_webhook_outbox`, `_webhook_buffers`, and `_webhook_deliveries` in
  `Scope.System`, supporting immediate action triggers (`entry`, `collection`,
  `project`, `environment`, `variable`, `media`, `settings`, `trash`, `transfer`),
  debounced digests, and cron-scheduled digests (`CronExpression` 5-field POSIX + IANA timezone).
  Transactions commit outbox rows atomically with entry/transfer writes on
  `AtomicStorage`; `WebhookHttpTransport` prevents DNS-rebinding SSRF and
  refuses redirects; `WebhookSigner` signs payloads with `Silo-Webhook-Signature`.
  Managed via 14 `/api/webhooks/*` routes behind `webhooks:read` / `webhooks:manage`
  plus D37/D22 reach enforcement, `[webhooks]` config (`SILO_WEBHOOKS_*`), and
  Admin Server Settings -> Webhooks UI.
- **Transfer.** Export, import, server-to-server copy and scope copy, with
  `include` selections and media modes (D74). They are streaming and
  memory-flat (D73, D76–D78), size-bounded (D85), and gated per system
  collection (D84). NDJSON progress is opt-in (D75). `silo export --instance`
  moves a whole instance across storage drivers (D97). A transfer package
  (`POST …/envs/{env}/package`, D108) carries exactly the picked entries and
  the media they use, for a transfer into another instance; ordinary imports
  refuse it. The destination prepares a transfer (`POST …/envs/{env}/transfers`,
  D109): it pulls the package once, verifies it exactly, plans it against the
  destination by the importer's own rules (D110), and keeps both for review for
  60 minutes, bound to the key that prepared it. Apply writes the plan as one
  commit with a `_transfers` ledger row, or nothing; new media files go first
  and are taken back if the commit does not land, and an existing asset is
  never changed (D111). The env Data Transfer page can take another saved
  server as its source, with a key pasted for that copy (D112). The user
  guide and the public transfer page describe it.
- **Plugins.** A plugin is a granted principal whose `ctx.fetch` goes through
  the real API (D34–D39). Plugins install and uninstall from the API or with
  `silo add` (D32, D42, D43), expose routes under `/api/ext/{name}/*`, and can
  add a sandboxed admin panel (D41). First-party plugins: the Strapi importer
  and observability (D52, D98, D99).
- **Configuration.** `silo.toml`, `SILO_*` variables and flags. Most tables are
  editable from the admin, which says when a restart is owed (D45–D47, D50).
  [resources/guide/configuration.md](resources/guide/configuration.md) lists
  every setting.
- **Logs (D118).** The last 2000 lines the server logged stay in memory
  (`LogBuffer`, never the bootstrap banner) and `GET /api/logs` serves them as
  a page or a live NDJSON follow: pull-based, eight followers at most, each
  lifting the listener's idle timeout for itself. Settings → Logs follows it
  with `fetch`, one render per frame, only the rows in view. The console or
  `[log] file` stays the record.
- **API surface.** REST under `/api`
  ([resources/openapi.json](resources/openapi.json) is hand-written, kept in
  step by hand, and served openly at `GET /openapi.json`), MCP at
  `POST /api/mcp` plus the `silo mcp` stdio bridge (D86), with
  `upload_media` sending a file as base64 or text through `POST /api/media`
  (D119), open MCP tool
  listing at `GET /mcp`, `GET /llms.txt` for agent discovery (D114),
  and clients for TypeScript (D61, D71), Java (D69, D87) and Dart (D91) —
  including `PATCH` (`patch()`) on collections across all three clients (D115).
- **Admin UI.** A server manager, then collections, entries, media, trash,
  transfer and settings. Mobile browsers and windows under 960 CSS pixels
  use the touch layout in the same SPA. The server picker steps through
  scopes, navigation opens in a drawer, entry lists expand on demand, and
  save stays visible. Keys, webhooks, trash and log inspection adapt too.
  Server state lives in one stale-while-revalidate
  store (D53). A saved server whose key is refused opens prefilled in the
  server dialog, so the key is replaced there. A source key pasted for a copy
  is checked against the source's `/api/session` before any read, so a refused
  one is a message under the field, not a logout. Entry and schema editors guard
  unsaved edits across navigation, browser back, unload, Discard and `Esc`
  (`DiscardChangesModal`), bind `⌘S`/`Ctrl+S` to save, and lock an entry's
  `(data, rev)` baseline once dirty while flagging newer server revisions
  (`ReloadRevisionModal`). The entries list provides debounced inline search
  (`?q=`), persists columns and page size per collection in `localStorage`
  (with URL `?cols=` precedence), clamps stale trailing pages after deletes,
  and restores the exact originating list URL on return from an entry.
  `EntryMapper` decodes flat wire entries losslessly (preserving user `data`
  fields), `JsonField` provides a dual-mode Visual Tree (`JsonVisualEditor`) +
  CodeMirror IDE (`JsonCodeEditor`) for `any` and fallback fields, and
  `EntryForm` offers a `Form | JSON` toggle (`EntryJsonEditor`) with strict
  client-side JSON Schema validation (`EntryJsonSchema`, `EntryJsonValidator`,
  `FormCompatibility`) that blocks undeclared keys and schema violations while
  keeping `any`/`{ type: "object" }` fields open, sharing `components/json/`
  diagnostics (`JsonLocation`), formatting/compact/sort-key/wrap/copy tools,
  and `xl` expand modals with `SchemaEditor`'s Code tab (`SchemaCodePane`). `MediaPickerDialog` paginates and filters the
  full library by folder and MIME prefix with stale-response protection and
  folder-targeted upload, while `MediaWidget` supports `media:create`-gated
  single-file drag-and-drop and clipboard paste. Deployed on its own to
  Vercel, `apps/admin/public/vercel.json` (copied into `dist/` by the build)
  gives it the fallback to `index.html` that silo's server has, so a deep link
  loads. The logo is `SiloMark` in the app and `public/favicon.*` in the tab
  ([repo-map.md](resources/context/repo-map.md) says how they relate).
- **Distribution.** Compiled executables, signed checksums, a Homebrew tap, a
  dnf repository, and a multi-arch image on Docker Hub and GHCR (D26–D28, D90).
  Only `vX.Y.Z` tags release. `packaging/compose/` runs silo beside Postgres.

**Open work:**

- Security audit of 2026-09-18: C1–C5 and H1–H6 are fixed (D79–D85). H7–H15
  and the medium findings are still open. The report is not in the repo.
- A schema change that existing entries do not fit has no in-place path, and
  imports and transfers in merge mode still refuse any change of shape over
  entries (D70).
- Roadmap items (sync, drafts/publish, durable webhooks, enforced relations)
  are in [milestones.md](resources/design/milestones.md) §12.
  [IDEAS.md](IDEAS.md) holds loose ideas.

**Most recent changes:** AVIF uploads are measured, get a `srcset` and are
resized, with sharp, in the Docker image (D121). Before that, the 1.9.1 release note is
[resources/release-notes/1.9.1.md](resources/release-notes/1.9.1.md), for the
admin's touch layout on phones and narrow windows and two admin fixes. Before
that, the 1.9.0 release note is
[resources/release-notes/1.9.0.md](resources/release-notes/1.9.0.md), for
resized images on `/media/{id}?w=`, the media API's `srcset` and
`silo media measure` (D120). Before that, the 1.8.0 release note is
[resources/release-notes/1.8.0.md](resources/release-notes/1.8.0.md), and
the configuration guide's `[webhooks]` block now shows the defaults the
server applies. Before that, an MCP client can upload media (D119):
`upload_media` takes a `filename`, an optional `folder` and exactly one of
`content_base64` or `text`, and goes to `POST /api/media` as multipart with
the caller's key, so media claims and allowed extensions decide; the MCP
message's JSON ceiling caps the file at about 3 MB by default. Before that,
the server log can be read in the admin (D118):
`LogBuffer` keeps the last 2000 lines, `GET /api/logs` serves them as a page
or a live NDJSON follow behind a new root-only `logs:read`, and Settings →
Logs follows it without choking on a busy log. Before that, media write claims
can be confined to a folder (D117): `media:<folder>:<create|delete|replace>` in the shared claim grammar
(`ParsedClaim` kind `media`, `MediaFolderPath`, `MediaFolderClaimReach`), every
media write route checking where it lands (`MediaAuthority`), a
`media.folder.rename` audit event (`MediaFolderGrantAudit`), folder-aware
controls in the media library (`MediaAccess`) and a Media folders block in the
key form's Advanced tab. Before that, CI, the release executables and the Docker image run Bun 1.4.5. Before that, `EntryJsonEditor` in `apps/admin` now enforces strict
client-side JSON Schema validation via `EntryJsonSchema` (`unevaluatedProperties: false`
at structured 2020-12 use-sites, `additionalProperties: false` on Draft-07 objects,
keeping `any` / `{ type: "object" }` open), `EntryJsonValidator` (Ajv 2020-12 &
Draft-07 with `ownProperties: true` and exact `JsonLocation` pointer spans),
`FormCompatibility` mode-switch checks, and multi-diagnostic CodeMirror highlights
with clickable error jumping. Before that, `JsonField` in `apps/admin` gained a dual-mode
Visual Tree (`JsonVisualEditor`, `JsonTreeNode`, `JsonPrimitiveInput`,
`JsonTypeBadge`) + rich CodeMirror editor (`JsonCodeEditor`,
`JsonDiagnosticsExtension`, `JsonToolbar`, `JsonExpandModal` over `Modal`
`size="xl"`), backed by `JsonSyntax` and `JsonValue`, and shares the upgraded
CodeMirror diagnostics, formatting/compact/sort-key/wrap/copy toolbar, and
expand modal with `EntryJsonEditor` and `SchemaCodePane`. Before that, entries now support revision-checked `PATCH` via RFC 7396
`MergePatch` across server core (`EntryService.patch`), `EntriesRoutes`
(`entries:read` + `entries:update`, `If-Match`/`?rev=`, `?variables=raw`),
OpenAPI/`llms.txt`, and `CollectionHandle.patch` in the TypeScript (`EntryPatch`),
Dart and Java clients (D115). In the admin UI, entry and schema editors guard
unsaved edits (`useDirtyGuard`, `BrowserRouter.block`, `DiscardChangesModal`),
add `⌘S`/`Ctrl+S` save, and lock an entry's `(data, rev)` baseline with stale
revision warnings and conflict preservation (`EntryBaseline`, `ReloadRevisionModal`);
the entries list gains inline debounced `?q=` search, persisted column/page-size
preferences (`EntriesPreferences`), page clamping, and exact return URL memory
(`ListReturnMemory`); `EntryMapper.fromApiEntry` is strictly flat (preserving
sibling `data` fields), `JsonField` upgrades to CodeMirror, and `EntryForm`
adds a `Form | JSON` mode (`EntryJsonEditor`/`EntryJsonDocument`); and the
media field adds paginated/folder/MIME-filtered `MediaPickerDialog` browsing
plus `media:create`-gated drop and paste upload in `MediaWidget`. Before that, silo now serves open discovery endpoints at the root
without authentication (D114): `GET /openapi.json` serves the checked-in
OpenAPI 3.1 document, `GET /mcp` lists the MCP tool catalog and transport
metadata, and `GET /llms.txt` explains how to use both alongside the REST API,
while `POST /api/mcp` remains key-gated. Before that, silo gained its logo,
drawn from the designer's SVG:
`SiloMark` in the admin, `favicon.svg`, `favicon.ico` and
`apple-touch-icon.png` in `apps/admin/public/`, and the docs site's logo and
favicon. CI, the release executables and the Docker image run Bun 1.4.4, and
`PgErrorMap` reads Bun 1.4.4's code for a certificate that does not name the
host. Version numbers: silo's five manifests and `openapi.json`'s `info.version`
through `set-version`, and by hand the three clients (from TypeScript 1.1.2,
Java 1.1.0 and Dart 1.0.0), both first-party plugins (from 1.0.0), `bun.lock`
and the client install snippets. 1.6.0's one breaking change was the Java
client's binary break; what the trash changes for operators (public bucket
links, read keys, turning it off, the Strapi plugin) is on the public trash
page. Before that, four trash fixes from the
same check: `SILO_TRASH_ENABLED` takes only `true` or `false` and
refuses to start on anything else, while an upgraded instance keeps the trash
on; the hourly sweep logs a receipt it could not purge; `silo media reconcile`
leaves trashed assets' bytes alone; and a delete interrupted before its
capture committed is rolled back at the next start, not left as a receipt.
A trash restore test that failed about two runs in three now reads back the
entry it edits instead of assuming id order. Before them, the pre-PR review's P2 issues are fixed: a restore
is held to the collection's current schema, Apply refuses a destination
environment deleted or recreated since its plan, the trash lists, sweeps and
pages past a thousand receipts with visibility applied before the page is cut,
the admin Trash page pages, the three clients evict cached entry reads after a
restore, and a staged package's rename retries briefly on Windows. The P1
issues before them are fixed too:
container contents require entry-read authority, purging preserves files still
owned by the live media catalog, restore journals survive an interruption and
retain their chosen destination, and Empty trash explicitly includes filtered
items. Filesystem media usage ignores parked trash records.
Two CodeQL findings are fixed: the Strapi import
panel now escapes the names it renders from an uploaded database, and the
admin encodes a typed font name in the Google Fonts URL (the other four open
alerts are false positives, with the reasons in the changelog);
`feature/trash` is merged in: deletes go to the
trash, with `/api/trash`, a Trash page and undo toast in the admin, and
`silo.trash` on the TypeScript, Dart and Java clients (D113; built on 1.4.0
as D91 and renumbered here, since D91 is the Dart client), and since then a
media folder delete is one trash receipt, the trash checks claims at
today's names, not the ones saved at delete time, a `chain` restore checks
every container it brings back, and the Trash page uses the
admin's own page frame, Type chip and search box, with a row menu that is no
longer cut off on the last row and a confirm before a permanent delete; the server-wide *Copy from silo* tab checks its
pasted source key before it reads the source tree, so a wrong key no longer
logs the admin out, an edited key is checked again on both copy pages, and a
narrowed copy waits for its tree instead of going out as the whole source; the
first six steps of moving selected content
between instances: an optional atomic commit on the storage port (D107), a
transfer package route that sends only what was picked (D108), prepared
transfers on the destination that pull, verify and hold a package for review
(D109), a plan of each one, made by the importer's own rules and checked
against the schemas it leaves in place (D110), and Apply, which writes that
plan as one commit or nothing, with media rules and crash recovery (D111), and
the env Data Transfer page's other-server source that drives all of it (D112); a server
whose saved key is refused opens in an edit dialog from the server picker,
instead of a banner that needed `localStorage` cleared, and that dialog can
also forget the server without fixing it; the internal docs moved
from `docs/` to `resources/`, and every link to them now points there. Read the
top of the [changelog](resources/context/changelog.md) for more.

## Reading order

| Document | What it answers |
|----------|-----------------|
| [resources/context/architecture.md](resources/context/architecture.md) | How the pieces fit together |
| [resources/context/repo-map.md](resources/context/repo-map.md) | Where everything lives |
| [resources/context/code-design.md](resources/context/code-design.md) | How code here is shaped, and test-suite pitfalls |
| [resources/context/changelog.md](resources/context/changelog.md) | Every notable change, newest first |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Vision, the decision index, and the index into `resources/design/` |
| [resources/design/decisions.md](resources/design/decisions.md) | Each decision in full: choice and rationale |
| [resources/guide/](resources/guide/README.md) | How to run, configure and extend silo |

## Working in this repo

```bash
bun install
bun run --cwd packages/silo-client build   # the admin resolves the client's dist/
bun test                                   # from the repo root
bun run typecheck
bun run start                              # the server, from source
bun run --cwd apps/admin dev               # the admin UI against a running server
bun run build                              # the single-file executable
```

- Postgres tests run only when `SILO_TEST_PG_URL` is set. See
  [code-design.md](resources/context/code-design.md) (Tests).
- A change to a route, parameter, body, response or claim updates
  `resources/openapi.json`, `resources/guide/http-api.md` and
  `resources/design/http-api.md` together.
- Never `git add`, `git commit` or `git push` here. The author stages and
  commits. Leave the working tree dirty.
