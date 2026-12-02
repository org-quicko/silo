import { Claims } from '@silo/shared/claims'
import { ExternalLink, Plus, Send, Trash2, Webhook } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/silo-api'
import type { WebhookTriggerMode, WebhookView } from '../../api/types/webhook-view'
import { Button } from '../../components/buttons/Button'
import table from '../../components/data/DataTable.module.css'
import { Pill } from '../../components/feedback/Pill'
import { Modal } from '../../components/modal/Modal'
import { ModalActions } from '../../components/modal/ModalActions'
import { ModalBody } from '../../components/modal/ModalBody'
import { ModalCopy } from '../../components/modal/ModalCopy'
import { ModalHeader } from '../../components/modal/ModalHeader'
import { ModalIcon } from '../../components/modal/ModalIcon'
import { Breadcrumb } from '../../components/navigation/Breadcrumb'
import { Routes } from '../../router/routes'
import { router } from '../../router/router'
import { ToastManager } from '../../utils/toast-manager'
import { SettingsPageHead } from '../settings/parts/SettingsPageHead'
import { TopBar } from '../shell/TopBar'
import styles from './Webhooks.module.css'

function triggerSummary(hook: WebhookView): string {
  if (hook.trigger_mode === 'schedule') {
    return hook.schedule ? `cron: ${hook.schedule.cron}` : 'schedule'
  }
  const ev = hook.events.length === 1 ? hook.events[0] : `${hook.events.length} events`
  if (hook.trigger_mode === 'scheduled_digest') {
    return `${ev} · digest (${hook.schedule?.cron ?? 'cron'})`
  }
  if (hook.debounce_ms > 0) return `${ev} · ${hook.debounce_ms}ms debounce`
  return ev
}

function scopeSummary(hook: WebhookView): string {
  if (hook.scopes.length === 0) return 'all scopes'
  return hook.scopes
    .map((s) => [s.project || '*', s.env || '*', s.collection || '*'].join('/'))
    .join(', ')
}

/**
 * Server Settings -> Webhooks list page (D116).
 */
export function WebhooksView({
  serverId,
  serverName,
  url,
  apiKey,
  claims,
  initialProject,
  initialEnv,
  initialCollection,
}: {
  serverId: string
  serverName: string
  url: string
  apiKey: string
  claims: string[]
  initialProject?: string
  initialEnv?: string
  initialCollection?: string
}) {
  const [items, setItems] = useState<WebhookView[]>([])
  const [search, setSearch] = useState('')
  const [triggerFilter, setTriggerFilter] = useState<WebhookTriggerMode | ''>('')
  const [enabledFilter, setEnabledFilter] = useState<'all' | 'true' | 'false'>('all')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [toDelete, setToDelete] = useState<WebhookView | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const canManage = Claims.has(claims, Claims.WebhooksManage)

  const load = useCallback(() => {
    setLoading(true)
    setLoadError('')
    api.webhooks
      .list(url, apiKey, {
        ...(search.trim() ? { q: search.trim() } : {}),
        ...(triggerFilter ? { trigger: triggerFilter } : {}),
        ...(enabledFilter !== 'all' ? { enabled: enabledFilter === 'true' } : {}),
        ...(initialProject ? { project: initialProject } : {}),
        ...(initialEnv ? { env: initialEnv } : {}),
        ...(initialCollection ? { collection: initialCollection } : {}),
        limit: 100,
      })
      .then((res) => setItems(res.items))
      .catch((caught: unknown) => {
        setItems([])
        setLoadError(caught instanceof Error ? caught.message : 'Failed to load webhooks')
      })
      .finally(() => setLoading(false))
  }, [url, apiKey, search, triggerFilter, enabledFilter, initialProject, initialEnv, initialCollection])

  useEffect(() => {
    load()
  }, [load])

  const sendTest = async (hook: WebhookView) => {
    setBusyId(hook.id)
    try {
      const res = await api.webhooks.test(url, apiKey, hook.id)
      ToastManager.show(
        res.status === 'succeeded'
          ? `Test sent to "${hook.name}" (HTTP ${res.last_http_status ?? 200})`
          : `Test to "${hook.name}" ${res.status}`,
      )
      load()
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Test delivery failed')
    } finally {
      setBusyId(null)
    }
  }

  const remove = async () => {
    if (!toDelete) return
    try {
      await api.webhooks.delete(url, apiKey, toDelete.id)
      ToastManager.show(`Deleted webhook "${toDelete.name}"`)
      setToDelete(null)
      load()
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Failed to delete webhook')
    }
  }

  return (
    <>
      <TopBar />
      <div className="content">
        <Breadcrumb crumbs={[{ label: serverName }, { label: 'Webhooks' }]} />
        <SettingsPageHead
          title="Webhooks"
          sub="Notify external systems with signed JSON payloads on CMS actions or cron schedules."
          actions={
            canManage && (
              <Button
                variant="primary"
                onClick={() =>
                  router.navigate(
                    Routes.webhookNew(serverId, {
                      project: initialProject,
                      env: initialEnv,
                      collection: initialCollection,
                    }),
                  )
                }
              >
                <Plus size={14} /> New webhook
              </Button>
            )
          }
        />

        {(initialProject || initialEnv || initialCollection) && (
          <div className="banner">
            <span>
              Filtered by scope:{' '}
              <code className={styles.mono}>
                {[initialProject || '*', initialEnv || '*', initialCollection || '*'].join('/')}
              </code>
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => router.navigate(Routes.serverSettings(serverId, 'webhooks'))}
            >
              Clear filter
            </Button>
          </div>
        )}

        <div className={styles.toolbar}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Filter by name or URL…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className={styles.filterSelect}
            value={triggerFilter}
            onChange={(e) => setTriggerFilter(e.target.value as WebhookTriggerMode | '')}
          >
            <option value="">All triggers</option>
            <option value="event">Event</option>
            <option value="schedule">Schedule</option>
            <option value="scheduled_digest">Scheduled digest</option>
          </select>
          <select
            className={styles.filterSelect}
            value={enabledFilter}
            onChange={(e) => setEnabledFilter(e.target.value as 'all' | 'true' | 'false')}
          >
            <option value="all">All states</option>
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </div>

        {loadError && (
          <div className="banner banner-bad">
            <span>{loadError}</span>
            <Button type="button" variant="secondary" size="sm" onClick={load}>
              Retry
            </Button>
          </div>
        )}

        <div className={`card ${styles.tableWrap}`}>
          <div className={`${table.header} ${table.table} ${styles.webhookCols}`}>
            <span>Webhook</span>
            <span>Trigger</span>
            <span>Scopes</span>
            <span>Status</span>
            <span />
          </div>
          {items.map((hook) => (
            <div key={hook.id} className={`${table.row} ${styles.webhookCols}`}>
              <div className={`${table.cell} ${styles.nameCell}`}>
                <span className={styles.hookName}>{hook.name}</span>
                <span className={styles.hookUrl}>
                  {hook.method} {hook.url}
                </span>
              </div>
              <div className={`${table.cell} ${styles.mono}`} title={triggerSummary(hook)}>
                {triggerSummary(hook)}
              </div>
              <div className={`${table.cell} ${styles.mono}`} title={scopeSummary(hook)}>
                {scopeSummary(hook)}
              </div>
              <div className={table.cell}>
                <Pill tone={hook.enabled ? 'ok' : 'muted'} dot>
                  {hook.enabled ? 'enabled' : 'disabled'}
                </Pill>
              </div>
              <div className={`${table.cell} ${styles.actions}`}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => router.navigate(Routes.webhook(serverId, hook.id))}
                >
                  <ExternalLink size={13} /> Open
                </Button>
                {canManage && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyId === hook.id}
                      onClick={() => sendTest(hook)}
                      title="Send webhook.test"
                    >
                      <Send size={13} />
                    </Button>
                    <Button
                      type="button"
                      variant="dangerGhost"
                      size="sm"
                      onClick={() => setToDelete(hook)}
                      title="Delete webhook"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
          {!loading && !loadError && items.length === 0 && (
            <div className={styles.empty}>
              <Webhook size={20} />
              <span>No webhooks configured yet.</span>
            </div>
          )}
        </div>
      </div>

      {toDelete && (
        <Modal onClose={() => setToDelete(null)}>
          <ModalHeader>
            <ModalIcon tone="bad">
              <Webhook size={20} />
            </ModalIcon>
            <ModalCopy>
              <h3>Delete webhook?</h3>
              <ModalBody>
                <b>{toDelete.name}</b> will stop firing immediately and pending deliveries will be
                cancelled.
              </ModalBody>
            </ModalCopy>
          </ModalHeader>
          <ModalActions>
            <Button type="button" variant="secondary" onClick={() => setToDelete(null)}>
              Cancel
            </Button>
            <Button type="button" variant="danger" onClick={remove}>
              Delete webhook
            </Button>
          </ModalActions>
        </Modal>
      )}
    </>
  )
}
