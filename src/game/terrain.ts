// The ground's shape: rolling hills, rocky ridges, and raised flat ground for the four bases.
//
// Pure (no three.js, no DOM, no randomness): heightAt(x, z) is the same everywhere it is asked,
// so the ground mesh, fighters, shots, buildings and the camera all agree. World units are metres.

import { BASE_POS, FIELD_LIMIT, ORDER_IDS, WORLD_HALF, type ElementId } from './elements.ts'
import { BASTIONS, type HazardZone, type MapDef, type Ridge } from './map-defs.ts'

export type { FlatZone, Ridge } from './map-defs.ts'

/** The ground's tuning for the map being played (map-defs.ts `terrain`; a map switch changes it in place). */
export const TERRAIN = {
  hills: BASTIONS.terrain.hills.map((h) => ({ ...h })),
  seed: { ...BASTIONS.terrain.seed },
  plateauHeight: BASTIONS.terrain.plateauHeight,
  plateauRadius: BASTIONS.terrain.plateauRadius,
  plateauRamp: BASTIONS.terrain.plateauRamp,
  rimHeight: BASTIONS.terrain.rimHeight,
  rimStart: FIELD_LIMIT - BASTIONS.terrain.rimInset,
  rimWidth: BASTIONS.terrain.rimWidth,
  // Ridge collider spacing along a ridge (m).
  ridgeStep: 3,
}

// Rocky ridges in the open ground between bases (this map's; the same array all game long).
export const RIDGES: Ridge[] = BASTIONS.ridges.map((r) => ({ ...r }))

// Fire lava pools and Water ice discs (the ground lies flat under them).
export const HAZARDS: HazardZone[] = BASTIONS.hazards.map((h) => ({ ...h }))

/** The shallow lagoon round Tidecrest: a moat round the city walls (MASTER_PLAN 8.2). Flat at plateau
 *  height so the water lies on it; the city inside the wall stays dry (`LAGOON_DRY`). r = 0: no moat. */
export const LAGOON = { x: BASE_POS.water.x, z: BASE_POS.water.z, r: BASTIONS.lagoon?.r ?? 0 }
/** The dry city floor inside the lagoon (the wall ring plus its footing). */
export const LAGOON_DRY = { x: BASE_POS.water.x, z: BASE_POS.water.z, r: BASTIONS.lagoon?.dry ?? 0 }

/** Switch the ground to another map (maps.ts `useMap`; after elements.ts `applyMapLayout`). */
export function applyMapTerrain(def: MapDef): void {
  const t = def.terrain
  TERRAIN.hills = t.hills.map((h) => ({ ...h }))
  TERRAIN.seed = { ...t.seed }
  TERRAIN.plateauHeight = t.plateauHeight
  TERRAIN.plateauRadius = t.plateauRadius
  TERRAIN.plateauRamp = t.plateauRamp
  TERRAIN.rimHeight = t.rimHeight
  TERRAIN.rimStart = FIELD_LIMIT - t.rimInset
  TERRAIN.rimWidth = t.rimWidth
  RIDGES.length = 0
  RIDGES.push(...def.ridges.map((r) => ({ ...r })))
  HAZARDS.length = 0
  HAZARDS.push(...def.hazards.map((h) => ({ ...h })))
  LAGOON.x = LAGOON_DRY.x = BASE_POS.water.x
  LAGOON.z = LAGOON_DRY.z = BASE_POS.water.z
  LAGOON.r = def.lagoon?.r ?? 0
  LAGOON_DRY.r = def.lagoon?.dry ?? 0
}

/** In the moat's water (not the dry city floor), at least `inset` metres from either shore. */
export function inMoat(x: number, z: number, inset = 0): boolean {
  if (LAGOON.r <= 0) return false
  const d = Math.hypot(x - LAGOON.x, z - LAGOON.z)
  return d < LAGOON.r - inset && d > LAGOON_DRY.r + inset
}

function hash2(ix: number, iz: number): number {
  let h = (ix * 374761393 + iz * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}

function smooth01(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Smooth value noise in -1..1. */
export function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = smooth01(x - ix)
  const fz = smooth01(z - iz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return (a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz) * 2 - 1
}

function segDist(x: number, z: number, r: Ridge): number {
  const abx = r.bx - r.ax
  const abz = r.bz - r.az
  const t = Math.max(0, Math.min(1, ((x - r.ax) * abx + (z - r.az) * abz) / (abx * abx + abz * abz)))
  return Math.hypot(x - (r.ax + abx * t), z - (r.az + abz * t))
}

/** Hills and ridges only (no flattening). */
export function naturalHeight(x: number, z: number): number {
  let h = 0
  for (const l of TERRAIN.hills) h += l.amp * valueNoise(x / l.wave + TERRAIN.seed.x, z / l.wave + TERRAIN.seed.z)
  for (const r of RIDGES) {
    // outside the ridge's box grown by its width, the point is further than `width` from it: skip the distance
    if (x < Math.min(r.ax, r.bx) - r.width || x > Math.max(r.ax, r.bx) + r.width) continue
    if (z < Math.min(r.az, r.bz) - r.width || z > Math.max(r.az, r.bz) + r.width) continue
    const d = segDist(x, z, r)
    if (d < r.width) {
      const u = 1 - d / r.width
      // Steep rocky sides, a rough crest.
      h += r.height * Math.pow(u, 0.7) * (0.85 + 0.15 * valueNoise(x * 0.4, z * 0.4))
    }
  }
  const edge = Math.max(Math.abs(x), Math.abs(z)) - TERRAIN.rimStart
  if (edge > 0) h += TERRAIN.rimHeight * smooth01(Math.min(1, edge / TERRAIN.rimWidth))
  return h
}

// 0 inside r, 1 beyond r + ramp, smooth in between.
function blendOut(d: number, r: number, ramp: number): number {
  if (d <= r) return 0
  if (d >= r + ramp) return 1
  return smooth01((d - r) / ramp)
}

// blendOut of the distance (dx, dz): far points (the usual case) skip the square root
function blendFrom(dx: number, dz: number, r: number, ramp: number): number {
  const dd = dx * dx + dz * dz
  const far = r + ramp
  if (dd >= far * far) return 1
  return blendOut(Math.sqrt(dd), r, ramp)
}

/** Ground height at (x, z), in metres. */
export function heightAt(x: number, z: number): number {
  let h = naturalHeight(x, z)
  // Base plateaus (and the lagoon around the Water base) are flat at plateau height.
  // (an arena map has none: plateauRadius 0)
  if (TERRAIN.plateauRadius > 0) for (const id of ORDER_IDS) {
    const p = BASE_POS[id as ElementId]
    h = TERRAIN.plateauHeight + (h - TERRAIN.plateauHeight) * blendFrom(x - p.x, z - p.z, TERRAIN.plateauRadius, TERRAIN.plateauRamp)
  }
  if (LAGOON.r > 0) {
    const lt = blendFrom(x - LAGOON.x, z - LAGOON.z, LAGOON.r, 12)
    h = TERRAIN.plateauHeight + (h - TERRAIN.plateauHeight) * lt
  }
  // Hazard pools lie flat at the height of their centre.
  for (const hz of HAZARDS) {
    const d = Math.hypot(x - hz.x, z - hz.z)
    if (d < hz.r + 4) {
      const t = blendOut(d, hz.r + 0.5, 3.5)
      const c = naturalHeight(hz.x, hz.z)
      h = c + (h - c) * t
    }
  }
  return h
}

/** Colliders that keep fighters off the ridge crests (circles along each ridge). */
export function ridgeColliders(): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = []
  for (const r of RIDGES) {
    const len = Math.hypot(r.bx - r.ax, r.bz - r.az)
    const n = Math.max(2, Math.ceil(len / TERRAIN.ridgeStep))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      out.push({ x: r.ax + (r.bx - r.ax) * t, z: r.az + (r.bz - r.az) * t, r: r.width * 0.55 })
    }
  }
  return out
}

/** Steepest rise per metre around (x, z): a quick slope check for tests and placement. */
export function slopeAt(x: number, z: number, step = 0.5): number {
  const dx = (heightAt(x + step, z) - heightAt(x - step, z)) / (2 * step)
  const dz = (heightAt(x, z + step) - heightAt(x, z - step)) / (2 * step)
  return Math.hypot(dx, dz)
}

/** Metres between the drawn ground mesh's vertices (world.ts builds the mesh from heightAt at this spacing). */
export const GROUND_CELL = 2

/**
 * Height of the ground as it is drawn: the mesh's flat triangles between the heightAt samples, which
 * can sit a few centimetres off heightAt itself. Things laid flat on the ground (footprints, twigs)
 * use this so they neither float nor sink under it. Matches three.js PlaneGeometry's triangle split.
 */
export function surfaceAt(x: number, z: number): number {
  const gx = (x + WORLD_HALF) / GROUND_CELL
  const gz = (z + WORLD_HALF) / GROUND_CELL
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const fx = gx - ix
  const fz = gz - iz
  const x0 = -WORLD_HALF + ix * GROUND_CELL
  const z0 = -WORLD_HALF + iz * GROUND_CELL
  const x1 = x0 + GROUND_CELL
  const z1 = z0 + GROUND_CELL
  const hb = heightAt(x0, z1)
  const hd = heightAt(x1, z0)
  if (fx + fz <= 1) {
    const ha = heightAt(x0, z0)
    return ha + (hd - ha) * fx + (hb - ha) * fz
  }
  const hc = heightAt(x1, z1)
  return hc + (hb - hc) * (1 - fx) + (hd - hc) * (1 - fz)
}
