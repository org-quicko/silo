import type { WebhookActionEvent } from "@silo/shared/webhook-event";
import type { AuditActor } from "../audit/audit-actor";
import type { Entry } from "../domain/entry";

/** Internal domain event emitted by silo services and supervisors (D116). */
export interface WebhookDomainEvent {
  event: WebhookActionEvent;
  timestamp?: string;
  scope?: {
    project?: string;
    env?: string;
    collection?: string;
  };
  actor?: AuditActor;
  subjectId?: string;
  data: Record<string, unknown>;
  /** Committed entry + schema snapshot for `entry.created`/`entry.updated`. */
  entrySnapshot?: {
    entry: Entry;
    schema?: unknown;
  };
}
