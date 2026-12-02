import { describe, expect, test } from 'bun:test'
import type { WebhookView } from '../../api/types/webhook-view'
import { WebhookDraft } from './webhook-draft'

describe('WebhookDraft', () => {
  test('empty prefills scope filters when provided and validates required fields', () => {
    const blank = WebhookDraft.empty({ project: 'blog', env: 'prod', collection: '*' })
    expect(blank.scopes).toEqual([{ project: 'blog', env: 'prod', collection: '*' }])
    expect(WebhookDraft.validate(blank, true)).toBe('Webhook name is required.')

    blank.name = 'Deploy'
    blank.url = 'ftp://bad.example.com'
    expect(WebhookDraft.validate(blank, true)).toBe('Target URL must use http:// or https://')

    blank.url = 'https://hooks.example.com/deploy'
    expect(WebhookDraft.validate(blank, true)).toBeNull()

    const body = WebhookDraft.toCreateBody(blank)
    expect(body.secret).toBe('auto')
    expect(body.scopes).toEqual([{ project: 'blog', env: 'prod', collection: '*' }])
    expect(body.events).toEqual(['entry.created', 'entry.updated', 'entry.deleted'])
  })

  test('toUpdateBody produces merge header patches preserving untouched masked headers and deleting removed ones', () => {
    const original: WebhookView = {
      id: 'wh_1',
      rev: 2,
      name: 'Hook',
      description: 'desc',
      enabled: true,
      url: 'https://hooks.example.com/a',
      method: 'POST',
      headers: [
        { name: 'X-Keep', masked_value: '••••1234' },
        { name: 'X-Delete', masked_value: '••••5678' },
        { name: 'X-Rotate', masked_value: '••••9012' },
      ],
      has_secret: true,
      secret_prefix: 'whsec_ab',
      trigger_mode: 'event',
      events: ['entry.created'],
      scopes: [],
      debounce_ms: 0,
      max_wait_ms: 0,
      schedule: null,
      data_mode: 'raw',
      retry_policy: { max_attempts: 3 },
      created_at: '2026-11-30T00:00:00.000Z',
      updated_at: '2026-11-30T00:00:00.000Z',
    }

    const draft = WebhookDraft.fromView(original)
    // Remove X-Delete, rotate X-Rotate, leave X-Keep untouched (empty value), and add X-New
    draft.headers = [
      draft.headers[0], // X-Keep untouched
      { ...draft.headers[2], value: 'new-token-value' }, // X-Rotate replaced
      {
        id: 'hdr_new',
        name: 'X-New',
        maskedValue: null,
        value: 'added-val',
        originalName: null,
      },
    ]

    expect(WebhookDraft.validate(draft, false)).toBeNull()
    const patch = WebhookDraft.toUpdateBody(original, draft)
    expect(patch.headers_mode).toBe('merge')
    expect(patch.headers).toEqual({
      'X-Rotate': 'new-token-value',
      'X-New': 'added-val',
      'X-Delete': null,
    })
  })
})
