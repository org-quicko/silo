import { Plus, Trash2 } from 'lucide-react'
import { Button } from '../../components/buttons/Button'
import type {
  WebhookDataMode,
  WebhookHttpMethod,
  WebhookTriggerMode,
} from '../../api/types/webhook-view'
import { WebhookDraft, type WebhookDraftState } from './webhook-draft'
import { WebhookEventsPicker } from './WebhookEventsPicker'
import { WebhookScheduleEditor } from './WebhookScheduleEditor'
import { WebhookScopePicker } from './WebhookScopePicker'
import styles from './Webhooks.module.css'

/**
 * Shared create/edit webhook configuration form (D116).
 */
export function WebhookForm({
  draft,
  isCreate,
  disabled,
  busy,
  error,
  projects,
  environments,
  submitLabel,
  onChange,
  onSubmit,
  onCancel,
}: {
  draft: WebhookDraftState
  isCreate: boolean
  disabled?: boolean
  busy: boolean
  error: string
  projects: string[]
  environments: string[]
  submitLabel: string
  onChange: (next: WebhookDraftState) => void
  onSubmit: () => void
  onCancel?: () => void
}) {
  const patch = (partial: Partial<WebhookDraftState>) => {
    onChange({ ...draft, ...partial })
  }

  const addHeaderRow = () => {
    patch({
      headers: [
        ...draft.headers,
        { id: WebhookDraft.newRowId(), name: '', maskedValue: null, value: '', originalName: null },
      ],
    })
  }

  const updateHeader = (id: string, key: 'name' | 'value', nextVal: string) => {
    patch({
      headers: draft.headers.map((row) => (row.id === id ? { ...row, [key]: nextVal } : row)),
    })
  }

  const removeHeader = (id: string) => {
    patch({ headers: draft.headers.filter((row) => row.id !== id) })
  }

  return (
    <form
      className={styles.formGrid}
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      {error && (
        <div className="banner banner-bad">
          <span>{error}</span>
        </div>
      )}

      <div className={styles.cardSection}>
        <h3 className={styles.sectionTitle}>General & Destination</h3>
        <p className={styles.sectionHint}>
          Where silo sends signed JSON notifications and how this webhook appears in the list.
        </p>

        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label className={styles.label}>Name</label>
            <input
              type="text"
              className={styles.input}
              disabled={disabled || busy}
              value={draft.name}
              placeholder="Production deploy hook"
              onChange={(e) => patch({ name: e.target.value })}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label}>HTTP Method</label>
            <select
              className={styles.select}
              disabled={disabled || busy}
              value={draft.method}
              onChange={(e) => patch({ method: e.target.value as WebhookHttpMethod })}
            >
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
            </select>
          </div>
        </div>

        <div className={styles.field}>
          <label className={styles.label}>Endpoint URL</label>
          <input
            type="url"
            className={`${styles.input} ${styles.mono}`}
            disabled={disabled || busy}
            value={draft.url}
            placeholder="https://example.com/webhooks/silo"
            onChange={(e) => patch({ url: e.target.value })}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label}>Description</label>
          <input
            type="text"
            className={styles.input}
            disabled={disabled || busy}
            value={draft.description}
            placeholder="Optional note for teammates"
            onChange={(e) => patch({ description: e.target.value })}
          />
        </div>

        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            disabled={disabled || busy}
            checked={draft.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
          />
          <span>Enabled (receives events and scheduled runs)</span>
        </label>
      </div>

      <div className={styles.cardSection}>
        <h3 className={styles.sectionTitle}>Trigger & Delivery Mode</h3>
        <p className={styles.sectionHint}>
          Trigger on CMS actions immediately, debounce bursts into a digest, or run on a cron
          schedule.
        </p>

        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label className={styles.label}>Trigger mode</label>
            <select
              className={styles.select}
              disabled={disabled || busy}
              value={draft.trigger_mode}
              onChange={(e) => patch({ trigger_mode: e.target.value as WebhookTriggerMode })}
            >
              <option value="event">Event-driven (action trigger)</option>
              <option value="schedule">Cron schedule (time-based)</option>
              <option value="scheduled_digest">Scheduled digest (batched events on cron)</option>
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Entry payload mode</label>
            <select
              className={styles.select}
              disabled={disabled || busy}
              value={draft.data_mode}
              onChange={(e) => patch({ data_mode: e.target.value as WebhookDataMode })}
            >
              <option value="raw">Raw entry document</option>
              <option value="resolved">Resolved (media URLs & variables substituted)</option>
              <option value="metadata">Metadata only (id, rev, timestamps)</option>
            </select>
          </div>
        </div>

        {draft.trigger_mode === 'event' && (
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label}>Debounce delay ms (0 = immediate)</label>
              <input
                type="number"
                min={0}
                max={300000}
                step={100}
                className={styles.input}
                disabled={disabled || busy}
                value={draft.debounce_ms}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0)
                  patch({
                    debounce_ms: val,
                    max_wait_ms:
                      val > 0 && draft.max_wait_ms < val ? Math.min(val * 5, 300000) : draft.max_wait_ms,
                  })
                }}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Max wait ms (flush ceiling while debouncing)</label>
              <input
                type="number"
                min={0}
                max={3600000}
                step={500}
                className={styles.input}
                disabled={disabled || busy || draft.debounce_ms === 0}
                value={draft.debounce_ms === 0 ? 0 : draft.max_wait_ms}
                onChange={(e) => patch({ max_wait_ms: Math.max(0, Number(e.target.value) || 0) })}
              />
            </div>
          </div>
        )}

        {(draft.trigger_mode === 'schedule' || draft.trigger_mode === 'scheduled_digest') && (
          <WebhookScheduleEditor
            cron={draft.cron}
            timezone={draft.timezone}
            disabled={disabled || busy}
            onChange={(sched) => patch({ cron: sched.cron, timezone: sched.timezone })}
          />
        )}
      </div>

      {draft.trigger_mode !== 'schedule' && (
        <>
          <div className={styles.cardSection}>
            <h3 className={styles.sectionTitle}>Subscribed Events</h3>
            <p className={styles.sectionHint}>
              Choose which CMS domain actions fire this webhook.
            </p>
            <WebhookEventsPicker
              value={draft.events}
              disabled={disabled || busy}
              onChange={(events) => patch({ events })}
            />
          </div>

          <div className={styles.cardSection}>
            <h3 className={styles.sectionTitle}>Scope Filters</h3>
            <p className={styles.sectionHint}>
              Restrict event matching to specific projects, environments, or collections.
            </p>
            <WebhookScopePicker
              scopes={draft.scopes}
              projects={projects}
              environments={environments}
              disabled={disabled || busy}
              onChange={(scopes) => patch({ scopes })}
            />
          </div>
        </>
      )}

      <div className={styles.cardSection}>
        <h3 className={styles.sectionTitle}>Custom Headers, Signing & Retry Policy</h3>
        <p className={styles.sectionHint}>
          Outbound header values are write-only and masked when saved. Leave an existing masked
          header value empty to preserve it unchanged.
        </p>

        {isCreate && (
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label}>HMAC Signing Secret</label>
              <select
                className={styles.select}
                disabled={disabled || busy}
                value={draft.secretMode}
                onChange={(e) =>
                  patch({ secretMode: e.target.value as WebhookDraftState['secretMode'] })
                }
              >
                <option value="auto">Auto-generate signing secret (whsec_...)</option>
                <option value="custom">Provide custom secret (min 16 chars)</option>
                <option value="none">No signing secret</option>
              </select>
            </div>

            {draft.secretMode === 'custom' && (
              <div className={styles.field}>
                <label className={styles.label}>Custom Secret</label>
                <input
                  type="password"
                  className={styles.input}
                  disabled={disabled || busy}
                  value={draft.secretValue}
                  placeholder="At least 16 characters"
                  onChange={(e) => patch({ secretValue: e.target.value })}
                />
              </div>
            )}
          </div>
        )}

        <div className={styles.field}>
          <span className={styles.label}>Custom Headers</span>
          {draft.headers.map((row) => (
            <div key={row.id} className={styles.headerRow}>
              <input
                type="text"
                className={`${styles.input} ${styles.mono}`}
                disabled={disabled || busy}
                placeholder="Header-Name"
                value={row.name}
                onChange={(e) => updateHeader(row.id, 'name', e.target.value)}
              />
              <input
                type="password"
                className={styles.input}
                disabled={disabled || busy}
                placeholder={
                  row.maskedValue ? `Saved (${row.maskedValue}) — type to replace` : 'Header value'
                }
                value={row.value}
                onChange={(e) => updateHeader(row.id, 'value', e.target.value)}
              />
              <Button
                type="button"
                variant="dangerGhost"
                size="sm"
                disabled={disabled || busy}
                onClick={() => removeHeader(row.id)}
              >
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
          {!disabled && (
            <div>
              <Button type="button" variant="secondary" size="sm" onClick={addHeaderRow}>
                <Plus size={13} /> Add header
              </Button>
            </div>
          )}
        </div>

        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label className={styles.label}>Max attempts override (optional)</label>
            <input
              type="number"
              min={1}
              max={20}
              className={styles.input}
              disabled={disabled || busy}
              placeholder="Server default"
              value={draft.max_attempts}
              onChange={(e) => patch({ max_attempts: e.target.value })}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label}>Request timeout ms override (optional)</label>
            <input
              type="number"
              min={500}
              max={60000}
              className={styles.input}
              disabled={disabled || busy}
              placeholder="Server default"
              value={draft.timeout_ms}
              onChange={(e) => patch({ timeout_ms: e.target.value })}
            />
          </div>
        </div>
      </div>

      {!disabled && (
        <div className={styles.footerBar}>
          {onCancel && (
            <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Saving…' : submitLabel}
          </Button>
        </div>
      )}
    </form>
  )
}
