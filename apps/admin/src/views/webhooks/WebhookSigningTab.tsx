import { KeyRound, ShieldOff } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../api/silo-api'
import type { WebhookView } from '../../api/types/webhook-view'
import { Button } from '../../components/buttons/Button'
import { Pill } from '../../components/feedback/Pill'
import { ToastManager } from '../../utils/toast-manager'
import { WebhookSecretModal } from './WebhookSecretModal'
import styles from './Webhooks.module.css'

/**
 * Webhook signing status, secret rotation/removal, and signature verification guide.
 */
export function WebhookSigningTab({
  url,
  apiKey,
  webhook,
  canManage,
  onUpdated,
}: {
  url: string
  apiKey: string
  webhook: WebhookView
  canManage: boolean
  onUpdated: (next: WebhookView) => void
}) {
  const [customSecret, setCustomSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null)

  const rotate = async (body: { secret?: string; clear?: boolean }) => {
    setBusy(true)
    try {
      const res = await api.webhooks.rotateSecret(url, apiKey, webhook.id, body)
      onUpdated(res.webhook)
      setCustomSecret('')
      if (res.secret) {
        setRevealedSecret(res.secret)
      } else {
        ToastManager.show(body.clear ? 'Signing secret cleared' : 'Signing secret updated')
      }
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Failed to update signing secret')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.cardSection}>
        <h3 className={styles.sectionTitle}>HMAC-SHA256 Signing Secret</h3>
        <p className={styles.sectionHint}>
          Every signed request includes <code className={styles.mono}>Silo-Webhook-Timestamp</code>{' '}
          and <code className={styles.mono}>Silo-Webhook-Signature</code> computed as{' '}
          <code className={styles.mono}>sha256=&lt;hex&gt;</code> over{' '}
          <code className={styles.mono}>{'${timestamp}.${rawBody}'}</code>.
        </p>

        <div className={styles.pillGroup}>
          <Pill tone={webhook.has_secret ? 'ok' : 'muted'} dot>
            {webhook.has_secret ? 'Signing enabled' : 'Unsigned'}
          </Pill>
          {webhook.secret_prefix && (
            <span className={`${styles.mutedText} ${styles.mono}`}>
              Prefix: {webhook.secret_prefix}…
            </span>
          )}
        </div>

        {canManage && (
          <div className={styles.formGrid}>
            <div className={styles.pillGroup}>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => rotate({})}
              >
                <KeyRound size={14} /> Rotate (auto-generate)
              </Button>

              {webhook.has_secret && (
                <Button
                  type="button"
                  variant="dangerGhost"
                  disabled={busy}
                  onClick={() => rotate({ clear: true })}
                >
                  <ShieldOff size={14} /> Clear secret
                </Button>
              )}
            </div>

            <div className={styles.field}>
              <label className={styles.label}>Set explicit secret (min 16 chars)</label>
              <div className={styles.headerRow}>
                <input
                  type="password"
                  className={styles.input}
                  disabled={busy}
                  value={customSecret}
                  placeholder="Enter new signing secret"
                  onChange={(e) => setCustomSecret(e.target.value)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || customSecret.trim().length < 16}
                  onClick={() => rotate({ secret: customSecret.trim() })}
                >
                  Apply secret
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className={styles.cardSection}>
        <h3 className={styles.sectionTitle}>Receiver Verification Example (Node / Bun)</h3>
        <pre className={styles.codeBlock}>{`import { createHmac, timingSafeEqual } from 'node:crypto'

export function verifySiloWebhook(rawBody: string, headers: Headers, secret: string): boolean {
  const ts = headers.get('silo-webhook-timestamp')
  const sig = headers.get('silo-webhook-signature')
  if (!ts || !sig) return false
  const expected = 'sha256=' + createHmac('sha256', secret).update(\`\${ts}.\${rawBody}\`).digest('hex')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}`}</pre>
      </div>

      {revealedSecret && (
        <WebhookSecretModal
          title="New webhook signing secret"
          webhookName={webhook.name}
          secret={revealedSecret}
          onClose={() => setRevealedSecret(null)}
        />
      )}
    </div>
  )
}
