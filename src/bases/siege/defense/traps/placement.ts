// Where a trap may be laid, and how many. Pure.
//
// The ground is the siege field's (EB 3.3 `SiegeField` fits `TrapGround` as it is): the camp at -z, the wall's
// outer face at `wall.faceZ`, roads between them.
import { clamp } from '../../../core/index.ts'
import { distanceToSegment, type Point, type Rect } from '../../../layout/index.ts'
import { TRAPS, type Trap, type TrapField, type TrapKind } from './traps.ts'

export interface TrapGround {
  bounds: Rect
  /** The attackers' camp. */
  camp: Rect
  wall: { faceZ: number }
  lanes: Readonly<Record<string, { line: readonly Point[]; halfWidth: number }>>
  /** Rocks, ridges and towers: lines with round ends. */
  obstacles: readonly { a: Point; b: Point; radius: number }[]
}

export const PLACEMENT = {
  /** Base levels run from 1 to this. */
  maxLevel: 10,
  /** Room between a trap's blast and the wall. */
  wallGap: 0.5,
  /** Room between a trap's blast and the camp, so nobody starts the siege on one. */
  campGap: 5,
  /** Room between two traps' blasts. */
  trapGap: 0.5,
} as const

/** How many traps a base may lay in one siege: 2 at level 1, 8 at level 10; at most half of them (rounded up) alike. */
export function trapLimit(baseLevel: number): { total: number; each: number } {
  const level = Number.isNaN(baseLevel) ? 1 : clamp(Math.floor(baseLevel), 1, PLACEMENT.maxLevel)
  const total = 2 + Math.floor(((level - 1) * 2) / 3)
  return { total, each: Math.ceil(total / 2) }
}

export type TrapProblem = 'limit' | 'kind-limit' | 'inside-walls' | 'in-camp' | 'off-lane' | 'blocked' | 'crowded'

export const TRAP_PROBLEM_TEXT: Readonly<Record<TrapProblem, string>> = {
  limit: 'No traps left. Raise your base level for more.',
  'kind-limit': 'No more of this trap. Mix in another kind.',
  'inside-walls': 'Too close to the wall. Traps go outside it.',
  'in-camp': 'Too close to the attackers’ camp.',
  'off-lane': 'Traps go on a road.',
  blocked: 'Something solid is in the way.',
  crowded: 'Too close to another trap.',
}

/** Why a trap cannot be laid here, or null if it can. */
export function trapProblem(field: TrapField, ground: TrapGround, kind: TrapKind, x: number, z: number): TrapProblem | null {
  const limit = trapLimit(field.level)
  if (field.traps.length >= limit.total) return 'limit'
  if (field.traps.filter((t) => t.kind === kind).length >= limit.each) return 'kind-limit'

  const { trigger, radius } = TRAPS[kind]
  if (z + radius + PLACEMENT.wallGap > ground.wall.faceZ) return 'inside-walls'
  if (z - radius - PLACEMENT.campGap < ground.camp.maxZ) return 'in-camp'

  const b = ground.bounds
  const onField = x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
  // The whole plate lies on the road, so walking down it is what sets it off.
  const onRoad = Object.values(ground.lanes).some(({ line, halfWidth }) =>
    line.some((p, i) => i > 0 && distanceToSegment(line[i - 1], p, x, z) + trigger <= halfWidth))
  if (!onField || !onRoad) return 'off-lane'

  if (ground.obstacles.some((o) => distanceToSegment(o.a, o.b, x, z) < o.radius + trigger)) return 'blocked'
  const near = (t: Trap): boolean =>
    Math.hypot(t.x - x, t.z - z) < TRAPS[t.kind].radius + radius + PLACEMENT.trapGap
  return field.traps.some(near) ? 'crowded' : null
}

export type PlaceResult = { ok: true; trap: Trap } | { ok: false; problem: TrapProblem }

/** Lays a trap; it starts arming at once. `ready`: laid long before the siege, so it is armed already. */
export function placeTrap(
  field: TrapField, ground: TrapGround, kind: TrapKind, x: number, z: number, ready = false,
): PlaceResult {
  const problem = trapProblem(field, ground, kind, x, z)
  if (problem) return { ok: false, problem }
  const trap: Trap = { id: field.nextId++, kind, x, z, phase: ready ? 'armed' : 'arming', t: 0, hits: 0 }
  field.traps.push(trap)
  field.events.push({ type: 'placed', trap })
  return { ok: true, trap }
}

/** Takes a trap up again and frees its place. Not once somebody has stepped on it. */
export function removeTrap(field: TrapField, id: number): boolean {
  const i = field.traps.findIndex((t) => t.id === id)
  const trap = field.traps[i]
  if (!trap || (trap.phase !== 'arming' && trap.phase !== 'armed')) return false
  field.traps.splice(i, 1)
  field.events.push({ type: 'removed', trap })
  return true
}
