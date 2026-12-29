// A duel is fought on an open court. Last Stand's Heartstone, which nobody holds in a duel, stood in the very middle of it: a
// solid, glowing crystal that stopped both fighters, caught their shots and stood before the camera. README.md.
import type { FeaturePlugin } from '../types.ts'
import { OpenCourt } from './court.ts'

let court: OpenCourt | null = null

const plugin: FeaturePlugin = {
  id: 'duel-open-court',
  label: 'Open court in a duel',
  // (Trial and Trial 2 have fields of their own, without a Heartstone)
  modes: ['duel'],

  mount(ctx) {
    const mine = (court = new OpenCourt(ctx.scene))
    return () => {
      mine.restore()
      if (court === mine) court = null
    }
  },

  update(ctx) {
    if (ctx.mode === 'duel') court?.clear()
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'duel') court?.restore()
  },
}

export default plugin
