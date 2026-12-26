// When the banner stands, which phase the champion is in and what its bar says (pure). The champion's own rules
// (faction-siege-bosses) know two halves, calm and enraged; the third phase is only told, nothing about it changes.
import { BOSS, SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { BOSS_ATTACKS, type SiegeBossFight } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import type { FactionId } from '../../bases/core/index.ts'

export const INTRO = {
  /** s the banner stands: the champion strides in and cannot be hurt for `BOSS.enter`, so its bar is up before the first blow counts */
  banner: 2.5,
  /** share of its health at which the last phase is called */
  last: 0.2,
  /** s a phase's name stands in the place of the champion's */
  call: 2.4,
  /** s a blow's share stays pale on the bar before it drains, and how fast it does (share a second) */
  late: 0.45,
  drain: 0.3,
} as const

export type Phase = 1 | 2 | 3
export const NUMERAL: Readonly<Record<Phase, string>> = { 1: 'I', 2: 'II', 3: 'III' }
export const PHASE_NAMES: Readonly<Record<Phase, string>> = { 1: 'The Assault', 2: 'Enraged', 3: 'Faltering' }
/** Where the bar is marked. */
export const MARKS: readonly number[] = [BOSS.enrage.at, INTRO.last]

/** As much of the champion's fight as is read here. */
export type ChampionNow = Pick<SiegeBossFight, 'faction' | 'hp' | 'maxHp' | 'state' | 't' | 'clock' | 'enraged' | 'strain' | 'charge' | 'attack' | 'alive'>

export const shareOf = (f: ChampionNow): number => Math.max(0, f.hp / f.maxHp)

export function phaseOf(f: ChampionNow): Phase {
  // (struck deep in the middle of a leap it is enraged only once it lands)
  return !f.enraged ? 1 : shareOf(f) <= INTRO.last ? 3 : 2
}

export const phaseCall = (p: Phase): string => `Phase ${NUMERAL[p]} · ${PHASE_NAMES[p]}`

/** The attack it keeps for its second half. */
export const heldBack = (faction: FactionId): string => BOSS_ATTACKS[faction].find((a) => a.phase === 2)?.name ?? ''

/** The line of its roar: told for a second or two, so made once. */
const NEW: Partial<Record<FactionId, string>> = {}

export type LineKind = '' | 'attack' | 'now' | 'open' | 'rage'
export interface Line {
  kind: LineKind
  text: string
  /** 0..1: how far an attack is wound up, or how much is left of a broken stance */
  k: number
}

/** The line under the bar: what is about to happen, or what to do. Written into `out`. */
export function lineOf(f: ChampionNow, out: Line): Line {
  out.kind = out.text = ''
  out.k = 0
  if (f.state === 'windup' && f.attack) {
    out.kind = f.charge > 0.7 ? 'now' : 'attack'
    out.text = f.attack.name
    out.k = f.charge
  } else if (f.state === 'broken') {
    out.kind = 'open'
    out.text = 'Stance broken: strike!'
    out.k = Math.max(0, 1 - f.t / BOSS.poise.broken)
  } else if (f.state === 'roar') {
    out.kind = 'rage'
    out.text = NEW[f.faction] ??= `New: ${heldBack(f.faction)}`
    out.k = 1
  }
  return out
}

/** What was just lost stays a moment, then drains. */
export class LateShare {
  share = 1
  private last = 1
  private wait = 0

  step(dt: number, now: number): number {
    if (now < this.last - 1e-6) this.wait = INTRO.late
    this.last = now
    this.wait -= dt
    if (this.wait <= 0) this.share = Math.max(now, this.share - dt * Math.max(INTRO.drain, (this.share - now) * 2.5))
    return (this.share = Math.max(now, this.share))
  }
}

export const nameOf = (faction: FactionId): { name: string; title: string; glow: string } => {
  const { name, title, glow } = SIEGE_BOSSES[faction]
  return { name, title, glow: `#${glow.toString(16).padStart(6, '0')}` }
}
