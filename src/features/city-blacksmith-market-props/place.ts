// Where the goods stand (pure): written down once from each zone's own landmarks, for the zones lie elsewhere in each
// faction's city, and then held against what really stands there. Whatever would touch a solid, a street, a door, a
// townsperson or their way, or ground that another feature or a building plot wants, is left out.
import { clamp, makeRng } from '../../bases/core/index.ts'
import { outpostWaypoints, type CityPlanFull } from '../../bases/integration/city-details/plan.ts'
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { distanceToPolygon, distanceToSegment, polygonsOverlap, zoneOf, type Point } from '../../bases/layout/index.ts'
import type { PolyCollider, Shape } from '../../bases/walker/index.ts'

export const KINDS = ['coals', 'tools', 'arms', 'shields', 'crates', 'barrel', 'cloth', 'amphorae'] as const
export type Kind = (typeof KINDS)[number]
export type Yard = 'forge' | 'market' | 'training'
export type YardView = 'outpost' | 'city'

/** Half its foot along x and z, and its height (m, at scale 1; front to +z). Held to the shapes by the test. */
export const FOOT: Readonly<Record<Kind, readonly [hx: number, hz: number, height: number]>> = {
  coals: [0.44, 0.44, 0.98],
  tools: [0.56, 0.3, 1.02],
  arms: [0.8, 0.34, 1.85],
  shields: [0.86, 0.34, 0.86],
  crates: [0.68, 0.46, 1.16],
  barrel: [0.36, 0.36, 0.98],
  cloth: [0.6, 0.36, 1.02],
  amphorae: [0.5, 0.34, 0.86],
}

const ROUND: ReadonlySet<Kind> = new Set(['coals', 'barrel'])

/** Metres kept free, from a thing's edge. A walker is 0.8 m wide. */
export const KEEP = { solid: 0.03, street: 0.15, door: 1.05, person: 0.75, way: 0.85, plot: 3.6, spawn: 2.5 } as const

/** Ground that other features have for their own at fixed places: circles. */
export const OTHERS: readonly (Point & { r: number })[] = [
  { x: -14, z: 0, r: 4 }, // the daily stall, its keeper and its buyers
  { x: 23.6, z: -15.4, r: 2.4 }, // the practice dummy and who fights it
  { x: 7, z: 16.6, r: 2.4 }, // the Chronicle
  { x: -8.5, z: -7, r: 2.4 }, { x: 13.6, z: 1.2, r: 1.8 }, { x: 7.5, z: -8, r: 1.3 }, // bell, bench, perch
  { x: -9, z: 32.4, r: 1.6 }, { x: 9, z: 32.4, r: 1.6 }, { x: -15.2, z: 12.6, r: 1.6 }, { x: 15.4, z: 12.5, r: 1.6 }, // braziers
  { x: 12.5, z: -4.5, r: 3.6 }, // the monument
  { x: 5.6, z: 21, r: 1.4 }, { x: -5.6, z: 21, r: 1.4 }, { x: 7, z: 13, r: 1.8 }, { x: -7, z: 13, r: 1.8 }, // bought decorations
  ...[-1, 1].flatMap((s) => [{ x: s * 6.5, z: 25, r: 1.2 }, { x: s * 12.5, z: 25, r: 1.2 }, { x: s * 9, z: -11, r: 1.2 }]), // standards
]

export interface Placed {
  kind: Kind
  yard: Yard
  x: number
  z: number
  yaw: number
  scale: number
  /** which of the faction's dyes */
  dye: number
}

type Wish = readonly [kind: Kind, x: number, z: number, yaw: number]

const PI = Math.PI

function wishes(plan: CityPlanFull, view: YardView): Record<Yard, Wish[]> {
  const { layout } = plan
  const centre = (zone: Parameters<typeof zoneOf>[1]): Point => zoneOf(layout, zone).centre
  const f = Math.sign(centre('workshop').x)
  const m = Math.sign(centre('marketplace').x)
  const t = Math.sign(centre('training-ground').x)
  const az = middle(layout.solids.find((s) => s.id === 'anvil')!.area).z
  // the smith's canopy stands on four posts, 3.25 m before and behind the anvil: goods in line with them
  const forge: Wish[] = [
    ['coals', f * 19.8, az - 3.3, 0],
    ['tools', f * 20.88, az - 3.25, 0],
    ['coals', f * 18.5, az + 4.05, 0],
    ['arms', f * 19.9, az + 4, 0],
    ['barrel', f * 21.2, az + 4, 0],
    ['crates', f * 22.32, az + 4.05, 0],
    ['shields', f * 23.92, az + 3.98, 0],
  ]
  const { bounds } = zoneOf(layout, 'training-ground')
  const [front, back] = [bounds.maxZ - 1.1, bounds.minZ + 0.95]
  const training: Wish[] = [
    ['arms', t * 23.3, front, PI],
    ['shields', t * 21.4, front, PI],
    ['barrel', t * 20.05, front, 0],
    ['barrel', t * 32.55, front, 0],
    ['crates', t * 33.75, front, PI],
    ['shields', t * 28.05, back, 0],
    ['crates', t * 29.75, back, 0],
    ['barrel', t * 30.95, back, 0],
    ['amphorae', t * 23.5, back, 0],
    ['arms', t * 32.2, back, 0],
  ]
  const market: Wish[] = []
  if (view === 'city') {
    const { x, z } = centre('marketplace')
    const half = (zoneOf(layout, 'marketplace').bounds.maxZ - zoneOf(layout, 'marketplace').bounds.minZ) / 2 - 1.2
    // beside the two stalls by the street's end, and behind them
    for (const k of [-1, 1]) {
      const yaw = k > 0 ? PI : 0
      market.push(
        ['cloth', m * 23.6, z + k * half, yaw],
        ['amphorae', m * 24.75, z + k * half, yaw],
        ['barrel', m * 19.75, z + k * half, 0],
        ['crates', m * 21.2, z + k * (half + 1.95), yaw],
        ['barrel', m * 22.35, z + k * (half + 1.9), 0],
      )
    }
    // behind the row along the wall
    for (const k of [-1, 0, 1]) market.push(
      ['cloth', m * 34.1, z - 2.75 + k * 5.5, (-m * PI) / 2],
      ['amphorae', m * 34.1, z - 1.5 + k * 5.5, (-m * PI) / 2],
    )
    market.push(['crates', m * (Math.abs(x) + 4.1), z - 8.6, 0], ['barrel', m * (Math.abs(x) + 5.25), z - 8.6, 0])
  } else {
    // the ends of the two double rows on the plaza
    for (const s of [-1, 1]) for (const k of [-1, 1]) market.push(
      [k > 0 ? 'cloth' : 'amphorae', s * 6.88, k * 0.55, (s * PI) / 2],
      ['barrel', s * 5.0, k * 3.53, 0],
    )
    // the quartermaster's two tents: along the walls that face each other, and behind
    for (const k of [-1, 1]) {
      const z = 8 + k * 1.9
      const yaw = k > 0 ? PI : 0
      market.push(
        ['crates', m * 27, z, yaw], ['barrel', m * 28.1, z, 0], ['barrel', m * 28.9, z, 0],
        [k > 0 ? 'cloth' : 'amphorae', m * 30, z, yaw], [k > 0 ? 'amphorae' : 'cloth', m * 31.25, z, yaw],
      )
    }
  }
  return { forge, market, training }
}

function middle(area: readonly Point[]): Point {
  return { x: area.reduce((n, p) => n + p.x, 0) / area.length, z: area.reduce((n, p) => n + p.z, 0) / area.length }
}

export function footOf(p: Pick<Placed, 'kind' | 'x' | 'z' | 'yaw' | 'scale'>, pad = 0): Point[] {
  const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)]
  const hx = FOOT[p.kind][0] * p.scale + pad
  const hz = FOOT[p.kind][1] * p.scale + pad
  // round things are round however they are turned
  if (ROUND.has(p.kind)) return Array.from({ length: 8 }, (_, i) => ({ x: p.x + Math.sin(((i + 0.5) * PI) / 4) * hx, z: p.z + Math.cos(((i + 0.5) * PI) / 4) * hx }))
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => ({ x: p.x + a * hx * c + b * hz * s, z: p.z - a * hx * s + b * hz * c }))
}

export const solidOf = (p: Placed): PolyCollider => ({ kind: 'poly', points: footOf(p).map((c) => [c.x, c.z] as const), height: FOOT[p.kind][2] * p.scale })

/** How near a segment comes to a polygon's edge, sampled every 20 cm. */
function wayTo(area: readonly Point[], a: Point, b: Point): number {
  let best = Infinity
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2))
  for (let i = 0; i <= n; i++) best = Math.min(best, distanceToPolygon([...area], a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n))
  return best
}

/** `shapes`: what the walker bumps into in that view, without our own. The same city always gets the same goods. */
export function arrange(plan: CityPlanFull, view: YardView, shapes: readonly Shape[]): Placed[] {
  const { layout } = plan
  const folk = view === 'city' ? plan.waypoints : outpostWaypoints(plan)
  const byId = new Map(folk.map((w) => [w.id, w]))
  const ways = folk.flatMap((w) => (w.links ?? []).flatMap((id) => (byId.has(id) ? [[w, byId.get(id)!] as const] : [])))
  const { inner } = layout.walls
  const solids = shapes.map((s) => ({ s, area: s.pts.map(([x, z]) => ({ x, z })) }))
  const taken: Point[][] = []
  const clear = (p: Placed): boolean => {
    const area = footOf(p)
    const wide = footOf(p, KEEP.solid)
    const away = (q: Point, r: number): boolean => distanceToPolygon(area, q.x, q.z) >= r
    return wide.every((c) => c.x > inner.minX && c.x < inner.maxX && c.z > inner.minZ && c.z < inner.maxZ) &&
      layout.paths.every((w) => [...area, p].every((c) => distanceToSegment(w.start, w.end, c.x, c.z) >= w.width / 2 + KEEP.street)) &&
      plan.points.every((q) => away(q, KEEP.door)) && layout.interactions.every((q) => away(q, KEEP.door)) &&
      folk.every((w) => away(w, KEEP.person)) && ways.every(([a, b]) => wayTo(area, a, b) >= KEEP.way) &&
      OTHERS.every((o) => away(o, o.r)) && away(spawn, KEEP.spawn) &&
      (view === 'city' || plots.every((o) => away(o, KEEP.plot))) &&
      !taken.some((a) => polygonsOverlap(a, wide)) &&
      !solids.some(({ s, area: a }) => s.minX < p.x + 2 && s.maxX > p.x - 2 && s.minZ < p.z + 2 && s.maxZ > p.z - 2 && polygonsOverlap(a, wide))
  }
  const out: Placed[] = []
  const all = wishes(plan, view)
  for (const yard of ['forge', 'market', 'training'] as const) {
    const rnd = makeRng(plan.seed * 6151 + yard.length * 97 + (view === 'city' ? 31 : 0))
    for (const [kind, x, z, yaw] of all[yard]) {
      // (drawn for every wish, so one that falls out does not move the others)
      const turn = ROUND.has(kind) ? rnd() * PI * 2 : (rnd() - 0.5) * (kind === 'crates' ? 0.1 : 0.05)
      const p: Placed = { kind, yard, x, z, yaw: yaw + turn, scale: 0.95 + rnd() * 0.07, dye: Math.floor(clamp(rnd(), 0, 0.999) * 4) }
      if (!clear(p)) continue
      taken.push(footOf(p, KEEP.solid))
      out.push(p)
    }
  }
  return out
}
