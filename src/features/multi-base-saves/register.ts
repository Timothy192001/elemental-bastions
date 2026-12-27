// Three save slots for whole bases, opened from the walkable city's Menu drawer. See README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { play, putBase, type BaseData } from './rules.ts'
import { SaveSheet } from './sheet.ts'
import { addSaveStyles } from './styles.ts'

/** Seconds between two looks at the page. */
const BEAT = 0.5

/** Loads the page anew with this base in it. Until it is gone, whatever still stores its own copy of the last base (some
 *  do as they are left) is written over: these listeners are the last ones added, so the last to be called. */
function leaveWith(data: BaseData): void {
  const again = (): void => void putBase(localStorage, data)
  window.addEventListener('pagehide', again)
  document.addEventListener('visibilitychange', again)
  location.reload()
}

class Running {
  private readonly ctx: FeatureContext
  private readonly unstyle = addSaveStyles()
  private root: HTMLElement | null = null
  private button: HTMLButtonElement | null = null
  private sheet: SaveSheet | null = null
  private wait = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    // (from the start, so ahead of the city's own keys: Escape would leave the city)
    window.addEventListener('keydown', this.key, true)
  }

  private readonly key = (e: KeyboardEvent): void => this.sheet?.key(e)

  update(dt: number): void {
    if ((this.wait -= dt) > 0 || this.ctx.mode !== 'city') return
    this.wait = BEAT
    const root = document.querySelector<HTMLElement>('.ebct-root')
    if (root === this.root) return
    this.leave()
    if (!root) return
    this.root = root
    // `city-hud-clean` makes a tile of every button in the city's layer; this one is never seen itself
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ebmv-open'
    b.textContent = 'Save slots'
    b.setAttribute('aria-haspopup', 'dialog')
    b.addEventListener('click', this.open)
    root.append(b)
    this.button = b
  }

  private readonly open = (): void => {
    if (this.sheet || !this.root) return
    const c = this.ctx.hook<{ ready?: boolean; failed?: unknown; defense?: unknown } | null>('cityInfo')
    if (!c?.ready || c.failed || c.defense) return
    let store: Storage
    try {
      store = localStorage
    } catch {
      return // (a browser that keeps nothing: there is nothing to save to)
    }
    this.ctx.hook('cityHold', true)
    this.sheet = new SaveSheet(this.root, {
      store,
      close: this.close,
      play(from) {
        const done = play(store, from, Date.now())
        if (!done.ok) return done.error
        leaveWith(done.data)
        return null
      },
    })
  }

  private readonly close = (): void => {
    if (!this.sheet) return
    this.sheet.dispose()
    this.sheet = null
    this.ctx.hook('cityHold', false)
    this.root?.querySelector('canvas')?.focus({ preventScroll: true })
  }

  leave(): void {
    this.close()
    this.button?.remove()
    this.button = this.root = null
    this.wait = 0
  }

  dispose(): void {
    this.leave()
    window.removeEventListener('keydown', this.key, true)
    this.unstyle()
  }
}

let on: Running | null = null

const plugin: FeaturePlugin = {
  id: 'multi-base-saves',
  label: 'Base save slots',
  modes: ['city'],

  mount(ctx) {
    const mine = (on = new Running(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') on?.leave()
  },
}

export default plugin
