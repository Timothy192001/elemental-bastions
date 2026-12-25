// Where the small things lie (pure): along the foot of whatever stands on the ground, along the edges of the yard's
// streets and behind the kerbs outside the gate. Never on a street, a way somebody walks, or in front of somebody.
import { planCity } from '../../bases/city-details/district-composer/index.ts'
import { makeRng } from '../../bases/core/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { outerQuarter, outpostWaypoints, type CityPlanFull } from '../../bases/integration/city-details/plan.ts'
import { distanceToPolygon, distanceToSegment, inRect, zoneOf, type Point, type Polygon, type Rect } from '../../bases/layout/index.ts'
import { buildShapes, inside, type Shape } from '../../bases/walker/index.ts'
import { PLACE, type Sort } from './looks.ts'

export interface Spot {
  x: number
  z: number
  /** its model's +z looks this way; for what lies along a wall: away from the wall */
  yaw: number
  size: number
  /** index among the faction's sorts */
  sort: number
  /** 0..1, for its shade and its sway */
  tone: number
}

/** The ground as the scatter sees it. */
export interface Ground {
  shapes: readonly Shape[]
  /** strips to keep clear, `half` to each side */
  ways: readonly { start: Point; end: Point; half: number }[]
  /** places somebody stands at, or walks up to */
  stands: readonly Point[]
  /** ground before the doors outside the gate, whose steps are no solids */
  doors: readonly Polygon[]
  /** where it may lie at all */
  areas: readonly Rect[]
  /** streets with an edge to gather at, and the open square they cross */
  streets: readonly { start: Point; end: Point; half: number }[]
  square: { x: number; z: number; r: number }
  /** how high the outer quarter's streets and kerbs are drawn: 0 beside them */
  drawn: (x: number, z: number) => number
  /** the outer quarter, when it is there */
  outer: Rect | null
}

export type World = Pick<CityWorld, 'plan' | 'floor' | 'view' | 'colliders'>

const OUTER: Rect = { minX: -35.5, maxX: 35.5, minZ: 43.6, maxZ: 81.5 }

const doorways = new WeakMap<CityPlanFull, Polygon[]>()
/** The outer quarter's doors, planned once a city. */
function doorsOf(plan: CityPlanFull): Polygon[] {
  let doors = doorways.get(plan)
  if (!doors) {
    doors = planCity(outerQuarter(plan.faction, plan.seed, 'low')).districts.flatMap((d) => d.plots).flatMap((p) => (p.doorway ? [p.doorway] : []))
    doorways.set(plan, doors)
  }
  return doors
}

/** What one city looks like from here, in the view it shows now. */
export function groundOf(world: World): Ground {
  const { layout, waypoints } = world.plan
  const { inner, gateOpening } = layout.walls
  const defend = world.view === 'defend'
  const pad = defend ? PLACE.rampart : 0
  const yard: Rect = { minX: inner.minX + pad, maxX: inner.maxX - pad, minZ: inner.minZ + pad, maxZ: inner.maxZ - pad }
  const people = world.view === 'city' ? waypoints : outpostWaypoints(world.plan)
  const at = new Map(people.map((w) => [w.id, w]))
  const streets = layout.paths.map((p) => ({ start: p.start, end: p.end, half: p.width / 2 }))
  const middle = { x: 0, z: 2 }
  return {
    shapes: buildShapes(world.colliders()),
    ways: [
      ...streets,
      // the avenue runs on to the keep's door, and out through the gate
      { start: { x: 0, z: -23 }, end: { x: 0, z: -28 }, half: 2.5 },
      { start: { x: 0, z: 28 }, end: { x: 0, z: gateOpening.maxZ + 3 }, half: (gateOpening.maxX - gateOpening.minX) / 2 },
      ...people.flatMap((w) => (w.links ?? []).flatMap((id) => {
        const to = at.get(id)
        return to ? [{ start: w, end: to, half: PLACE.way }] : []
      })),
    ],
    stands: [...layout.npcs, ...layout.interactions, layout.spawn, ...people, ...world.plan.points],
    doors: defend ? [] : doorsOf(world.plan),
    areas: defend ? [yard] : [yard, OUTER],
    streets,
    square: { ...middle, r: world.view === 'city' ? 14.5 : Math.max(11, zoneOf(layout, 'spawn-plaza').bounds.maxX) },
    drawn: world.floor.drawn,
    outer: defend ? null : OUTER,
  }
}

/** Whether something of this reach may lie here. */
export function mayLie(g: Ground, x: number, z: number, reach: number): boolean {
  if (!g.areas.some((a) => inRect(a, x, z))) return false
  if (g.ways.some((w) => distanceToSegment(w.start, w.end, x, z) < w.half + reach)) return false
  if (g.stands.some((p) => Math.hypot(p.x - x, p.z - z) < PLACE.stand + reach)) return false
  if (g.shapes.some((s) => x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ && inside(s, x, z))) return false
  if (g.doors.some((d) => distanceToPolygon(d, x, z) < PLACE.door + reach)) return false
  if (g.outer && z > g.outer.minZ - 1) for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    if (g.drawn(x + Math.sin(a) * reach * 0.7, z + Math.cos(a) * reach * 0.7) > 0) return false
  }
  return true
}

/** 0..1: dirt gathers in patches, a few metres across. */
export function patch(x: number, z: number, seed: number): number {
  const s = seed * 1.7
  const n = Math.sin(x * 0.83 + s) * Math.cos(z * 0.71 - s) + 0.6 * Math.sin(x * 1.9 - z * 1.6 + s * 2.3)
  return Math.max(0, Math.min(1, 0.52 + n * 0.55))
}

/** A stream of its own for each wall and kerb, so building on a plot moves nothing elsewhere. */
const streamAt = (x: number, z: number, seed: number): (() => number) =>
  makeRng((Math.imul(Math.round(x * 100), 73856093) ^ Math.imul(Math.round(z * 100), 19349663) ^ Math.imul(seed + 1, 83492791)) >>> 0)

function pick(sorts: readonly Sort[], roll: number, long: boolean): number {
  let sum = 0
  for (const s of sorts) if (long || !s.along) sum += s.share
  let left = roll * sum
  let last = 0
  for (let i = 0; i < sorts.length; i++) {
    if (!long && sorts[i].along) continue
    last = i
    left -= sorts[i].share
    if (left <= 0) break
  }
  return last
}

export function findSpots(g: Ground, sorts: readonly Sort[], seed: number): Spot[] {
  const out: Spot[] = []

  /** One thing by an edge: (x, z) on it, (nx, nz) away from it, `room` metres of straight edge to each side. */
  const lay = (x: number, z: number, nx: number, nz: number, room: number, more: number, rnd: () => number): void => {
    const sort = pick(sorts, rnd(), room > 0.8)
    const s = sorts[sort]
    let size = s.size[0] + (s.size[1] - s.size[0]) * rnd()
    if (s.along) size = Math.min(size, room / s.along)
    const off = s.out[0] + (s.out[1] - s.out[0]) * rnd() + more
    const tone = rnd()
    const turn = rnd() * Math.PI * 2
    if (size < s.size[0]) return
    const px = x + nx * off
    const pz = z + nz * off
    if (s.along) {
      // it starts at the wall and reaches out: its whole length has to be free
      const half = s.along * size
      for (const k of [-1, -0.5, 0, 0.5, 1]) if (!mayLie(g, px - nz * half * k + nx * 0.06, pz + nx * half * k + nz * 0.06, s.reach * size)) return
    } else if (!mayLie(g, px, pz, s.reach * size)) return
    out.push({ x: px, z: pz, yaw: s.along ? Math.atan2(nx, nz) : turn, size, sort, tone })
  }

  // the foot of everything that stands
  for (const s of g.shapes) {
    if (s.height < PLACE.low) continue
    const rnd = streamAt(s.minX + s.maxX * 3, s.minZ + s.maxZ * 3, seed)
    let next = rnd() * PLACE.foot
    for (let i = 0; i < s.pts.length; i++) {
      const [ax, az] = s.pts[i]
      const [bx, bz] = s.pts[(i + 1) % s.pts.length]
      const len = Math.hypot(bx - ax, bz - az)
      if (len < 1e-6) continue
      const ux = (bx - ax) / len
      const uz = (bz - az) / len
      for (; next < len; next += PLACE.foot * (0.6 + 0.8 * rnd())) {
        const x = ax + ux * next
        const z = az + uz * next
        if (rnd() < patch(x, z, seed) * PLACE.thick) lay(x, z, uz * s.side, -ux * s.side, Math.min(next, len - next), 0, rnd)
      }
      next -= len
    }
  }

  // the edges of the yard's streets: loose things only, for there is nothing to lean on
  const wide = Math.max(...sorts.map((s) => s.reach * s.size[1]))
  for (const p of g.streets) {
    const len = Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
    const ux = (p.end.x - p.start.x) / len
    const uz = (p.end.z - p.start.z) / len
    for (const side of [-1, 1]) {
      const rnd = streamAt(p.end.x + side, p.end.z, seed)
      for (let d = rnd() * PLACE.street; d < len; d += PLACE.street * (0.6 + 0.8 * rnd())) {
        const nx = uz * side
        const nz = -ux * side
        const x = p.start.x + ux * d + nx * p.half
        const z = p.start.z + uz * d + nz * p.half
        if (Math.hypot(x - g.square.x, z - g.square.z) < g.square.r) continue
        if (rnd() < patch(x, z, seed + 5) * PLACE.thin) lay(x, z, nx, nz, 0, PLACE.verge + wide * 0.6, rnd)
      }
    }
  }

  // behind the kerbs outside the gate: beside the drawn street, on the side away from it
  if (g.outer) for (let gz = g.outer.minZ; gz < g.outer.maxZ; gz += PLACE.kerb) for (let gx = g.outer.minX; gx < g.outer.maxX; gx += PLACE.kerb) {
    if (Math.max(g.drawn(gx + 0.5, gz), g.drawn(gx - 0.5, gz), g.drawn(gx, gz + 0.5), g.drawn(gx, gz - 0.5)) < 0.05 || g.drawn(gx, gz) > 0) continue
    const rnd = streamAt(gx, gz, seed)
    let nx = 0
    let nz = 0
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      if (g.drawn(gx + Math.sin(a) * 0.5, gz + Math.cos(a) * 0.5) > 0.05) {
        nx -= Math.sin(a)
        nz -= Math.cos(a)
      }
    }
    const n = Math.hypot(nx, nz)
    if (n < 0.1) continue
    nx /= n
    nz /= n
    // back to the kerb's foot
    let back = 0
    while (back < 0.6 && g.drawn(gx - nx * back, gz - nz * back) === 0) back += 0.04
    const x = gx - nx * (back - 0.04)
    const z = gz - nz * (back - 0.04)
    if (rnd() < patch(x, z, seed) * PLACE.thick * 0.7) lay(x, z, nx, nz, Math.max(Math.abs(nx), Math.abs(nz)) > 0.98 ? 1.2 : 0, 0.1, rnd)
  }
  return out
}
