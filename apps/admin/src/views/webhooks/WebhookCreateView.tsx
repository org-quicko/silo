import { useState } from 'react'
import type { WebhookScopeFilter } from '@silo/shared/webhook-scope-filter'
import { api } from '../../api/silo-api'
import { Breadcrumb } from '../../components/navigation/Breadcrumb'
import { Routes } from '../../router/routes'
import { router } from '../../router/router'
import { ToastManager } from '../../utils/toast-manager'
import { SettingsPageHead } from '../settings/parts/SettingsPageHead'
import { TopBar } from '../shell/TopBar'
import { WebhookDraft } from './webhook-draft'
import { WebhookForm } from './WebhookForm'
import { WebhookSecretModal } from './WebhookSecretModal'

/**
 * Create a new webhook endpoint configuration (D116).
 */
export function WebhookCreateView({
  serverId,
  serverName,
  url,
  apiKey,
  projects,
  environments,
  prefillScope,
}: {
  serverId: string
  serverName: string
  url: string
  apiKey: string
  projects: string[]
  environments: string[]
  prefillScope?: WebhookScopeFilter
}) {
  const [draft, setDraft] = useState(() => WebhookDraft.empty(prefillScope))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [createdSecret, setCreatedSecret] = useState<{
    id: string
    name: string
    secret: string
  } | null>(null)

  const submit = async () => {
    const validationError = WebhookDraft.validate(draft, true)
    if (validationError) {
      setError(validationError)
      return
    }
    setBusy(true)
    setError('')
    try {
      const body = WebhookDraft.toCreateBody(draft)
      const res = await api.webhooks.create(url, apiKey, body)
      ToastManager.show(`Webhook "${res.webhook.name}" created`)
      if (res.secret) {
        setCreatedSecret({ id: res.webhook.id, name: res.webhook.name, secret: res.secret })
      } else {
        router.navigate(Routes.webhook(serverId, res.webhook.id))
      }
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to create webhook')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <TopBar />
      <div className="content">
        <Breadcrumb
          crumbs={[
            { label: serverName },
            { label: 'Webhooks', to: Routes.serverSettings(serverId, 'webhooks') },
            { label: 'New webhook' },
          ]}
        />
        <SettingsPageHead
          title="New webhook"
          sub="Send signed JSON notifications on CMS actions, debounce bursts into digests, or run on a cron schedule."
        />

        <WebhookForm
          draft={draft}
          isCreate
          busy={busy}
          error={error}
          projects={projects}
          environments={environments}
          submitLabel="Create webhook"
          onChange={setDraft}
          onSubmit={submit}
          onCancel={() => router.navigate(Routes.serverSettings(serverId, 'webhooks'))}
        />
      </div>

      {createdSecret && (
        <WebhookSecretModal
          title="Save your webhook signing secret"
          webhookName={createdSecret.name}
          secret={createdSecret.secret}
          onClose={() => router.navigate(Routes.webhook(serverId, createdSecret.id))}
        />
      )}
    </>
  )
}
