import { Eye, RefreshCw, XOctagon } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/silo-api'
import type { WebhookDeliveryView } from '../../api/types/webhook-delivery-view'
import type { WebhookDeliveryStatus } from '../../api/types/webhook-view'
import { Button } from '../../components/buttons/Button'
import table from '../../components/data/DataTable.module.css'
import { Pill } from '../../components/feedback/Pill'
import { Formatters } from '../../utils/formatters'
import { ToastManager } from '../../utils/toast-manager'
import { WebhookDeliveryModal } from './WebhookDeliveryModal'
import styles from './Webhooks.module.css'

const PAGE_SIZE = 25

function statusTone(status: WebhookDeliveryStatus): 'ok' | 'warn' | 'bad' | 'muted' | 'accent' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed') return 'bad'
  if (status === 'retrying' || status === 'delivering') return 'warn'
  if (status === 'pending') return 'accent'
  return 'muted'
}

/**
 * Paginated delivery log tab for a webhook, with status filter, inspect modal, replay, and cancel.
 */
export function WebhookDeliveriesTab({
  url,
  apiKey,
  webhookId,
  canManage,
  refreshToken,
}: {
  url: string
  apiKey: string
  webhookId: string
  canManage: boolean
  refreshToken: number
}) {
  const [items, setItems] = useState<WebhookDeliveryView[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [statusFilter, setStatusFilter] = useState<WebhookDeliveryStatus | ''>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<WebhookDeliveryView | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    api.webhooks
      .listDeliveries(url, apiKey, webhookId, {
        ...(statusFilter ? { status: statusFilter } : {}),
        limit: PAGE_SIZE,
        offset,
      })
      .then((res) => {
        setItems(res.items)
        setTotal(res.total)
      })
      .catch((caught: unknown) => {
        setItems([])
        setError(caught instanceof Error ? caught.message : 'Failed to load deliveries')
      })
      .finally(() => setLoading(false))
  }, [url, apiKey, webhookId, statusFilter, offset, refreshToken])

  useEffect(() => {
    load()
  }, [load])

  const replay = async (deliveryId: string) => {
    setActionBusy(true)
    try {
      const next = await api.webhooks.replayDelivery(url, apiKey, webhookId, deliveryId)
      ToastManager.show(`Queued replay delivery ${next.id}`)
      setSelected(null)
      load()
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Replay failed')
    } finally {
      setActionBusy(false)
    }
  }

  const cancel = async (deliveryId: string) => {
    setActionBusy(true)
    try {
      const updated = await api.webhooks.cancelDelivery(url, apiKey, webhookId, deliveryId)
      ToastManager.show(`Cancelled delivery ${deliveryId}`)
      setSelected(updated)
      load()
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Cancel failed')
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div>
      <div className={styles.toolbar}>
        <select
          className={styles.filterSelect}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as WebhookDeliveryStatus | '')
            setOffset(0)
          }}
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="delivering">Delivering</option>
          <option value="retrying">Retrying</option>
          <option value="succeeded">Succeeded</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <Button type="button" variant="secondary" size="sm" onClick={load} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </Button>
      </div>

      {error && (
        <div className="banner banner-bad">
          <span>{error}</span>
        </div>
      )}

      <div className={`card ${table.stacked} ${styles.tableWrap}`}>
        <div className={`${table.header} ${table.table} ${styles.deliveryCols}`}>
          <span>Event</span>
          <span>Status</span>
          <span>HTTP</span>
          <span>Attempts</span>
          <span>Timestamp</span>
          <span />
        </div>
        {items.map((delivery) => {
          const canCancel =
            canManage &&
            (delivery.status === 'pending' ||
              delivery.status === 'retrying' ||
              delivery.status === 'delivering')
          return (
            <div key={delivery.id} className={`${table.row} ${styles.deliveryCols}`}>
              <div className={`${table.cell} ${styles.mono}`}>{delivery.event}</div>
              <div data-label="Status" className={table.cell}>
                <Pill tone={statusTone(delivery.status)} dot>
                  {delivery.status}
                </Pill>
              </div>
              <div data-label="HTTP" className={`${table.cell} ${styles.mono}`}>
                {delivery.last_http_status ?? '—'}
              </div>
              <div data-label="Attempts" className={table.cell}>
                {delivery.attempts}/{delivery.max_attempts}
              </div>
              <div data-label="Timestamp" className={styles.mutedText + ' ' + table.cell}>
                {Formatters.shortDate(delivery.created_at)}
              </div>
              <div className={`${table.cell} ${styles.actions}`}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setSelected(delivery)}
                >
                  <Eye size={13} /> Inspect
                </Button>
                {canCancel && (
                  <Button
                    type="button"
                    variant="dangerGhost"
                    size="sm"
                    disabled={actionBusy}
                    onClick={() => cancel(delivery.id)}
                    title="Cancel pending delivery"
                  >
                    <XOctagon size={13} />
                  </Button>
                )}
              </div>
            </div>
          )
        })}
        {!loading && !error && items.length === 0 && (
          <div className={styles.empty}>No deliveries recorded yet.</div>
        )}
      </div>

      {total > PAGE_SIZE && (
        <div className={styles.footerBar}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            Previous
          </Button>
          <span className={styles.mutedText}>
            Showing {offset + 1}–{Math.min(offset + items.length, total)} of {total}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            Next
          </Button>
        </div>
      )}

      {selected && (
        <WebhookDeliveryModal
          delivery={selected}
          canManage={canManage}
          busy={actionBusy}
          onReplay={replay}
          onCancel={cancel}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
