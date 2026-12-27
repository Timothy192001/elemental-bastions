// Where a city's trough and basin stand (pure): a wish for each view, and the nearest clear ground to it. Nothing solid,
// no street, door, person, townsfolk's way, building plot or other feature's fixed place may lie under them; what finds no
// room is left out.
import { outpostWaypoints, type CityPlanFull } from '../../bases/integration/city-details/plan.ts'
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { distanceToPolygon, polygonsOverlap, type Point } from '../../bases/layout/index.ts'
import type { Shape } from '../../bases/walker/index.ts'
import { footOf, type Piece } from './kerbs.ts'
import { KERB } from './looks.ts'

export type LiquidView = 'outpost' | 'city'

/** Metres kept free round a rim. A walker is 0.8 m wide: `solid` lets them round it. */
export const KEEP = { solid: 1, street: 0.3, door: 1.6, person: 1.2, way: 0.95, plot: 3.6, spawn: 3 } as const

/** The outpost's open middle stays open (`open-starter-courtyard`). */
export const OPEN = { minX: -13, maxX: 13, minZ: -20, maxZ: 27 } as const

/** Ground that other features have for their own at fixed places. */
export const OTHERS: readonly (Point & { r: number })[] = [
  { x: -14, z: 0, r: 4 }, { x: 12.5, z: -4.5, r: 3.6 }, { x: 23.6, z: -15.4, r: 2.6 }, { x: 7, z: 16.6, r: 2.4 }, // stall, monument, dummy, Chronicle
  { x: -8.5, z: -7, r: 2.4 }, { x: 13.6, z: 1.2, r: 1.8 }, { x: 7.5, z: -8, r: 1.3 }, // bell, bench, perch
  ...[-1, 1].flatMap((s) => [
    { x: s * 9, z: 32.4, r: 1.6 }, { x: s * 15.3, z: 12.6, r: 1.7 }, // braziers
    { x: s * 5.6, z: 21, r: 1.4 }, { x: s * 7, z: 13, r: 1.8 }, // bought decorations
    { x: s * 6.5, z: 25, r: 1.2 }, { x: s * 12.5, z: 25, r: 1.2 }, { x: s * 9, z: -11, r: 1.2 }, // standards
  ]),
]

const ACROSS = Math.PI / 2
/** Both troughs before the Citadel's front, a basin on either side of the yard. */
export const WISHES: Readonly<Record<LiquidView, readonly Piece[]>> = {
  outpost: [
    { kind: 'trough', x: -13, z: -25.5, yaw: ACROSS },
    { kind: 'trough', x: 13, z: -25.5, yaw: ACROSS },
    { kind: 'basin', x: 19.6, z: -2, yaw: 0 },
    { kind: 'basin', x: -21.4, z: -2.6, yaw: 0 },
  ],
  city: [
    { kind: 'trough', x: -13, z: -25.5, yaw: ACROSS },
    { kind: 'trough', x: 13, z: -25.5, yaw: ACROSS },
    { kind: 'basin', x: 19.6, z: -3, yaw: 0 },
    { kind: 'basin', x: -21.4, z: -3, yaw: 0 },
  ],
}

/** How far from its wish a piece may stand (m), and in what steps it is looked for. */
export const SEEK = { reach: 11, step: 0.5 } as const

const NEAR: readonly (readonly [number, number])[] = (() => {
  const n = Math.round(SEEK.reach / SEEK.step)
  const all: [number, number][] = []
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (i * i + j * j <= n * n) all.push([i * SEEK.step, j * SEEK.step])
  return all.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2)
})()

/** How near a segment comes to an area, looked at every 25 cm. */
function wayTo(area: Point[], a: Point, b: Point): number {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25))
  let best = Infinity
  for (let i = 0; i <= n; i++) best = Math.min(best, distanceToPolygon(area, a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n))
  return best
}

/** `shapes`: what a walker bumps into in that view, without ours. The same city always gets the same places. */
export function arrange(plan: CityPlanFull, view: LiquidView, shapes: readonly Shape[]): Piece[] {
  const { layout } = plan
  const { inner } = layout.walls
  const folk = view === 'city' ? plan.waypoints : outpostWaypoints(plan)
  const byId = new Map(folk.map((w) => [w.id, w]))
  const ways = folk.flatMap((w) => (w.links ?? []).flatMap((id) => (byId.has(id) ? [[w, byId.get(id)!] as const] : [])))
  const solids = shapes.map((s) => s.pts.map(([x, z]) => ({ x, z })))
  const out: Piece[] = []
  const clear = (p: Piece): boolean => {
    const foot = footOf(p)
    const wide = footOf(p, KERB.width + KEEP.solid)
    const away = (q: Point, r: number): boolean => distanceToPolygon(foot, q.x, q.z) >= r
    return wide.every((q) => q.x > inner.minX && q.x < inner.maxX && q.z > inner.minZ && q.z < inner.maxZ) &&
      (view === 'city' || !foot.some((q) => q.x > OPEN.minX && q.x < OPEN.maxX && q.z > OPEN.minZ && q.z < OPEN.maxZ)) &&
      OTHERS.every((o) => away(o, o.r)) && away(spawn, KEEP.spawn) &&
      (view === 'city' || plots.every((o) => away(o, KEEP.plot))) &&
      plan.points.every((q) => away(q, KEEP.door)) && layout.interactions.every((q) => away(q, KEEP.door)) &&
      layout.npcs.every((q) => away(q, KEEP.person)) && folk.every((q) => away(q, KEEP.person)) &&
      layout.paths.every((w) => wayTo(foot, w.start, w.end) >= w.width / 2 + KEEP.street) &&
      !solids.some((a) => polygonsOverlap(a, wide)) && !out.some((o) => polygonsOverlap(footOf(o), wide)) &&
      ways.every(([a, b]) => wayTo(foot, a, b) >= KEEP.way)
  }
  for (const wish of WISHES[view]) {
    for (const [dx, dz] of NEAR) {
      const p = { ...wish, x: wish.x + dx, z: wish.z + dz }
      if (!clear(p)) continue
      out.push(p)
      break
    }
  }
  return out
}
