import { Claims } from '@silo/shared/claims'
import { useDeferredValue, useMemo, useState } from 'react'
import { Breadcrumb } from '../../components/navigation/Breadcrumb'
import { TopBar } from '../shell/TopBar'
import type { Server } from '../servers/server'
import { SettingsAlert } from '../settings/parts/SettingsAlert'
import { SettingsPageHead } from '../settings/parts/SettingsPageHead'
import { LogDetail } from './LogDetail'
import { LogDownload } from './log-download'
import type { LogLevelFilter } from './log-level-filter'
import { LogLines } from './log-lines'
import { LogStatusPill } from './LogStatusPill'
import { useMobileLayout } from '../../utils/use-mobile-layout'
import { Modal } from '../../components/modal/Modal'
import { LogViewer } from './LogViewer'
import { LogWindow } from './log-window'
import { LogsBufferNote } from './LogsBufferNote'
import { LogsToolbar } from './LogsToolbar'
import { useLogStream } from './use-log-stream'
import styles from './Logs.module.css'

/**
 * Settings → Logs: the server's recent log, followed live (D118).
 *
 * A window onto the in-memory buffer behind `GET /api/logs`, not the log
 * itself: the console or file keeps everything, this keeps the newest lines.
 */
export function LogsPage({ server, claims }: { server: Server; claims: string[] }) {
  // The shell resolves the session over its own round trip, so an empty claim
  // list means "not known yet" rather than "holds nothing".
  const sessionKnown = claims.length > 0
  const canRead = Claims.has(claims, Claims.LogsRead)
  const mobile = useMobileLayout()
  const [level, setLevel] = useState<LogLevelFilter>('all')
  const [paused, setPaused] = useState(false)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const search = useDeferredValue(query)

  const stream = useLogStream(server.url, server.apiKey, {
    enabled: canRead,
    level: level === 'all' ? undefined : level,
    paused,
  })
  const shown = useMemo(() => LogLines.filter(stream.lines, search), [stream.lines, search])
  const selectedLine = selected === null ? undefined : stream.lines[LogWindow.indexOfKey(stream.lines, selected)]
  const selectedRecord = selectedLine?.key === selected && selectedLine.kind === 'record' ? selectedLine.record : null

  const empty = search
    ? 'No line matches the search.'
    : stream.status === 'live'
      ? 'Nothing logged yet. New lines appear here as the server writes them.'
      : 'Waiting for the server…'

  const detail = selectedRecord && <LogDetail record={selectedRecord} onClose={() => setSelected(null)} />

  return (
    <>
      <TopBar />

      <div className={`content ${styles.page}`}>
        <Breadcrumb crumbs={[{ label: server.name }, { label: 'Logs' }]} />

        <SettingsPageHead
          title="Logs"
          actions={canRead && <LogStatusPill status={stream.status} error={stream.error} />}
        />

        {sessionKnown && !canRead && (
          <SettingsAlert tone="bad" title="Not readable with this key">
            Reading the server log needs the <code>{Claims.LogsRead}</code> claim, which only the root preset
            carries.
          </SettingsAlert>
        )}

        {canRead && (
          <>
            {stream.status === 'refused' && (
              <SettingsAlert tone="bad" title="The server refused this key">
                {stream.error}
              </SettingsAlert>
            )}
            {stream.hello && <LogsBufferNote serverId={server.id} hello={stream.hello} />}
            <LogsToolbar
              level={level}
              query={query}
              paused={paused}
              canSave={stream.lines.length > 0}
              onLevel={(next) => {
                setLevel(next)
                setSelected(null)
              }}
              onQuery={setQuery}
              onTogglePause={() => setPaused((value) => !value)}
              onClear={() => {
                stream.clear()
                setSelected(null)
              }}
              onSave={() => LogDownload.save(stream.lines, server.name)}
            />
            <LogViewer
              lines={shown}
              selected={selected}
              empty={empty}
              onSelect={(key) => setSelected((current) => (current === key ? null : key))}
            />
            {mobile && detail ? <Modal onClose={() => setSelected(null)}>{detail}</Modal> : detail}
          </>
        )}
      </div>
    </>
  )
}
