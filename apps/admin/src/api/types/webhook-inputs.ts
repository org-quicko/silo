import type { WebhookEventSubscription } from '@silo/shared/webhook-event'
import type { WebhookScopeFilter } from '@silo/shared/webhook-scope-filter'
import type {
  WebhookDataMode,
  WebhookDeliveryStatus,
  WebhookHttpMethod,
  WebhookRetryPolicy,
  WebhookTriggerMode,
} from './webhook-view'

export interface WebhookCreateBody {
  name: string
  description?: string
  enabled?: boolean
  url: string
  method?: WebhookHttpMethod
  headers?: Record<string, string>
  secret?: boolean | 'auto' | string | null
  trigger_mode?: WebhookTriggerMode
  events?: WebhookEventSubscription[]
  scopes?: WebhookScopeFilter[]
  debounce_ms?: number
  max_wait_ms?: number
  schedule?: { cron: string; timezone?: string } | null
  data_mode?: WebhookDataMode
  retry_policy?: WebhookRetryPolicy
}

export interface WebhookUpdateBody {
  name?: string
  description?: string
  enabled?: boolean
  url?: string
  method?: WebhookHttpMethod
  headers_mode?: 'merge' | 'replace'
  headers?: Record<string, string | null>
  trigger_mode?: WebhookTriggerMode
  events?: WebhookEventSubscription[]
  scopes?: WebhookScopeFilter[]
  debounce_ms?: number
  max_wait_ms?: number
  schedule?: { cron: string; timezone?: string } | null
  data_mode?: WebhookDataMode
  retry_policy?: WebhookRetryPolicy
}

export interface WebhookListQuery {
  enabled?: boolean
  trigger?: WebhookTriggerMode
  project?: string
  env?: string
  collection?: string
  q?: string
  limit?: number
  offset?: number
}

export interface WebhookDeliveryListQuery {
  status?: WebhookDeliveryStatus
  event?: string
  limit?: number
  offset?: number
}

export interface WebhookSchedulePreview {
  cron: string
  timezone: string
  next_runs: string[]
}
