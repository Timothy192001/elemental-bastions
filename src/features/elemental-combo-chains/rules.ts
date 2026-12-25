// The rules of a combo chain (pure: no page, no three.js): what makes a link, what breaks the chain, what each link is
// worth in light and in sound. Tests in elemental-combo-chains.test.ts.
import type { FactionId } from '../../bases/core/index.ts'
import { COUNT } from '../../game/combo-count.ts'

export const CHAIN = {
  /** seconds a chain waits for the next link: in a match as long as the game's own hits in a row, so both end together; in a
   *  raid long enough for the slowest throw from the wall (2 s to throw again, and its flight) */
  match: COUNT.window,
  raid: 3.2,
  /** two blows closer than this (s) are one: a splash, an echo, a stream */
  gap: 0.14,
  /** a single hit is no chain: nothing is shown or heard before this many */
  from: 2,
  /** the links that surge; the last of them is the finisher, and how many marks the chain has */
  surge: 3,
  finisher: 5,
  /** this share of the player's whole health lost at once breaks it */
  breaks: 0.08,
} as const

export type Surge = 'none' | 'surge' | 'finisher'
export const surgeAt = (link: number): Surge => (link === CHAIN.finisher ? 'finisher' : link === CHAIN.surge ? 'surge' : 'none')

/** Blows landed one after another. */
export class Chain {
  links = 0
  private readonly window: number
  private since = 99

  constructor(window: number) {
    this.window = window
  }

  /** Once a frame. True in the one in which the chain has run out. */
  step(dt: number): boolean {
    this.since += dt
    return this.since > this.window && this.drop()
  }

  /** A blow landed, on however many at once. The links there are now, or 0 when it belongs to the blow before. */
  hit(): number {
    if (this.links && this.since < CHAIN.gap) return 0
    this.since = 0
    return ++this.links
  }

  /** Something too small for a link landed: the chain goes on waiting. */
  keep(): void {
    if (this.links) this.since = Math.min(this.since, CHAIN.gap)
  }

  /** True if there was one to lose. */
  drop(): boolean {
    const had = this.links > 0
    this.links = 0
    return had
  }
}

// ---- light ----

/** One band of the element: a ribbon that winds up round whoever was struck, or a ring that runs out over the ground. */
export interface Band { ring: boolean; radius: number; arc: number; rise: number; width: number; turn: number; life: number; wait: number }

export const LOOK = {
  /** bands there are at once; the oldest makes way */
  slots: 24,
  /** nothing lives longer (s) */
  most: 1.1,
} as const

/** How many ribbons and rings a link has. They grow up to the finisher; after it the chain burns on lower. */
export function bandsOf(link: number): { ribbons: number; rings: number } {
  if (link < CHAIN.from) return { ribbons: 0, rings: 0 }
  if (link > CHAIN.finisher) return { ribbons: 2, rings: 0 }
  return { ribbons: link === CHAIN.finisher ? 6 : link - 1, rings: link === CHAIN.finisher ? 2 : link === CHAIN.surge ? 1 : 0 }
}

/** The bands of a link, told one by one. `share`: 0-1 of the ribbons (slow frames, low quality); a ring always comes.
 *  The same object is told each time: copy what you keep. */
export function flourish(link: number, share: number, tell: (b: Band) => void): void {
  const { ribbons, rings } = bandsOf(link)
  if (!ribbons) return
  const k = Math.min(link, CHAIN.finisher) / CHAIN.finisher
  const n = Math.max(1, Math.round(ribbons * Math.min(1, Math.max(0, share))))
  for (let i = 0; i < n; i++) {
    band.ring = false
    band.radius = 0.6 + 0.5 * k + (i % 2) * 0.16
    band.arc = 1.5 + 1.5 * k
    band.rise = 0.8 + 1.3 * k
    band.width = 0.12 + 0.12 * k
    // (each chain link begins a little further round)
    band.turn = (i / n) * Math.PI * 2 + link * 0.9
    band.life = 0.42 + 0.3 * k
    band.wait = i * 0.025
    tell(band)
  }
  for (let i = 0; i < rings; i++) {
    band.ring = true
    band.radius = 1.3 + 1.5 * k * (1 - i * 0.35)
    band.arc = Math.PI * 2
    band.rise = 0
    band.width = 0.16 + 0.14 * k
    band.turn = i * 1.7
    band.life = 0.5 + 0.25 * k
    band.wait = i * 0.12
    tell(band)
  }
}
const band: Band = { ring: false, radius: 0, arc: 0, rise: 0, width: 0, turn: 0, life: 0, wait: 0 }

// ---- sound ----

export interface Note { hz: number; at: number; gain: number }

/** D, G, A, D: four steps up, all of them in the scale of the game's music (score.ts), so a chime never jars with it. */
export const STEPS: readonly number[] = [587.33, 783.99, 880, 1174.66]
const FIFTH = 1.5

/** What a link rings: one soft note, higher with each up to the finisher and as high after it; a surge adds the fifth
 *  over it, and the finisher runs up the whole scale. */
export function chimeOf(link: number): readonly Note[] {
  if (link < CHAIN.from) return []
  const hz = STEPS[Math.min(link - CHAIN.from, STEPS.length - 1)]
  const s = surgeAt(link)
  if (s === 'finisher') return [...STEPS.map((h, i) => ({ hz: h, at: i * 0.055, gain: 0.55 + i * 0.12 })), { hz: hz * FIFTH, at: 0.24, gain: 0.45 }]
  if (s === 'surge') return [{ hz, at: 0, gain: 0.85 }, { hz: hz * FIFTH, at: 0.06, gain: 0.5 }]
  return [{ hz, at: 0, gain: link > CHAIN.finisher ? 0.45 : 0.7 }]
}

// ---- words ----

export const NAMES: Readonly<Record<FactionId, string>> = { flame: 'Flame', tide: 'Tide', stone: 'Stone', gale: 'Gale' }
export const wordOf = (faction: FactionId, link: number): string =>
  `${NAMES[faction]} ${{ none: 'chain', surge: 'surge', finisher: 'finisher' }[surgeAt(link)]}`

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')
export const SHARE: Readonly<Record<Tier, number>> = { low: 0.5, medium: 0.8, high: 1 }
