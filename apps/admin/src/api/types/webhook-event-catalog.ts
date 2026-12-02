import type { WebhookEventDomain, WebhookEventMetadata } from '@silo/shared/webhook-event'

export interface WebhookEventCatalog {
  domains: WebhookEventDomain[]
  items: WebhookEventMetadata[]
}
