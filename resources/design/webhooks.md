# Webhooks (D116)

> Durable, signed, SSRF-hardened outbound HTTP webhooks supporting immediate event-driven triggers, debounced event digests, and cron-scheduled digests.

## Architecture Overview

Webhook definitions, transactional outbox records, debounce/digest accumulators, and delivery history live in four reserved collections inside `Scope.System`:

| Collection | Constant | Purpose |
|-----------|----------|---------|
| `_webhooks` | `SystemCollections.Webhooks` | Endpoint configuration, trigger mode, event/scope filters, secret, custom headers |
| `_webhook_outbox` | `SystemCollections.WebhookOutbox` | Pending emitted events before matching/materialization |
| `_webhook_buffers` | `SystemCollections.WebhookBuffers` | One buffer document (`buf_<webhookId>`) per debounced or `scheduled_digest` webhook |
| `_webhook_deliveries` | `SystemCollections.WebhookDeliveries` | Durable delivery jobs (`pending`, `retrying`, `delivering`, terminal states) & attempt history |

All four collections are excluded from `FsMediaUsageScanner` (`SystemCollections.NonLiveMediaCollections`) so serialized entry payloads stored for outbound delivery or debugging never block deleting media assets.

Only `_webhooks` rides an `--instance` move export (`ExportSystem.Kind.MoveOnly`), sanitized at import time through `WebhookInputValidator.assertImportedRecord`. Deliveries, outbox records, and buffers remain strictly instance-local and are always rejected by `ImportSystemGate`.

## Transactional Outbox & Materialization

1. **Emission**:
   - Inside `EntryService` and `TransferApplier` when running on an `AtomicStorage` adapter (`SqliteStore`, `PgStore`), outbox rows are committed inside the **same database transaction** as the entry mutation (`outboxWriteFor()`).
   - Non-atomic storage (`FsStore`) and coarse-grained domain operations (`ScopeService`, `CollectionService`, `VariableService`, `Media*`, `Trash*`, `RenameService`, `Settings*`) record outbox rows immediately after the write lock releases via `webhooks.record()`.
2. **Work Index (`WebhookWorkIndex`)**:
   - Rebuilt at startup and reconciled every 60 seconds; maintained incrementally on every webhook CRUD change, outbox addition, buffer write, schedule update, or delivery transition so an idle server executes zero collection scans on 1-second runtime ticks.
3. **Materialization (`WebhookOutboxProcessor`)**:
   - Action webhooks with `trigger_mode: "event"` and `debounce_ms === 0` materialize deterministic delivery IDs (`whd_<outboxId>_<webhookId>`) while tracking `processed_webhooks` on the outbox row.
   - `trigger_mode: "event"` with `debounce_ms > 0` and `trigger_mode: "scheduled_digest"` fold event summaries into `buf_<webhookId>` (bounding event count and bytes, honoring `max_wait_ms`).
4. **Atomic Handoffs**:
   - `WebhookBufferFlusher` uses `buffer.generation` to mint `whb_<generation>` and deletes the buffer + inserts the delivery atomically via `AtomicStorage` preconditions where available.
   - `WebhookScheduler` evaluates 5-field POSIX crons (Vixie DOM/DOW OR semantics) across IANA timezones (`CronExpression`), flushes accumulated digests as deterministic `whb_<generation>` delivery IDs, skips empty `scheduled_digest` ticks (`event_count === 0`), and handles startup missed-schedule settling without catch-up storms.

## Delivery Lifecycle & SSRF Security

- **Claim & Send (`WebhookDeliverer`)**: Claims `pending`/`retrying` rows under the write lock with a unique `claim_token`, validates host IP resolution inside `WebhookHttpTransport`'s custom `lookup` hook immediately prior to socket connect (eliminating DNS-rebinding TOCTOU), refuses HTTP redirects, enforces one end-to-end deadline, and caps response body capture at 4 KiB (redacting signing secret and custom header values).
- **Retries (`WebhookBackoff`)**: Retries transport failures, `408`, `429`, and `5xx` responses with exponential backoff (`retry_base_seconds * 2^(attempt-1)` ±15% jitter) or `Retry-After`; treats other `4xx` responses as permanent failures.
- **Signing (`WebhookSigner`)**: Every delivery includes `Silo-Webhook-Event`, `Silo-Webhook-Delivery`, `Silo-Webhook-Id`, `Silo-Webhook-Timestamp`, and `Silo-Webhook-Attempt`. When configured with a secret, `Silo-Webhook-Signature` carries `sha256=<hex>` over `${timestamp}.${rawBody}`.
- **Crash Recovery & Shutdown**: `resumePendingWebhooks()` resets interrupted `delivering` rows back to `pending` (decrementing `attempts` so interruption never consumes an attempt), clears deletion tombstones, flushes orphaned outbox rows, and settles missed schedules. `WebhookRuntimeTimer.stopAndDrain()` waits for active requests on shutdown before storage closes.

## Authority & Visibility Model (D37 / D22)

- **Claims**: `webhooks:read` (included in `manage` preset) and `webhooks:manage` (root-only preset, added to `PluginForbiddenClaims`).
- **Mutation gate (`WebhookAuthority`)**: Modifying or triggering a webhook requires `webhooks:manage` AND authority covering both its **existing** and **proposed** event/scope/data-mode reach (`ClaimSegment.covers` across collections/media/variables/plugins/settings/transfer/audit/trash).
- **Read visibility (`WebhookVisibility`)**: Listing/getting webhooks or deliveries filters items to only those whose events and per-delivery `visibility` requirements are covered by the calling key's claims.
