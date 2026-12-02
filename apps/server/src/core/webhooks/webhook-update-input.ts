import type { WebhookEventSubscription } from "@silo/shared/webhook-event";
import type { WebhookScopeFilter } from "@silo/shared/webhook-scope-filter";
import type {
  WebhookDataMode,
  WebhookHttpMethod,
  WebhookRetryPolicy,
  WebhookTriggerMode,
} from "./webhook-record";

/** Validated patch payload for `PATCH /api/webhooks/:id`. */
export interface WebhookUpdateInput {
  name?: string;
  description?: string;
  enabled?: boolean;
  url?: string;
  method?: WebhookHttpMethod;
  /** Patch map: `string` sets/replaces header, `null` deletes header. */
  headers?: Record<string, string | null>;
  headersMode?: "merge" | "replace";
  trigger_mode?: WebhookTriggerMode;
  events?: WebhookEventSubscription[];
  scopes?: WebhookScopeFilter[];
  debounce_ms?: number;
  max_wait_ms?: number;
  schedule?: { cron: string; timezone: string } | null;
  data_mode?: WebhookDataMode;
  retry_policy?: WebhookRetryPolicy;
}
