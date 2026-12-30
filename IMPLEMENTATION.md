# silo — Implementation Document

**One-liner:** a minimal, self-hostable headless CMS in one Bun executable.
Define collections with JSON Schema, get generated forms and a CRUD API, and
move all the data anywhere with export/import.

## 1. Vision

Pocketbase already owns "single binary + SQLite + admin UI". silo exists for
**portability**:

- Schemas are **standard JSON Schema**, not a private DSL.
- Storage is **pluggable**: SQLite, plain files (git-friendly), Postgres.
- **Export/import is the headline feature.** Any instance can be cloned, backed
  up or moved with one command, and the export format is the fs adapter's own
  on-disk layout.

Where Pocketbase optimises for features, silo optimises for data that is
trivial to move.

**Stack:** Bun + TypeScript, Hono for HTTP, `bun:sqlite` / `Bun.SQL`, a React
admin embedded in the executable. D9–D11 below describe an earlier Go design
and are superseded by it.

## 2. Decisions

The full rows (choice and rationale) are in
[resources/design/decisions.md](resources/design/decisions.md). Read the row
before you change what it decides. A new decision gets a full row there and
one line here.

| # | Decision |
|---|----------|
| D1 | Document model: a JSON blob in an envelope, never schema→table mapping |
| D2 | Entry ids are ULIDs |
| D3 | Schemas are full JSON Schema draft 2020-12 |
| D4 | Admin is a React SPA with RJSF forms, embedded in the executable |
| D5 | Export format = the fs adapter's on-disk layout (frozen, public) |
| D6 | Replication is one-shot export/import only; `rev`/`seq` are sync-ready |
| D7 | No cache adapters, not even the interface |
| D8 | Auth is API keys with explicit claims; anonymous collection reads are open unless `x-silo-auth: true` |
| D9–D11 | Go driver, router and CLI choices. *Superseded by the Bun/TS stack* |
| D12 | Keys live in the reserved `_keys` collection, SHA-256 hash only, secret shown once |
| D13 | No API versioning: plain `/api` routes |
| D14 | One `FormatVersion` (`"1"`), stamped everywhere; an unknown version is refused on import |
| D15 | Flat projects. *Rejected, replaced by D18* |
| D16 | `BlobStorage` port with fs and S3 adapters |
| D17 | Server-to-server copy is the destination composing export + import |
| D18 | A collection is addressed by `(project, env, collection)` |
| D19 | Scoped routes and scoped claims `collections:<p>/<e>/<name>:<perm>` |
| D20 | Projects and environments are separate, explicit records |
| D21 | Transfer claims also need instance-wide collection authority |
| D22 | Scope-to-scope copy route inside one instance |
| D23 | Media catalog (`_media`), folders, `silo://media/<id>` references, reference integrity |
| D24 | Transfer also needs media claims |
| D25 | One server per data directory: `silo.run.json`, `--detach`, `stop`/`status`/`logs` |
| D26 | One build path (now `tools/build/`), embedded UI, signed checksums, Homebrew tap |
| D27 | dnf: a signed repository on GitHub Pages |
| D28 | The version lives only in the root `package.json` |
| D29 | Filter and sort address fields with an RFC 9535 JSONPath subset |
| D30 | Search is a `Searcher` port: `ScanSearcher` everywhere, FTS5 on SQLite |
| D31 | Plugins: a closed contract, loaded from config, isolated in workers |
| D32 | `silo add` installer with integrity pinning and a lockfile |
| D33 | Plugin causality is a chain, not a depth counter |
| D34 | A plugin is a granted principal: `_plugins` records plus a managed key |
| D35 | Plugin `ctx` is `fetch` against the real Hono app |
| D36 | Plugins declare `contributes`; plugin routes live under `/api/ext/{name}/*` |
| D37 | Every route asks for the authority its effects exercise |
| D38 | Plugin management API and an `_audit` trail |
| D39 | `PluginSupervisor`: grants and lifecycle change without a restart |
| D40 | Admin grant screen for plugins |
| D41 | Plugin routes can take bytes; a plugin can contribute a sandboxed admin panel |
| D42 | Install plugins from the API; the config block carries no claims |
| D43 | Uninstall plugins from the API |
| D44 | Plugin page = summary plus four sheets |
| D45 | Media storage editable from the admin; `silo.toml` stays the source of truth |
| D46 | `[media]` table: public URL base and upload allowlist |
| D47 | Rest of `silo.toml` editable from the admin, with restart-owed reporting |
| D48 | Media force-delete, bulk delete, and `null` for a deleted asset's references |
| D49 | Force-delete needs `entries:update` where it reaches; folder rename/move/delete; purge |
| D50 | `SILO_CONFIG`, and a writability check before the API writes the config |
| D51 | Projects, environments and collections are ULID-keyed, so names can be renamed |
| D52 | Observability: a bounded core snapshot rendered by a first-party plugin |
| D53 | Admin keeps server state in one stale-while-revalidate store |
| D54 | Collection listings carry summaries, not schemas; `countEntries` on the port |
| D55 | Media Type/Modified filters; one global snackbar |
| D56 | Settings pages share one layout language (no cards) |
| D57 | Environment variables: declared per project, valued per env, `{{NAME}}` substituted on read |
| D58 | The store decides a media URL's shape; `media:read` retired |
| D59 | `[blob_storage] public_read` for private buckets |
| D60 | A set `base_url` always uses silo's `/media/<id>` route |
| D61 | TypeScript client `@org-quicko/silo-client` (§14) |
| D62 | Entries are the flat wire object; reserved field names are refused on input |
| D63 | API keys are editable (`PATCH /api/keys/{id}`) |
| D64 | Claim scope segments may be prefix patterns (`acme-*`) |
| D65 | `media:purge` claim for emptying the library |
| D66 | Media Rename and Move are separate actions; Move uses a tree picker |
| D67 | Replace an asset's bytes in place (`media:replace`) |
| D68 | Strapi importer: one session per caller |
| D69 | Java client `in.org.quicko.silo:client` (§15) |
| D70 | Schema is enforced on every write path; a schema with entries changes only to one they all satisfy |
| D71 | Opt-in collection GET caching in the TS client |
| D72 | `[http] idle_timeout`, default 120 s |
| D73 | Export streams the archive as it walks (own `TarWriter`) |
| D74 | Transfer selection (`include`) and media modes (`all`/`referenced`/`none`) |
| D75 | NDJSON progress stream on import and copy |
| D76 | Export memory is flat (`node:zlib`, flush budget) |
| D77 | Import reads entries lazily |
| D78 | Import spools the upload to disk before extracting |
| D79 | Request body ceilings (`max_body_size_mb`, `max_json_body_size_mb`) |
| D80 | Media is streamed, with `Range` support |
| D81 | SQLite scans run on a read worker thread; filter cost is capped |
| D82 | Run-file liveness by identity (boot id, heartbeat), not pid |
| D83 | Bytes silo did not write are sandboxed (`nosniff`, CSP, attachment) |
| D84 | Import gates each `_system` collection on its own route's claims |
| D85 | Import is size-bounded, locks only its load, never empties before filling |
| D86 | silo is an MCP server (`POST /api/mcp`, `silo mcp`) |
| D87 | Java client response cache via `@Cache` (Caffeine) |
| D88 | Blob key is `media/<assetId>`; `silo media rekey` |
| D89 | Transfer scope picker opens empty; per-column select-all |
| D90 | Releases publish a multi-arch image to Docker Hub and GHCR |
| D91 | Dart client `silo_client` |
| D92 | One query contract for every adapter: type-strict, codepoint order, type-ranked sorts |
| D93 | Postgres adapter `PgStore` |
| D94 | Postgres is selectable and resilient (pool, retries, owner lock) |
| D95 | `PgSearcher`: native Postgres search |
| D96 | Postgres TLS via libpq URL parameters (`PgTls`); Postgres in CI |
| D97 | Changing driver is `silo export --instance` + `silo import`; no migrate command |
| D98 | Compose file for silo + Postgres; Database card in observability |
| D99 | Request log names the key; metrics name endpoints within the caller's reach |
| D100 | `/media/{id}?download=true` forces `attachment`; the admin's Download link uses it |
| D101 | `/media/*` allows any origin for `GET`/`HEAD`; the text preview reads silo's route |
| D102 | A Postgres pool the driver broke is replaced; a key storage cannot look up is a 503, not a 401 |
| D103 | Postgres: lifetime off, heartbeat deadline and keepalive, only the owner shapes the search index, race-safe reindex, Bun 1.4.2 |
| D104 | Collection names may have 128 characters (`CollectionName`); the name is checked before the claim |
| D105 | The admin uploads a folder from a picker or a drop and recreates its subfolders from the paths; names are checked up front by a shared `MediaFolderName`, a refused file is skipped |
| D106 | Bulk media download: one file direct, more as streamed STORE ZIP parts of ≤ 2 GiB behind a ticket; `[media] download_max_files` / `download_max_size_mb` / `download_max_streams` (5000, 5 GB, 3); `GET /api/media/stats` |
| D107 | Optional `AtomicStorage.commit`: preconditions and writes in one transaction on SQLite and Postgres; the fs adapter does not offer it; fs blob writes are durable on return |
| D108 | `POST …/envs/{env}/package` streams a transfer package: exactly the named collections and entries, the media they use, `package.json` so ordinary imports refuse it |
| D109 | Prepared transfers: `POST …/envs/{env}/transfers` pulls a source's package once, verifies it exactly, keeps it 60 minutes for review (4 open at most, bound to the key); pages, one entry, cancel |
| D110 | Transfer plan: `ImportRules` shared by `Importer` and `TransferPlanner`; entries checked against the effective schema; `plan.ndjson` lines with the baseline Apply will check; destination details only for readers |
| D111 | Apply: `POST …/transfers/{id}/apply` writes the plan as one commit with a `_transfers` ledger row, or nothing (`409 stale_preview`); files first under saved free keys, taken back on failure; startup settles interrupted applies; existing assets never changed |
| D112 | Admin env Data Transfer can read another saved server with a pasted, never-stored key checked against its `/api/session` first; Preview prepares, Apply applies, and a preparation is cancelled on any way out |
| D113 | A delete goes to the trash: `_trash` receipts and `_trash_items` records in `Scope.System`, six `/api/trash` routes, `[trash] enabled` / `retention_days` (on, 30 days); reading follows the origin's read claim, restoring asks for write claims at the destination, and `trash:purge` is the one new claim |
| D114 | Unauthenticated root discovery endpoints: `GET /openapi.json` (the checked-in OpenAPI spec), `GET /mcp` (the MCP tool catalog and transport/auth metadata), and `GET /llms.txt` (agent guide), with `GET`/`HEAD` CORS and `405` on mutating methods; `POST /api/mcp` stays key-gated |
| D115 | Revision-checked entry `PATCH` (`.../collections/{name}/{id}`): RFC 7396 `MergePatch` over stored raw `current.data` (preserving untouched `{{NAME}}` and valid media refs); requires `entries:read` + `entries:update`, `If-Match`/`?rev=`, supports `?variables=raw`, and is mirrored in `CollectionHandle.patch` across TS, Dart and Java clients |
| D116 | Durable outbound Webhook Framework: `_webhooks`, `_webhook_outbox`, `_webhook_buffers`, `_webhook_deliveries` in `Scope.System`, atomic outbox on `AtomicStorage`, debounce + cron schedules (`CronExpression`), TOCTOU-safe SSRF guard (`WebhookHttpTransport`), `Silo-Webhook-Signature` HMAC-SHA256, `webhooks:read` / `webhooks:manage` + D37/D22 visibility & reach (`WebhookAuthority`, `WebhookVisibility`), `[webhooks]` config (`SILO_WEBHOOKS_*`), 14 `/api/webhooks/*` routes, and Admin Server Settings UI |
| D117 | Media folder claims: `media:<folder>:<create\|delete\|replace>` covers a folder and everything beneath it; plain `media:*` stays the whole library and the root's only spelling; writes checked where they land (`MediaAuthority`), moves at both ends; a folder rename rewrites no claim and audits the affected ones (`media.folder.rename`); CASL/Cedar/Zanzibar considered and refused |
| D118 | Server log in the admin: `LogBuffer` (the last 2000 lines, structured, no I/O) behind `GET /api/logs` (`logs:read`, root-only by preset) as a JSON page or a pull-based NDJSON follow (`hello`, backlog, records, `gap`, `heartbeat`; 8 at once; lifts `idle_timeout` for its own request); Settings → Logs follows it with `fetch` and renders only the rows in view |
| D119 | MCP `upload_media`: `filename`, optional `folder`, exactly one of `content_base64` or `text`, sent as multipart to `POST /api/media` with the caller's key, so media claims (D117) and the extension allow-list decide; bounded by `[http] max_json_body_size_mb`; no URL fetch |
| D120 | Resized images for `srcset` (storage §6.7): `/media/{id}?w=512\|1024\|2048\|4096`, WebP at quality 90 or `lossless=true`; `h`/`format`/`quality` refused; anything that cannot be resized, or would not shrink, is served as the upload; copies made on first request with `Bun.Image` and kept in `<data dir>/cache/images/` outside `BlobStorage`, named by asset hash so nothing goes stale, held under 1 GiB on every write and swept hourly; at most 2 encodes and 64 waiting, else `503`; `_media` records upright `width`/`height` (upload, replace, `silo media measure`); media API records carry a ready-made `srcset` of true widths on silo's route, versioned `&v=<hash8>`, entries unchanged; requests without `w` unchanged; Bun minimum 1.4.5 |
| D121 | AVIF resizing with sharp (storage §6.7): sharp, an optional dependency, measures and resizes AVIF where installed (the Docker image); `Bun.Image` keeps JPEG, PNG and WebP; the binaries never load sharp and serve AVIF as uploaded; copies are WebP at quality 80, named `v1s`; ceiling 4096 × 3072 pixels; HEIC and sequences served whole |

## 3. Scope

**In 1.0:** collections, validated entry CRUD, query/filter/sort/pagination,
the admin UI, export/import, SQLite and fs storage, key auth with claims,
single-binary releases, plugins. Everything since (media, search, Postgres,
clients, MCP, trash, durable webhooks) is listed above.

**Not built (roadmap, [milestones.md](resources/design/milestones.md) §12):** sync
engine, cache adapters, drafts/publish, enforced relations,
auth providers, GraphQL, editing a schema over existing entries.

## 4. Design documents

Section numbers are stable, so a comment citing §13.5 still resolves.

| Section | Document |
|---------|----------|
| Decisions, in full | [resources/design/decisions.md](resources/design/decisions.md) |
| §4 Architecture | [resources/design/architecture.md](resources/design/architecture.md) |
| §5 Core concepts: entries, schemas, the query AST, search | [resources/design/core-concepts.md](resources/design/core-concepts.md) |
| §6 Storage adapters: the port, SQLite, fs, Postgres | [resources/design/storage.md](resources/design/storage.md) |
| §7 Export, import and copy | [resources/design/transfer.md](resources/design/transfer.md) |
| §8 HTTP API, including media and MCP | [resources/design/http-api.md](resources/design/http-api.md) |
| §9 Admin UI | [resources/design/admin-ui.md](resources/design/admin-ui.md) |
| §10 Configuration and the CLI | [resources/design/configuration.md](resources/design/configuration.md) |
| §11–12 Milestones and roadmap | [resources/design/milestones.md](resources/design/milestones.md) |
| §13 Plugins | [resources/design/plugins.md](resources/design/plugins.md) |
| §14 The TypeScript client | [resources/design/api-client.md](resources/design/api-client.md) |
| §15 The Java client | [resources/design/java-client.md](resources/design/java-client.md) |
| Webhooks (D116) | [resources/design/webhooks.md](resources/design/webhooks.md) |
