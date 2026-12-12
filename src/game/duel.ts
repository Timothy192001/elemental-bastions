// Combat depth Step 35 (D12): Duel mode rules. You against one captain or rival in rounds: best of 1 / 3 / 5,
// 99 s a round, a timeout goes to the higher health share. Surge carries between rounds; Balance, Energy and Shed
// pips reset; Last Breath once a match. The ladder: the four rivals in a row, 30% of the health lost carries.
// Pure: no DOM, no Three.

import type { ElementId } from './elements.ts'

export type DuelRounds = 1 | 3 | 5
export type DuelSkill = 'recruit' | 'samurai' | 'shogun'
/** the opponent: an element captain, or that element's rival (unlocked by beating them in a match) */
export interface DuelFoe {
  el: ElementId
  rival: boolean
}

// ---- tuning ---------------------------------------------------------------
export const DUEL = {
  roundTime: 99,
  /**
   * smoothness pass (Tim, 12 Dec): the duel foe's damage multiplier. A bot's swing is a full-damage blow (fine when
   * bots swing rarely in a battle); a duel foe swings all the time, and at full damage each blow took a quarter to a
   * third of the player's health and stunned for ~1 s. At 0.6 an ordinary blow stays under the stagger line.
   */
  foeDamage: 0.6,
  rounds: [1, 3, 5] as readonly DuelRounds[],
  defaultRounds: 3 as DuelRounds,
  /** seconds of "Round N" before "Hajime!" and the fight */
  intro: 2.2,
  /** seconds after a round ends before the next */
  outro: 2.5,
  /** the arena: the open courtyard on the Ruined Plain; a soft ring pushes fighters back in */
  centre: { x: 0, z: 0 },
  /** where the two start: either side of this spot, in the courtyard in front of the Heartstone */
  start: { x: 0, z: 11 },
  ring: 22, // inside the Heartstone's clear ground (arena.ts heartClear 24): no ruins in the ring
  ringPush: 6,
  /** fighters start this far apart */
  apart: 9,
  /** the ladder: health lost carries this share into the next fight */
  ladderCarry: 0.3,
  ladder: ['fire', 'water', 'earth', 'air'] as readonly ElementId[],
  standoff: true,
}

export interface DuelState {
  rounds: DuelRounds
  round: number // 1-based
  wins: [number, number] // player, foe
  t: number // seconds into the current round (fight time)
  phase: 'intro' | 'fight' | 'outro' | 'done'
  phaseT: number
  lastWinner: 'player' | 'foe' | 'draw' | null
  status: 'play' | 'won' | 'lost'
}

export function newDuel(rounds: DuelRounds = DUEL.defaultRounds): DuelState {
  return { rounds, round: 1, wins: [0, 0], t: 0, phase: 'intro', phaseT: 0, lastWinner: null, status: 'play' }
}

export function normalizeRounds(v: unknown): DuelRounds {
  return v === 1 || v === 5 ? v : 3
}

export function toWin(rounds: DuelRounds): number {
  return Math.ceil(rounds / 2)
}

export function timeLeft(s: DuelState): number {
  return Math.max(0, DUEL.roundTime - s.t)
}

/** Who wins a round that ended now: KO first, else on time by the higher health share (equal: a draw). */
export function roundWinner(pShare: number, fShare: number, timedOut: boolean): 'player' | 'foe' | 'draw' | null {
  if (pShare <= 0 && fShare <= 0) return 'draw'
  if (fShare <= 0) return 'player'
  if (pShare <= 0) return 'foe'
  if (!timedOut) return null
  if (Math.abs(pShare - fShare) < 1e-6) return 'draw'
  return pShare > fShare ? 'player' : 'foe'
}

/** Step the duel. Returns an event: 'hajime' (a round starts), 'round-end', 'next' (set up the next round) or null. */
export function stepDuel(s: DuelState, dt: number, pShare: number, fShare: number): 'hajime' | 'round-end' | 'next' | null {
  s.phaseT += dt
  if (s.phase === 'intro') {
    if (s.phaseT >= DUEL.intro) {
      s.phase = 'fight'
      s.phaseT = 0
      s.t = 0
      return 'hajime'
    }
    return null
  }
  if (s.phase === 'fight') {
    s.t += dt
    const w = roundWinner(pShare, fShare, s.t >= DUEL.roundTime)
    if (!w) return null
    s.lastWinner = w
    // a draw counts for both (a fighting-game convention), but never ends the match on a draw by itself
    if (w === 'player' || w === 'draw') s.wins[0]++
    if (w === 'foe' || w === 'draw') s.wins[1]++
    s.phase = 'outro'
    s.phaseT = 0
    const need = toWin(s.rounds)
    if (s.wins[0] >= need && s.wins[0] > s.wins[1]) s.status = 'won'
    else if (s.wins[1] >= need && s.wins[1] > s.wins[0]) s.status = 'lost'
    else if (s.wins[0] >= need && s.wins[1] >= need) {
      // both reached it on a draw: one more round decides
      s.wins[0] = need - 1
      s.wins[1] = need - 1
    }
    return 'round-end'
  }
  if (s.phase === 'outro' && s.phaseT >= DUEL.outro) {
    if (s.status !== 'play') {
      s.phase = 'done'
      return null
    }
    s.round++
    s.phase = 'intro'
    s.phaseT = 0
    return 'next'
  }
  return null
}

export function roundLabel(s: DuelState): string {
  const need = toWin(s.rounds)
  if (s.rounds > 1 && s.wins[0] === need - 1 && s.wins[1] === need - 1) return 'Final round'
  return `Round ${s.round}`
}

/** The health a ladder fighter starts the next fight with (share of max): 30% of what was lost carries. */
export function ladderStart(hpShareAtEnd: number): number {
  return Math.max(0.1, 1 - (1 - Math.max(0, Math.min(1, hpShareAtEnd))) * DUEL.ladderCarry)
}

/** The soft ring: push back towards the centre, per second, for a fighter `d` m from it. */
export function ringPush(d: number): number {
  return d > DUEL.ring ? (d - DUEL.ring) * DUEL.ringPush : 0
}

/** Duel opponents the player may pick: every element's captain, and the rivals they have beaten. */
export function duelFoes(beaten: readonly ElementId[]): DuelFoe[] {
  const out: DuelFoe[] = []
  for (const el of DUEL.ladder) out.push({ el, rival: false })
  for (const el of DUEL.ladder) if (beaten.includes(el)) out.push({ el, rival: true })
  return out
}

export function foeKey(f: DuelFoe): string {
  return `${f.rival ? 'rival-' : ''}${f.el}`
}

export function parseFoe(v: unknown, fallback: ElementId): DuelFoe {
  if (typeof v !== 'string') return { el: fallback, rival: false }
  const rival = v.startsWith('rival-')
  const el = (rival ? v.slice(6) : v) as ElementId
  return DUEL.ladder.includes(el) ? { el, rival } : { el: fallback, rival: false }
}
