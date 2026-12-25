// The playtest's way into a built game, only with `?smoke=1` in the address: which modes the plugins were told of, which of
// them still run, and all of them taken away and put back. Nothing on the page, nothing done in a frame. Without `?smoke=1`
// it does nothing at all. The playtest itself: lab/playtest.cjs. See README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import * as rules from './rules.ts'

/** `window.__smoke`, for lab/playtest.cjs. */
export interface Smoke {
  readonly rules: typeof rules
  /** every mode since the start, in order */
  readonly trail: readonly string[]
  /** the plugins that have not been switched off */
  running(): Promise<readonly string[]>
  /** every plugin off the page; `back` puts them all on again */
  takeAway(): Promise<void>
  back(): Promise<void>
}

type Page = { __smoke?: Smoke }

const trail: string[] = []
let on = false

// (registry.ts imports this file: asked for only when it is needed, or the two would wait for each other)
const registry = async () => (await import('../registry.ts')).features

const plugin: FeaturePlugin = {
  id: 'mobile-playtest-smoke',
  label: 'Mobile playtest',

  mount(ctx: FeatureContext) {
    on = new URLSearchParams(location.search).get('smoke') === '1'
    if (!on) return
    const page = window as unknown as Page
    page.__smoke = {
      rules, trail,
      running: async () => (await registry()).running,
      takeAway: async () => (await registry()).dispose(),
      back: async () => (await registry()).mount(ctx),
    }
    // (the handle stays while the plugins are away: it is what brings them back)
    return () => void (on = false)
  },

  onModeChange(_ctx, mode) {
    if (on) trail.push(mode)
  },
}

export default plugin
