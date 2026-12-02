import type { WebhookEventType } from "@silo/shared/webhook-event";
import type { AuditActor } from "../audit/audit-actor";

/** Standard outbound JSON envelope delivered to webhook endpoints (D116). */
export interface WebhookPayloadEnvelope {
  id: string;
  event: WebhookEventType;
  timestamp: string;
  instance_id: string;
  webhook_id: string;
  scope?: {
    project?: string;
    env?: string;
    collection?: string;
  };
  actor?: AuditActor;
  data: Record<string, unknown>;
}
