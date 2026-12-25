// Arena modifiers for duels: High Wind, Molten Floor, Frost Slick, Heavy Gravity. Chosen in the match setup of Duel,
// Trial and Trial 2; they hold for both fighters and multiply the coins. See README.md.
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { showLive, showPaid } from './hud.ts'
import type { MOTES } from './motes.ts'
import { Picker } from './picker.ts'
import { ArenaRun, duelOn } from './run.ts'
import { pay, read } from './store.ts'
import { ensureStyles } from './styles.ts'

interface Setup { duel?: { rounds?: number; dojo?: string | null } }

let picker: Picker | null = null
let run: ArenaRun | null = null
let takeDown: (() => void) | null = null

function begin(ctx: FeatureContext): void {
  const { on } = read()
  if (!on.length) return
  const tier = ctx.hook<{ tier: keyof typeof MOTES }>('perfInfo').tier
  run = ArenaRun.find(ctx, on, tier, getSettings().reduceMotion)
  if (run) takeDown = showLive(on)
}

function end(): void {
  takeDown?.()
  takeDown = null
  run?.dispose()
  run = null
}

/** The duel was played to its end screen: practice pays nothing. */
function settle(ctx: FeatureContext, on: ArenaRun['on']): void {
  const { duel } = ctx.hook<{ setup: Setup }>('snapshot').setup
  if (duel?.dojo) return
  const earned = ctx.hook<{ last: { coins: number } | null }>('progressionInfo').last?.coins ?? 0
  showPaid(pay(on, document.getElementById('end')?.dataset.result === 'win', duel?.rounds ?? 1, earned))
}

const plugin: FeaturePlugin & { readonly run: ArenaRun | null; readonly picker: Picker | null } = {
  id: 'duel-arena-modifiers',
  label: 'Duel arena modifiers',

  mount() {
    const css = ensureStyles()
    picker = new Picker()
    return () => {
      end()
      picker?.dispose()
      picker = null
      css.remove()
    }
  },

  update(ctx, dt) {
    if (!picker) return
    if (ctx.phase === 'menu') picker.update()
    if (run && !run.update(dt)) {
      const { on } = run
      end()
      if (ctx.phase === 'ended') settle(ctx, on)
    }
    // (a duel that starts from the base or the city has no setup of ours before it, and stays as it is)
    if (!run && picker.offered && duelOn(ctx)) begin(ctx)
  },

  onModeChange(_ctx, mode) {
    if (picker && (mode === 'city' || mode === 'visit' || mode === 'base')) picker.offered = false
  },

  /** For checks. */
  get run() {
    return run
  },
  get picker() {
    return picker
  },
}

export default plugin
