// The one door into this folder for the game: `telemetry()` is the page's tracker. See README.md for where to call it.

import { Tracker } from './tracker.ts'
import type { KeyStore } from './ring.ts'

export * from './names.ts'
export * from './events.ts'
export * from './adapter.ts'
export * from './tracker.ts'
export * from './summary.ts'

let page: Tracker | null = null

function deviceStore(): KeyStore | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** The page's tracker, made on first use. It keeps everything on the device until it has an adapter and a yes. */
export function telemetry(): Tracker {
  if (page) return page
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  const t = new Tracker({ store: deviceStore(), optOut: nav.globalPrivacyControl === true || nav.doNotTrack === '1' })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') t.save()
  })
  // (a page put aside whole may come back and play on: then `save` has already noted where it stood)
  window.addEventListener('pagehide', (e) => (e.persisted ? t.save() : t.close()))
  return (page = t)
}
