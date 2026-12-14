import { RefreshCw, XOctagon } from 'lucide-react'
import { Button } from '../../components/buttons/Button'
import { Pill } from '../../components/feedback/Pill'
import { Modal } from '../../components/modal/Modal'
import { ModalActions } from '../../components/modal/ModalActions'
import { ModalBody } from '../../components/modal/ModalBody'
import { ModalCopy } from '../../components/modal/ModalCopy'
import { ModalHeader } from '../../components/modal/ModalHeader'
import type { WebhookDeliveryView } from '../../api/types/webhook-delivery-view'
import { Formatters } from '../../utils/formatters'
import styles from './Webhooks.module.css'

function statusTone(status: WebhookDeliveryView['status']): 'ok' | 'warn' | 'bad' | 'muted' | 'accent' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed') return 'bad'
  if (status === 'retrying' || status === 'delivering') return 'warn'
  if (status === 'pending') return 'accent'
  return 'muted'
}

/**
 * Detailed delivery inspection modal with payload JSON, attempt history, and replay/cancel controls.
 */
export function WebhookDeliveryModal({
  delivery,
  canManage,
  busy,
  onReplay,
  onCancel,
  onClose,
}: {
  delivery: WebhookDeliveryView
  canManage: boolean
  busy: boolean
  onReplay: (deliveryId: string) => void
  onCancel: (deliveryId: string) => void
  onClose: () => void
}) {
  const canReplay = canManage
  const canCancel =
    canManage &&
    (delivery.status === 'pending' ||
      delivery.status === 'retrying' ||
      delivery.status === 'delivering')

  return (
    <Modal size="lg" onClose={onClose}>
      <ModalHeader>
        <ModalCopy>
          <h3>
            Delivery <span className={styles.mono}>{delivery.id}</span>
          </h3>
          <ModalBody>
            <div className={styles.pillGroup}>
              <Pill tone={statusTone(delivery.status)} dot>
                {delivery.status}
              </Pill>
              <Pill>{delivery.event}</Pill>
              <span className={styles.mutedText}>
                Attempts: {delivery.attempts}/{delivery.max_attempts}
              </span>
              {delivery.last_http_status !== null && (
                <span className={styles.mutedText}>HTTP {delivery.last_http_status}</span>
              )}
            </div>
          </ModalBody>
        </ModalCopy>
      </ModalHeader>

      <div className={styles.deliveryBody}>
        {delivery.last_error && (
          <div className="banner banner-bad">
            <span>{delivery.last_error}</span>
          </div>
        )}

        <div className={styles.field}>
          <span className={styles.label}>
            Payload Envelope {delivery.payload_truncated ? '(truncated)' : ''}
          </span>
          <pre className={styles.codeBlock}>{JSON.stringify(delivery.payload, null, 2)}</pre>
        </div>

        {delivery.history.length > 0 && (
          <div className={styles.field}>
            <span className={styles.label}>Attempt History</span>
            <div className={styles.attemptList}>
              {delivery.history.map((att) => (
                <div key={att.attempt} className={styles.attemptCard}>
                  <div className={styles.attemptHead}>
                    <strong>Attempt #{att.attempt}</strong>
                    <span className={styles.mutedText}>
                      {Formatters.shortDate(att.started_at)} · {att.duration_ms} ms
                      {att.http_status !== null ? ` · HTTP ${att.http_status}` : ''}
                    </span>
                  </div>
                  {att.error && <div className={styles.mutedText}>Error: {att.error}</div>}
                  {att.response_snippet && (
                    <pre className={styles.codeBlock}>{att.response_snippet}</pre>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ModalActions>
        {canCancel && (
          <Button
            type="button"
            variant="danger"
            disabled={busy}
            onClick={() => onCancel(delivery.id)}
          >
            <XOctagon size={14} /> Cancel delivery
          </Button>
        )}
        {canReplay && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => onReplay(delivery.id)}
          >
            <RefreshCw size={14} /> Replay
          </Button>
        )}
        <Button type="button" variant="primary" onClick={onClose}>
          Close
        </Button>
      </ModalActions>
    </Modal>
  )
}
