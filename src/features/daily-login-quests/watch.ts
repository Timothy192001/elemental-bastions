// Sees the four quests being done. It only looks: at the game's hooks, at the base's stored forge, and for two results
// that nothing else tells of (a medal won again, a piece tempered) at the result on the page. A part of the game that is
// not there only means that its way of doing the quest is not there either.
import type { FeatureContext } from '../types.ts'
import { stationOf, type QuestId } from './rules.ts'
import { forged } from './store.ts'

/** Seconds between two looks. */
export const BEAT = 0.4

/** What is used of the hooks `cityInfo()`, `cityRaid()` and `standInfo()`. */
export interface CityReport { ready: boolean; failed: string; prompt: string | null; defense: unknown; map?: { open: boolean } | null }
interface RaidLook { raid: { phase: string; wave: number } }

/** The results on the page, of training-combos-dojo and blacksmith-forging. */
export const RESULTS = {
  medal: '.ebdt-root .ebdt-big:is(.bronze,.silver,.gold)',
  temper: '.ebfo-root:not([hidden]) .ebfo-end:not([hidden]) h3',
} as const

export class QuestWatch {
  private readonly find: (selector: string) => unknown
  private readonly forged: () => number
  /** what had been forged when the base was entered; null outside it */
  private had: number | null = null
  /** results already seen, so that one counts for one day only */
  private readonly seen: Record<keyof typeof RESULTS, unknown> = { medal: null, temper: null }

  constructor(find = (s: string): unknown => document.querySelector(s), count = forged) {
    this.find = find
    this.forged = count
  }

  /** Every beat: what has just been done. `day`: whose station is asked for. */
  look(ctx: FeatureContext, day: string): QuestId[] {
    const got: QuestId[] = []
    const { mode } = ctx
    const city = mode === 'city' ? ctx.hook<CityReport | null>('cityInfo') : null
    if (city?.ready && !city.defense && city.prompt === stationOf(day).label) got.push('station')
    if (this.forge(mode === 'city' || mode === 'base')) got.push('forge')
    if (mode === 'city' && this.fresh('medal')) got.push('medal')
    if (this.wave(ctx, mode, !!city?.defense)) got.push('wave')
    return got
  }

  private forge(there: boolean): boolean {
    if (!there) {
      this.had = null
      return false
    }
    const now = this.forged()
    const more = this.had !== null && now > this.had
    this.had = now
    return this.fresh('temper') || more
  }

  private fresh(what: keyof typeof RESULTS): boolean {
    const now = this.find(RESULTS[what])
    const was = this.seen[what]
    this.seen[what] = now
    return !!now && now !== was
  }

  private wave(ctx: FeatureContext, mode: string, raided: boolean): boolean {
    if (raided) {
      const raid = ctx.hook<RaidLook | null>('cityRaid')?.raid
      return !!raid && raid.wave > 0 && (raid.phase === 'rest' || raid.phase === 'held')
    }
    if (mode !== 'stand' || (ctx.phase !== 'play' && ctx.phase !== 'ending' && ctx.phase !== 'ended')) return false
    return (ctx.hook<{ cleared?: number } | null>('standInfo')?.cleared ?? 0) > 0
  }
}
