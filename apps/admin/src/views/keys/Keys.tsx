import { Button } from '../../components/buttons/Button'
import { Pill } from '../../components/feedback/Pill'
import { Breadcrumb } from '../../components/navigation/Breadcrumb'
import { useEffect, useState } from 'react'
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react'
import { Claims } from '@silo/shared/claims'
import { KeyFormat } from '@silo/shared/key-format'
import { api } from '../../api/silo-api'
import { Formatters } from '../../utils/formatters'
import { ToastManager } from '../../utils/toast-manager'
import type { KeyView } from '../../api/types/key-view'
import { Modal } from '../../components/modal/Modal'
import { ModalActions } from '../../components/modal/ModalActions'
import { ModalBody } from '../../components/modal/ModalBody'
import { ModalCopy } from '../../components/modal/ModalCopy'
import { ModalHeader } from '../../components/modal/ModalHeader'
import { ModalIcon } from '../../components/modal/ModalIcon'
import { TopBar } from '../shell/TopBar'
import { SettingsPageHead } from '../settings/parts/SettingsPageHead'
import table from '../../components/data/DataTable.module.css'
import styles from './Keys.module.css'

class KeyClaimSummary {
  static render(claims: string[]) {
    if (claims.includes('*')) return <Pill tone="accent">root · full access</Pill>
    if (claims.length === 0) return <Pill>no access</Pill>
    const first = claims.slice(0, 2).join(' · ')
    const rest = claims.length > 2 ? ` +${claims.length - 2}` : ''
    return <Pill tone="ok" title={claims.join('\n')}>{first}{rest}</Pill>
  }
}

export function KeysView({
  serverName,
  url,
  apiKey,
  claims,
  onCreate,
  onEdit,
}: {
  serverName: string
  url: string
  apiKey: string
  claims: string[]
  onCreate: () => void
  onEdit: (id: string) => void
}) {
  const [keys, setKeys] = useState<KeyView[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [toRevoke, setToRevoke] = useState<KeyView | null>(null)
  const currentPrefix = KeyFormat.displayPrefix(apiKey)
  const canCreate = Claims.has(claims, Claims.KeysCreate)
  const canRevoke = Claims.has(claims, Claims.KeysRevoke)
  /**
   * Whether the Revoke button is offered for one row.
   *
   * `keys:revoke` names an operation, not a target: since D37 the route also
   * requires `canDelegate` against the target's own claims, so a key that
   * cannot mint one this powerful cannot destroy one either. Mirrored here for
   * the reason `RouteAuth` states — an affordance the route will refuse is
   * worse than no affordance. A managed plugin key is excluded outright: silo
   * holds its secret and re-mints it, so the ordinary path refuses it and
   * points at `silo plugin revoke`.
   */
  const revocable = (key: KeyView) =>
    canRevoke && !key.owner && Claims.canDelegate(claims, Claims.normalize(key.claims))
  /**
   * Whether Edit is offered for one row.
   *
   * The same two bounds `PATCH /api/keys/:id` applies (D63): minting authority,
   * plus the ability to have minted a key this powerful. Mirrored here for the
   * reason Revoke is — an affordance the route will refuse is worse than no
   * affordance. A managed plugin key is excluded outright: its claims are its
   * plugin's grant, so the route points at `silo plugin grant` instead.
   */
  const editable = (key: KeyView) =>
    canCreate && !key.owner && Claims.canDelegate(claims, Claims.normalize(key.claims))
  /** Wide enough for the busiest row, which is Edit beside Revoke. Each row is
   *  its own grid, so this track is a fixed width rather than a content-sized
   *  one: `max-content` would let every row pick its own and the columns would
   *  stop lining up. Too narrow and `.cell` clips the buttons instead of
   *  letting them spill. */
  const gridCols = '1.25fr 0.8fr 2fr 0.8fr 180px'

  /** A key whose record has moved since it was minted (D63). Worth saying,
   *  because the secret in circulation is unchanged and its claims are not. */
  const edited = (key: KeyView) => key.updated_at > key.created_at

  const load = () => {
    setLoading(true)
    setLoadError('')
    api.keys.list(url, apiKey)
      .then(setKeys)
      .catch((error: any) => {
        setKeys([])
        setLoadError(error.message || 'Failed to load API keys.')
      })
      .finally(() => setLoading(false))
  }
  useEffect(load, [url, apiKey])

  const revoke = async () => {
    if (!toRevoke) return
    try {
      await api.keys.revoke(url, apiKey, toRevoke.id)
      setToRevoke(null)
      ToastManager.show(`Key "${toRevoke.label}" revoked`)
      load()
    } catch (error: any) {
      alert(error.message || 'Revoke failed')
    }
  }

  return (
    <>
      <TopBar />
      <div className="content">
        <Breadcrumb crumbs={[{ label: serverName }, { label: 'API keys' }]} />
        <SettingsPageHead
          title="API keys"
          sub="A secret is shown once. Only its hash is stored."
          actions={
            canCreate && (
              <Button variant="primary" onClick={onCreate}>
                <Plus size={14} /> Create key
              </Button>
            )
          }
        />
        {loadError && <div className="banner banner-bad"><span>{loadError}</span><Button variant="secondary" size="sm" onClick={load}>Retry</Button></div>}
        <div className={`card ${table.stacked} ${styles.table}`}>
          <div className={`${table.header} ${table.table}`} style={{ ['--cols' as any]: gridCols }}>
            <span>Label</span><span>Key Prefix</span><span>Claims</span><span>Created</span><span />
          </div>
          {keys.map((key) => {
            const isCurrent = key.prefix === currentPrefix
            return (
              <div key={key.id} className={table.row} style={{ ['--cols' as any]: gridCols }}>
                <div className={`${table.cell} ${styles.labelCell}`}>
                  <span className={styles.avatar}><KeyRound size={13} /></span>
                  <span className={styles.label}>{key.label}</span>
                </div>
                <div data-label="Key prefix" className={`${table.cell} ${styles.prefix}`}>{key.prefix}</div>
                <div data-label="Claims" className={table.cell}>{KeyClaimSummary.render(key.claims)}</div>
                <div data-label="Created" className={`${table.cell} ${styles.date}`} title={edited(key) ? `Edited ${Formatters.shortDate(key.updated_at)}` : undefined}>
                  {Formatters.shortDate(key.created_at)}
                  {edited(key) && <span className={styles.edited}>edited</span>}
                </div>
                <div className={`${table.cell} ${styles.actions}`}>
                  {isCurrent && <span className={styles.current}>current</span>}
                  {editable(key) && (
                    <Button variant="secondary" size="sm" onClick={() => onEdit(key.id)}>
                      <Pencil size={13} /> Edit
                    </Button>
                  )}
                  {!isCurrent && revocable(key) && (
                    <Button variant="dangerGhost" size="sm" onClick={() => setToRevoke(key)}>Revoke</Button>
                  )}
                </div>
              </div>
            )
          })}
          {!loading && !loadError && keys.length === 0 && <div className={styles.empty}><Trash2 size={22} /><span>No keys to show.</span></div>}
        </div>
      </div>

      {toRevoke && (
        <Modal onClose={() => setToRevoke(null)}>
          <ModalHeader>
            <ModalIcon tone="bad"><KeyRound size={20} /></ModalIcon>
            <ModalCopy>
              <h3>Revoke this key?</h3>
              <ModalBody><b>{toRevoke.label}</b> ({toRevoke.prefix}) will stop working immediately.</ModalBody>
            </ModalCopy>
          </ModalHeader>
          <ModalActions>
            <Button variant="secondary" onClick={() => setToRevoke(null)}>Cancel</Button>
            <Button variant="danger" onClick={revoke}>Revoke key</Button>
          </ModalActions>
        </Modal>
      )}
    </>
  )
}
