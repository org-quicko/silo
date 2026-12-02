import type { WebhookEventType } from "@silo/shared/webhook-event";
import type { WebhookPayloadEnvelope } from "./webhook-payload";
import type { WebhookDataMode, WebhookHttpMethod } from "./webhook-record";

export type WebhookDeliveryStatus =
  | "pending"
  | "delivering"
  | "retrying"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface WebhookAttemptRecord {
  attempt: number;
  started_at: string;
  duration_ms: number;
  http_status: number | null;
  error: string | null;
  response_snippet: string | null;
}

/**
 * Immutable reach descriptor captured at delivery creation time so
 * `WebhookVisibility` and replay authorization always know which claims cover
 * the payload (even across mixed-scope digests).
 */
export interface WebhookVisibilityRequirement {
  event: WebhookEventType;
  scope?: {
    project?: string;
    env?: string;
    collection?: string;
  };
  data_mode?: WebhookDataMode;
  section?: string;
}

/**
 * Stored `_webhook_deliveries` outbox & history record in `Scope.System` (D116).
 *
 * `payload_json` stores the exact serialized bytes that are signed and retried
 * across attempts so subsequent variable/media/entry edits never alter a retry.
 */
export interface WebhookDeliveryRecord {
  webhook_id: string;
  webhook_name: string;
  url: string;
  method: WebhookHttpMethod;
  event: WebhookEventType;
  status: WebhookDeliveryStatus;
  payload: WebhookPayloadEnvelope;
  payload_json: string;
  payload_truncated: boolean;
  visibility: WebhookVisibilityRequirement[];
  attempts: number;
  max_attempts: number;
  claim_token: string | null;
  claimed_at: string | null;
  next_attempt_at: string | null;
  last_http_status: number | null;
  last_error: string | null;
  last_duration_ms: number | null;
  last_response_snippet: string | null;
  history: WebhookAttemptRecord[];
  completed_at: string | null;
  expires_at: string | null;
  replay_of?: string;
}
