import { Pill } from '../../components/feedback/Pill'
import type { LogFollowStatus } from './log-follower'

const LABELS: Record<LogFollowStatus, { label: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  connecting: { label: 'Connecting', tone: 'muted' },
  live: { label: 'Live', tone: 'ok' },
  reconnecting: { label: 'Reconnecting', tone: 'warn' },
  paused: { label: 'Paused', tone: 'muted' },
  refused: { label: 'Refused', tone: 'bad' },
}

/** Where the follow stands; the last error, if any, is its tooltip. */
export function LogStatusPill({ status, error }: { status: LogFollowStatus; error: string | null }) {
  const { label, tone } = LABELS[status]
  return (
    <Pill tone={tone} dot title={error ?? undefined} aria-live="polite">
      {label}
    </Pill>
  )
}
