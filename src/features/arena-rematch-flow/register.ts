// After a 1v1, 2v2 or 3v3 from the Arena doors: Rematch and Change mode, in the result panel only. See README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Panel, addStyles } from './panel.ts'
import { EARLY, isArenaResult, toDoors, type Fight } from './rules.ts'

let panel: Panel | null = null
let phase = ''
let endedAt = 0
/** Change mode was pressed, and the city the player set out from is still being built */
let going = false

function drop(): void {
  panel?.dispose()
  panel = null
}

const openDoors = (ctx: FeatureContext): boolean => ctx.hook<boolean>('openBase', 'arena')

function change(ctx: FeatureContext): void {
  if (ctx.phase !== 'ended' || performance.now() - endedAt < EARLY) return
  // the end screen's own way home: the fight is put away, and the base (or the city, for who came on foot) opens again
  document.getElementById('rechoose')?.click()
  drop()
  if (ctx.mode === 'city') going = true
  else openDoors(ctx)
}

const plugin: FeaturePlugin = {
  id: 'arena-rematch-flow',
  label: 'Arena rematch and change of mode',

  mount() {
    const unstyle = addStyles()
    return () => {
      drop()
      going = false
      phase = ''
      unstyle()
    }
  },

  update(ctx) {
    if (going) {
      const next = toDoors(ctx.phase, ctx.mode, !document.querySelector('.ebct-root .ebct-veil:not(.gone)'))
      if (next !== 'wait') going = false
      if (next === 'open') openDoors(ctx)
    }
    const now = ctx.phase
    if (now !== phase) {
      phase = now
      drop()
      if (now === 'ended') {
        endedAt = performance.now()
        // (asked once: it reads the whole save)
        if (ctx.mode === 'duel' && isArenaResult(ctx.mode, now, ctx.hook<{ fight: Fight | null }>('baseInfo').fight)) panel = new Panel(() => change(ctx))
      }
    }
    panel?.update()
  },
}

export default plugin
