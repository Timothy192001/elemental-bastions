// Duels that are fair, clear and end cleanly: the four elements set against each other (balance.ts), a sign when the foe is
// open or has blocked (signs.ts), and a Victory / Defeat card with Rematch and Return to Base (card.ts). See README.md.
import { isDuelMode, type ModeId } from '../../game/modes.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { applyBalance } from './balance.ts'
import { EndCard } from './card.ts'
import { Scorer, verdict, wordsFor, type DuelNow, type Setup } from './rules.ts'
import { Signs } from './signs.ts'
import { addStyles } from './styles.ts'

let signs: Signs | null = null
let card: EndCard | null = null
let scorer = new Scorer()
/** this end has had its card (it may have been put away for the full record) */
let told = false

function show(ctx: FeatureContext, result: 'win' | 'loss'): void {
  const { duel } = ctx.hook<{ setup: Setup }>('snapshot').setup
  const last = ctx.hook<{ last: { xp: number; coins: number } | null }>('progressionInfo').last
  card = new EndCard(ctx, {
    result,
    words: wordsFor(result, ctx.element, duel?.foe, scorer.tally),
    tally: scorer.tally,
    seconds: ctx.hook<{ stats: { time: number } }>('flow').stats.time,
    pay: last && { xp: last.xp, coins: last.coins },
  })
}

function drop(): void {
  card?.dispose()
  card = null
}

const plugin: FeaturePlugin = {
  id: 'duel-balance-win-loss',
  label: 'Duel balance and results',

  mount(ctx) {
    const restore = applyBalance()
    const unstyle = addStyles()
    signs = new Signs(ctx.hud)
    return () => {
      drop()
      signs?.dispose()
      signs = null
      scorer = new Scorer()
      told = false
      unstyle()
      restore()
    }
  },

  update(ctx, dt) {
    if (!isDuelMode(ctx.mode as ModeId)) {
      if (card || told) drop()
      told = false
      return signs?.hide()
    }
    const d = ctx.hook<DuelNow>('duelInfo')
    scorer.step(d)
    signs?.update(ctx, d, dt)
    const result = verdict(ctx.phase, d)
    if (result && !told) {
      told = true
      show(ctx, result)
    } else if (!result && told) {
      drop()
      told = false
    }
  },
}

export default plugin
