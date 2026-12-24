// What a city costs to draw: a quick estimate from its plan, and the real count from its scene. Pure but for types.
import type * as THREE from 'three'
import type { CityPlan } from './plan.ts'
import type { DensityTier, DistrictKind, PlotKind, PropKind } from './types.ts'

export interface CityBudget {
  drawCalls: number
  triangles: number
}

/** The most a city may cost, so a phone has room left for the people in it. */
export const CITY_LIMITS: Readonly<Record<DensityTier, CityBudget>> = {
  low: { drawCalls: 45, triangles: 45_000 },
  medium: { drawCalls: 50, triangles: 95_000 },
  high: { drawCalls: 55, triangles: 140_000 },
}

type Cost = readonly [low: number, medium: number, high: number]

/** Triangles in one of each at its usual size (district-composer.test.ts holds the sums to the real count). */
const PLOT_COST: Readonly<Record<PlotKind, Cost>> = {
  court: [110, 110, 110],
  monument: [371, 566, 566],
  hall: [810, 2064, 2566],
  stall: [275, 651, 651],
  furnace: [374, 578, 578],
  store: [466, 998, 1190],
  yard: [54, 54, 54],
  longhouse: [986, 2082, 2598],
  arena: [1124, 3232, 3232],
  pavilion: [506, 780, 852],
  house: [633, 1441, 1696],
  gateTower: [1144, 2334, 2512],
  gateArch: [1064, 2552, 2552],
  rampart: [1138, 2058, 2058],
}

const PROP_COST: Readonly<Record<PropKind, Cost>> = {
  lantern: [206, 236, 236],
  brazier: [352, 396, 396],
  crate: [160, 264, 264],
  barrel: [318, 482, 482],
  planter: [238, 382, 382],
  banner: [107, 259, 259],
  bench: [108, 116, 116],
  weaponRack: [280, 360, 360],
}

/** One instanced mesh for each material a prop is made of. */
export const PROP_CALLS: Readonly<Record<PropKind, number>> = {
  lantern: 2,
  brazier: 2,
  crate: 1,
  barrel: 2,
  planter: 3,
  banner: 4,
  bench: 1,
  weaponRack: 3,
}

/** Streets, for each metre, kerbs included; the ground; and the meshes all plots and streets are merged into. */
const ROAD_COST: Cost = [22, 26, 41]
const GROUND = 288
const CITY_CALLS = 10

/** What a registry's own piece costs, if it says so. */
export interface PieceCosts {
  plots?: Partial<Record<PlotKind, CityBudget>>
  districts?: Partial<Record<DistrictKind, CityBudget>>
  props?: Partial<Record<PropKind, CityBudget>>
}

/** What this plan will cost, without building it. `costs` stands in for pieces that come from registries. */
export function estimateCityBudget(plan: CityPlan, costs: PieceCosts = {}): CityBudget & { fits: boolean } {
  const tier = plan.density === 'low' ? 0 : plan.density === 'medium' ? 1 : 2
  let drawCalls = CITY_CALLS
  let triangles = GROUND
  const add = (c: CityBudget): void => {
    drawCalls += c.drawCalls
    triangles += c.triangles
  }
  const replaced = new Set<string>()
  for (const d of plan.districts) {
    const own = costs.districts?.[d.kind]
    if (own) {
      add(own)
      replaced.add(d.id)
      continue
    }
    for (const p of d.plots) {
      const piece = costs.plots?.[p.kind]
      if (piece) add(piece)
      else triangles += PLOT_COST[p.kind][tier]
    }
  }
  for (const r of plan.roads) triangles += r.length * ROAD_COST[tier]
  const kinds = new Set<PropKind>()
  for (const p of plan.props) {
    if (replaced.has(p.owner)) continue
    kinds.add(p.kind)
    triangles += costs.props?.[p.kind]?.triangles ?? PROP_COST[p.kind][tier]
  }
  for (const k of kinds) drawCalls += costs.props?.[k]?.drawCalls ?? PROP_CALLS[k]
  triangles = Math.round(triangles)
  return { drawCalls, triangles, fits: withinLimits(plan.density, { drawCalls, triangles }) }
}

export function withinLimits(density: DensityTier, b: CityBudget): boolean {
  const max = CITY_LIMITS[density]
  return b.drawCalls <= max.drawCalls && b.triangles <= max.triangles
}

/** What is really there: every visible mesh under `root`, instances counted. Shadows draw their casters again. */
export function measureCityBudget(root: THREE.Object3D): CityBudget {
  const out = { drawCalls: 0, triangles: 0 }
  root.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh
    if (!mesh.isMesh) return
    const g = mesh.geometry
    const corners = g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)
    out.drawCalls += Array.isArray(mesh.material) ? Math.max(1, g.groups.length) : 1
    out.triangles += (corners / 3) * (mesh.isInstancedMesh ? mesh.count : 1)
  })
  return out
}
