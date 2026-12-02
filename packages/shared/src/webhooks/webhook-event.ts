/** Domains of CMS mutations a webhook can subscribe to (D116). */
export type WebhookEventDomain =
  | "entry"
  | "collection"
  | "project"
  | "environment"
  | "variable"
  | "media"
  | "settings"
  | "trash"
  | "transfer";

/** Every concrete mutation action event silo emits (D116). */
export type WebhookActionEvent =
  | "entry.created"
  | "entry.updated"
  | "entry.deleted"
  | "collection.created"
  | "collection.updated"
  | "collection.renamed"
  | "collection.deleted"
  | "project.created"
  | "project.renamed"
  | "project.deleted"
  | "environment.created"
  | "environment.renamed"
  | "environment.deleted"
  | "variable.created"
  | "variable.updated"
  | "variable.deleted"
  | "media.uploaded"
  | "media.updated"
  | "media.replaced"
  | "media.deleted"
  | "media.folder.created"
  | "media.folder.renamed"
  | "media.folder.deleted"
  | "media.purged"
  | "settings.config.updated"
  | "settings.media.updated"
  | "trash.restored"
  | "trash.purged"
  | "transfer.imported"
  | "transfer.applied";

/** Synthetic delivery event types emitted by schedules, digests, tests, or manual triggers. */
export type WebhookSystemEvent =
  | "webhook.scheduled"
  | "webhook.digest"
  | "webhook.test"
  | "webhook.manual";

/** Every event name a webhook delivery payload can carry. */
export type WebhookEventType = WebhookActionEvent | WebhookSystemEvent;

/** A subscription entry stored on a webhook: an exact action, `<domain>.*`, or `*`. */
export type WebhookEventSubscription = WebhookActionEvent | `${WebhookEventDomain}.*` | "*";

/** What dimension(s) a concrete action event is scoped by. */
export type WebhookEventScopeKind = "none" | "project" | "env" | "collection";

/** Descriptor for one action event in the catalog. */
export interface WebhookEventMetadata {
  name: WebhookActionEvent;
  domain: WebhookEventDomain;
  label: string;
  description: string;
  scoped: WebhookEventScopeKind;
}
