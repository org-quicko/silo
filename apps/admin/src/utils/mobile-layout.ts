/** The device fields `isMobileDevice` reads; a parameter so tests can pass their own. */
export type DeviceHints = Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & {
  userAgentData?: { mobile: boolean }
}

/**
 * Whether the admin uses its touch layout: on a mobile device at any width,
 * or in any window narrower than {@link MobileLayout.Breakpoint}. `App` sets
 * `data-mobile` on `<html>` from it, and the CSS keys off that attribute.
 */
export class MobileLayout {
  /** The narrowest window, in CSS pixels, that keeps the desktop layout. */
  static readonly Breakpoint = 960

  private static readonly compact =
    typeof window === 'undefined' ? null : window.matchMedia(`(max-width: ${MobileLayout.Breakpoint - 1}px)`)
  private static readonly mobileDevice = typeof navigator !== 'undefined' && MobileLayout.isMobileDevice(navigator)

  /** Phones keep the touch layout when rotated. iPadOS can report a Mac user agent. */
  static isMobileDevice(device: DeviceHints): boolean {
    return device.userAgentData?.mobile === true ||
      /Android|Mobile|iPhone|iPad|iPod|IEMobile|Opera Mini|Silk\//i.test(device.userAgent) ||
      (/Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1)
  }

  static active(): boolean {
    return MobileLayout.mobileDevice || !!MobileLayout.compact?.matches
  }

  /** Calls `update` when the window crosses the breakpoint. Returns the unsubscribe. */
  static subscribe(update: () => void): () => void {
    MobileLayout.compact?.addEventListener('change', update)
    return () => MobileLayout.compact?.removeEventListener('change', update)
  }
}
