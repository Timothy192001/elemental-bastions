// Where everything in the barracks stands, and how soldiers get from one post to another (pure). Metres round the middle of
// the courtyard; the way in is at +z, the hall at the back, the armory on the left (-x), the rampart on the right.
import { makeRng } from '../../core/index.ts'
import { SQUAD_KINDS, type Post, type SquadKind } from './rules.ts'

export const YARD = {
  halfX: 14, halfZ: 12,
  gateHalf: 3.1,
  hall: { x0: -9.4, x1: 9.4, z0: -11.6, z1: -7, porch: -5.1 },
  armory: { x0: -13.7, x1: -10.9, z0: -8.6, z1: 5.4, bays: [-6.85, -3.35, 0.15, 3.65] },
  /** The wall walk, and the stair that goes up its inner side. */
  rampart: { x0: 10.9, x1: 13.7, z0: -9, z1: 7, height: 2.6 },
  stair: { x0: 9.55, x1: 10.9, top: 2.2, foot: 7, landing: 0.9 },
  /** Metres a second at the double. */
  pace: 2.9,
} as const

/** Something that stands in the way. */
export interface Solid { x: number; z: number; halfX: number; halfZ: number; height: number }

/** How high the ground is where a soldier walks. */
export function groundAt(x: number, z: number): number {
  const { rampart: r, stair: s } = YARD
  if (x > r.x0 && z > r.z0 && z < r.z1) return r.height
  if (x < s.x0 || x > r.x0 || z > s.foot || z < s.landing) return 0
  return z <= s.top ? r.height : (r.height * (s.foot - z)) / (s.foot - s.top)
}

export interface Place { x: number; z: number; yaw: number }

const STATIONS: Readonly<Record<SquadKind, number>> = { infantry: -2.55, skirmisher: -6.9, shield: 2.55, breaker: 6.9 }
const WALL_Z: Readonly<Record<SquadKind, number>> = { shield: -7.2, skirmisher: -4, infantry: -0.6, breaker: 4.6 }

/** Where a squad on the wall is hailed from, clear of the porch and of what lies about. */
const BELOW_Z: Readonly<Record<SquadKind, number>> = { shield: -5.6, skirmisher: -2.6, infantry: -0.6, breaker: 4.6 }

/** The middle of a kind's ground at a post, and the way it looks. */
export function postOf(kind: SquadKind, post: Post): Place {
  if (post === 'wall') return { x: 12.3, z: WALL_Z[kind], yaw: Math.PI / 2 }
  return { x: STATIONS[kind], z: post === 'attack' ? 8.1 : 0.6, yaw: 0 }
}

/** Places in a squad: three in front, the rest in the gaps behind them. */
const RANKS: readonly (readonly [across: number, back: number])[] = [[0, 0], [-1.02, 0], [1.02, 0], [-0.51, 1], [0.51, 1], [1.53, 1]]
export const MOST_SHOWN = RANKS.length

/** Where soldier `i` of a squad stands; `rng`-like `seed` keeps the ranks from being ruled with a ruler. */
export function slotOf(kind: SquadKind, post: Post, i: number, seed: number): Place {
  const at = postOf(kind, post)
  const [across, back] = RANKS[i % RANKS.length]
  const rng = makeRng(seed * 977 + SQUAD_KINDS.indexOf(kind) * 53 + i * 7 + 1)
  const a = across + (rng() - 0.5) * 0.09
  // (the wall walk is narrow: its ranks close up)
  const b = 0.35 - back * (post === 'wall' ? 0.92 : 1.1) + (rng() - 0.5) * 0.09
  const s = Math.sin(at.yaw)
  const c = Math.cos(at.yaw)
  return { x: at.x + a * c + b * s, z: at.z - a * s + b * c, yaw: at.yaw + (rng() - 0.5) * 0.08 }
}

/** Where a squad's banner is planted: by its right hand, a step ahead. */
export function bannerSpot(kind: SquadKind, post: Post): Place & { y: number } {
  const at = postOf(kind, post)
  if (post === 'wall') return { x: 13.05, z: at.z + 1.62, yaw: -Math.PI / 2, y: YARD.rampart.height }
  return { x: at.x - 1.82, z: at.z + 0.85, yaw: 0, y: 0 }
}

/** Where the player stands to look a squad over. */
export function inspectSpot(kind: SquadKind, post: Post): { x: number; z: number } {
  const at = postOf(kind, post)
  // (a squad on the wall is called up to from below)
  if (post === 'wall') return { x: 8.6, z: BELOW_Z[kind] }
  return { x: at.x, z: at.z + 2.4 }
}
/** ...and at the armory's counter. */
export const ARMORY_SPOT = { x: -9.6, z: -1.6 } as const

export type Point = readonly [x: number, z: number]
const up = (x: number, z: number): boolean => groundAt(x, z) >= YARD.rampart.height - 1e-6 && x > YARD.rampart.x0

/** The way from one place to another: up and down only by the stair, and round its foot. */
export function routeTo(from: Point, to: Point): Point[] {
  const { stair: s, rampart: r } = YARD
  const mid = (s.x0 + s.x1) / 2
  const foot: Point = [mid, s.foot + 0.75]
  // (from beside the stair they go past its corner first, not through its side)
  const corner: Point = [s.x0 - 0.55, s.foot + 0.75]
  const head: Point = [mid, (s.top + s.landing) / 2 + 0.1]
  const walk: Point = [r.x0 + 0.75, head[1]]
  const a = up(...from)
  const b = up(...to)
  if (a === b) return a ? [from, [walk[0], from[1]], [walk[0], to[1]], to] : [from, to]
  return b ? [from, corner, foot, head, walk, [walk[0], to[1]], to] : [from, [walk[0], from[1]], walk, head, foot, corner, to]
}

/** One soldier's walk from post to post. */
export interface March {
  points: readonly Point[]
  /** Metres from the start to each point. */
  at: readonly number[]
  length: number
  /** The way they look once there. */
  yaw: number
}

export function newMarch(points: readonly Point[], yaw: number): March {
  const kept: Point[] = [points[0]]
  for (const p of points.slice(1)) {
    const l = kept[kept.length - 1]
    if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.02) kept.push(p)
  }
  const at = [0]
  for (let i = 1; i < kept.length; i++) at.push(at[i - 1] + Math.hypot(kept[i][0] - kept[i - 1][0], kept[i][1] - kept[i - 1][1]))
  return { points: kept, at, length: at[at.length - 1], yaw }
}

/** The place `d` metres along; `yaw` is the way it runs there. */
export function along(m: March, d: number, out: Place): Place {
  const { points, at } = m
  let i = 1
  while (i < points.length - 1 && at[i] < d) i++
  if (points.length < 2) {
    out.x = points[0][0]
    out.z = points[0][1]
    out.yaw = m.yaw
    return out
  }
  const [ax, az] = points[i - 1]
  const [bx, bz] = points[i]
  const u = Math.min(1, Math.max(0, (d - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1])))
  out.x = ax + (bx - ax) * u
  out.z = az + (bz - az) * u
  out.yaw = Math.atan2(bx - ax, bz - az)
  return out
}

export type ClutterId = 'barrels' | 'crates' | 'sandbags' | 'trough' | 'grindstone' | 'bales' | 'cart'
export interface Clutter extends Place { id: ClutterId }

export interface BarracksPlan {
  clutter: Clutter[]
  lamps: { x: number; z: number }[]
  /** Upper-floor windows that are lit. */
  lit: boolean[]
  /** Shutters that stand open. */
  shutters: boolean[]
  /** Which end of the roof the smoke comes from. */
  chimney: -1 | 1
  solids: Solid[]
}

const FREE: readonly (readonly [number, number])[] = [[-11.9, 8.2], [-8.7, 10.3], [10.6, 10.3], [-8.6, -4.3], [8.2, -4.1]]
const CLUTTER: readonly ClutterId[] = ['barrels', 'crates', 'sandbags', 'trough', 'grindstone', 'bales', 'cart']

/** The seed's share of the barracks: what lies about, what is lit and open. */
export function makePlan(seed: number): BarracksPlan {
  const rng = makeRng(seed * 131 + 11)
  const left = [...CLUTTER]
  const clutter: Clutter[] = FREE.map(([x, z], i) => {
    // (the handcart is too long for the corners by the porch)
    const from = i > 2 ? left.filter((c) => c !== 'cart') : left
    const id = from[Math.floor(rng() * from.length)]
    left.splice(left.indexOf(id), 1)
    return { id, x, z, yaw: (rng() - 0.5) * 0.7 }
  })
  const { hall: h, armory: a, rampart: r, stair: s, halfX, halfZ, gateHalf } = YARD
  const box = (x0: number, x1: number, z0: number, z1: number, height: number): Solid => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2, height })
  const solids: Solid[] = [
    box(h.x0, h.x1, h.z0, h.z1, 9),
    box(a.x0, a.x1, a.z0, a.z1, 3),
    box(r.x0, r.x1, r.z0, r.z1, r.height + 1.8),
    box(s.x0, s.x1, s.landing, s.foot, r.height),
    // the low wall: back corners, front, and what is left of the sides
    box(-halfX, h.x0, -halfZ, -halfZ + 0.5, 1.5),
    box(h.x1, halfX, -halfZ, -halfZ + 0.5, 1.5),
    box(-halfX, -gateHalf, halfZ - 0.5, halfZ, 1.5),
    box(gateHalf, halfX, halfZ - 0.5, halfZ, 1.5),
    box(-halfX, -halfX + 0.5, a.z1, halfZ, 1.5),
    box(halfX - 0.5, halfX, r.z1, halfZ, 1.5),
    box(-halfX, -halfX + 0.5, -halfZ, a.z0, 1.5),
    box(halfX - 0.5, halfX, -halfZ, r.z0, 1.5),
    ...clutter.map(({ x, z }) => ({ x, z, halfX: 0.8, halfZ: 0.65, height: 1 })),
  ]
  const lamps = [{ x: -4.4, z: 11 }, { x: 4.4, z: 11 }, { x: -9.1, z: 5.9 }, { x: 9.05, z: 9.3 }]
  for (const l of lamps) solids.push({ x: l.x, z: l.z, halfX: 0.3, halfZ: 0.3, height: 1.8 })
  return {
    clutter,
    lamps,
    lit: Array.from({ length: 7 }, () => rng() < 0.55),
    shutters: Array.from({ length: 7 }, () => rng() < 0.7),
    chimney: rng() < 0.5 ? -1 : 1,
    solids,
  }
}
