// The road network of a city at one tier, as plain numbers. Pure.
import { FACTION_IDS } from '../../core/index.ts'
import { octagon, type Point, type Rect } from '../../layout/index.ts'
import { builtInCity } from './city.ts'

import { BANK, gapAxis, gapRect, routeRoads, runRect } from './route.ts'
import { ROAD_THEMES } from './theme.ts'
import type {
  CityRoadConfig, CityRoadPlan, PlazaFlight, PlazaSpec, RoadBridge, RoadClass, RoadJunction, RoadRun, RoadTier,
} from './types.ts'

const cm = (v: number): number => Math.round(v * 100) / 100
const RANK: Readonly<Record<RoadClass, number>> = { lane: 0, street: 1, avenue: 2 }

export const STEP = { rise: 0.15, run: 0.36 } as const
/** Lowest and highest a plaza may stand: two steps, twelve steps. */
export const PLAZA_LIFT = { least: 0.3, most: 1.8 } as const

/** Everything that belongs to a tier, with the roads that connect it. Same config, same plan. */
export function planCityRoads(config: CityRoadConfig): CityRoadPlan {
  const { faction, tier } = config
  if (!FACTION_IDS.includes(faction)) throw new Error(`no such faction: ${faction}`)
  if (!Number.isInteger(tier) || tier < 1 || tier > 5) throw new Error(`no such tier: ${tier}`)
  const seed = Math.trunc(config.seed)
  // One part of its own and the built-in rest would not fit together: a host passes a whole city or none.
  const own = !!(config.sites || config.blocks || config.trunks || config.gaps || config.plazas)
  const input = own
    ? { sites: config.sites ?? [], blocks: config.blocks ?? [], trunks: config.trunks ?? [], gaps: config.gaps ?? [], plazas: config.plazas ?? [] }
    : builtInCity(faction, seed)
  const plazas = input.plazas.map((p) => ({ ...p, lift: Math.min(PLAZA_LIFT.most, Math.max(PLAZA_LIFT.least, p.lift)) }))
  const first = [...plazas].sort((a, b) => a.since - b.since)[0]
  const { runs: all, unreached } = routeRoads({ ...input, plazas }, first ?? input.trunks[0]?.start ?? { x: 0, z: 0 })

  const here = <T extends { since: RoadTier }>(list: readonly T[]): T[] => list.filter((e) => e.since <= tier)
  const runs = joinRuns(here(all))
  const gaps = here(input.gaps)
  const squares = here(plazas)
  const sites = here(input.sites)
  return {
    faction, seed, tier, sites, gaps, runs,
    blocks: here(input.blocks),
    plazas: squares,
    bridges: findBridges(runs, gaps, faction),
    flights: squares.flatMap((p) => findFlights(p, runs)),
    junctions: findJunctions(runs),
    unreached: sites.filter((s) => unreached.has(s.id)).map((s) => s.id),
  }
}

/** Pieces that differ only in the tier they came at, end to end, made one again. */
function joinRuns(list: readonly RoadRun[]): RoadRun[] {
  const out: RoadRun[] = []
  for (const r of [...list].sort((a, b) => (a.axis === b.axis ? a.at - b.at || a.from - b.from : a.axis < b.axis ? -1 : 1))) {
    const last = out[out.length - 1]
    if (last && last.axis === r.axis && last.at === r.at && last.to === r.from && last.half === r.half && last.kind === r.kind) {
      last.to = r.to
      last.since = Math.min(last.since, r.since) as RoadTier
    } else out.push({ ...r })
  }
  return out.map((r, i) => ({ ...r, id: `${r.kind}-${r.axis}-${i}` }))
}

function findBridges(runs: readonly RoadRun[], gaps: CityRoadPlan['gaps'], faction: CityRoadPlan['faction']): RoadBridge[] {
  const { bridge } = ROAD_THEMES[faction]
  const out: RoadBridge[] = []
  for (const g of gaps) {
    const rect = gapRect(g)
    const across = gapAxis(g) === 'x' ? 'z' : 'x'
    const mid = across === 'z' ? g.start.z : g.start.x
    const [lo, hi] = across === 'z' ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ]
    const byLine = new Map<number, RoadRun>()
    for (const r of runs) {
      if (r.axis !== across || r.at <= lo || r.at >= hi || r.from > mid || r.to < mid) continue
      const old = byLine.get(r.at)
      if (!old || RANK[r.kind] > RANK[old.kind]) byLine.set(r.at, r)
    }
    for (const [at, r] of byLine) {
      const stepped = r.kind === 'lane'
      out.push({
        id: `bridge-${g.id}-${out.length}`, gap: g.id, kind: r.kind, axis: across, yaw: across === 'z' ? 0 : Math.PI / 2,
        x: across === 'z' ? at : mid, z: across === 'z' ? mid : at,
        half: r.half, gapHalf: g.half, halfLength: g.half + BANK, stepped,
        rise: cm(bridge.rise * (stepped ? 1.5 : 1) * Math.min(1.25, Math.max(0.6, g.half / ROAD_THEMES[faction].gap.half))),
      })
    }
  }
  return out
}

/** The road of a run without what lies over channels. Bridges stand on its ends. */
export function dryParts(r: RoadRun, plan: Pick<CityRoadPlan, 'gaps' | 'bridges'>): Rect[] {
  const cuts = plan.bridges
    .filter((b) => b.axis === r.axis && (b.axis === 'x' ? b.z : b.x) === r.at)
    .map((b) => {
      const c = b.axis === 'x' ? b.x : b.z
      // A little of the road runs in under the abutment, so its rounded end never shows.
      return [c - b.gapHalf - BANK / 2, c + b.gapHalf + BANK / 2]
    })
    .sort((a, b) => a[0] - b[0])
  const out: Rect[] = []
  // Bends and crossings need the whole square where two roads' middles meet.
  let from = r.from
  for (const [a, b] of cuts) {
    if (b <= from || a >= r.to) continue
    if (a - from > 0.05) out.push(runRect({ ...r, from, to: a }))
    from = b
  }
  if (r.to - from > 0.05) out.push(runRect({ ...r, from, to: r.to }))
  return out
}

/** All the ground the roads cover, squares at the bends included. */
export function roadRects(plan: CityRoadPlan): Rect[] {
  const out = plan.runs.flatMap((r) => dryParts(r, plan))
  for (const r of plan.runs) for (const end of [r.from, r.to]) {
    for (const q of plan.runs) {
      if (q.axis === r.axis || Math.abs(q.at - end) > 0.01 || r.at < q.from - 0.01 || r.at > q.to + 0.01) continue
      const [x, z] = r.axis === 'x' ? [end, r.at] : [r.at, end]
      const [hx, hz] = r.axis === 'x' ? [q.half, r.half] : [r.half, q.half]
      // Only a corner needs it; where the other road runs on it is there already.
      if (Math.abs(r.at - q.from) < 0.01 || Math.abs(r.at - q.to) < 0.01) out.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz })
    }
  }
  return out
}

/** How far the plaza's edge is from its middle along an axis, `u` off that axis. */
export function plazaReach(radius: number, u: number): number {
  const c = radius * Math.tan(Math.PI / 8)
  const a = Math.abs(u)
  return a <= c ? radius : radius - (a - c)
}

function findFlights(p: PlazaSpec, runs: readonly RoadRun[]): PlazaFlight[] {
  const out: PlazaFlight[] = []
  const steps = Math.max(2, Math.round(p.lift / STEP.rise))
  for (const axis of ['x', 'z'] as const) for (const dir of [1, -1] as const) {
    const [mid, side] = axis === 'x' ? [p.x, p.z] : [p.z, p.x]
    const lanes = runs
      .filter((r) => {
        if (r.axis !== axis || Math.abs(r.at - side) > p.radius - r.half) return false
        const edge = mid + dir * plazaReach(p.radius, r.at - side)
        return r.from < edge - 0.5 && r.to > edge + 0.5
      })
      .map((r) => [r.at - r.half, r.at + r.half])
      .sort((a, b) => a[0] - b[0])
    const joined: number[][] = []
    for (const l of lanes) {
      const last = joined[joined.length - 1]
      // Room for a cheek wall between two flights, or they are one.
      if (last && l[0] < last[1] + 1.6) last[1] = Math.max(last[1], l[1])
      else joined.push([...l])
    }
    for (const [a, b] of joined) {
      const reach = Math.max(plazaReach(p.radius, a - side), plazaReach(p.radius, b - side), a <= side && b >= side ? p.radius : 0)
      const top = mid + dir * (reach + 0.1)
      out.push({ plaza: p.id, axis, dir, at: (a + b) / 2, half: (b - a) / 2, top, foot: top + dir * steps * STEP.run, steps, lift: p.lift })
    }
  }
  return out
}

export const flightRect = (f: PlazaFlight, from = f.top): Rect => {
  const [a, b] = from < f.foot ? [from, f.foot] : [f.foot, from]
  return f.axis === 'x' ? { minX: a, maxX: b, minZ: f.at - f.half, maxZ: f.at + f.half } : { minX: f.at - f.half, maxX: f.at + f.half, minZ: a, maxZ: b }
}

function findJunctions(runs: readonly RoadRun[]): RoadJunction[] {
  const seen = new Map<string, RoadJunction>()
  const has = (axis: 'x' | 'z', x: number, z: number, way: number): RoadRun | undefined => runs.find((r) => {
    const [at, t] = axis === 'x' ? [z, x] : [x, z]
    return r.axis === axis && Math.abs(r.at - at) < 0.01 && r.from <= t + (way > 0 ? 0.01 : -0.01) && r.to >= t + (way > 0 ? 0.01 : -0.01)
  })
  for (const a of runs) for (const b of runs) {
    if (a.axis !== 'x' || b.axis !== 'z' || b.at < a.from || b.at > a.to || a.at < b.from || a.at > b.to) continue
    const key = `${b.at},${a.at}`
    if (seen.has(key)) continue
    const arms = [has('x', b.at, a.at, 1), has('x', b.at, a.at, -1), has('z', b.at, a.at, 1), has('z', b.at, a.at, -1)]
    const n = arms.filter(Boolean).length
    if (n >= 3) seen.set(key, { x: b.at, z: a.at, arms: n, half: Math.min(...arms.map((r) => r?.half ?? Infinity)) })
  }
  return [...seen.values()]
}

/** Ground a host leaves out of its own floor so that the channels show. */
export const gapCuts = (plan: Pick<CityRoadPlan, 'gaps'>): Rect[] => plan.gaps.map(gapRect)

export const plazaOutline = (p: PlazaSpec): Point[] => octagon(p.x, p.z, p.radius)

/** The ground a square and its steps take up, as rectangles. */
export function plazaFootprint(plan: Pick<CityRoadPlan, 'plazas' | 'flights'>): Rect[] {
  return [
    ...plan.plazas.map((p) => ({ minX: p.x - p.radius, maxX: p.x + p.radius, minZ: p.z - p.radius, maxZ: p.z + p.radius })),
    ...plan.flights.map((f) => flightRect(f)),
  ]
}

