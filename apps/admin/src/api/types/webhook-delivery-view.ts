import type { WebhookEventType } from '@silo/shared/webhook-event'
import type { WebhookDeliveryStatus, WebhookHttpMethod } from './webhook-view'

export interface WebhookAttemptRecord {
  attempt: number
  started_at: string
  duration_ms: number
  http_status: number | null
  error: string | null
  response_snippet: string | null
}

export interface WebhookDeliveryView {
  id: string
  rev: number
  webhook_id: string
  webhook_name: string
  url: string
  method: WebhookHttpMethod
  event: WebhookEventType
  status: WebhookDeliveryStatus
  payload: Record<string, unknown>
  payload_truncated: boolean
  attempts: number
  max_attempts: number
  next_attempt_at: string | null
  last_http_status: number | null
  last_error: string | null
  last_duration_ms: number | null
  last_response_snippet: string | null
  history: WebhookAttemptRecord[]
  completed_at: string | null
  expires_at: string | null
  created_at: string
  updated_at: string
}

export interface WebhookDeliveryListResponse {
  items: WebhookDeliveryView[]
  total: number
  limit: number
  offset: number
}
