// The campaign's ranks in the running game: a victory is entered, the base is raised to its rank, and the campaign map
// asks for fewer stars. Everything is read from storage anew, for another page of the game may have written it.
import { CAMPAIGN } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import type { FeatureContext } from '../types.ts'
import { MapLine, Note, addStyles } from './page.ts'
import { RANKS, addWin, missing, newProgress, opened, rankOf, standing, type Progress, type Win } from './rules.ts'
import { loadProgress, newGameBegun, raiseBase, saveProgress } from './store.ts'
import { WinWatch } from './watch.ts'

/** Seconds between two looks at the page. */
const LOOK = 0.25
/** Where the base may be raised and a note may come; a match is left alone. */
const PLACES: readonly string[] = ['menu', 'city', 'base', 'visit']

/** The map's own rule, a plain number of its table that it reads at each look. */
const gate = CAMPAIGN as { citadelStars: number }

const loading = (): boolean => document.getElementById('boot')?.hidden === false

export class CampaignRanks {
  readonly note = new Note()
  private readonly unstyle = addStyles()
  private readonly watch = new WinWatch((w) => this.won(w))
  private readonly line = new MapLine(() => standing(loadProgress(), stage2.load().levels))
  private readonly stars = gate.citadelStars
  private since = 0
  /** One thing at a time on coming home: the city's first picture, the report on the fight, then this. (Lists that keep
   *  themselves up to date, so a look costs nothing.) */
  private readonly before = [document.getElementsByClassName('ebct-veil'), document.getElementsByClassName('ebhr-card')] as const

  constructor() {
    this.settle()
  }

  /** The base and the map as the rank has them. Also mends a base whose rank was entered just before the page closed. */
  private settle(p: Progress = loadProgress()): ReturnType<typeof raiseBase> {
    gate.citadelStars = Math.min(this.stars, rankOf(p).stars)
    return raiseBase(rankOf(p))
  }

  won(w: Win): void {
    const was = loadProgress()
    const now = addWin(was, w)
    const kept = saveProgress(now)
    const levels = this.settle(now)
    const pieces = now.rank > was.rank ? opened(levels.was, levels.now, rankOf(was), rankOf(now)) : []
    const next = RANKS[now.rank]
    const lost = kept ? '' : ' This device does not keep saves.'
    if (now.rank > was.rank) this.note.tell({ rank: true, title: `Campaign rank ${now.rank}: ${rankOf(now).name}`, text: `${pieces.join(' · ') || 'Your base is past what it gives already'}.${lost}` })
    else if (next) this.note.tell({ title: 'Campaign victory', text: `To ${next.name}: ${missing(now)}.${lost}` })
  }

  onMode(mode: string): void {
    this.note.moved()
    if (!PLACES.includes(mode)) return
    if (newGameBegun()) {
      saveProgress(newProgress())
      this.note.clear()
    }
    this.settle()
  }

  update(ctx: FeatureContext, dt: number): void {
    this.watch.update(ctx)
    if ((this.since += dt) >= LOOK) {
      this.since = 0
      this.line.look()
    }
    if (!this.note.waiting) return
    this.note.update(dt, (PLACES.includes(ctx.mode) ? !this.watch.raiding : ctx.phase === 'ended') && !loading(), this.before[0].length + this.before[1].length > 0)
  }

  dispose(): void {
    gate.citadelStars = this.stars
    this.note.dispose()
    this.line.dispose()
    this.unstyle()
  }
}
