// Where an arena's assets stand: the manifest's placements spelled out one by one, then its scatter layers round
// them, and the circles that make the solid ones solid. Pure (three's maths only): the same manifest always gives the
// same arena.
import { Color, Quaternion, Vector3 } from 'three'
import { ASSET_CATALOG, type AssetId } from './forge/assets/catalog.ts'
import { createRng, seedFrom, type Rng } from './forge/assets/core/rng.ts'
import { scatter } from './forge/assets/scatter/engine.ts'
import { samplerFromHeight } from './forge/assets/scatter/terrain.ts'
import type { ScatterInstance } from './forge/assets/scatter/types.ts'
import type { ArenaBounds, RectBounds } from './forge/runtime/types.ts'
import type { Band, Placement, ProceduralArena } from './format.ts'
import { emberAt, pavingDistance, turnBetween } from './recipe.ts'
import type { ProceduralHeightmap } from './format.ts'

export interface Circle {
  x: number
  z: number
  r: number
}

const RAD = Math.PI / 180
/** Half width of the four ways in (m), kept free of scattered solids. */
const LANE = 7
const UP = new Vector3(0, 1, 0)

/** What blocks, per asset, in its own space at scale 1: [x, z, radius]. Anything solid not listed is one circle. */
const SOLIDS: Partial<Record<AssetId, readonly (readonly [number, number, number])[]>> = {
  cliff: [[-2.9, 0, 1.9], [0, 0, 2.1], [2.9, 0, 1.9]],
  'ruin-arch': [[-1.75, 0, 0.62], [1.75, 0, 0.62]],
  'ruin-wall': [[-2, 0, 0.6], [-1, 0, 0.6], [0, 0, 0.6], [1, 0, 0.6], [2, 0, 0.6]],
  'temple-bay': [[-2.05, 0, 0.72], [2.05, 0, 0.72]],
  'ruin-pillar': [[0, 0, 0.72]],
  'temple-column': [[0, 0, 0.72]],
  'basalt-cluster': [[0, 0, 1.95]],
  'basalt-stubs': [[0, 0, 1.45]],
  'obsidian-shard': [[0, 0, 0.75]],
  boulder: [[0, 0, 0.92]],
  pine: [[0, 0, 0.35]],
  oak: [[0, 0, 0.45]],
  snag: [[0, 0, 0.35]],
  stele: [[0, 0, 0.68]],
  'stone-lantern': [[0, 0, 0.42]],
}

/** One placement spelled out: where, which way (radians) and its random numbers. */
export function placeSpots(p: Placement, rng: Rng): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = []
  const add = (x: number, z: number, yaw: number): void => {
    const shift = p.jitter?.shift ?? 0
    const [jx, jz, jy, gone] = [rng.jitter(1), rng.jitter(1), rng.jitter(1), rng.next()]
    if (gone < (p.jitter?.gone ?? 0)) return
    out.push({ x: x + jx * shift, z: z + jz * shift, yaw: yaw + ((p.yaw ?? 0) + jy * (p.jitter?.yaw ?? 0)) * RAD })
  }
  if (p.at) add(p.at[0], p.at[1], 0)
  else if (p.ring) {
    const { x, z, radius, count, start = 0, gaps = [], gapHalf = 0 } = p.ring
    for (let i = 0; i < count; i++) {
      const deg = start + (i / count) * 360
      if (gaps.some((g) => turnBetween(g, deg) < gapHalf)) continue
      // facing the middle: a ring's bays lie along the ring
      add(x + Math.sin(deg * RAD) * radius, z + Math.cos(deg * RAD) * radius, deg * RAD + Math.PI)
    }
  } else if (p.row) {
    const [ax, az] = p.row.from
    const [bx, bz] = p.row.to
    const length = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.round(length / p.row.spacing))
    const yaw = -Math.atan2(bz - az, bx - ax)
    for (let i = 0; i <= n; i++) add(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, yaw)
  }
  return out
}

const pickScale = (s: number | Band | undefined, rng: Rng): number => (s === undefined ? 1 : typeof s === 'number' ? s : rng.range(s[0], s[1]))

export interface ArenaLayout {
  instances: ScatterInstance[]
  circles: Circle[]
}

/** Every asset of an arena. `detail` (0..1) thins grass and rubble for slower devices, never what blocks. */
export function layoutArena(
  arena: ProceduralArena, ground: { heightAt(x: number, z: number): number; world: RectBounds; bounds: ArenaBounds; recipe: ProceduralHeightmap | null },
  seed: number, detail: number,
): ArenaLayout {
  const { heightAt } = ground
  const instances: ScatterInstance[] = []
  const circles: Circle[] = []
  const blocked: { x: number; z: number; radius: number }[] = []
  const q = new Quaternion()
  ;(arena.placements ?? []).forEach((p, index) => {
    const rng = createRng(seedFrom(seed, 'placement', index))
    const spec = ASSET_CATALOG[p.asset]
    for (const s of placeSpots(p, rng)) {
      const scale = pickScale(p.scale, rng)
      const variant = p.variant ?? rng.int(spec.variants)
      const mix = rng.next()
      const tone = 1 + rng.jitter(0.06)
      const height = scale * rng.range(0.96, 1.04)
      // stand on the lowest ground under the asset's feet
      const feet = SOLIDS[p.asset] ?? [[0, 0, spec.footprint * 0.7]]
      const [sin, cos] = [Math.sin(s.yaw), Math.cos(s.yaw)]
      let y = heightAt(s.x, s.z)
      for (const [fx, fz] of feet) y = Math.min(y, heightAt(s.x + (fx * cos + fz * sin) * scale, s.z + (fz * cos - fx * sin) * scale))
      const color = new Color(1, 1, 1)
      if (p.tint) color.set(p.tint[0]).lerp(new Color(p.tint[1]), mix)
      q.setFromAxisAngle(UP, s.yaw)
      const it: ScatterInstance = {
        asset: p.asset, variant, layer: `placed/${index}`, x: s.x, y: y - (p.sink ?? 0) * scale, z: s.z,
        qx: q.x, qy: q.y, qz: q.z, qw: q.w, sx: scale, sy: height, sz: scale, r: color.r * tone, g: color.g * tone, b: color.b * tone,
      }
      instances.push(it)
      if (spec.solid && p.solid !== false) {
        circles.push(...solidCircles(it))
        blocked.push({ x: s.x, z: s.z, radius: spec.footprint * scale })
      }
    }
  })
  if (arena.scatter?.length) {
    const recipe = ground.recipe
    // nothing grows or lies in a glowing fissure, and nothing solid where the fight and the ways in are
    const sampler = samplerFromHeight(heightAt, (x, z) => {
      if (recipe && arena.embers && emberAt(recipe, x, z).d < 0.7) return 'fissure'
      if (arena.paving && pavingDistance(arena.paving, x, z, seed) < 0.25) return 'paved'
      const across = Math.min(Math.abs(x), Math.abs(z))
      return Math.hypot(x, z) < (arena.clear ?? 30) || (across < LANE && Math.max(Math.abs(x), Math.abs(z)) < 62) ? 'open' : 'ground'
    })
    const layers = arena.scatter.map((s) => ({ ...s, biomes: ASSET_CATALOG[s.asset].solid ? ['ground'] : s.asset === 'grass' ? ['ground', 'open'] : ['ground', 'open', 'paved'] }))
    const found = scatter({
      sampler, bounds: ground.world, seed, detailDensity: detail, waterLevel: arena.water?.level, blocked, heightRange: [-100, 100],
      packs: [{ id: 'arena', label: 'arena', biomes: ['ground', 'open', 'paved'], elevationUnit: 'meters', layers }],
    })
    for (const it of found.instances) {
      instances.push(it)
      if (ASSET_CATALOG[it.asset].solid && withinReach(ground.bounds, it.x, it.z)) circles.push(...solidCircles(it))
    }
  }
  return { instances, circles }
}

/** Only what a fighter can come near needs to block. */
function withinReach(b: ArenaBounds, x: number, z: number): boolean {
  if (b.shape === 'circle') return Math.hypot(x - b.x, z - b.z) < b.radius + 6
  return x > b.minX - 6 && x < b.maxX + 6 && z > b.minZ - 6 && z < b.maxZ + 6
}

export function solidCircles(it: ScatterInstance): Circle[] {
  const yaw = 2 * Math.atan2(it.qy, it.qw)
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
  const feet = SOLIDS[it.asset] ?? [[0, 0, ASSET_CATALOG[it.asset].footprint * 0.8] as const]
  return feet.map(([x, z, r]) => ({ x: it.x + (x * cos + z * sin) * it.sx, z: it.z + (z * cos - x * sin) * it.sx, r: r * it.sx }))
}
