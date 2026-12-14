import { Menu, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from '../../router/router'
import { useMobileLayout } from '../../utils/use-mobile-layout'
import type { ScopeRef } from '../../api/types/scope-ref'
import styles from './MobileNavigation.module.css'

/** Only the navigation moves into a drawer. The page keeps its draft and scroll position. */
export function MobileNavigation({ children, server, scope, settings, switching }: {
  children: ReactNode
  server: string
  scope: ScopeRef | null
  settings?: boolean
  switching?: boolean
}) {
  const mobile = useMobileLayout()
  const drawer = useRef<HTMLDialogElement>(null)
  const location = useLocation()
  const label = settings ? 'Settings navigation' : 'Workspace navigation'
  useEffect(() => {
    drawer.current?.close()
  }, [location, switching])

  if (!mobile) return children

  return (
    <>
      <header className={`${styles.bar} ${settings ? '' : styles.workspace}`}>
        <button type="button" aria-label={label} aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
          <Menu size={22} />
        </button>
        <div className={styles.context}>
          <strong>{settings ? 'Settings' : server}</strong>
          <span>{settings ? [server, scope?.project].filter(Boolean).join(' · ') : scope?.project}</span>
        </div>
        {scope && <span className={styles.env}>{scope.env}</span>}
      </header>
      <dialog
        className={styles.drawer}
        ref={drawer}
        aria-label={label}
        onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          if (event.target === event.currentTarget || (event.target as Element).closest('a')) {
            event.currentTarget.close()
          }
        }}
      >
        <button className={styles.close} type="button" aria-label="Close navigation" onClick={() => drawer.current?.close()}>
          <X size={20} />
        </button>
        {children}
      </dialog>
    </>
  )
}
