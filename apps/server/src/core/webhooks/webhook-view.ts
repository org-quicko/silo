import type { WebhookEventSubscription } from "@silo/shared/webhook-event";
import type { WebhookScopeFilter } from "@silo/shared/webhook-scope-filter";
import type { WebhookDeliveryStatus } from "./webhook-delivery";
import type {
  WebhookDataMode,
  WebhookHttpMethod,
  WebhookRetryPolicy,
  WebhookSchedule,
  WebhookTriggerMode,
} from "./webhook-record";

export interface WebhookHeaderView {
  name: string;
  masked_value: string;
}

export interface WebhookStatsView {
  last_delivery_status: WebhookDeliveryStatus | null;
  last_delivery_at: string | null;
  pending_buffer_count: number;
}

/**
 * Redacted public API representation of a webhook (D116).
 * Plaintext `secret` and custom header values are never exposed here.
 */
export interface WebhookView {
  id: string;
  rev: number;
  name: string;
  description: string;
  enabled: boolean;
  url: string;
  method: WebhookHttpMethod;
  headers: WebhookHeaderView[];
  has_secret: boolean;
  secret_prefix: string | null;
  trigger_mode: WebhookTriggerMode;
  events: WebhookEventSubscription[];
  scopes: WebhookScopeFilter[];
  debounce_ms: number;
  max_wait_ms: number;
  schedule: WebhookSchedule | null;
  data_mode: WebhookDataMode;
  retry_policy: WebhookRetryPolicy;
  created_at: string;
  updated_at: string;
  stats?: WebhookStatsView;
}
