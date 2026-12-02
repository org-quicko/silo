import type { WebhookActionEvent } from "@silo/shared/webhook-event";
import type { AuditActor } from "../audit/audit-actor";
import type { Entry } from "../domain/entry";

/**
 * Transactional outbox record persisted in `_webhook_outbox` (D116).
 *
 * Written in the same atomic transaction (or write-locked critical section on
 * FS) as the mutation itself so a crash between commit and matching never
 * loses an event.
 */
export interface WebhookOutboxRecord {
  event: WebhookActionEvent;
  timestamp: string;
  scope?: {
    project?: string;
    env?: string;
    collection?: string;
  };
  actor?: AuditActor;
  subject_id?: string;
  data: Record<string, unknown>;
  /** Immutable committed snapshot of entry + schema (when applicable) for payload resolution. */
  entry_snapshot?: {
    entry: Entry;
    schema?: unknown;
  };
  /** Webhook IDs already materialized from this outbox row (idempotent crash recovery). */
  processed_webhooks: string[];
}
