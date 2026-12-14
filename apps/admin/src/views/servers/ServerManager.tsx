import { useEffect, useState } from 'react'
import { useMobileLayout } from '../../utils/use-mobile-layout'
import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react'
import { SiloMark } from '../../components/brand/SiloMark'
import { Button } from '../../components/buttons/Button'
import { AddServerDialog } from './AddServerDialog'
import { EnvironmentColumn } from './EnvironmentColumn'
import { ProjectColumn } from './ProjectColumn'
import { ScopeBreadcrumb } from './ScopeBreadcrumb'
import { BrowserColumns } from '../../components/browser/BrowserColumns'
import { ServerColumn } from './ServerColumn'
import type { Server } from './server'
import { useScopeBrowser } from './use-scope-browser'
import styles from './ServerManager.module.css'

interface Props {
  servers: Server[]
  onConnect: (serverId: string, project: string, env: string) => void
  onAddServer: (server: Server) => void
  /** A saved server's details changed, replacing the entry with its id. */
  onUpdateServer: (server: Server) => void
  /** A saved server was removed from this browser. */
  onForgetServer: (serverId: string) => void
  onOpenStatus: (serverId: string) => void
  /** The per-row settings affordance, one per column. Three callbacks rather
   *  than one, because each scope is addressed by a different number of names
   *  and a settings route takes all of them. */
  onOpenProjectSettings: (serverId: string, project: string) => void
  onOpenEnvSettings: (serverId: string, project: string, env: string) => void
  initialServerId?: string | null
  initialProject?: string | null
  initialEnv?: string | null
  /** Present when the browser is a modal over a workspace rather than the
   *  welcome gate; it is what makes Esc and the backdrop dismiss it. */
  onClose?: () => void
}

/**
 * Picking where to work: a server, one of its projects, one of that project's
 * environments.
 *
 * Three columns walked left to right, with the loading and creation of each
 * held by `useScopeBrowser` so this file stays layout. A server that refuses
 * its saved key opens in the server dialog, so the key is fixed, or the server
 * forgotten, where it failed.
 */
export function ServerManager({
  servers,
  onConnect,
  onAddServer,
  onUpdateServer,
  onForgetServer,
  onOpenStatus,
  onOpenProjectSettings,
  onOpenEnvSettings,
  initialServerId,
  initialProject,
  initialEnv,
  onClose,
}: Props) {
  const browser = useScopeBrowser(servers, {
    serverId: initialServerId ?? null,
    project: initialProject ?? null,
    env: initialEnv ?? null,
  })
  const [addingServer, setAddingServer] = useState(false)
  const mobile = useMobileLayout()
  const step = !browser.server ? 'server' : !browser.project ? 'project' : 'environment'
  const refused = browser.refusedServer
  const dialogOpen = addingServer || refused !== null

  useEffect(() => {
    if (!onClose) return
    const onKeyDown = (event: KeyboardEvent) => {
      // A dialog owns Esc while it is open, so the browser does not close
      // underneath it.
      if (event.key === 'Escape' && !dialogOpen) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, dialogOpen])

  const connect = () => {
    if (browser.server && browser.project && browser.env) {
      onConnect(browser.server.id, browser.project, browser.env)
    }
  }

  const content = (
    <div className={styles.window} onMouseDown={(event) => event.stopPropagation()}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <div className={styles.logo}>
            <SiloMark size={30} />
          </div>
          <div className={styles.brandText}>
            <h1>Silo CMS</h1>
            <span className={styles.badge}>Server Browser</span>
          </div>
        </div>
        <div className={styles.headerActions}>
          <Button type="button" variant="primary" onClick={() => setAddingServer(true)}>
            <Plus size={15} /> Add Server
          </Button>
          {onClose && (
            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {browser.error && (
        <div className={styles.bannerError}>
          <span>{browser.error}</span>
          <button type="button" onClick={() => browser.setError('')}>
            ×
          </button>
        </div>
      )}

      {mobile && browser.server && (
        <button
          type="button"
          className={styles.previous}
          onClick={() => {
            if (browser.project && browser.serverId) browser.selectServer(browser.serverId)
            else browser.setServerId(null)
          }}
        >
          <ArrowLeft size={18} />
          {browser.project ? 'Projects' : 'Servers'}
          <span>{browser.project ?? browser.server.name}</span>
        </button>
      )}

      <BrowserColumns>
        {(!mobile || step === 'server') && (
          <ServerColumn
            servers={servers}
            selectedId={browser.serverId}
            onSelect={browser.selectServer}
            onOpenStatus={onOpenStatus}
          />
        )}
        {(!mobile || step === 'project') && (
          <ProjectColumn
            key={browser.serverId}
            serverId={browser.serverId}
            projects={browser.projects}
            selected={browser.project}
            loading={browser.loadingProjects}
            onSelect={browser.selectProject}
            onCreate={browser.createProject}
            onOpenSettings={(project) =>
              browser.serverId && onOpenProjectSettings(browser.serverId, project)
            }
          />
        )}
        {(!mobile || step === 'environment') && (
          <EnvironmentColumn
            key={JSON.stringify([browser.serverId, browser.project])}
            serverId={browser.serverId}
            project={browser.project}
            environments={browser.environments}
            selected={browser.env}
            loading={browser.loadingEnvironments}
            onSelect={browser.selectEnv}
            onCreate={browser.createEnvironment}
            onActivate={connect}
            onOpenSettings={(env) =>
              browser.serverId &&
              browser.project &&
              onOpenEnvSettings(browser.serverId, browser.project, env)
            }
          />
        )}
      </BrowserColumns>

      <footer className={styles.footer} hidden={mobile && step !== 'environment'}>
        <ScopeBreadcrumb
          server={browser.server?.name ?? null}
          project={browser.project}
          env={browser.env}
        />
        <Button
          type="button"
          variant="primary"
          disabled={!browser.complete}
          onClick={connect}
          className={styles.connectBtn}
        >
          <span>Open Workspace</span>
          <ArrowRight size={15} />
        </Button>
      </footer>
    </div>
  )

  return (
    <>
      {onClose ? (
        <div className={styles.modalBackdrop} onMouseDown={onClose}>
          {content}
        </div>
      ) : (
        <div className={styles.gate}>
          <div className={styles.glow} />
          {content}
        </div>
      )}

      {addingServer && (
        <AddServerDialog
          onSave={(server) => {
            onAddServer(server)
            browser.selectServer(server.id)
            setAddingServer(false)
          }}
          onClose={() => setAddingServer(false)}
        />
      )}

      {refused && (
        <AddServerDialog
          key={refused.id}
          server={refused}
          initialError="This server refused the saved API key. Enter a new one."
          onSave={(server) => {
            onUpdateServer(server)
            browser.recheckServer()
          }}
          onForget={() => {
            onForgetServer(refused.id)
            browser.dismissRefusedServer()
          }}
          onClose={browser.dismissRefusedServer}
        />
      )}
    </>
  )
}
