// War drums for a siege, a breath of each element behind its moves, the ring of a parry and a street that is lived in:
// all of it made in code while it plays. See README.md.
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { DrumEngine, type Page } from './engine.ts'
import { Soundscape } from './runtime.ts'

let on: Soundscape | null = null

/** The window's events (one that is on its way down to a button passes it first), and whether the page is seen. */
const page: Page = {
  addEventListener: (type, fn, o) => window.addEventListener(type, fn, o),
  removeEventListener: (type, fn, o) => window.removeEventListener(type, fn, o),
  get hidden() {
    return document.hidden
  },
}

const plugin: FeaturePlugin = {
  id: 'soundscape-wardrums',
  label: 'War drums and soundscape',

  mount(ctx) {
    const engine = new DrumEngine(page)
    const mine = (on = new Soundscape(ctx, engine, getSettings))
    return () => {
      engine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  onModeChange() {
    on?.onModeChange()
  },
}

/** What it is doing (for checks). */
export const soundscapeInfo = () => on?.info() ?? null

export default plugin
