import type { Scope } from "../domain/scope";
import type { CommitWrite } from "../ports/commit-write";
import type { WebhookDomainEvent } from "./webhook-domain-event";
import type { WebhookEventSink } from "./webhook-event-sink";

/** Null-object sink used until `WebhookService` attaches to `ServiceContext`. */
export class NoOpWebhookEvents implements WebhookEventSink {
  hasMatching(_event: WebhookDomainEvent["event"], _scope?: Scope, _collection?: string): boolean {
    return false;
  }

  outboxWriteFor(_event: WebhookDomainEvent): CommitWrite | null {
    return null;
  }

  async record(_event: WebhookDomainEvent): Promise<void> {}

  wake(): void {}
}
