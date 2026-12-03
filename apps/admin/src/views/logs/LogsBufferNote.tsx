import type { LogStreamHello } from '../../api/types/log-stream-hello'
import { Link } from '../../router/Link'
import { Routes } from '../../router/routes'
import styles from './Logs.module.css'

/**
 * What the server's buffer holds, since that bounds what this page can show:
 * how many lines, from which level, and whether requests are logged at all.
 */
export function LogsBufferNote({ serverId, hello }: { serverId: string; hello: LogStreamHello }) {
  const level = hello.level === 'debug' ? 'every level' : `${hello.level} and above`
  return (
    <p className={styles.note}>
      The server keeps its last {hello.capacity.toLocaleString()} lines at {level}, request lines{' '}
      {hello.requests ? 'included' : 'switched off'}. The console or log file is the full record.{' '}
      <Link to={Routes.serverSettings(serverId, 'configuration')}>Change [log] in Configuration</Link>
    </p>
  )
}
