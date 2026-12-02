import type { WebhookEventSubscription } from "@silo/shared/webhook-event";
import type { WebhookScopeFilter } from "@silo/shared/webhook-scope-filter";
import type {
  WebhookDataMode,
  WebhookHttpMethod,
  WebhookRetryPolicy,
  WebhookTriggerMode,
} from "./webhook-record";

export interface WebhookScheduleInput {
  cron: string;
  timezone?: string;
}

/** Validated create payload for `POST /api/webhooks`. */
export interface WebhookCreateInput {
  name: string;
  description: string;
  enabled: boolean;
  url: string;
  method: WebhookHttpMethod;
  headers: Record<string, string>;
  /** `undefined` = unsigned; `"auto"` = generate `whsec_...`; string = explicit secret. */
  secretMode: "none" | "auto" | "custom";
  secretValue?: string;
  trigger_mode: WebhookTriggerMode;
  events: WebhookEventSubscription[];
  scopes: WebhookScopeFilter[];
  debounce_ms: number;
  max_wait_ms: number;
  schedule: { cron: string; timezone: string } | null;
  data_mode: WebhookDataMode;
  retry_policy: WebhookRetryPolicy;
}
