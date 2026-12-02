import type { WebhookEventDomain, WebhookEventSubscription } from '@silo/shared/webhook-event'
import { WebhookEvents } from '@silo/shared/webhook-events'
import styles from './Webhooks.module.css'

/**
 * Grouped event subscription picker supporting `*`, `<domain>.*`, and concrete events.
 */
export function WebhookEventsPicker({
  value,
  disabled,
  onChange,
}: {
  value: WebhookEventSubscription[]
  disabled?: boolean
  onChange: (next: WebhookEventSubscription[]) => void
}) {
  const selected = new Set<WebhookEventSubscription>(value)
  const hasGlobal = selected.has(WebhookEvents.Wildcard)

  const toggleGlobal = (checked: boolean) => {
    if (checked) {
      onChange([WebhookEvents.Wildcard])
    } else {
      onChange([])
    }
  }

  const toggleDomainWildcard = (domain: WebhookEventDomain, checked: boolean) => {
    const wildcard = `${domain}.*` as WebhookEventSubscription
    const next = value.filter((item) => {
      if (item === WebhookEvents.Wildcard) return false
      if (item === wildcard) return false
      return !item.startsWith(`${domain}.`)
    })
    if (checked) next.push(wildcard)
    onChange(WebhookEvents.normalizeSubscriptions(next))
  }

  const toggleEvent = (eventName: WebhookEventSubscription, checked: boolean) => {
    const next = new Set<WebhookEventSubscription>(
      value.filter((item) => item !== WebhookEvents.Wildcard),
    )
    if (checked) {
      next.add(eventName)
    } else {
      next.delete(eventName)
    }
    onChange(next.size === 0 ? [] : WebhookEvents.normalizeSubscriptions([...next]))
  }

  return (
    <div className={styles.domainList}>
      <label className={styles.checkboxRow}>
        <input
          type="checkbox"
          disabled={disabled}
          checked={hasGlobal}
          onChange={(e) => toggleGlobal(e.target.checked)}
        />
        <span>
          All events (<code className={styles.mono}>*</code>)
        </span>
      </label>

      {!hasGlobal &&
        WebhookEvents.Domains.map((domain) => {
          const domainWildcard = `${domain}.*` as WebhookEventSubscription
          const domainWildcardSelected = selected.has(domainWildcard)
          const events = WebhookEvents.Catalog.filter((item) => item.domain === domain)
          return (
            <div key={domain} className={styles.domainBox}>
              <div className={styles.domainHeader}>
                <span className={styles.domainName}>{domain}</span>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={domainWildcardSelected}
                    onChange={(e) => toggleDomainWildcard(domain, e.target.checked)}
                  />
                  <span className={styles.mutedText}>
                    All {domain} (<code className={styles.mono}>{domainWildcard}</code>)
                  </span>
                </label>
              </div>
              <div className={styles.eventGrid}>
                {events.map((ev) => {
                  const checked = domainWildcardSelected || selected.has(ev.name)
                  return (
                    <label key={ev.name} className={styles.eventOption}>
                      <input
                        type="checkbox"
                        disabled={disabled || domainWildcardSelected}
                        checked={checked}
                        onChange={(e) => toggleEvent(ev.name, e.target.checked)}
                      />
                      <span className={styles.eventMeta}>
                        <span className={styles.mono}>{ev.name}</span>
                        <span className={styles.eventDesc}>{ev.description}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )
        })}
    </div>
  )
}
