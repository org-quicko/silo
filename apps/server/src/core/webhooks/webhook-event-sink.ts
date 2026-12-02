import type { Scope } from "../domain/scope";
import type { CommitWrite } from "../ports/commit-write";
import type { WebhookDomainEvent } from "./webhook-domain-event";

/**
 * Decoupled sink attached to `ServiceContext` so core services can emit
 * webhook events (either inside an `AtomicStorage` commit or right after a
 * write) without importing the webhook service implementation (D116).
 */
export interface WebhookEventSink {
  /** Whether any enabled webhook currently subscribes to this event & scope. */
  hasMatching(event: WebhookDomainEvent["event"], scope?: Scope, collection?: string): boolean;

  /**
   * Builds a transactional `_webhook_outbox` write to append to an
   * `AtomicStorage.commit` ChangeSet, or `null` when webhooks are disabled or no
   * enabled webhook matches.
   */
  outboxWriteFor(event: WebhookDomainEvent): CommitWrite | null;

  /** Records an outbox event under storage (for non-atomic or multi-step ops) and wakes dispatch. */
  record(event: WebhookDomainEvent): Promise<void>;

  /** Wakes the processor/dispatcher after an atomic commit carrying an outbox write succeeds. */
  wake(): void;
}
