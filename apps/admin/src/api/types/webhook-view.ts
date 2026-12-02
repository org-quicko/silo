import type { WebhookEventSubscription } from '@silo/shared/webhook-event'
import type { WebhookScopeFilter } from '@silo/shared/webhook-scope-filter'

export type WebhookTriggerMode = 'event' | 'schedule' | 'scheduled_digest'
export type WebhookHttpMethod = 'POST' | 'PUT' | 'PATCH'
export type WebhookDataMode = 'raw' | 'resolved' | 'metadata'
export type WebhookDeliveryStatus =
  | 'pending'
  | 'delivering'
  | 'retrying'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export interface WebhookSchedule {
  cron: string
  timezone: string
  next_run_at: string | null
  last_run_at: string | null
}

export interface WebhookRetryPolicy {
  max_attempts?: number
  timeout_ms?: number
}

export interface WebhookHeaderView {
  name: string
  masked_value: string
}

export interface WebhookStatsView {
  last_delivery_status: WebhookDeliveryStatus | null
  last_delivery_at: string | null
  pending_buffer_count: number
}

export interface WebhookView {
  id: string
  rev: number
  name: string
  description: string
  enabled: boolean
  url: string
  method: WebhookHttpMethod
  headers: WebhookHeaderView[]
  has_secret: boolean
  secret_prefix: string | null
  trigger_mode: WebhookTriggerMode
  events: WebhookEventSubscription[]
  scopes: WebhookScopeFilter[]
  debounce_ms: number
  max_wait_ms: number
  schedule: WebhookSchedule | null
  data_mode: WebhookDataMode
  retry_policy: WebhookRetryPolicy
  created_at: string
  updated_at: string
  stats?: WebhookStatsView
}

export interface WebhookListResponse {
  items: WebhookView[]
  total: number
  limit: number
  offset: number
}
