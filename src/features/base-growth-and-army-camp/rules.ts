// How far a base has come, and what of an army camp that puts into its yard (pure: no three.js, no DOM). The places are
// fixed, in the order they are filled, so what stood there yesterday stands there today and new things only join it.
import { sideOf } from '../../bases/integration/city-details/plan.ts'
import type { BaseLayout } from '../../bases/layout/index.ts'
import { inside, pushOut, type PolyCollider, type Shape } from '../../bases/walker/index.ts'

export type Quality = 'low' | 'medium' | 'high'
export type Tier = 1 | 2 | 3
export interface Spot { x: number; z: number }

/** What the camp is laid out for. */
export interface Growth {
  tier: Tier
  /** won with this base: Attack, Defend and Arena alike */
  victories: number
  /** soldiers, ARMY.least to ARMY.most */
  army: number
}

/** The garrison that always holds the walls is `least`; the player's own soldiers come on top. */
export const ARMY = { least: 20, most: 60, step: 10 } as const
/** The Citadel's level (1..10) from which the base is of tier 2 and of tier 3, as the rest of the yard has it. */
export const TIER_FROM = { 2: 4, 3: 8 } as const
/** One more war banner at each of these victories. */
export const BANNERS_AT = [1, 3, 6, 10, 15, 20] as const

const whole = (v: unknown): number => (typeof v === 'number' && v > 0 ? Math.floor(Math.min(v, 1e6)) : 0)

/** `citadel`: its level; `soldiers`: those the player has trained or won. What cannot be read counts as a starter's. */
export function growthOf(citadel: unknown, victories: unknown, soldiers: unknown): Growth {
  const level = whole(citadel)
  return {
    tier: level >= TIER_FROM[3] ? 3 : level >= TIER_FROM[2] ? 2 : 1,
    victories: whole(victories),
    army: Math.min(ARMY.most, ARMY.least + whole(soldiers)),
  }
}

export const STARTER: Growth = growthOf(1, 0, 0)

/** 0 for an army of 20 to 4 for one of 60. */
export const rankOf = (army: number): number =>
  Math.floor((Math.min(ARMY.most, Math.max(ARMY.least, army)) - ARMY.least) / ARMY.step)

// ---- how much of what

export const KINDS = ['banner', 'rack', 'shields', 'tent', 'stores', 'fire'] as const
export type Kind = (typeof KINDS)[number]

/** Victories raise banners, soldiers bring tents, shields and arms, the base's tier adds to all that is kept in store. */
export function countsOf(g: Growth): Record<Kind, number> {
  const rank = rankOf(g.army)
  return {
    banner: g.tier - 1 + BANNERS_AT.filter((n) => g.victories >= n).length,
    rack: g.tier + Math.ceil(rank * 0.75),
    shields: 1 + rank,
    tent: 1 + rank,
    stores: g.tier + Math.floor(rank / 2),
    fire: g.tier > 1 ? 1 : 0,
  }
}

/** Soldiers in the marching file. Phones see fewer, never none. */
export const patrolOf = (army: number, quality: Quality): number =>
  2 + (quality === 'low' ? Math.floor(rankOf(army) / 2) : rankOf(army))

// ---- where

export type Shaped = 'banner' | 'weapon-rack' | 'weapon-rack-2' | 'armor-rack' | 'shields' | 'tent' | 'crates' | 'barrel' | 'fire'
export interface Item extends Spot {
  kind: Kind
  shape: Shaped
  yaw: number
}

/** Half the ground each takes (x, z), before turning, and how high it blocks (m). */
export const SIZE: Readonly<Record<Shaped, { hx: number; hz: number; height: number }>> = {
  banner: { hx: 0.26, hz: 0.26, height: 4.4 },
  'weapon-rack': { hx: 0.95, hz: 0.55, height: 1.6 },
  'weapon-rack-2': { hx: 0.95, hz: 0.55, height: 1.6 },
  'armor-rack': { hx: 0.4, hz: 0.3, height: 1.8 },
  shields: { hx: 1.05, hz: 0.42, height: 1.1 },
  tent: { hx: 1.3, hz: 1.5, height: 2.1 },
  crates: { hx: 0.75, hz: 0.42, height: 1 },
  barrel: { hx: 0.37, hz: 0.37, height: 0.95 },
  fire: { hx: 0.62, hz: 0.62, height: 0.9 },
}

const Q = Math.PI / 2
type Wish = readonly [shape: Shaped, x: number, z: number, yaw: number]
/** The camp lies in the back corner behind the training yard, what spills over goes into the two corners by the gate and
 *  along the foot of the walls. x is times the training yard's side. Kept off the streets, plots and doors: the test
 *  holds every one of them to that. */
const WISHES: Readonly<Record<Kind, readonly Wish[]>> = {
  // the first are seen from the avenue
  banner: [
    ['banner', 11.4, -28.4, 0], ['banner', -11.4, -28.4, 0], ['banner', 13.6, 33.4, Math.PI], ['banner', -13.6, 33.4, Math.PI],
    ['banner', 22.7, -28.8, 0], ['banner', 36.1, -36, -Q / 2], ['banner', 36.1, 27.4, -Q], ['banner', -36.1, 27.4, Q],
    ['banner', 21.2, 35.6, Math.PI], ['banner', -21.2, 35.6, Math.PI],
  ],
  rack: [
    ['weapon-rack', 25.2, -29, 0], ['weapon-rack-2', 35.8, 34.4, -Q], ['armor-rack', 27.6, -29, 0],
    ['weapon-rack', -35.8, 34.4, Q], ['weapon-rack-2', 30, -29, 0], ['armor-rack', 35.8, 32.2, -Q], ['armor-rack', -35.8, 32.2, Q],
  ],
  shields: [
    ['shields', 23.4, -33, Q], ['shields', 33, 38.8, Math.PI], ['shields', -33, 38.8, Math.PI],
    ['shields', 17.4, 38.8, Math.PI], ['shields', -17.4, 38.8, Math.PI],
  ],
  tent: [['tent', 25.6, -37.2, 0], ['tent', 29.2, -37.2, 0], ['tent', 32.8, -37.2, 0], ['tent', 34.9, -32.6, -Q], ['tent', 34.9, -28.9, -Q]],
  stores: [
    ['crates', 22.6, -38.8, 0], ['barrel', 30.6, 38.9, 0], ['crates', -30, 38.8, Math.PI], ['barrel', 22.6, -36.4, 0], ['crates', 22, 38.8, Math.PI],
    ['barrel', -22, 38.8, 0],
  ],
  fire: [['fire', 29.6, -33, 0]],
}

/** Every place of the camp, kind after kind, each kind in the order it is filled. */
export function placesOf(layout: BaseLayout): Item[] {
  const t = sideOf(layout, 'training-ground')
  return KINDS.flatMap((kind) => WISHES[kind].map(([shape, x, z, yaw]): Item => ({ kind, shape, x: t * x, z, yaw: t * yaw })))
}

export function cornersOf(i: Item, pad = 0): (readonly [number, number])[] {
  const { hx, hz } = SIZE[i.shape]
  const [s, c] = [Math.sin(i.yaw), Math.cos(i.yaw)]
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
    const [x, z] = [a * (hx + pad), b * (hz + pad)]
    return [i.x + x * c + z * s, i.z - x * s + z * c] as const
  })
}

export const solidOf = (i: Item): PolyCollider => ({ kind: 'poly', points: cornersOf(i), height: SIZE[i.shape].height })

/** Room kept round a thing, so that it touches nothing that stands there already (m). */
const ROOM = 0.12

/** Is this place still empty? `shapes`: all that is solid, without ours. */
export function isFree(i: Item, shapes: readonly Shape[]): boolean {
  const ring = cornersOf(i, ROOM)
  const xs = ring.map((p) => p[0])
  const zs = ring.map((p) => p[1])
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  const near = shapes.filter((s) => s.minX < x1 && s.maxX > x0 && s.minZ < z1 && s.maxZ > z0)
  // (its ground looked over every 20 cm: finer than anything solid in a yard)
  for (let k = 0; near.length && k <= 1; k += 0.2 / Math.max(1, x1 - x0)) {
    for (let m = 0; m <= 1; m += 0.2 / Math.max(1, z1 - z0)) {
      const [ax, az] = [ring[0][0] + (ring[1][0] - ring[0][0]) * k, ring[0][1] + (ring[1][1] - ring[0][1]) * k]
      const [x, z] = [ax + (ring[3][0] - ring[0][0]) * m, az + (ring[3][1] - ring[0][1]) * m]
      if (near.some((s) => inside(s, x, z))) return false
    }
  }
  return !near.some((s) => s.pts.some(([x, z]) => {
    const [dx, dz] = [x - i.x, z - i.z]
    const [n, c] = [Math.sin(i.yaw), Math.cos(i.yaw)]
    return Math.abs(dx * c - dz * n) < SIZE[i.shape].hx + ROOM && Math.abs(dx * n + dz * c) < SIZE[i.shape].hz + ROOM
  }))
}

/** Which of `places` stand at this growth, as indices. A place that is taken is passed over for the kind's next one. */
export function standing(places: readonly Item[], g: Growth, shapes: readonly Shape[]): number[] {
  const left = countsOf(g)
  const out: number[] = []
  places.forEach((p, i) => {
    if (left[p.kind] <= 0 || !isFree(p, shapes)) return
    left[p.kind]--
    out.push(i)
  })
  return out
}

// ---- the marching file

export const MARCH = {
  /** m/s, and m/s² */
  speed: 1.15, gain: 1.4,
  /** from one soldier to the next (m) */
  gap: 1.7,
  /** half the straight, and the turn's radius (m) */
  half: 6.6, turn: 1.15,
  body: 0.45,
  /** they stop for whoever is this near before one of them (m) */
  way: 1.15,
  /** nearer the middle line than this nobody marches */
  open: 14,
} as const

/** Long ovals in the strips between the yard's corners: before the arena, else before the training yard. */
const LOOPS: readonly Spot[] = [{ x: -27.2, z: -4.7 }, { x: 26.2, z: -4.1 }]

export const LOOP_LENGTH = MARCH.half * 4 + Math.PI * 2 * MARCH.turn

/** `s` metres along the oval round `at`, into `out`; `yaw` is the way one walks there. Allocates nothing. */
export function marchAt(at: Spot, s: number, out: { x: number; z: number; yaw: number }): void {
  const { half, turn } = MARCH
  const arc = Math.PI * turn
  let d = ((s % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH
  const back = d >= half * 2 + arc
  if (back) d -= half * 2 + arc
  const side = back ? -1 : 1
  if (d < half * 2) {
    out.x = at.x + side * (d - half)
    out.z = at.z + side * turn
    out.yaw = (side * Math.PI) / 2
    return
  }
  const a = (d - half * 2) / turn
  out.x = at.x + side * (half + Math.sin(a) * turn)
  out.z = at.z + side * Math.cos(a) * turn
  out.yaw = Math.atan2(side * Math.cos(a), -side * Math.sin(a))
}

/** The first oval that is clear all the way round, or none: then nobody marches. */
export function loopOf(layout: BaseLayout, shapes: readonly Shape[]): Spot | null {
  const t = sideOf(layout, 'training-ground')
  const p = { x: 0, z: 0, yaw: 0 }
  return LOOPS.map((l) => ({ x: t * l.x, z: l.z })).find((l) => {
    for (let s = 0; s < LOOP_LENGTH; s += 0.3) {
      marchAt(l, s, p)
      const out = pushOut(shapes, p.x, p.z, MARCH.body)
      if (!out.free || Math.hypot(out.x - p.x, out.z - p.z) > 1e-3) return false
    }
    return true
  }) ?? null
}
