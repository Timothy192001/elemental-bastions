// The page is loaded anew, once, when it has to be: another build has taken over behind it, a part of the build it came
// from is no longer on the server, or the phone has taken the game's picture for good. Never in a fight, and never round
// and round. Rules here; what is on the screen is told by src/features/loop-qa-polish. Tests: tests/sw-live-reload.vitest.ts.

export const LIVE = {
  /** sessionStorage: when this tab was last loaded anew, newest last */
  key: 'eb_live_reload',
  /** ms after a reload in which nothing brings on another: what it did not mend, a second one does not either */
  cooldown: 60_000,
  /** and at most so many within `span` ms, however far apart */
  most: 3,
  span: 3_600_000,
  /** s the main menu has to have been there: a screen that is only passed through is no place to stop */
  settle: 0.4,
} as const

/** 'update': a new build took over. 'chunk': a part of this build is gone. 'picture': the field's picture is. */
export type Reason = 'update' | 'chunk' | 'picture'
type Store = Pick<Storage, 'getItem' | 'setItem'>

export interface LivePage {
  now(): number
  /** null: nothing can be remembered, and then nothing is loaded anew */
  store(): Store | null
  /** seen, online, and nothing open that the player is busy with */
  clear(): boolean
  reload(): void
}

function past(store: Store): number[] {
  try {
    const v: unknown = JSON.parse(store.getItem(LIVE.key) ?? '[]')
    return Array.isArray(v) ? v.filter((t): t is number => Number.isFinite(t)) : []
  } catch {
    return []
  }
}

/** May the page be loaded anew now? Yes only if that could be written down, so the next page knows of it. */
export function claim(store: Store | null, now: number): boolean {
  if (!store) return false
  try {
    // (a time still to come, of a clock put back, counts as just now)
    const was = past(store).filter((t) => now - t < LIVE.span)
    if (was.length >= LIVE.most || was.some((t) => now - t < LIVE.cooldown)) return false
    const line = JSON.stringify([...was, now])
    store.setItem(LIVE.key, line)
    return store.getItem(LIVE.key) === line
  } catch {
    return false
  }
}

export class LiveUpdate {
  private readonly wants = new Set<Reason>()
  /** undefined: still behind the loading screen. null: nobody can tell what is on the screen. */
  private atRest: ((why: Reason) => boolean) | null | undefined
  private held = 0
  private gone = false
  private readonly page: LivePage

  constructor(page: LivePage) {
    this.page = page
  }

  get waiting(): boolean {
    return this.wants.size > 0
  }

  /** From now on `atRest` says whether no fight is on or about to begin; null: nobody does, so nothing is loaded anew. */
  watch(atRest: ((why: Reason) => boolean) | null): void {
    this.atRest = atRest
    this.held = 0
  }

  ask(why: Reason): void {
    if (this.gone) return
    this.wants.add(why)
    this.wake()
  }

  /** It has mended itself. */
  drop(why: Reason): void {
    this.wants.delete(why)
  }

  /** While the game is still being built no frame comes round to ask, and nothing is lost by it: at once. */
  wake(): void {
    if (this.atRest === undefined && this.wants.size && this.page.clear()) this.go()
  }

  /** Every frame, real seconds. */
  step(dt: number): void {
    if (!this.wants.size) return
    if (!this.free()) this.held = 0
    else if ((this.held += dt) >= LIVE.settle) this.go()
  }

  private free(): boolean {
    if (!this.atRest) return false
    for (const why of this.wants) if (this.atRest(why)) return this.page.clear()
    return false
  }

  private go(): void {
    // (what the guard turns down is not kept for later: that would be a loop, only a slow one)
    this.wants.clear()
    this.held = 0
    if (this.gone || !claim(this.page.store(), this.page.now())) return
    this.gone = true
    this.page.reload()
  }
}

/** Something open that the player is busy with. The title screen, the base and its menu are dialogs by name only. */
function busy(): boolean {
  if (document.querySelector('#menu.ebq-open')) return true
  for (const d of document.querySelectorAll('[aria-modal="true"]')) if (!d.matches('.ebmn,.ebst-root,.ebct-root') && d.getClientRects().length > 0) return true
  return false
}

/** The one of this page. */
export const liveUpdate = new LiveUpdate({
  now: () => Date.now(),
  store() {
    try {
      return window.sessionStorage
    } catch {
      return null
    }
  },
  // (without a network the page would come back as it is, or not at all)
  clear: () => !document.hidden && navigator.onLine !== false && !busy(),
  reload: () => location.reload(),
})

/** Listens for a new build and for parts that are gone. Before the first `import()`; returns what takes it away again. */
export function watchBuild(live: LiveUpdate): () => void {
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null
  // a first visit has no worker, and the one it gets is of the same build: only a change from one to another counts
  let had = !!sw?.controller
  const taken = (): void => {
    if (had) live.ask('update')
    had = !!sw?.controller
  }
  // Vite's own event: an `import()` or the styles of a part could not be had. Whoever asked for it still hears of it.
  const missing = (): void => {
    if (navigator.onLine !== false) live.ask('chunk')
  }
  const wake = (): void => live.wake()
  sw?.addEventListener('controllerchange', taken)
  window.addEventListener('vite:preloadError', missing)
  window.addEventListener('online', wake)
  document.addEventListener('visibilitychange', wake)
  return () => {
    sw?.removeEventListener('controllerchange', taken)
    window.removeEventListener('vite:preloadError', missing)
    window.removeEventListener('online', wake)
    document.removeEventListener('visibilitychange', wake)
  }
}
