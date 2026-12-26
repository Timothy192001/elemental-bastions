// The numbers and pure rules of combat trails and sparks: where which part of it is wanted, what a blow throws, what a
// thrown move draws behind it, and how it is felt. No page, no three.js. Tests: combat-trails-sparks.test.ts.
import type { FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')

/** The number the shaders know a faction by. */
export const LOOK: Readonly<Record<FactionId, number>> = { flame: 0, tide: 1, stone: 2, gale: 3 }
export const LOOK_OF: Readonly<Record<ElementId, number>> = { fire: 0, water: 1, earth: 2, air: 3 }

/** Every kind of match: thrown moves draw ribbons in all of them. */
const MATCHES: ReadonlySet<string> = new Set(['siege', 'conquest', 'stand', 'assault', 'depth', 'duel', 'trial', 'trial2'])
/** The matches in which nothing else shows sparks, ground marks and foes' trails (README.md): all of ours is on there. */
const BARE: ReadonlySet<string> = new Set(['conquest', 'stand', 'depth'])

/** 0: nothing of ours; 1: ribbons behind thrown moves; 2: those, and sparks, rings, foes' limbs and weight. */
export const partOf = (mode: string, phase: string): 0 | 1 | 2 =>
  (phase !== 'play' && phase !== 'ending') || !MATCHES.has(mode) ? 0 : BARE.has(mode) ? 2 : 1

// ---- sparks ----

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
  light: { n: 5, speed: 7, spread: 0.4, life: 0.18, size: 0.8 },
  heavy: { n: 10, speed: 10, spread: 0.5, life: 0.26, size: 1 },
  charged: { n: 16, speed: 13, spread: 0.65, life: 0.34, size: 1.25 },
  block: { n: 6, speed: 7, spread: 0.95, life: 0.16, size: 0.75 },
  parry: { n: 12, speed: 11, spread: 1.2, life: 0.24, size: 0.95 },
}
/** share of the sparks by quality, and with Reduce Motion */
export const SHARE: Readonly<Record<Tier, number>> = { low: 0.5, medium: 0.75, high: 1 }
export const CALM = 0.5
/** the most blows and bursts shown in one frame (a sweep through a rank), and how far from the player (m) */
export const MOST = 5
export const FAR = 40

// ---- rings on the ground ----

export const RING = {
  /** seconds it lies there; whole for the first `hold` of it */
  life: [2.6, 2.4, 1.8, 1.4],
  hold: 0.3,
  /** m in radius: under a heavy blow, a charged one (by its charge), and an element's burst (by its size) */
  heavy: 0.8,
  charged: [1, 1.6],
  burst: [0.7, 0.55, 2],
  /** a burst smaller than this, or higher over the ground (m), leaves none */
  least: 0.35,
  high: 2.2,
  /** two of one faction this near and this young are one (share of the radius; s) */
  near: 0.8,
  young: 0.5,
  /** left out where the ground has room for less than this share of it */
  room: 0.45,
} as const
/** 0: this blow leaves none. */
export const ringOf = (blow: Blow, charge: number): number =>
  blow === 'charged' ? RING.charged[0] + (RING.charged[1] - RING.charged[0]) * charge : blow === 'heavy' ? RING.heavy : 0
export const burstRing = (size: number): number => (size < RING.least ? 0 : Math.min(RING.burst[2], RING.burst[0] + RING.burst[1] * size))

// ---- how it is felt ----

/** Only what the game's own feel (hit-feel.ts) leaves out. None of it with Reduce Motion. */
export const FELT = {
  /** a charged blow: seconds the world holds, and how far the picture pushes in (m), from the least charge to a full one */
  hold: [0.075, 0.11],
  push: [0.1, 0.25],
  /** at most one such in so many seconds, however many foes it hits */
  rest: 0.6,
  /** an element bursts near the player: the picture is nudged this far (m) by one of size 1, less the further, none past `reach` */
  nudge: 0.022,
  most: 0.032,
  reach: 10,
  pause: 0.25,
} as const
export const between = ([a, b]: readonly [number, number], k: number): number => a + (b - a) * k
export const nudgeOf = (size: number, far: number): number =>
  far >= FELT.reach ? 0 : Math.min(FELT.most, FELT.nudge * size) * (1 - far / FELT.reach)

/** Remembers a charged throw until its blows have landed. `throws` / `thrown`: hold-charge.ts `ChargeView`. */
export class ChargeWatch {
  static readonly keep = 1.6
  private seen = -1
  private left = 0
  private level = 0

  step(dt: number, v: { readonly throws: number; readonly thrown: number }): void {
    if (this.left > 0) this.left -= dt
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
  const d = Math.sqrt(x * x + z * z)
  out.x = d > 1e-4 ? x / d : Math.sin(yaw)
  out.z = d > 1e-4 ? z / d : Math.cos(yaw)
}

// ---- thrown moves ----

/** Where a thing of the move field draws: from its middle, from both ends of its width, from the front it has run to, or from
 *  the tip of its length. */
export type From = 'middle' | 'ends' | 'front' | 'tip'
export interface Flight {
  readonly from: From
  /** half the ribbon's width as a share of its radius (or of its half width, where it has no radius) */
  readonly wide: number
  /** how far up its height the ribbon hangs (what flies by itself knows its own place) */
  readonly up: number
}
/** By the kind of thing. What is not here (streams, walls that stand, whirls, signature moves) is drawn whole already. */
export const FLIGHTS: Readonly<Partial<Record<string, Flight>>> = {
  bolt: { from: 'middle', wide: 0.45, up: 0 },
  slab: { from: 'middle', wide: 0.42, up: 0 },
  shard: { from: 'middle', wide: 0.5, up: 0 },
  // a wave, and cover sent off at the foe
  tide: { from: 'ends', wide: 0.07, up: 0.55 },
  face: { from: 'ends', wide: 0.09, up: 0.6 },
  wall: { from: 'ends', wide: 0.07, up: 0.6 },
  icewall: { from: 'ends', wide: 0.07, up: 0.6 },
  firewall: { from: 'ends', wide: 0.07, up: 0.5 },
  iceline: { from: 'front', wide: 0.22, up: 0.2 },
  whip: { from: 'tip', wide: 0.12, up: 0 },
}
export const FLIGHT = {
  /** m/s: slower than this it is not on its way */
  slow: 4,
  /** half a ribbon's width at least and at most (m) */
  wide: [0.05, 0.34],
  /** further from the camera than this none is drawn (m) */
  far: 55,
} as const
export const ribbonWide = (share: number, size: number): number => Math.min(FLIGHT.wide[1], Math.max(FLIGHT.wide[0], share * size))

// ---- limbs ----

export const LIMB = {
  /** m/s against the body: below the first a limb draws nothing, from the second on all it has */
  slow: 2.6,
  fast: 6,
  /** share of it in a dodge or dash */
  evade: 0.5,
  /** a throw is one tick in the body's state: the limbs draw until this long after it goes off (s) */
  after: 0.4,
  /** half a ribbon's width (m) */
  hand: 0.05,
  foot: 0.065,
  /** m from the player within which bodies are followed */
  far: 24,
} as const

export interface BodyState {
  readonly alive: boolean
  readonly stunned: boolean
  readonly staggered: boolean
  readonly downT: number
  readonly comboStep: number
  readonly charging: boolean
  readonly pounding: boolean
  readonly dodging: boolean
  readonly dashT: number
}
/** 1: a blow; `LIMB.evade`: a dodge or dash; 0: nothing that draws. `cast`: seconds left of a throw. */
export const doing = (s: BodyState, cast: number): number =>
  !s.alive || s.stunned || s.staggered || s.downT >= 0 ? 0 : s.comboStep >= 0 || s.charging || s.pounding || cast > 0 ? 1 : s.dodging || s.dashT >= 0 ? LIMB.evade : 0
