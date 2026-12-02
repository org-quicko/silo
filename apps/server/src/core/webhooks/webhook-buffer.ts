import type { WebhookActionEvent } from "@silo/shared/webhook-event";
import type { WebhookVisibilityRequirement } from "./webhook-delivery";

export interface WebhookBufferEventSummary {
  event: WebhookActionEvent;
  timestamp: string;
  scope?: {
    project?: string;
    env?: string;
    collection?: string;
  };
  subject_id?: string;
  summary: Record<string, unknown>;
}

/**
 * Persistent debounce or scheduled-digest accumulator stored in
 * `_webhook_buffers` (D116).
 */
export interface WebhookBufferRecord {
  webhook_id: string;
  reason: "debounce" | "scheduled_digest";
  /** Generation ULID rotated per flush cycle for deterministic/atomic handoff. */
  generation: string;
  first_event_at: string;
  last_event_at: string;
  /** For `debounce`: ISO timestamp when flush is due; `null` for `scheduled_digest`. */
  flush_at: string | null;
  event_count: number;
  truncated: boolean;
  event_types: WebhookActionEvent[];
  events: WebhookBufferEventSummary[];
  visibility: WebhookVisibilityRequirement[];
}
