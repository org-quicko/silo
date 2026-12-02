import { CronExpression } from '@silo/shared/cron-expression'
import { Button } from '../../components/buttons/Button'
import styles from './Webhooks.module.css'

const CRON_PRESETS: Array<{ label: string; cron: string }> = [
  { label: 'Every 5 minutes', cron: '*/5 * * * *' },
  { label: 'Hourly', cron: '0 * * * *' },
  { label: 'Daily 09:00', cron: '0 9 * * *' },
  { label: 'Weekly Monday', cron: '0 9 * * 1' },
]

/**
 * Cron schedule + IANA timezone editor with live next-5-runs preview.
 */
export function WebhookScheduleEditor({
  cron,
  timezone,
  disabled,
  onChange,
}: {
  cron: string
  timezone: string
  disabled?: boolean
  onChange: (next: { cron: string; timezone: string }) => void
}) {
  let runs: string[] = []
  let parseError = ''
  try {
    runs = CronExpression.parse(cron, timezone || 'UTC')
      .nextRuns(5)
      .map((date) => date.toISOString())
  } catch (caught: unknown) {
    parseError = caught instanceof Error ? caught.message : String(caught)
  }

  return (
    <div>
      {!disabled && (
        <div className={styles.presets}>
          {CRON_PRESETS.map((preset) => (
            <Button
              key={preset.cron}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onChange({ cron: preset.cron, timezone })}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      )}

      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <label className={styles.label}>Cron expression (5-field POSIX or macro)</label>
          <input
            type="text"
            className={`${styles.input} ${styles.mono}`}
            disabled={disabled}
            value={cron}
            placeholder="0 9 * * *"
            onChange={(e) => onChange({ cron: e.target.value, timezone })}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label}>IANA Timezone</label>
          <input
            type="text"
            className={`${styles.input} ${styles.mono}`}
            disabled={disabled}
            value={timezone}
            placeholder="UTC"
            onChange={(e) => onChange({ cron, timezone: e.target.value })}
          />
        </div>
      </div>

      {parseError ? (
        <div className="banner banner-bad">
          <span>{parseError}</span>
        </div>
      ) : (
        <div className={styles.field}>
          <span className={styles.label}>Next 5 scheduled runs (UTC timestamps)</span>
          <ul className={styles.runsList}>
            {runs.map((iso) => (
              <li key={iso}>{iso}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
