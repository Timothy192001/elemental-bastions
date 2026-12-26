// How a Duel is paced so that a person can win it, pure (no DOM, no Three). Three parts:
//  1. `FoePace`: when the computer's fighter may attack. Nobody is struck as a round opens, each kind of attack has
//     a cool-down of its own, a rest follows every attack, and each one is shown before it lands.
//  2. `Mercy`: what a blow may do to the player. A stun is short, does not add up, and is followed by a moment in
//     which nothing touches them and a longer one in which nothing stuns or shoves them.
//  3. A round's clean start: where both stand, and how big the first steps of the clock may be.
// Game side: `game.ts` (`duelPace`, `mercy`), in the mode 'duel' only; the start is every duelling mode's.

import type { ElementId } from './elements.ts'
import type { Difficulty } from './bot-skill.ts'

/** a run of blows, a heavy (a Surge move or an Ending too), an element move, the element charge */
export type AttackKind = 'chain' | 'heavy' | 'element' | 'charge'
const KINDS: readonly AttackKind[] = ['chain', 'heavy', 'element', 'charge']

type PerSkill = Record<Difficulty, number>

// ---- tuning ---------------------------------------------------------------
export const DUEL_PACE = {
  /** seconds after "Hajime!" (or after the standoff) in which the foe does not attack at all */
  grace: 1.2,
  /** the foe's rest after an attack is over, before the next of any kind */
  rest: { recruit: 1.5, samurai: 1.05, shogun: 0.75, master: 0.55 } as PerSkill,
  /** ... times this: the heavy hitters rest longer */
  restOf: { earth: 1.3, water: 1.1, fire: 1, air: 0.95 } as Record<ElementId, number>,
  /** ... give or take this share, so that it cannot be counted out */
  jitter: 0.2,
  /** each kind's own cool-down (s, Medium), from the moment it starts */
  cool: { chain: 1.6, heavy: 5, element: 3.6, charge: 7 } as Record<AttackKind, number>,
  /** ... and by skill */
  coolOf: { recruit: 1.4, samurai: 1, shogun: 0.8, master: 0.65 } as PerSkill,
  /**
   * Each element keeps its own time, against the numbers above and below. `open` / `next` / `element`: how long it draws
   * back; `cool`: how soon each kind of attack comes again; `counter`: what is left of its rest once it has turned one of
   * the player's moves away. Stone: long, plain wind-ups, and its heavies most often. Tide: one move after another.
   * Flame: short fuses and a rush across the court, then it has to wait like anybody. Gale: throws and rushes, few heavies.
   */
  beat: {
    earth: { open: 1.3, next: 1.15, element: 1.25, cool: { chain: 1.15, heavy: 0.8, element: 1, charge: 1.3 }, counter: 0.5 },
    water: { open: 1.1, next: 1.1, element: 1.05, cool: { chain: 1, heavy: 1.15, element: 0.85, charge: 1.15 }, counter: 0.65 },
    fire: { open: 0.95, next: 0.85, element: 0.9, cool: { chain: 0.9, heavy: 1.35, element: 1.15, charge: 0.75 }, counter: 0.85 },
    air: { open: 1, next: 0.95, element: 0.95, cool: { chain: 1.1, heavy: 1.3, element: 0.85, charge: 0.95 }, counter: 0.6 },
  } as Readonly<Record<ElementId, { open: number; next: number; element: number; cool: Readonly<Record<AttackKind, number>>; counter: number }>>,
  /** whatever the element and the skill, nothing is shown for less than this (s), and no counter comes sooner */
  least: { open: 0.27, next: 0.2, element: 0.32, counter: 0.35 },
  /** no big attack straight out of the grace: they first come this long into a round */
  first: { chain: 0, heavy: 3, element: 1.8, charge: 4 } as Record<AttackKind, number>,
  /** from the first sign of an attack to the blow (s): a chain's first blow, the ones after it, an element move */
  tell: {
    open: { recruit: 0.46, samurai: 0.38, shogun: 0.32, master: 0.27 } as PerSkill,
    next: { recruit: 0.32, samurai: 0.27, shogun: 0.23, master: 0.2 } as PerSkill,
    element: { recruit: 0.6, samurai: 0.48, shogun: 0.38, master: 0.32 } as PerSkill,
  },
  /** an element move is under way this long after it goes (its own clip and flight) */
  lasts: 0.9,
  /** after it has guarded against or got out of the way of one move, it is slow to answer the next (s) */
  wary: { recruit: 3.2, samurai: 2.2, shogun: 1.3, master: 0.9 } as PerSkill,
  /** a chain whose next blow does not come within this is over */
  chainGap: 1.2,
}

export const MERCY = {
  /** the longest the player is held by one stun, or several run together (s); lying on the ground is not cut short */
  most: 0.9,
  /** a stun of at least this counts as a real one */
  real: 0.4,
  /** after a real one: nothing touches them (s), and nothing stuns or shoves them (s) */
  safe: 0.45,
  firm: 1.6,
  /** after a small one (a blow that only checks them) */
  firmSmall: 0.7,
}

export const DUEL_START = {
  /** the clock's first steps after a match is shown are at most this (s) ... */
  step: 1 / 30,
  /** ... for so many frames */
  frames: 12,
  /** nor is any later step longer than this */
  most: 0.05,
  /** the longest way the two are moved in a tick as a standoff brings them together (m/s) */
  closing: 6,
}

/**
 * One on one, what each element brings. On the field Stone has half again as much health as Gale and takes less from
 * every blow, Flame's blows burn for two thirds as much again, and Gale has neither: with nobody to help, Gale lost.
 *  - `health`: the captain's (Stone's skin still takes 22% off every blow)
 *  - `power`: what the player's element moves do, against the table's
 *  - `reach`: how much wider they are than the table's (`BendOpen.wide`): moves of wind
 *  - `carried`: a blow does not stop a move under way, or shove them out of it: the wind has them
 */
export const DUEL_ELEMENT: Record<ElementId, { health: number; power: number; reach: number; carried: boolean }> = {
  earth: { health: 122, power: 1, reach: 1, carried: false },
  fire: { health: 120, power: 1, reach: 1, carried: false },
  water: { health: 122, power: 1.2, reach: 1, carried: false },
  air: { health: 126, power: 1.35, reach: 1.3, carried: true },
}

// ---- the foe ---------------------------------------------------------------
export interface FoePace {
  el: ElementId
  skill: Difficulty
  /** seconds of the opening grace left */
  grace: number
  /** rest left before any attack */
  rest: number
  /** per kind, seconds until it may be used again */
  cool: Record<AttackKind, number>
  /** the attack under way, or null */
  live: AttackKind | null
  /** an element move shown but not yet let go: seconds left; -1 none */
  tell: number
  /** seconds until it answers a move of the player's again */
  wary: number
  /** seconds the element move under way still takes */
  lasts: number
  /** seconds since the last blow of the chain began */
  sinceBlow: number
}

export function newFoePace(el: ElementId, skill: Difficulty): FoePace {
  const p: FoePace = { el, skill, grace: 0, rest: 0, cool: { chain: 0, heavy: 0, element: 0, charge: 0 }, live: null, tell: -1, wary: 0, lasts: 0, sinceBlow: 99 }
  openRound(p)
  return p
}

/** A round begins: the grace runs again, and nothing is left of the round before. */
export function openRound(p: FoePace): void {
  p.grace = DUEL_PACE.grace
  p.rest = 0
  for (const k of KINDS) p.cool[k] = DUEL_PACE.first[k]
  p.live = null
  p.tell = -1
  p.wary = p.lasts = 0
  p.sinceBlow = 99
}

export function restFor(p: FoePace, roll: number): number {
  return DUEL_PACE.rest[p.skill] * DUEL_PACE.restOf[p.el] * (1 + DUEL_PACE.jitter * (2 * roll - 1))
}

/**
 * One tick. `held`: the fight is not on (before "Hajime!", in a standoff), and the grace waits for it. `busy`: the
 * foe's attack is still under way. `stunned`: a move it was showing is lost.
 */
export function stepFoePace(p: FoePace, dt: number, now: { held: boolean; busy: boolean; stunned: boolean }, roll: number): void {
  if (now.held) {
    openRound(p)
    return
  }
  p.grace = Math.max(0, p.grace - dt)
  for (const k of KINDS) p.cool[k] = Math.max(0, p.cool[k] - dt)
  p.sinceBlow += dt
  p.lasts = Math.max(0, p.lasts - dt)
  p.wary = Math.max(0, p.wary - dt)
  if (p.tell >= 0) {
    if (now.stunned) {
      p.tell = -1
      p.rest = Math.max(p.rest, restFor(p, roll))
    } else p.tell = Math.max(0, p.tell - dt)
    return
  }
  if (p.live && !now.busy && p.lasts <= 0) {
    p.live = null
    p.rest = restFor(p, roll)
    return
  }
  if (!p.live) p.rest = Math.max(0, p.rest - dt)
}

/** Anything that can hurt, a wall put up in defence included, waits for this. (No pace: not a Duel's foe.) */
export const graceOver = (p: FoePace | null): boolean => !p || p.grace <= 0

/** May it begin an attack of this kind now? */
export function mayAttack(p: FoePace, kind: AttackKind): boolean {
  return p.grace <= 0 && p.rest <= 0 && p.live === null && p.tell < 0 && p.cool[kind] <= 0
}

/** The next blow of the chain under way: allowed as long as it comes soon enough after the last. */
export function mayChain(p: FoePace): boolean {
  return p.live === 'chain' && p.sinceBlow <= DUEL_PACE.chainGap
}

/** An attack has begun. */
export function attackBegan(p: FoePace, kind: AttackKind): void {
  if (kind === 'chain') p.sinceBlow = 0
  if (p.live === kind) return
  p.live = kind
  p.tell = -1
  p.lasts = kind === 'element' ? DUEL_PACE.lasts : 0
  p.cool[kind] = coolFor(p, kind)
}

/** Seconds from the start of an attack of this kind to the next of the same kind. */
export function coolFor(p: FoePace, kind: AttackKind): number {
  return DUEL_PACE.cool[kind] * DUEL_PACE.coolOf[p.skill] * DUEL_PACE.restOf[p.el] * DUEL_PACE.beat[p.el].cool[kind]
}

/** An element move: shown first. Returns the seconds until it goes. */
export function showElement(p: FoePace): number {
  p.tell = Math.max(DUEL_PACE.least.element, DUEL_PACE.tell.element[p.skill] * DUEL_PACE.beat[p.el].element)
  return p.tell
}

/** It has answered a move of the player's (a guard, a wall, a dodge, a jump): it comes back at them the sooner for it. */
export function answered(p: FoePace): void {
  p.wary = DUEL_PACE.wary[p.skill]
  p.rest = Math.min(p.rest, Math.max(DUEL_PACE.least.counter, p.rest * DUEL_PACE.beat[p.el].counter))
}

/** Seconds from a blow's start until it lands, for a clip in which it lands after `hitAt`. */
export function blowLead(p: FoePace, hitAt: number, opening: boolean): number {
  const k = opening ? 'open' : 'next'
  return Math.max(hitAt, DUEL_PACE.least[k], DUEL_PACE.tell[k][p.skill] * DUEL_PACE.beat[p.el][k])
}

// ---- the player ---------------------------------------------------------------
export interface Mercy {
  /** seconds held so far by the stun under way */
  held: number
  /** seconds in which nothing stuns or shoves the player */
  firm: number
}

export function newMercy(): Mercy {
  return { held: 0, firm: 0 }
}

/**
 * One tick of the player's stun. `down`: lying on the ground (that runs its course). Returns the stun that is left,
 * and the seconds in which nothing may touch them from now on (0 for none).
 */
export function stepMercy(m: Mercy, stun: number, down: boolean, dt: number): { stun: number; safe: number } {
  if (m.firm > 0) {
    m.firm = Math.max(0, m.firm - dt)
    m.held = 0
    return { stun: down ? stun : 0, safe: 0 }
  }
  if (stun > 0 || down) {
    m.held += dt
    if (down || m.held < MERCY.most) return { stun, safe: 0 }
  } else if (m.held <= 0) return { stun: 0, safe: 0 }
  const real = m.held >= MERCY.real
  m.held = 0
  m.firm = real ? MERCY.firm : MERCY.firmSmall
  return { stun: 0, safe: real ? MERCY.safe : 0 }
}

// ---- the start ---------------------------------------------------------------
/** The step the match's clock takes for a frame of `raw` seconds, `frame` frames after it was shown. */
export function startStep(raw: number, frame: number): number {
  if (!(raw > 0)) return 0
  return Math.min(raw, frame < DUEL_START.frames ? DUEL_START.step : DUEL_START.most)
}

/** A fighter's health in a Duel; `usual`: that element's captain on the field, `hp`: this one (its class counts). */
export function duelHealth(el: ElementId, hp: number, usual: number): number {
  return Math.round((DUEL_ELEMENT[el].health * hp) / Math.max(1, usual))
}

export interface Mark {
  x: number
  z: number
  yaw: number
}

/** Where the two stand as a round begins: `apart` m from each other, face to face, the player on the -x side. */
export function duelMarks(start: { x: number; z: number }, apart: number): [Mark, Mark] {
  return [
    { x: start.x - apart / 2, z: start.z, yaw: Math.PI / 2 },
    { x: start.x + apart / 2, z: start.z, yaw: -Math.PI / 2 },
  ]
}

/** From `x` towards `to`, no faster than the standoff closes in. */
export function walkIn(x: number, to: number, dt: number): number {
  const most = DUEL_START.closing * dt
  const d = to - x
  return Math.abs(d) <= most ? to : x + Math.sign(d) * most
}

/** What a fighter carries from one moment to the next that must not cross into a new round. */
export interface Carried {
  x: number
  z: number
  yaw: number
  drawYaw: number
  animYaw: number
  prevYaw: number
  kx: number
  kz: number
  stepVx: number
  stepVz: number
  stepT: number
  swing: number
  swingStep: number
  hits: unknown[]
  cooldown: number
  bendCd: number
  techCd: number
  kitCd: number
  chargeCd: number
  bendThinkT: number
  stunT: number
  downT: number
  burnT: number
  slowT: number
  soakT: number
  frostT: number
  guard: number
  hitT: number
  castFaceT: number
  cast: string
}

/** Puts a fighter on its mark, at rest, with nothing under way. (Its `mv`, guard and combo have resets of their own.) */
export function putOnMark(f: Carried, m: Mark): void {
  f.x = m.x
  f.z = m.z
  f.yaw = f.drawYaw = f.animYaw = f.prevYaw = m.yaw
  f.kx = f.kz = f.stepVx = f.stepVz = f.stepT = 0
  f.swing = -1
  f.swingStep = 0
  f.hits.length = 0
  f.cooldown = f.bendCd = f.techCd = f.kitCd = f.chargeCd = f.bendThinkT = 0
  f.stunT = f.burnT = f.slowT = f.soakT = f.frostT = f.guard = f.castFaceT = 0
  f.downT = -1
  f.hitT = 9
  f.cast = ''
}
