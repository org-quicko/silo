import type { WebhookEventSubscription } from "@silo/shared/webhook-event";
import type { WebhookScopeFilter } from "@silo/shared/webhook-scope-filter";
import type { AuditActor } from "../audit/audit-actor";

export type WebhookTriggerMode = "event" | "schedule" | "scheduled_digest";
export type WebhookHttpMethod = "POST" | "PUT" | "PATCH";
export type WebhookDataMode = "raw" | "resolved" | "metadata";

export interface WebhookSchedule {
  cron: string;
  timezone: string;
  next_run_at: string | null;
  last_run_at: string | null;
}

export interface WebhookRetryPolicy {
  max_attempts?: number;
  timeout_ms?: number;
}

/**
 * Stored `_webhooks` document shape in `Scope.System` (D116).
 *
 * `secret` and `headers` hold outbound credentials and are never returned in
 * read views (`WebhookView`).
 */
export interface WebhookRecord {
  name: string;
  description: string;
  enabled: boolean;
  deleted?: boolean;
  url: string;
  method: WebhookHttpMethod;
  headers: Record<string, string>;
  secret: string | null;
  secret_prefix: string | null;
  trigger_mode: WebhookTriggerMode;
  events: WebhookEventSubscription[];
  scopes: WebhookScopeFilter[];
  debounce_ms: number;
  max_wait_ms: number;
  schedule: WebhookSchedule | null;
  data_mode: WebhookDataMode;
  retry_policy: WebhookRetryPolicy;
  created_by: AuditActor;
}
