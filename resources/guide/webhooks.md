# Webhooks

> Configure outbound signed HTTP webhooks triggered by CMS actions, debounced bursts, or recurring cron schedules.

## Trigger Modes

1. **`event` (Action-triggered)**
   - Set `debounce_ms = 0` (default) to deliver each matching action event immediately.
   - Set `debounce_ms >= 500` (up to `300000`) and optional `max_wait_ms` (up to `3600000`) to coalesce rapid edits into a single `webhook.digest` delivery.
2. **`schedule` (Cron-triggered)**
   - Fires on a 5-field POSIX cron expression (plus `@hourly`, `@daily`, `@weekly`, `@monthly`) in an IANA `timezone` (`UTC` default) emitting `webhook.scheduled`.
3. **`scheduled_digest` (Scheduled Batch)**
   - Accumulates matching action events and emits a `webhook.digest` on each cron tick — automatically skipping idle intervals when `event_count === 0`.

## Event Subscriptions

Subscribe to `*` (all action events), domain wildcards (`entry.*`, `collection.*`, `media.*`, etc.), or concrete events across:

- `entry`: `entry.created`, `entry.updated`, `entry.deleted`
- `collection`: `collection.created`, `collection.updated`, `collection.renamed`, `collection.deleted`
- `project`: `project.created`, `project.renamed`, `project.deleted`
- `environment`: `environment.created`, `environment.renamed`, `environment.deleted`
- `variable`: `variable.created`, `variable.updated`, `variable.deleted` (variable values are never emitted in variable events)
- `media`: `media.uploaded`, `media.updated`, `media.content_replaced`, `media.deleted`, `media.purged`, `media.folder.created`, `media.folder.renamed`, `media.folder.deleted`
- `settings`: `settings.config.updated`, `settings.media.updated`
- `trash`: `trash.restored`, `trash.purged`
- `transfer`: `transfer.imported`, `transfer.applied`

Scope filters (`scopes: [{ project, env, collection }]`) accept literal names, `*`, or glob prefix patterns (`app-*`). An empty array matches all scopes.

## Entry Data Modes

- `raw` (default): Stored entry data as saved.
- `resolved`: Substitutes `{{VARIABLE}}` templates and resolves `silo://media/<id>` links.
- `metadata`: Emits only `{ id, rev, created_at, updated_at }` without entry body fields.

## Security & Signing Verification

Every outbound delivery includes:

- `Silo-Webhook-Event`
- `Silo-Webhook-Delivery`
- `Silo-Webhook-Id`
- `Silo-Webhook-Timestamp` (Unix seconds)
- `Silo-Webhook-Attempt`

When a signing secret is configured (`secret: "auto"` or an explicit secret >= 16 characters), silo adds:

```text
Silo-Webhook-Signature: sha256=<hex>
```

Verify the signature using timing-safe comparison over `${timestamp}.${rawBody}`:

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifySiloWebhook(rawBody: string, headers: Headers, secret: string): boolean {
  const ts = headers.get("silo-webhook-timestamp");
  const sig = headers.get("silo-webhook-signature");
  if (!ts || !sig) return false;
  const expected =
    "sha256=" + createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  const actual = Buffer.from(sig);
  const target = Buffer.from(expected);
  return actual.length === target.length && timingSafeEqual(actual, target);
}
```

Custom headers are write-only once saved (`masked_value` is shown on read). When updating via `PATCH /api/webhooks/{id}`, `headers_mode: "merge"` lets you keep existing headers unchanged while setting a key to `null` removes it.

## Configuration (`[webhooks]`)

Configure defaults in `silo.toml` under `[webhooks]` or via `SILO_WEBHOOKS_*` environment variables (see [Configuration](configuration.md)).
