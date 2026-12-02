import type { WebhookEventSubscription } from '@silo/shared/webhook-event'
import type { WebhookScopeFilter } from '@silo/shared/webhook-scope-filter'
import type { WebhookCreateBody, WebhookUpdateBody } from '../../api/types/webhook-inputs'
import type {
  WebhookDataMode,
  WebhookHttpMethod,
  WebhookTriggerMode,
  WebhookView,
} from '../../api/types/webhook-view'

export interface WebhookHeaderRow {
  id: string
  name: string
  /** Masked representation when loaded from server, empty otherwise. */
  maskedValue: string | null
  /** New plaintext value typed by the operator (empty string when untouched existing header). */
  value: string
  /** Existing server header name so we can track renames / deletions in `merge`. */
  originalName: string | null
}

export interface WebhookDraftState {
  name: string
  description: string
  enabled: boolean
  url: string
  method: WebhookHttpMethod
  headers: WebhookHeaderRow[]
  secretMode: 'none' | 'auto' | 'custom'
  secretValue: string
  trigger_mode: WebhookTriggerMode
  events: WebhookEventSubscription[]
  scopes: WebhookScopeFilter[]
  debounce_ms: number
  max_wait_ms: number
  cron: string
  timezone: string
  data_mode: WebhookDataMode
  max_attempts: string
  timeout_ms: string
}

/**
 * Editable webhook form model and payload serializer (D116).
 */
export class WebhookDraft {
  private static nextRowId = 1

  static newRowId(): string {
    return `hdr_${WebhookDraft.nextRowId++}`
  }

  static empty(prefillScope?: WebhookScopeFilter): WebhookDraftState {
    const scopes =
      prefillScope && (prefillScope.project || prefillScope.env || prefillScope.collection)
        ? [prefillScope]
        : []
    return {
      name: '',
      description: '',
      enabled: true,
      url: '',
      method: 'POST',
      headers: [],
      secretMode: 'auto',
      secretValue: '',
      trigger_mode: 'event',
      events: ['entry.created', 'entry.updated', 'entry.deleted'],
      scopes,
      debounce_ms: 0,
      max_wait_ms: 0,
      cron: '0 9 * * *',
      timezone: 'UTC',
      data_mode: 'raw',
      max_attempts: '',
      timeout_ms: '',
    }
  }

  static fromView(view: WebhookView): WebhookDraftState {
    return {
      name: view.name,
      description: view.description,
      enabled: view.enabled,
      url: view.url,
      method: view.method,
      headers: view.headers.map((h) => ({
        id: WebhookDraft.newRowId(),
        name: h.name,
        maskedValue: h.masked_value,
        value: '',
        originalName: h.name,
      })),
      secretMode: view.has_secret ? 'custom' : 'none',
      secretValue: '',
      trigger_mode: view.trigger_mode,
      events: [...view.events],
      scopes: view.scopes.map((s) => ({ ...s })),
      debounce_ms: view.debounce_ms,
      max_wait_ms: view.max_wait_ms,
      cron: view.schedule?.cron ?? '0 9 * * *',
      timezone: view.schedule?.timezone ?? 'UTC',
      data_mode: view.data_mode,
      max_attempts:
        view.retry_policy.max_attempts !== undefined
          ? String(view.retry_policy.max_attempts)
          : '',
      timeout_ms:
        view.retry_policy.timeout_ms !== undefined ? String(view.retry_policy.timeout_ms) : '',
    }
  }

  static validate(state: WebhookDraftState, isCreate: boolean): string | null {
    if (!state.name.trim()) return 'Webhook name is required.'
    if (!state.url.trim()) return 'Target URL is required.'
    try {
      const parsed = new URL(state.url.trim())
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return 'Target URL must use http:// or https://'
      }
    } catch {
      return 'Target URL is not a valid URL.'
    }

    if (isCreate && state.secretMode === 'custom' && state.secretValue.trim().length < 16) {
      return 'Custom signing secret must be at least 16 characters.'
    }

    if (
      (state.trigger_mode === 'event' || state.trigger_mode === 'scheduled_digest') &&
      state.events.length === 0
    ) {
      return 'Select at least one subscribed event.'
    }

    if (
      (state.trigger_mode === 'schedule' || state.trigger_mode === 'scheduled_digest') &&
      !state.cron.trim()
    ) {
      return 'Cron schedule expression is required.'
    }

    if (state.trigger_mode === 'event' && state.debounce_ms > 0 && state.debounce_ms < 500) {
      return 'Debounce delay must be 0 (immediate) or at least 500 ms.'
    }

    const seenNames = new Set<string>()
    for (const row of state.headers) {
      const trimmed = row.name.trim()
      if (!trimmed && !row.value && !row.originalName) continue
      if (!trimmed) return 'Custom header name cannot be empty.'
      const lower = trimmed.toLowerCase()
      if (seenNames.has(lower)) return `Duplicate header name "${trimmed}".`
      seenNames.add(lower)
      if (!row.originalName && !row.value) {
        return `Header "${trimmed}" requires a value.`
      }
    }

    return null
  }

  static toCreateBody(state: WebhookDraftState): WebhookCreateBody {
    const headers: Record<string, string> = {}
    for (const row of state.headers) {
      const name = row.name.trim()
      if (!name) continue
      headers[name] = row.value
    }

    const retryPolicy = WebhookDraft.parseRetryPolicy(state)

    return {
      name: state.name.trim(),
      description: state.description.trim(),
      enabled: state.enabled,
      url: state.url.trim(),
      method: state.method,
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      secret:
        state.secretMode === 'none'
          ? null
          : state.secretMode === 'auto'
            ? 'auto'
            : state.secretValue.trim(),
      trigger_mode: state.trigger_mode,
      events: state.trigger_mode === 'schedule' ? [] : [...state.events],
      scopes: state.trigger_mode === 'schedule' ? [] : state.scopes,
      debounce_ms: state.trigger_mode === 'event' ? state.debounce_ms : 0,
      max_wait_ms: state.trigger_mode === 'event' && state.debounce_ms > 0 ? state.max_wait_ms : 0,
      schedule:
        state.trigger_mode === 'schedule' || state.trigger_mode === 'scheduled_digest'
          ? { cron: state.cron.trim(), timezone: state.timezone.trim() || 'UTC' }
          : null,
      data_mode: state.data_mode,
      ...(retryPolicy ? { retry_policy: retryPolicy } : {}),
    }
  }

  static toUpdateBody(original: WebhookView, state: WebhookDraftState): WebhookUpdateBody {
    const headerPatch = WebhookDraft.diffHeaders(original, state.headers)
    const retryPolicy = WebhookDraft.parseRetryPolicy(state) ?? {}

    return {
      name: state.name.trim(),
      description: state.description.trim(),
      enabled: state.enabled,
      url: state.url.trim(),
      method: state.method,
      ...(headerPatch ? { headers_mode: 'merge' as const, headers: headerPatch } : {}),
      trigger_mode: state.trigger_mode,
      events: state.trigger_mode === 'schedule' ? [] : [...state.events],
      scopes: state.trigger_mode === 'schedule' ? [] : state.scopes,
      debounce_ms: state.trigger_mode === 'event' ? state.debounce_ms : 0,
      max_wait_ms: state.trigger_mode === 'event' && state.debounce_ms > 0 ? state.max_wait_ms : 0,
      schedule:
        state.trigger_mode === 'schedule' || state.trigger_mode === 'scheduled_digest'
          ? { cron: state.cron.trim(), timezone: state.timezone.trim() || 'UTC' }
          : null,
      data_mode: state.data_mode,
      retry_policy: retryPolicy,
    }
  }

  private static diffHeaders(
    original: WebhookView,
    rows: WebhookHeaderRow[],
  ): Record<string, string | null> | null {
    const patch: Record<string, string | null> = {}
    const keptOriginals = new Set<string>()

    for (const row of rows) {
      const name = row.name.trim()
      if (!name) continue

      if (row.originalName) {
        if (row.originalName.toLowerCase() === name.toLowerCase()) {
          keptOriginals.add(row.originalName.toLowerCase())
          if (row.value !== '') {
            patch[name] = row.value
          }
        } else {
          // Existing header renamed: remove old key if a new value was provided.
          patch[row.originalName] = null
          if (row.value !== '') {
            patch[name] = row.value
          }
        }
      } else {
        patch[name] = row.value
      }
    }

    for (const old of original.headers) {
      if (!keptOriginals.has(old.name.toLowerCase()) && !(old.name in patch)) {
        patch[old.name] = null
      }
    }

    return Object.keys(patch).length > 0 ? patch : null
  }

  private static parseRetryPolicy(
    state: WebhookDraftState,
  ): { max_attempts?: number; timeout_ms?: number } | undefined {
    const out: { max_attempts?: number; timeout_ms?: number } = {}
    const attempts = state.max_attempts.trim()
    if (attempts !== '') {
      const n = Number(attempts)
      if (Number.isFinite(n) && n >= 1) out.max_attempts = Math.floor(n)
    }
    const timeout = state.timeout_ms.trim()
    if (timeout !== '') {
      const n = Number(timeout)
      if (Number.isFinite(n) && n >= 100) out.timeout_ms = Math.floor(n)
    }
    return Object.keys(out).length > 0 ? out : undefined
  }
}
