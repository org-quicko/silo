import { expect, test } from 'bun:test'
import { MobileLayout } from './mobile-layout'

test('mobile devices retain the touch layout independently of screen width', () => {
  for (const userAgent of ['iPhone', 'iPad', 'Android 15', 'Mobile Safari', 'Silk/3.13']) {
    expect(MobileLayout.isMobileDevice({ userAgent, maxTouchPoints: 0 })).toBe(true)
  }
  expect(MobileLayout.isMobileDevice({ userAgent: 'Macintosh', maxTouchPoints: 5 })).toBe(true)
  expect(MobileLayout.isMobileDevice({ userAgent: '', userAgentData: { mobile: true }, maxTouchPoints: 0 })).toBe(true)
})

test('desktop devices including touch laptops use the width breakpoint', () => {
  expect(MobileLayout.isMobileDevice({ userAgent: 'Macintosh', maxTouchPoints: 0 })).toBe(false)
  expect(MobileLayout.isMobileDevice({ userAgent: 'Windows NT', maxTouchPoints: 10 })).toBe(false)
})
