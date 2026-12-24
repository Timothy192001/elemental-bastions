// The forge as plain numbers (pure): where everything stands, what blocks the way, and how the smith's work goes round.
//
// Metres in the forge's own frame: the street side is +z, the smithy's back wall is at -z, the middle of its ground is 0, 0.
import { makeRng, type FactionId } from '../../core/index.ts'
import { zoneOf, type BaseLayout } from '../../layout/index.ts'
import type { PolyCollider } from '../../walker/index.ts'

export interface P3 { x: number; y: number; z: number }

/** The paved ground (half sizes): it fits every workshop zone the base layout makes. */
export const GROUND = { halfX: 7.6, halfZ: 8.2 } as const

/** Where the smith stands. What the smith reaches is measured from here, so an elbow never has to be straight. */
export const SMITH = { x: -0.7, z: -3.2 } as const

export const SPOTS = {
  /** the hot end of the work on the anvil's face, under water, and in the coals */
  anvil: { x: SMITH.x + 0.02, y: 0.905, z: SMITH.z + 0.6 },
  trough: { x: SMITH.x + 0.86, y: 0.645, z: SMITH.z + 0.36 },
  fire: { x: SMITH.x + 1.0, y: 1.03, z: SMITH.z - 0.6 },
  /** the middle of the bed of coals, and the top of the chimney */
  coals: { x: 0.95, y: 0.98, z: -4.45 },
  chimney: { x: 1.0, y: 6.95, z: -4.9 },
  /** the showcase's turning plate */
  plinth: { x: 3.7, y: 1.02, z: 2.4 },
  /** where the player stands to use the forge */
  use: { x: -0.7, y: 0, z: -0.95 },
} as const satisfies Record<string, P3>

export const USE_RANGE = 2.3

/** Something to walk round: a box turned by `yaw`. */
export interface Block { id: string; x: number; z: number; halfX: number; halfZ: number; yaw: number; height: number }

export interface ForgePlan {
  faction: FactionId
  seed: number
  blocks: readonly Block[]
  /** Loose things in the forecourt; what they are is up to smithy.ts. */
  clutter: readonly { kind: ClutterKind; x: number; z: number; yaw: number; size: number }[]
  /** Metres the roof's ridge, and the grade of the chimney, differ from plan. */
  ridge: number
  /** A small shift of the stones' and timbers' shade. */
  shade: number
}

export const CLUTTER_KINDS = ['barrel', 'crate', 'ingots', 'logs', 'sacks'] as const
export type ClutterKind = (typeof CLUTTER_KINDS)[number]
const CLUTTER_HALF: Readonly<Record<ClutterKind, readonly [number, number, number]>> = {
  barrel: [0.36, 0.36, 0.95], crate: [0.42, 0.42, 0.72], ingots: [0.6, 0.42, 0.5], logs: [0.8, 0.45, 0.75], sacks: [0.6, 0.45, 0.6],
}
/** Places for clutter, all along the edges: the way in from the street and to the plinth stays open. */
const NOOKS: readonly (readonly [number, number, number])[] = [
  [-6.7, 1.6, Math.PI / 2], [-6.7, 3.6, Math.PI / 2], [-6.6, 5.6, Math.PI / 2], [6.7, 1.7, -Math.PI / 2], [6.7, 4.9, -Math.PI / 2], [6.6, 6.7, -Math.PI / 2],
]

const box = (id: string, x: number, z: number, halfX: number, halfZ: number, height: number, yaw = 0): Block => ({ id, x, z, halfX, halfZ, yaw, height })

/** The same faction and seed always give the same forge; another seed changes the clutter, the ridge and the shades. */
export function planForge(faction: FactionId, seed: number): ForgePlan {
  const rng = makeRng(Math.imul(seed | 0, 2654435761) ^ (faction.charCodeAt(0) * 7919 + faction.length * 104729))
  const blocks: Block[] = [
    box('back-wall', 0, -7.35, 7.2, 0.3, 4),
    box('left-wall', -6.95, -5.45, 0.28, 1.7, 3.6),
    box('right-wall', 6.95, -5.45, 0.28, 1.7, 3.6),
    box('left-sill', -6.95, -1.85, 0.24, 1.95, 1.05),
    box('right-sill', 6.95, -1.85, 0.24, 1.95, 1.05),
    box('post-1', -6.9, 0.35, 0.24, 0.24, 3.6),
    box('post-2', -3.2, 0.35, 0.22, 0.22, 3.6),
    box('post-3', 2.4, 0.35, 0.22, 0.22, 3.6),
    box('post-4', 6.9, 0.35, 0.24, 0.24, 3.6),
    box('hearth', 1.25, -5.1, 1.3, 1.55, 2.4),
    box('bellows', 3.35, -5.0, 0.7, 1.0, 1.2),
    box('anvil', SPOTS.anvil.x, SPOTS.anvil.z + 0.02, 0.42, 0.24, 0.92),
    box('smith', SMITH.x, SMITH.z, 0.32, 0.3, 1.8),
    box('trough', SPOTS.trough.x + 0.08, SPOTS.trough.z + 0.1, 0.3, 0.56, 0.75),
    box('weapon-rack', -4.4, -6.8, 1.7, 0.3, 2.9),
    box('stand-hero', 4.95, -2.9, 0.4, 0.36, 1.8, -0.5),
    box('stand-army', 6.05, -1.45, 0.4, 0.36, 1.8, -0.75),
    box('bracer-post', 5.3, -4.35, 0.3, 0.3, 1.3),
    box('gadget-bench', -5.25, -1.9, 0.42, 1.3, 1.0),
    box('plinth', SPOTS.plinth.x, SPOTS.plinth.z, 0.62, 0.62, 1.1),
    box('grindstone', -4.6, 2.6, 0.45, 0.7, 1.1, 0.35),
  ]
  const nooks = [...NOOKS]
  const clutter: { kind: ClutterKind; x: number; z: number; yaw: number; size: number }[] = []
  const n = 4 + Math.floor(rng() * 2)
  // (each kind comes once before any comes twice)
  const kinds = CLUTTER_KINDS.map((kind) => ({ kind, at: rng() })).sort((a, b) => a.at - b.at)
  for (let i = 0; i < n; i++) {
    const [x, z, yaw] = nooks.splice(Math.floor(rng() * nooks.length), 1)[0]
    const { kind } = kinds[i % kinds.length]
    const size = 0.92 + rng() * 0.16
    const turn = yaw + (rng() - 0.5) * 0.3
    clutter.push({ kind, x, z, yaw: turn, size })
    const [hx, hz, h] = CLUTTER_HALF[kind]
    blocks.push(box(`clutter-${i + 1}`, x, z, hx * size, hz * size, h, turn))
  }
  return { faction, seed, blocks, clutter, ridge: (rng() - 0.5) * 0.3, shade: 0.94 + rng() * 0.12 }
}

/** A block's corners, seen from above. */
export function cornersOf(b: Block): [number, number][] {
  const c = Math.cos(b.yaw)
  const s = Math.sin(b.yaw)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => {
    const x = i * b.halfX
    const z = k * b.halfZ
    return [b.x + x * c + z * s, b.z - x * s + z * c]
  })
}

/** Where a forge stands in the world. `yaw` 0: its street side looks along +z. */
export interface Placement { position: { x: number; z: number; y?: number }; yaw: number }

/** The forge's place in a base: the middle of the workshop's ground, its open side to the street. */
export function forgePlacement(layout: BaseLayout): Placement {
  const { centre } = zoneOf(layout, 'workshop')
  return { position: { x: centre.x, z: centre.z }, yaw: centre.x > 0 ? -Math.PI / 2 : Math.PI / 2 }
}

export function toWorld(p: Placement, x: number, z: number): [number, number] {
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  return [p.position.x + x * c + z * s, p.position.z - x * s + z * c]
}

export function toLocal(p: Placement, x: number, z: number): [number, number] {
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  const dx = x - p.position.x
  const dz = z - p.position.z
  return [dx * c - dz * s, dx * s + dz * c]
}

/** What the base's walker cannot walk through, in the world. */
export function collidersOf(plan: ForgePlan, at: Placement): PolyCollider[] {
  return plan.blocks.map((b) => ({ kind: 'poly' as const, points: cornersOf(b).map(([x, z]) => toWorld(at, x, z)), height: b.height }))
}

// ---- the smith's round: blows on the anvil, the water, the fire, and back ----

export const WORK = {
  blows: 7,
  /** seconds from one blow to the next, and the moment in each when the hammer lands */
  beat: 1.04,
  lands: 0.62,
  toWater: 0.9,
  water: 1.7,
  toFire: 1.1,
  fire: 3.4,
  toAnvil: 1.1,
} as const

const HAMMERING = WORK.blows * WORK.beat
const IN_WATER = HAMMERING + WORK.toWater
const TO_FIRE = IN_WATER + WORK.water
const IN_FIRE = TO_FIRE + WORK.toFire
const TO_ANVIL = IN_FIRE + WORK.fire
/** Seconds of one whole round. */
export const ROUND = TO_ANVIL + WORK.toAnvil

/** Between two of the smith's places: at `from` (0) to at `to` (1). */
export type Station = 'anvil' | 'trough' | 'fire'
export interface WorkPose {
  from: Station
  to: Station
  move: number
  /** the hammer: 0 on the work, 1 at the top of its swing */
  lift: number
  /** 1: swinging at the anvil, 0: held at rest */
  swing: number
  /** the work's heat, 0 black to 1 yellow */
  heat: number
  /** the bellows: 0 shut, 1 open */
  blow: number
}

export const newWorkPose = (): WorkPose => ({ from: 'anvil', to: 'anvil', move: 0, lift: 0, swing: 1, heat: 1, blow: 0 })

const ease = (t: number): number => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}
const wrap = (t: number): number => ((t % ROUND) + ROUND) % ROUND

/** The height of the hammer through one beat. */
export function hammerLift(u: number): number {
  const top = WORK.lands - 0.16
  if (u < top) return ease(u / top)
  if (u < WORK.lands) return 1 - ((u - top) / (WORK.lands - top)) ** 2
  // it springs off the steel and rests a moment
  const after = (u - WORK.lands) / (1 - WORK.lands)
  return 0.1 * Math.sin(Math.PI * Math.min(1, after * 1.3))
}

export function workAt(time: number, out: WorkPose = newWorkPose()): WorkPose {
  const t = wrap(time)
  out.from = out.to = 'anvil'
  out.move = 0
  out.lift = 0
  if (t < HAMMERING) {
    out.lift = hammerLift((t / WORK.beat) % 1)
    out.heat = 1 - 0.42 * (t / HAMMERING)
  } else if (t < IN_WATER) {
    out.to = 'trough'
    out.move = ease((t - HAMMERING - 0.1) / (WORK.toWater - 0.1))
    out.heat = 0.58 - 0.06 * out.move
  } else if (t < TO_FIRE) {
    out.from = out.to = 'trough'
    out.heat = 0.04 + 0.48 * Math.exp(-(t - IN_WATER) * 5)
  } else if (t < IN_FIRE) {
    out.from = 'trough'
    out.to = 'fire'
    out.move = ease((t - TO_FIRE) / WORK.toFire)
    out.heat = 0.04
  } else if (t < TO_ANVIL) {
    out.from = out.to = 'fire'
    out.heat = 0.04 + 0.96 * ease((t - IN_FIRE) / (WORK.fire * 0.92))
  } else {
    out.from = 'fire'
    out.move = ease((t - TO_ANVIL) / WORK.toAnvil)
    out.heat = 1
  }
  // the arm comes up to the first blow and goes down after the last
  const last = HAMMERING - (1 - WORK.lands) * WORK.beat + 0.12
  out.swing = t < HAMMERING ? 1 - ease((t - last) / 0.4) : ease((t - (ROUND - 0.4)) / 0.4)
  // slow strokes while the work is out, quick ones on the fire; whole ones in each, so that the bag never jumps
  const strokes = t < TO_FIRE ? (t / TO_FIRE) * 2 : t < TO_ANVIL ? ((t - TO_FIRE) / (TO_ANVIL - TO_FIRE)) * 3 : 0
  out.blow = 0.5 - 0.5 * Math.cos(strokes * Math.PI * 2)
  return out
}

/** Blows struck from time 0 up to `time`. */
export function blowsUpTo(time: number): number {
  // (rounds and the time within one from the same sum: at a round's end the two may not disagree)
  const rounds = Math.floor(time / ROUND + 1e-9)
  const t = time - rounds * ROUND
  const here = Math.floor((t - WORK.lands * WORK.beat) / WORK.beat + 1e-9) + 1
  return rounds * WORK.blows + Math.min(WORK.blows, Math.max(0, here))
}

/** Times the work went into the water, up to `time`. */
export function dipsUpTo(time: number): number {
  return Math.floor((time - IN_WATER) / ROUND + 1e-9) + 1
}
