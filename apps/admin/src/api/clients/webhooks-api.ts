import type { HttpTransport } from '../transport/http-transport'
import type {
  WebhookDeliveryListResponse,
  WebhookDeliveryView,
} from '../types/webhook-delivery-view'
import type { WebhookEventCatalog } from '../types/webhook-event-catalog'
import type {
  WebhookCreateBody,
  WebhookDeliveryListQuery,
  WebhookListQuery,
  WebhookSchedulePreview,
  WebhookUpdateBody,
} from '../types/webhook-inputs'
import type { WebhookListResponse, WebhookView } from '../types/webhook-view'

/**
 * Webhooks configuration, trigger, and delivery log endpoints (D116).
 */
export class WebhooksApi {
  private readonly transport: HttpTransport

  constructor(transport: HttpTransport) {
    this.transport = transport
  }

  events(url: string, key: string): Promise<WebhookEventCatalog> {
    return this.transport.request<WebhookEventCatalog>(url, key, '/api/webhooks/events')
  }

  previewSchedule(
    url: string,
    key: string,
    cron: string,
    timezone = 'UTC',
    count = 5,
  ): Promise<WebhookSchedulePreview> {
    return this.transport.request<WebhookSchedulePreview>(
      url,
      key,
      '/api/webhooks/schedule/preview',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cron, timezone, count }),
      },
    )
  }

  list(url: string, key: string, query: WebhookListQuery = {}): Promise<WebhookListResponse> {
    const params = new URLSearchParams()
    if (query.enabled !== undefined) params.set('enabled', String(query.enabled))
    if (query.trigger) params.set('trigger', query.trigger)
    if (query.project) params.set('project', query.project)
    if (query.env) params.set('env', query.env)
    if (query.collection) params.set('collection', query.collection)
    if (query.q) params.set('q', query.q)
    if (query.limit !== undefined) params.set('limit', String(query.limit))
    if (query.offset !== undefined) params.set('offset', String(query.offset))
    const qs = params.toString()
    return this.transport.request<WebhookListResponse>(
      url,
      key,
      qs ? `/api/webhooks?${qs}` : '/api/webhooks',
    )
  }

  get(url: string, key: string, id: string): Promise<WebhookView> {
    return this.transport.request<WebhookView>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(id)}`,
    )
  }

  create(
    url: string,
    key: string,
    body: WebhookCreateBody,
  ): Promise<{ webhook: WebhookView; secret?: string }> {
    return this.transport.request<{ webhook: WebhookView; secret?: string }>(
      url,
      key,
      '/api/webhooks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
  }

  update(
    url: string,
    key: string,
    id: string,
    patch: WebhookUpdateBody,
    expectedRev?: number,
  ): Promise<WebhookView> {
    return this.transport.request<WebhookView>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(expectedRev !== undefined ? { 'If-Match': `"${expectedRev}"` } : {}),
        },
        body: JSON.stringify(patch),
      },
    )
  }

  delete(url: string, key: string, id: string): Promise<void> {
    return this.transport.request<void>(url, key, `/api/webhooks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  }

  rotateSecret(
    url: string,
    key: string,
    id: string,
    body: { secret?: string; clear?: boolean } = {},
  ): Promise<{ webhook: WebhookView; secret: string | null }> {
    return this.transport.request<{ webhook: WebhookView; secret: string | null }>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(id)}/rotate-secret`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
  }

  test(url: string, key: string, id: string): Promise<WebhookDeliveryView> {
    return this.transport.request<WebhookDeliveryView>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(id)}/test`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
    )
  }

  trigger(
    url: string,
    key: string,
    id: string,
    body: { payload?: Record<string, unknown>; flush_buffer?: boolean } = {},
    sync = true,
  ): Promise<WebhookDeliveryView> {
    const qs = sync ? '?sync=true' : ''
    return this.transport.request<WebhookDeliveryView>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(id)}/trigger${qs}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
  }

  listDeliveries(
    url: string,
    key: string,
    webhookId: string,
    query: WebhookDeliveryListQuery = {},
  ): Promise<WebhookDeliveryListResponse> {
    const params = new URLSearchParams()
    if (query.status) params.set('status', query.status)
    if (query.event) params.set('event', query.event)
    if (query.limit !== undefined) params.set('limit', String(query.limit))
    if (query.offset !== undefined) params.set('offset', String(query.offset))
    const qs = params.toString()
    return this.transport.request<WebhookDeliveryListResponse>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(webhookId)}/deliveries${qs ? `?${qs}` : ''}`,
    )
  }

  getDelivery(
    url: string,
    key: string,
    webhookId: string,
    deliveryId: string,
  ): Promise<WebhookDeliveryView> {
    return this.transport.request<WebhookDeliveryView>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(webhookId)}/deliveries/${encodeURIComponent(deliveryId)}`,
    )
  }

  replayDelivery(
    url: string,
    key: string,
    webhookId: string,
    deliveryId: string,
  ): Promise<WebhookDeliveryView> {
    return this.transport.request<WebhookDeliveryView>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(webhookId)}/deliveries/${encodeURIComponent(deliveryId)}/replay`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
    )
  }

  cancelDelivery(
    url: string,
    key: string,
    webhookId: string,
    deliveryId: string,
  ): Promise<WebhookDeliveryView> {
    return this.transport.request<WebhookDeliveryView>(
      url,
      key,
      `/api/webhooks/${encodeURIComponent(webhookId)}/deliveries/${encodeURIComponent(deliveryId)}/cancel`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
    )
  }
}
