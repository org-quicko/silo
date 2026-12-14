import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useMobileLayout } from '../../utils/use-mobile-layout'
import styles from './ResponsivePopover.module.css'

/**
 * An anchored popover on desktop and a modal bottom sheet in the touch layout.
 * Callers own their state, so crossing the breakpoint keeps it. Close the sheet
 * before opening a `Modal` from it: the sheet sits in the top layer.
 */
export function ResponsivePopover({ title, className, onClose, children }: {
  title: string
  className: string
  onClose: () => void
  children: ReactNode
}) {
  const mobile = useMobileLayout()
  const dialog = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [mobile])

  useEffect(() => {
    if (mobile) return
    const onDown = (event: MouseEvent) => {
      if (!panel.current?.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [mobile, onClose])

  if (!mobile) return <div onClick={(event) => event.stopPropagation()} ref={panel} className={className}>{children}</div>

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className={styles.sheet}
      onCancel={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <header>
        {title}
        <button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
      </header>
      <div className={styles.body}>{children}</div>
    </dialog>
  )
}
