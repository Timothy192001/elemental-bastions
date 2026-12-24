// The tempering rules (pure): which pieces and bars can be worked, what a run of heat, blows and quench is worth, and the
// run itself. A temper is one bar and a level; a level is one percent, and there are never more of them than the piece
// has tiers, so the Blacksmith's own upgrades stay what opens the way.
import { BLUEPRINTS, type Blueprint } from '../../bases/blacksmith/index.ts'
import { clamp, type FactionId, type Rng, type StatId } from '../../bases/core/index.ts'

export type PieceKind = 'weapon' | 'gauntlets'
export const PIECE_KINDS: readonly PieceKind[] = ['weapon', 'gauntlets']

/** The bars a fight reads from the base's hero. Endurance is not one of them yet, so nobody is offered it. */
export const LIVE_STATS = ['power', 'defense', 'agility', 'health', 'recovery'] as const satisfies readonly StatId[]
export type LiveStat = (typeof LIVE_STATS)[number]

export const STAT_NAMES: Readonly<Record<LiveStat, string>> = {
  power: 'Power', defense: 'Defense', agility: 'Agility', health: 'Health', recovery: 'Recovery',
}

export const MOST_LEVELS = 5

export interface Temper {
  stat: LiveStat
  /** 1 to MOST_LEVELS; percent on that bar. */
  level: number
}

/** The tempers of one base, by blueprint id. */
export type Tempers = Readonly<Record<string, Temper>>

const SLOT = { weapon: 'hero-weapon', gauntlets: 'hero-bracers' } as const

export const pieceOf = (f: FactionId, kind: PieceKind): Blueprint => BLUEPRINTS.find((b) => b.faction === f && b.slot === SLOT[kind])!

/** The bars a piece can be tempered for: those it is made for and a fight reads, its strongest first. */
export const statsOf = (b: Blueprint): LiveStat[] =>
  LIVE_STATS.filter((s) => (b.weights[s] ?? 0) > 0).sort((x, y) => b.weights[y]! - b.weights[x]!)

const PIECES = new Map(BLUEPRINTS.filter((b) => b.slot === SLOT.weapon || b.slot === SLOT.gauntlets).map((b) => [b.id, b]))

/** Stored tempers made safe: they may come from a stranger's base code. */
export function readTempers(value: unknown): Record<string, Temper> {
  const out: Record<string, Temper> = {}
  if (typeof value !== 'object' || value === null) return out
  for (const [id, b] of PIECES) {
    const raw = Object.hasOwn(value, id) ? (value as Record<string, unknown>)[id] : null
    if (typeof raw !== 'object' || raw === null) continue
    const { stat, level } = raw as Partial<Record<keyof Temper, unknown>>
    const s = statsOf(b).find((x) => x === stat)
    if (s && typeof level === 'number' && level >= 1) out[id] = { stat: s, level: Math.min(MOST_LEVELS, Math.floor(level)) }
  }
  return out
}

/** What of a temper counts on a piece of this tier. */
export const levelNow = (t: Temper | undefined, tier: number): number => (t ? Math.min(t.level, tier) : 0)

// ---- what a run is worth --------------------------------------------------------------------------------------------

export type Mark = 'perfect' | 'good' | 'rough' | 'miss'
export type Grade = 'flawless' | 'sound' | 'flawed'

const WORTH: Readonly<Record<Mark, number>> = { perfect: 1, good: 0.7, rough: 0.35, miss: 0 }

export const JUDGE = {
  /** how far off a tap may be, in half widths of the band */
  perfect: 0.4, good: 1, rough: 1.8,
  /** what the three parts count for */
  heat: 0.25, blows: 0.5, quench: 0.25,
  /** from this quality on */
  flawless: 0.9, sound: 0.6,
} as const

export const GAIN: Readonly<Record<Grade, number>> = { flawless: 2, sound: 1, flawed: 0 }

export function markOf(value: number, band: Band): Mark {
  const off = Math.abs(value - band.at) / band.half
  return off <= JUDGE.perfect ? 'perfect' : off <= JUDGE.good ? 'good' : off <= JUDGE.rough ? 'rough' : 'miss'
}

/** 0 to 1 for a whole run: heat, the blows, quench. */
export function quality(marks: readonly Mark[]): number {
  const w = marks.map((m) => WORTH[m])
  const blows = w.slice(1, 1 + BLOWS)
  return (w[0] ?? 0) * JUDGE.heat + (blows.reduce((a, b) => a + b, 0) / BLOWS) * JUDGE.blows + (w[1 + BLOWS] ?? 0) * JUDGE.quench
}

// (a sum of tenths: a hair under the line is on it)
export const gradeOf = (q: number): Grade => (q >= JUDGE.flawless - 1e-9 ? 'flawless' : q >= JUDGE.sound - 1e-9 ? 'sound' : 'flawed')

/** The temper after a run; the very same one if nothing came of it. Work for another bar moves the whole temper there. */
export function worked(was: Temper | undefined, stat: LiveStat, grade: Grade, tier: number): Temper | undefined {
  const gain = GAIN[grade]
  if (!gain || tier < 1) return was
  const level = Math.max(was?.level ?? 0, Math.min(tier, MOST_LEVELS, levelNow(was, tier) + gain))
  return was?.stat === stat && was.level === level ? was : { stat, level }
}

// ---- the run --------------------------------------------------------------------------------------------------------

export const BLOWS = 5
/** Taps in a whole run. */
export const TAPS = BLOWS + 2

export type Phase = 'heat' | 'strike' | 'quench' | 'done'

export interface Band { at: number; half: number }

export const PACE = {
  /** s until the metal burns; the middle of its band */
  heat: { time: 2.8, faster: 0.15, half: 0.08, tighter: 0.006, from: 0.66, to: 0.84 },
  /** s for one sweep of the needle; it may sweep this often before the blow is lost */
  strike: { time: 1.25, faster: 0.08, half: 0.11, tighter: 0.008, from: 0.16, to: 0.84, apart: 0.2, sweeps: 4 },
  /** s in which the steel loses about two thirds of its heat; lost for good under `cold` */
  quench: { time: 1.2, faster: 0.08, half: 0.065, tighter: 0.005, from: 0.24, to: 0.42, cold: 0.06 },
  /** s that a tap is shown and no other is taken: after a blow, and between the parts */
  pause: 0.3, turn: 0.75,
} as const

const pick = (rng: Rng, from: number, to: number): number => from + rng() * (to - from)

/** One piece on the fire. `value` is the needle and `band` where it should be when tapped, both 0 to 1. */
export class ForgeRun {
  phase: Phase = 'heat'
  value = 0
  readonly band: Band = { at: 0, half: 0 }
  readonly marks: Mark[] = []
  /** How hot the metal is, 0 to 1: for the picture. */
  glow = 0
  /** s until the next tap is taken; the needle stands still meanwhile. */
  rest = 0
  private t = 0
  /** how often the needle has gone across since the last blow */
  private sweeps = 0
  private next: Phase | 'blow' | null = null
  private readonly level: number
  private readonly rng: Rng

  /** `level`: how far the piece is already, 0 to 4; each one is a little faster and tighter. */
  constructor(level: number, rng: Rng) {
    this.level = clamp(Math.floor(level), 0, MOST_LEVELS - 1)
    this.rng = rng
    this.begin('heat')
  }

  get over(): boolean {
    return this.phase === 'done'
  }

  private begin(phase: Phase): void {
    this.phase = phase
    this.t = this.sweeps = 0
    if (phase === 'done') return
    const p = PACE[phase]
    this.value = phase === 'quench' ? 1 : 0
    this.band.half = p.half - p.tighter * this.level
    this.aim()
  }

  /** A new place for the band; between two blows never the old one again. */
  private aim(): void {
    if (this.phase === 'done') return
    const { from, to } = PACE[this.phase]
    const was = this.band.at
    let at = pick(this.rng, from, to)
    if (this.phase === 'strike' && this.marks.length > 1 && Math.abs(at - was) < PACE.strike.apart) at = was < 0.5 ? was + PACE.strike.apart : was - PACE.strike.apart
    this.band.at = at
  }

  /** Time goes on. A mark, if the moment was let slip. */
  step(dt: number): Mark | null {
    if (this.over || !(dt > 0)) return null
    if (this.rest > 0) {
      this.rest -= dt
      if (this.rest > 0) return null
      dt = -this.rest
      this.rest = 0
      const { next } = this
      this.next = null
      if (next === 'blow') {
        this.aim()
        this.sweeps = 0
      } else if (next) this.begin(next)
      if (this.over) return null
    }
    this.t += dt
    const p = PACE[this.phase as Exclude<Phase, 'done'>]
    const time = p.time - p.faster * this.level
    if (this.phase === 'heat') {
      this.glow = this.value = Math.min(1, this.t / time)
      return this.value >= 1 ? this.mark('miss') : null
    }
    if (this.phase === 'strike') {
      const at = (this.t / time) % 2
      this.value = at < 1 ? at : 2 - at
      this.sweeps += dt / time
      // (it cools on the anvil, but never so far that it cannot be seen)
      this.glow = Math.max(0.5, this.glow - dt * 0.035)
      return this.sweeps >= PACE.strike.sweeps ? this.mark('miss') : null
    }
    this.value = Math.exp(-this.t / time)
    this.glow = Math.min(this.glow, this.value)
    return this.value <= PACE.quench.cold ? this.mark('miss') : null
  }

  /** The player's one button. Null while nothing is asked of them. */
  tap(): Mark | null {
    return this.over || this.rest > 0 ? null : this.mark(markOf(this.value, this.band))
  }

  private mark(m: Mark): Mark {
    this.marks.push(m)
    const n = this.marks.length
    const more = this.phase === 'strike' && n < 1 + BLOWS
    this.next = more ? 'blow' : this.phase === 'heat' ? 'strike' : this.phase === 'strike' ? 'quench' : 'done'
    this.rest = more ? PACE.pause : PACE.turn
    return m
  }
}
