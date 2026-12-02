import { Claims } from '@silo/shared/claims'
import { Play, Send, Trash2, Webhook } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/silo-api'
import type { WebhookView } from '../../api/types/webhook-view'
import { Button } from '../../components/buttons/Button'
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
import { WebhookDraft, type WebhookDraftState } from './webhook-draft'
import { WebhookDeliveriesTab } from './WebhookDeliveriesTab'
import { WebhookForm } from './WebhookForm'
import { WebhookSigningTab } from './WebhookSigningTab'
import styles from './Webhooks.module.css'

type DetailTab = 'settings' | 'deliveries' | 'signing'

/**
 * Single webhook management view: configuration, live delivery history, signing, and manual triggers.
 */
export function WebhookDetailView({
  serverId,
  serverName,
  webhookId,
  url,
  apiKey,
  claims,
  projects,
  environments,
}: {
  serverId: string
  serverName: string
  webhookId: string
  url: string
  apiKey: string
  claims: string[]
  projects: string[]
  environments: string[]
}) {
  const [webhook, setWebhook] = useState<WebhookView | null>(null)
  const [draft, setDraft] = useState<WebhookDraftState | null>(null)
  const [tab, setTab] = useState<DetailTab>('settings')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saveBusy, setSaveBusy] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [triggerBusy, setTriggerBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deliveriesRefresh, setDeliveriesRefresh] = useState(0)

  const canManage = Claims.has(claims, Claims.WebhooksManage)

  const load = useCallback(() => {
    setLoading(true)
    setLoadError('')
    api.webhooks
      .get(url, apiKey, webhookId)
      .then((view) => {
        setWebhook(view)
        setDraft(WebhookDraft.fromView(view))
      })
      .catch((caught: unknown) => {
        setWebhook(null)
        setDraft(null)
        setLoadError(caught instanceof Error ? caught.message : 'Failed to load webhook')
      })
      .finally(() => setLoading(false))
  }, [url, apiKey, webhookId])

  useEffect(() => {
    load()
  }, [load])

  const saveSettings = async () => {
    if (!webhook || !draft) return
    const validationError = WebhookDraft.validate(draft, false)
    if (validationError) {
      setSaveError(validationError)
      return
    }
    setSaveBusy(true)
    setSaveError('')
    try {
      const patch = WebhookDraft.toUpdateBody(webhook, draft)
      const updated = await api.webhooks.update(url, apiKey, webhook.id, patch, webhook.rev)
      setWebhook(updated)
      setDraft(WebhookDraft.fromView(updated))
      ToastManager.show('Webhook saved')
    } catch (caught: unknown) {
      setSaveError(caught instanceof Error ? caught.message : 'Failed to save changes')
    } finally {
      setSaveBusy(false)
    }
  }

  const runTest = async () => {
    if (!webhook) return
    setTriggerBusy(true)
    try {
      const delivery = await api.webhooks.test(url, apiKey, webhook.id)
      setDeliveriesRefresh((n) => n + 1)
      ToastManager.show(
        delivery.status === 'succeeded'
          ? `Test delivery succeeded (HTTP ${delivery.last_http_status ?? 200})`
          : `Test delivery ${delivery.status}${delivery.last_error ? `: ${delivery.last_error}` : ''}`,
      )
      setTab('deliveries')
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Test request failed')
    } finally {
      setTriggerBusy(false)
    }
  }

  const runTrigger = async (flushBuffer = false) => {
    if (!webhook) return
    setTriggerBusy(true)
    try {
      const delivery = await api.webhooks.trigger(
        url,
        apiKey,
        webhook.id,
        flushBuffer ? { flush_buffer: true } : {},
        true,
      )
      setDeliveriesRefresh((n) => n + 1)
      load()
      ToastManager.show(
        delivery.status === 'succeeded'
          ? `Manual delivery succeeded (${delivery.event})`
          : `Delivery ${delivery.status}`,
      )
      setTab('deliveries')
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Trigger failed')
    } finally {
      setTriggerBusy(false)
    }
  }

  const remove = async () => {
    if (!webhook) return
    try {
      await api.webhooks.delete(url, apiKey, webhook.id)
      ToastManager.show(`Deleted webhook "${webhook.name}"`)
      router.navigate(Routes.serverSettings(serverId, 'webhooks'))
    } catch (caught: unknown) {
      ToastManager.show(caught instanceof Error ? caught.message : 'Failed to delete webhook')
    }
  }

  const pendingBuffer = webhook?.stats?.pending_buffer_count ?? 0

  return (
    <>
      <TopBar />
      <div className="content">
        <Breadcrumb
          crumbs={[
            { label: serverName },
            { label: 'Webhooks', to: Routes.serverSettings(serverId, 'webhooks') },
            { label: webhook?.name ?? webhookId },
          ]}
        />

        {loadError && (
          <div className="banner banner-bad">
            <span>{loadError}</span>
            <Button type="button" variant="secondary" size="sm" onClick={load}>
              Retry
            </Button>
          </div>
        )}

        {webhook && draft && (
          <>
            <SettingsPageHead
              title={webhook.name}
              sub={
                <div className={styles.pillGroup}>
                  <Pill tone={webhook.enabled ? 'ok' : 'muted'} dot>
                    {webhook.enabled ? 'Enabled' : 'Disabled'}
                  </Pill>
                  <Pill>{webhook.trigger_mode}</Pill>
                  <span className={`${styles.mutedText} ${styles.mono}`}>
                    {webhook.method} {webhook.url}
                  </span>
                </div>
              }
              actions={
                canManage && (
                  <div className={styles.actions}>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={triggerBusy}
                      onClick={runTest}
                    >
                      <Send size={13} /> Send test
                    </Button>
                    {pendingBuffer > 0 && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={triggerBusy}
                        onClick={() => runTrigger(true)}
                      >
                        <Play size={13} /> Flush digest ({pendingBuffer})
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={triggerBusy}
                      onClick={() => runTrigger(false)}
                    >
                      <Play size={13} /> Trigger now
                    </Button>
                    <Button
                      type="button"
                      variant="dangerGhost"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={13} /> Delete
                    </Button>
                  </div>
                )
              }
            />

            <div className={styles.tabs}>
              <button
                type="button"
                className={`${styles.tab} ${tab === 'settings' ? styles.tabActive : ''}`}
                onClick={() => setTab('settings')}
              >
                Configuration
              </button>
              <button
                type="button"
                className={`${styles.tab} ${tab === 'deliveries' ? styles.tabActive : ''}`}
                onClick={() => setTab('deliveries')}
              >
                Deliveries
              </button>
              <button
                type="button"
                className={`${styles.tab} ${tab === 'signing' ? styles.tabActive : ''}`}
                onClick={() => setTab('signing')}
              >
                Signing & Verification
              </button>
            </div>

            {tab === 'settings' && (
              <WebhookForm
                draft={draft}
                isCreate={false}
                disabled={!canManage}
                busy={saveBusy}
                error={saveError}
                projects={projects}
                environments={environments}
                submitLabel="Save changes"
                onChange={setDraft}
                onSubmit={saveSettings}
              />
            )}

            {tab === 'deliveries' && (
              <WebhookDeliveriesTab
                url={url}
                apiKey={apiKey}
                webhookId={webhook.id}
                canManage={canManage}
                refreshToken={deliveriesRefresh}
              />
            )}

            {tab === 'signing' && (
              <WebhookSigningTab
                url={url}
                apiKey={apiKey}
                webhook={webhook}
                canManage={canManage}
                onUpdated={(next) => {
                  setWebhook(next)
                  setDraft(WebhookDraft.fromView(next))
                }}
              />
            )}
          </>
        )}

        {loading && !webhook && <div className={styles.empty}>Loading webhook…</div>}
      </div>

      {confirmDelete && webhook && (
        <Modal onClose={() => setConfirmDelete(false)}>
          <ModalHeader>
            <ModalIcon tone="bad">
              <Webhook size={20} />
            </ModalIcon>
            <ModalCopy>
              <h3>Delete webhook?</h3>
              <ModalBody>
                <b>{webhook.name}</b> will stop firing immediately and any pending deliveries will be
                cancelled.
              </ModalBody>
            </ModalCopy>
          </ModalHeader>
          <ModalActions>
            <Button type="button" variant="secondary" onClick={() => setConfirmDelete(false)}>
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
