// Where everything in a Tide city stands, as plain numbers, on the starter base's own plan. Pure.
//
// The base's walkable ground is never built on: houses, canals and crystals fill the ground between the zones.
import { makeRng, type Rng } from '../../core/index.ts'
import {
  LAYOUT,
  isWalkable,
  starterBaseLayout,
  type BaseLayout,
  type Rect,
  type Solid,
} from '../../layout/index.ts'
import type { TideTheme } from './config.ts'

export interface HouseSpot {
  x: number
  z: number
  /** The way the front looks: 0 is +z. A whole number of quarter turns. */
  yaw: number
  /** Along the front, and front to back. */
  width: number
  depth: number
  storeys: number
  seed: number
}

export interface CanalRun {
  id: string
  /** The water, between the banks. */
  rect: Rect
  /** Which way the water goes, or null where it has frozen over. */
  flow: { x: number; z: number } | null
}

export interface CrystalSpot {
  x: number
  z: number
  size: number
  seed: number
}

export interface TidePlan {
  layout: BaseLayout
  houses: HouseSpot[]
  /** Lots no house stands on yet: snowed over. */
  empty: { x: number; z: number }[]
  canals: CanalRun[]
  bridges: { x: number; z: number; frozen: boolean }[]
  clusters: CrystalSpot[]
  braziers: { x: number; z: number }[]
  /** `solids` of the layout this kit draws nothing for: the props of the zone they stand in. */
  undrawn: string[]
}

export const CANAL = { bank: 0.42, bed: -0.95, water: -0.3, avenueX: 4.95, width: 1.4, crossZ: 19.4, frozenZ: -3 } as const

const LOT_X = [15.6, 23.6, 31.6]

/** Clear of everywhere a walker may stand, out to `r` metres. */
function offPaths(layout: BaseLayout, x: number, z: number, r: number): boolean {
  if (isWalkable(layout, x, z, 0)) return false
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    if (isWalkable(layout, x + Math.sin(a) * r, z + Math.cos(a) * r, 0)) return false
  }
  return true
}

function shuffle<T>(list: T[], rnd: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

const inside = (r: Rect, x: number, z: number, pad: number): boolean =>
  x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad

export function planTideCity(theme: TideTheme): TidePlan {
  const layout = starterBaseLayout('tide', theme.seed)
  const rnd = makeRng(theme.seed * 7919 + 17)
  const { spec } = theme
  const w = CANAL.width / 2

  // Lots: two rows either side of the gate road, one behind the training ground and the arena.
  const lots: { x: number; z: number; yaw: number }[] = []
  for (const side of [-1, 1]) {
    for (const x of LOT_X) {
      lots.push({ x: side * x, z: 25.2, yaw: Math.PI })
      lots.push({ x: side * x, z: 34.6, yaw: Math.PI })
      lots.push({ x: side * x, z: -33.2, yaw: 0 })
    }
  }
  shuffle(lots, rnd)
  const houses: HouseSpot[] = lots.slice(0, spec.houses).map((l) => {
    const least = Math.max(1, spec.storeys - 1)
    return {
      ...l,
      x: l.x + (rnd() - 0.5) * 0.7,
      z: l.z + (rnd() - 0.5) * 0.4,
      width: 5.3 + rnd() * 0.9,
      depth: 5 + rnd() * 0.7,
      storeys: least + Math.floor(rnd() * (spec.storeys - least + 1)),
      seed: Math.floor(rnd() * 1e9),
    }
  })
  const empty = lots.slice(spec.houses).map(({ x, z }) => ({ x, z }))

  const canals: CanalRun[] = []
  const edge = LAYOUT.halfWidth - 0.4
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'left' : 'right'
    const x = s * CANAL.avenueX
    canals.push({
      id: `avenue-${side}`,
      rect: { minX: x - w, maxX: x + w, minZ: 13.6, maxZ: 25.2 },
      flow: { x: 0, z: 1 },
    })
    const across = (near: number): { minX: number; maxX: number } => ({
      minX: s < 0 ? -edge : near,
      maxX: s < 0 ? -near : edge,
    })
    canals.push({
      id: `cross-${side}`,
      rect: { ...across(CANAL.avenueX + w), minZ: CANAL.crossZ - w, maxZ: CANAL.crossZ + w },
      flow: { x: -s, z: 0 },
    })
    canals.push({
      id: `frozen-${side}`,
      rect: { ...across(12.4), minZ: CANAL.frozenZ - w, maxZ: CANAL.frozenZ + w },
      flow: null,
    })
  }
  const bridges = [-1, 1].flatMap((s) => [
    { x: s * 11.6, z: CANAL.crossZ, frozen: false },
    { x: s * 27.6, z: CANAL.crossZ, frozen: false },
    { x: s * 19.5, z: CANAL.frozenZ, frozen: true },
  ])

  const bank = CANAL.bank + 0.15
  const clear = (x: number, z: number, r: number): boolean =>
    Math.abs(x) < LAYOUT.halfWidth - r &&
    Math.abs(z) < LAYOUT.halfDepth - r &&
    offPaths(layout, x, z, r) &&
    !layout.solids.some((s) => inside(solidRect(s), x, z, r)) &&
    !canals.some((c) => inside(c.rect, x, z, bank + r)) &&
    !houses.some((h) => Math.abs(x - h.x) < h.width / 2 + 0.7 + r && Math.abs(z - h.z) < h.depth / 2 + 0.7 + r)

  // Braziers: the gate road first, then round the Citadel and wherever a street meets a zone.
  const wanted: [number, number][] = []
  for (const z of [14.6, 22.6, 17.2, 25]) wanted.push([3.62, z])
  wanted.push([11, -23], [11, -37], [11, 30], [11, 38], [14.6, 12.8], [14.6, 5.2], [14.3, -10.4], [14.3, -20.6])
  wanted.push([11.2, 21.6], [11.2, 0], [36, -0.6], [11, -5.2])
  const braziers: { x: number; z: number }[] = []
  for (const [x, z] of wanted) {
    if (braziers.length >= spec.braziers) break
    for (const s of [-1, 1]) if (clear(s * x, z, 0.42)) braziers.push({ x: s * x, z })
  }

  const clusters: CrystalSpot[] = []
  const most = Math.round(spec.clusters * theme.spires)
  for (let i = 0; i < 6000 && clusters.length < most; i++) {
    const size = 0.6 + rnd() * rnd() * 1.3
    const x = (rnd() * 2 - 1) * LAYOUT.halfWidth
    const z = (rnd() * 2 - 1) * LAYOUT.halfDepth
    // As far out as the outer crystals lean.
    const r = size * 1.3
    if (!clear(x, z, r)) continue
    if (clusters.some((c) => Math.hypot(c.x - x, c.z - z) < 2.8) || braziers.some((b) => Math.hypot(b.x - x, b.z - z) < r + 0.5)) continue
    if (bridges.some((b) => Math.hypot(b.x - x, b.z - z) < 2.6)) continue
    clusters.push({ x, z, size, seed: Math.floor(rnd() * 1e9) })
  }

  const drawn = /^(keep|smithy|gate-tower|stall|rail)/
  return {
    layout,
    houses,
    empty,
    canals,
    bridges,
    clusters,
    braziers,
    undrawn: layout.solids.filter((s) => !drawn.test(s.id)).map((s) => s.id),
  }
}

export function solidRect(s: Solid): Rect {
  const xs = s.area.map((p) => p.x)
  const zs = s.area.map((p) => p.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** 0 on trodden ground, 1 well off it: where snow is left lying. */
export function untrodden(layout: BaseLayout, x: number, z: number): number {
  if (isWalkable(layout, x, z, 0)) return 0
  let near = 0
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    for (const r of [0.7, 1.6]) if (isWalkable(layout, x + Math.sin(a) * r, z + Math.cos(a) * r, 0)) near++
  }
  return Math.max(0.15, 1 - near / 9)
}

