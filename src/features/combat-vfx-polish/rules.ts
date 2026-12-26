// The numbers and pure rules of this feature: which blow throws what in which fight, how hard it is felt, and when a limb
// draws a trail. No page, no three.js. Tests: combat-vfx-polish.test.ts.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')

/** The number the shaders know a faction by. */
const ORDER: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']
export const LOOK = Object.fromEntries(FACTION_IDS.map((f) => [f, ORDER.indexOf(f)])) as Readonly<Record<FactionId, number>>

/** One on one the ground marks, the debris of every blow and the feel of a heavy one are there already (README.md). */
export type Fight = 'duel' | 'siege'
const FIGHTS: Readonly<Record<string, Fight>> = { duel: 'duel', trial: 'duel', trial2: 'duel', siege: 'siege', assault: 'siege' }
export const fightOf = (mode: string, phase: string): Fight | null => (phase === 'play' || phase === 'ending' ? (FIGHTS[mode] ?? null) : null)

/** `block` / `parry`: caught on a guard, turned aside. */
export type Blow = 'light' | 'heavy' | 'charged' | 'block' | 'parry'

export interface Spray {
  /** sparks at full quality */
  readonly n: number
  /** m/s, and half the angle they spread over (radians) */
  readonly speed: number
  readonly spread: number
  readonly life: number
  readonly size: number
}
export const SPRAY: Readonly<Record<Blow, Spray>> = {
  light: { n: 5, speed: 6, spread: 0.55, life: 0.2, size: 0.8 },
  heavy: { n: 11, speed: 9, spread: 0.6, life: 0.28, size: 1 },
  charged: { n: 18, speed: 12, spread: 0.75, life: 0.36, size: 1.25 },
  block: { n: 6, speed: 6, spread: 0.9, life: 0.18, size: 0.75 },
  parry: { n: 12, speed: 10, spread: 1.2, life: 0.26, size: 0.95 },
}
/** share of the sparks by quality, and with Reduce motion */
export const SHARE: Readonly<Record<Tier, number>> = { low: 0.5, medium: 0.75, high: 1 }
export const CALM = 0.5

/** Does this blow throw sparks of ours in this fight? */
export const throwsSparks = (fight: Fight, blow: Blow): boolean => fight === 'siege' || blow !== 'light'
export const leavesMark = (fight: Fight, blow: Blow): boolean => fight === 'siege' && (blow === 'heavy' || blow === 'charged')

export const MARK = {
  /** seconds it lies there; whole for the first `hold` of it */
  life: { flame: 3.2, tide: 2.8, stone: 2.2, gale: 1.6 } as Readonly<Record<FactionId, number>>,
  hold: 0.35,
  /** m in radius */
  heavy: 0.85,
  charged: [1.1, 1.7],
  /** two of one faction this near and this young are one (m, s) */
  near: 0.7,
  young: 0.5,
  /** left out where the ground has room for less than this share of it */
  room: 0.45,
} as const
export const markRadius = (blow: Blow, charge: number): number => (blow === 'charged' ? MARK.charged[0] + (MARK.charged[1] - MARK.charged[0]) * charge : MARK.heavy)

export interface Felt {
  /** seconds the world holds; the game keeps the longer of this and its own, so the two never add up */
  readonly stop: number
  /** shake (under camera.ts `shakeMin` there is none), and how far the picture pushes in (m) */
  readonly trauma: number
  readonly push: number
}
const NOTHING: Felt = { stop: 0, trauma: 0, push: 0 }
export const FELT = { heavy: { stop: 0.05, trauma: 0.27, push: 0.1 }, stop: [0.075, 0.11], trauma: 0.32, push: [0.1, 0.25], gap: 0.12 } as const
/** What is added to the picture for a blow of the player's. */
export function feltOf(fight: Fight, blow: Blow, charge: number): Felt {
  if (blow === 'heavy') return fight === 'siege' ? FELT.heavy : NOTHING
  if (blow !== 'charged') return NOTHING
  const at = ([a, b]: readonly [number, number]): number => a + (b - a) * charge
  // (one on one the game has shaken the picture for it as for any heavy blow)
  return { stop: at(FELT.stop), trauma: fight === 'siege' ? FELT.trauma : 0, push: at(FELT.push) }
}

/** Remembers a charged throw until its blows have landed. `throws` / `thrown`: hold-charge.ts `ChargeView`. */
export class ChargeWatch {
  private seen = -1
  private left = 0
  private level = 0
  static readonly keep = 1.6

  step(dt: number, v: { readonly throws: number; readonly thrown: number }): void {
    this.left = Math.max(0, this.left - dt)
    this.look(v)
  }

  private look(v: { readonly throws: number; readonly thrown: number }): void {
    if (this.seen >= 0 && v.throws !== this.seen) {
      this.left = ChargeWatch.keep
      this.level = Math.min(1, Math.max(0, v.thrown))
    }
    this.seen = v.throws
  }

  /** The charge behind a heavy blow that lands now, 0-1. (Asked in the middle of a frame: a throw may be newer than `step`.) */
  now(v: { readonly throws: number; readonly thrown: number }): number {
    this.look(v)
    return this.left > 0 ? this.level : 0
  }
}

/** Which way a blow went, from the way the picture was knocked by it (undoes hit-feel.ts `kickOnScreen`). */
export function wayOf(yaw: number, right: number, up: number, dip: number, out: { x: number; z: number }): void {
  const ahead = -up / dip
  const x = ahead * Math.sin(yaw) - right * Math.cos(yaw)
  const z = ahead * Math.cos(yaw) + right * Math.sin(yaw)
  const d = Math.hypot(x, z)
  out.x = d > 1e-4 ? x / d : Math.sin(yaw)
  out.z = d > 1e-4 ? z / d : Math.cos(yaw)
}

// ---- trails ----

/** m/s against the body: below the first a limb draws nothing, from the second on all it has. */
export const GATE = {
  strike: [2.6, 6] as readonly [number, number],
  /** the body does not say that it strikes (its move is of a kind we do not know): only what no running arm reaches */
  other: [6, 9] as readonly [number, number],
  evade: 0.55,
  /** a throw is one tick in the body's state: the limbs trail until this long after it goes off (s) */
  after: 0.4,
} as const
export function gate(speed: number, [lo, hi]: readonly [number, number]): number {
  const t = Math.min(1, Math.max(0, (speed - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

export interface BodyState {
  readonly alive: boolean
  readonly stunned: boolean
  readonly staggered: boolean
  readonly downT: number
  readonly comboStep: number
  readonly cast: string
  readonly castLead: number
  readonly charging: boolean
  readonly pounding: boolean
  readonly dodging: boolean
  readonly dashT: number
}
/** 2: a blow; 1: a dodge or dash; 0: neither, as far as the body says; -1: nothing may trail. */
export const doing = (s: BodyState, cast: number): number =>
  !s.alive || s.stunned || s.staggered || s.downT >= 0 ? -1 : s.comboStep >= 0 || s.charging || s.pounding || cast > 0 ? 2 : s.dodging || s.dashT >= 0 ? 1 : 0

/** How strongly a limb trails at `speed`. Feet never trail unasked: a runner's are faster than any kick. */
export const strengthOf = (what: number, speed: number, foot: boolean): number =>
  what === 2 ? gate(speed, GATE.strike) : what === 1 ? GATE.evade * gate(speed, GATE.strike) : what === 0 && !foot ? gate(speed, GATE.other) : 0
