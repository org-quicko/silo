import { useSyncExternalStore } from 'react'
import { MobileLayout } from './mobile-layout'

/** Whether the touch layout is active. Re-renders when a window crosses the breakpoint. */
export function useMobileLayout(): boolean {
  return useSyncExternalStore(MobileLayout.subscribe, MobileLayout.active)
}
