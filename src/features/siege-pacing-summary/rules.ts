// The numbers of siege-pacing-summary, what is said of a siege's waves, and what a finished fight came to (pure).
import { formatTime } from '../../game/flow.ts'
import { WAVE_NAMES, type Side } from '../war-gate-tactics/rules.ts'

export const TEMPO = {
  /** Shields go up this near (m) to where a gun reaches, or to the wall. */
  shields: 5,
  wall: 31,
  /** Seconds into waves 2 and 3 until, at the latest, the garrison's next men come (an attack) or the enemy's (a defense). */
  relief: [16, 5],
  reserve: [6, 4],
} as const

/** A siege's waves: the wall, the Plaza, the Citadel. */
export const WAVES = 3
const PLAZA = 1

// ---- what is said of them ----

export type CueKind = 'start' | 'clear' | 'lost'
export interface Cue { kind: CueKind; title: string; text: string }
/** Seconds each stands on the page. */
export const STANDS: Readonly<Record<CueKind, number>> = { start: 2.4, clear: 1.9, lost: 1.9 }

/** What is read of a siege (`SiegeMatch`). */
export interface SiegeSeen {
  readonly phase: string
  readonly stage: 'outer' | 'inner' | 'closed'
  readonly stage1Time: number
  readonly stage2Time: number
  readonly inner: { readonly zones: readonly { readonly taken: boolean }[] } | null
  readonly result: { readonly winner: string } | null
}

/** The seconds a siege was fought, both its stages. */
export const fought = (m: SiegeSeen): number => m.stage1Time + m.stage2Time
export const wonBy = (side: Side, m: SiegeSeen): boolean => m.result?.winner === (side === 'attack' ? 'attacker' : 'defender')

/** Follows one siege and says each thing once: a wave begins, a wave is over. Allocates only when there is something to say. */
export class WaveStory {
  readonly side: Side
  /** the wave it is in; 0: it has not begun */
  wave = 0
  private done = 0
  private since = 0
  private told = false
  /** (the Plaza falls as the last wave begins: one after the other) */
  private next: Cue | null = null
  private wait = 0

  constructor(side: Side) {
    this.side = side
  }

  /** Every frame, `dt` seconds on. */
  look(m: SiegeSeen, dt: number): Cue | null {
    if (m.result) return this.end(m)
    if (this.next && (this.wait -= dt) <= 0) {
      const cue = this.next
      this.next = null
      return cue
    }
    if (m.phase === 'breach_transition' && !this.done) return this.over(m)
    const wave = m.stage === 'outer' ? 1 : m.stage === 'inner' ? (m.inner?.zones[PLAZA].taken ? 3 : 2) : this.wave
    if (wave === this.wave) return null
    this.wave = wave
    const start: Cue = { kind: 'start', title: `Wave ${wave} of ${WAVES}`, text: WAVE_NAMES[this.side][wave - 1] }
    if (wave < WAVES) return start
    this.next = start
    this.wait = STANDS.clear
    return this.over(m)
  }

  /** The wave is over: cleared by an attack, lost by a defense. */
  private over(m: SiegeSeen): Cue {
    const took = formatTime(fought(m) - this.since)
    this.since = fought(m)
    const n = ++this.done
    return this.side === 'attack'
      ? { kind: 'clear', title: `Wave ${n} cleared`, text: `in ${took}` }
      : { kind: 'lost', title: n === 1 ? 'The wall is lost' : 'The Plaza is lost', text: `held for ${took}` }
  }

  private end(m: SiegeSeen): Cue | null {
    if (this.told) return null
    this.told = true
    this.next = null
    if (!wonBy(this.side, m)) return null
    if (this.side === 'defend') return { kind: 'clear', title: `Wave ${this.wave} held`, text: 'The siege is broken' }
    // (with the core gone early the waves before it are won as well: the end card counts all of them)
    this.done = WAVES - 1
    return this.over(m)
  }
}

// ---- what it came to ----

export interface Fact { label: string; value: string }

const of = (n: number, all: number): string => `${Math.max(0, Math.min(all, n))} of ${all}`
export const amount = (n: number): string => Math.max(0, Math.round(n) || 0).toLocaleString('en-US')

/** `wave`: the one it ended in. `damage`: the player's own. A defense that holds has lost the waves before it. */
export function siegeFacts(side: Side, m: SiegeSeen, wave: number, damage: number): Fact[] {
  const won = wonBy(side, m)
  return [
    { label: 'Damage dealt', value: amount(damage) },
    side === 'attack'
      ? { label: 'Waves cleared', value: of(won ? WAVES : wave - 1, WAVES) }
      : { label: 'Waves held', value: of(won ? WAVES + 1 - wave : 0, WAVES) },
    { label: 'Time', value: formatTime(fought(m)) },
  ]
}

/** What is read of a raid's score (`RaidScore` in siege-victory-summary). */
export interface RaidSeen {
  readonly waves: number
  readonly list: readonly { readonly seconds: number; readonly beaten: boolean }[]
}

/** `damage`: by everybody who defends the city, for the raid does not keep the player's apart. */
export const raidFacts = (s: RaidSeen, damage: number): Fact[] => [
  { label: 'Damage by all', value: amount(damage) },
  { label: 'Waves cleared', value: of(s.list.filter((w) => w.beaten).length, s.waves) },
  { label: 'Time', value: formatTime(s.list.reduce((n, w) => n + w.seconds, 0)) },
]

/** The health a raid's men have lost. They are gone from its list soon after they fall, so each is remembered. */
export class Toll {
  private readonly seen = new Set<{ readonly hp: number; readonly most: number }>()

  look(raiders: readonly { readonly hp: number; readonly most: number }[]): void {
    for (let i = 0; i < raiders.length; i++) this.seen.add(raiders[i])
  }

  get total(): number {
    let n = 0
    for (const r of this.seen) n += Math.max(0, r.most - Math.max(0, r.hp))
    return n
  }
}
