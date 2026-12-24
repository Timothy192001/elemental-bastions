// How high the ground is on the roads, and what stops a walker there. Pure.
import { inPolygon, octagon, rectPolygon, type Rect } from '../../layout/index.ts'
import { inRectBy } from './ortho.ts'
import { plazaOutline, roadRects, STEP } from './plan.ts'
import { gapAxis, gapRect } from './route.ts'
import type { CityRoadPlan, PlazaFlight, PlazaSpec, RoadBridge, RoadSolid } from './types.ts'

/** Metres above the host's ground (0): the paving, and the kerbs either side. */
export const ROAD_Y = 0.06
export const KERB_Y = 0.17
/** Where a bridge's deck starts, over the road's kerb. */
export const DECK_Y = 0.2
export const PARAPET = 0.46
/** Thickness of the walls beside a square's steps. */
export const CHEEK = 0.36

export interface DeckSteps {
  /** Half the level part in the middle. */
  flat: number
  steps: number
  run: number
}

export function deckSteps(b: Pick<RoadBridge, 'rise' | 'halfLength'>): DeckSteps {
  const flat = b.halfLength * 0.2
  const steps = Math.max(2, Math.round(b.rise / 0.17))
  return { flat, steps, run: (b.halfLength - flat) / steps }
}

/** The line a bridge's walls and parapets follow, `t` metres from its middle. */
export function deckLine(b: Pick<RoadBridge, 'rise' | 'halfLength' | 'stepped'>, t: number): number {
  const a = Math.min(b.halfLength, Math.abs(t))
  if (!b.stepped) return DECK_Y + b.rise * (1 - (a / b.halfLength) ** 2)
  const { flat } = deckSteps(b)
  return DECK_Y + b.rise * Math.min(1, (b.halfLength - a) / (b.halfLength - flat))
}

/** Where feet go on a bridge. */
export function deckHeight(b: Pick<RoadBridge, 'rise' | 'halfLength' | 'stepped'>, t: number): number {
  if (!b.stepped) return deckLine(b, t)
  const { flat, steps, run } = deckSteps(b)
  const a = Math.min(b.halfLength, Math.abs(t))
  if (a <= flat) return DECK_Y + b.rise
  return DECK_Y + (b.rise * (steps - Math.ceil((a - flat) / run - 1e-6))) / steps
}

/** Across (`u`) and along (`t`) a bridge. */
const onBridge = (b: RoadBridge, x: number, z: number): [number, number] => (b.axis === 'z' ? [x - b.x, z - b.z] : [z - b.z, x - b.x])

const flightHeight = (f: PlazaFlight, x: number, z: number): number | null => {
  const [t, u] = f.axis === 'x' ? [x, z] : [z, x]
  const d = (t - f.top) * f.dir
  if (Math.abs(u - f.at) > f.half || d < 0 || d >= f.steps * STEP.run) return null
  return ROAD_Y + (f.lift - ROAD_Y) * (1 - (Math.floor(d / STEP.run) + 1) / f.steps)
}

/** On the square, or on a landing between its slanted edge and the first step. */
function onSquare(p: PlazaSpec, flights: readonly PlazaFlight[], x: number, z: number): boolean {
  if (inPolygon(plazaOutline(p), x, z)) return true
  return flights.some((f) => {
    if (f.plaza !== p.id) return false
    const [t, u, mid] = f.axis === 'x' ? [x, z, p.x] : [z, x, p.z]
    return Math.abs(u - f.at) <= f.half && (t - mid) * f.dir > 0 && (f.top - t) * f.dir >= 0
  })
}

/** The height of the paving at a point, or null where there is none and the host's own ground counts. */
export function makeHeightAt(plan: CityRoadPlan): (x: number, z: number) => number | null {
  const rects = roadRects(plan)
  return (x, z) => {
    for (const b of plan.bridges) {
      const [u, t] = onBridge(b, x, z)
      if (Math.abs(u) <= b.half && Math.abs(t) <= b.halfLength) return deckHeight(b, t)
    }
    for (const p of plan.plazas) if (onSquare(p, plan.flights, x, z)) return p.lift
    for (const f of plan.flights) {
      const h = flightHeight(f, x, z)
      if (h !== null) return h
    }
    return rects.some((r) => inRectBy(r, x, z)) ? ROAD_Y : null
  }
}

/** Pieces of a line from `from` to `to` with the openings left out. */
export function without(from: number, to: number, cuts: readonly (readonly number[])[]): [number, number][] {
  const out: [number, number][] = []
  let at = from
  for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) {
    if (a > at) out.push([at, Math.min(a, to)])
    at = Math.max(at, b)
    if (at >= to) break
  }
  if (at < to) out.push([at, to])
  return out.filter(([a, b]) => b - a > 0.05)
}

/** The low walls round a square, between its flights, as segments with their outward way. */
export function plazaRails(p: PlazaSpec, flights: readonly PlazaFlight[]): { ax: number; az: number; bx: number; bz: number; nx: number; nz: number }[] {
  const ring = plazaOutline(p)
  const mine = flights.filter((f) => f.plaza === p.id)
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const dx = (b.x - a.x) / len
    const dz = (b.z - a.z) / len
    const cuts: number[][] = []
    for (const f of mine) {
      // Where the edge passes in front of the flight.
      const [mid, d, pos] = f.axis === 'x' ? [p.x, dz, a.z] : [p.z, dx, a.x]
      const out = f.axis === 'x' ? (a.x + b.x) / 2 - mid : (a.z + b.z) / 2 - mid
      if (out * f.dir < p.radius * 0.3 || Math.abs(d) < 1e-6) continue
      const e = [(f.at - f.half - 0.25 - pos) / d, (f.at + f.half + 0.25 - pos) / d].sort((q, r) => q - r)
      cuts.push(e)
    }
    return without(0, len, cuts).filter(([s, t]) => t - s > 0.7).map(([s, t]) => ({
      ax: a.x + dx * s, az: a.z + dz * s, bx: a.x + dx * t, bz: a.z + dz * t, nx: dz, nz: -dx,
    }))
  })
}

export function roadSolids(plan: CityRoadPlan, posts: readonly { x: number; z: number; radius: number }[] = []): RoadSolid[] {
  const out: RoadSolid[] = []
  const add = (id: string, r: Rect, height: number): void => {
    out.push({ id, area: rectPolygon(r), height })
  }
  const box = (axis: 'x' | 'z', u0: number, u1: number, t0: number, t1: number): Rect =>
    axis === 'z' ? { minX: u0, maxX: u1, minZ: t0, maxZ: t1 } : { minX: t0, maxX: t1, minZ: u0, maxZ: u1 }
  for (const g of plan.gaps) {
    const r = gapRect(g)
    const axis = gapAxis(g)
    const cuts = plan.bridges.filter((b) => b.axis !== axis).filter((b) => {
      const [across, along] = axis === 'x' ? [b.z, b.x] : [b.x, b.z]
      const [lo, hi, a0, a1] = axis === 'x' ? [r.minZ, r.maxZ, r.minX, r.maxX] : [r.minX, r.maxX, r.minZ, r.maxZ]
      return across > lo && across < hi && along > a0 && along < a1
    }).map((b) => {
      const c = axis === 'x' ? b.x : b.z
      return [c - b.half, c + b.half]
    })
    const [a, b, lo, hi] = axis === 'x' ? [r.minX, r.maxX, r.minZ, r.maxZ] : [r.minZ, r.maxZ, r.minX, r.maxX]
    without(a, b, cuts).forEach(([s, t], i) => add(`${g.id}-${i}`, box(axis === 'x' ? 'z' : 'x', s, t, lo, hi), 0.4))
  }
  for (const b of plan.bridges) {
    const [u, t] = b.axis === 'z' ? [b.x, b.z] : [b.z, b.x]
    for (const way of [-1, 1]) {
      const [p, q] = [u + way * b.half, u + way * (b.half + PARAPET)].sort((c, d) => c - d)
      add(`${b.id}-parapet${way}`, box(b.axis, p, q, t - b.halfLength, t + b.halfLength), DECK_Y + b.rise + 1)
    }
  }
  for (const p of plan.plazas) {
    plazaRails(p, plan.flights).forEach((s, i) => {
      const w = 0.3
      out.push({
        id: `${p.id}-rail-${i}`, height: p.lift + 0.8,
        area: [{ x: s.ax, z: s.az }, { x: s.bx, z: s.bz }, { x: s.bx - s.nx * w, z: s.bz - s.nz * w }, { x: s.ax - s.nx * w, z: s.az - s.nz * w }],
      })
    })
  }
  // The cheek walls beside the steps.
  for (const f of plan.flights) for (const side of [-1, 1]) {
    const [u0, u1] = side > 0 ? [f.at + f.half, f.at + f.half + CHEEK] : [f.at - f.half - CHEEK, f.at - f.half]
    const [t0, t1] = f.dir > 0 ? [f.top, f.foot + 0.3] : [f.foot - 0.3, f.top]
    add(`${f.plaza}-cheek-${f.axis}${f.dir}-${side}`, box(f.axis === 'z' ? 'z' : 'x', u0, u1, t0, t1), f.lift + 0.2)
  }
  posts.forEach((p, i) => out.push({ id: `lamp-${i}`, area: octagon(p.x, p.z, p.radius), height: 3.6 }))
  return out
}

