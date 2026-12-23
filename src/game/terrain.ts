// The ground's shape: rolling hills, rocky ridges, and raised flat ground for the four bases.
//
// Pure (no three.js, no DOM, no randomness): heightAt(x, z) is the same everywhere it is asked,
// so the ground mesh, fighters, shots, buildings and the camera all agree. World units are metres.

import type { ForgeArena } from '../maps/types.ts'
import { BASE_POS, FIELD_LIMIT, ORDER_IDS, WORLD_HALF, type ElementId } from './elements.ts'
import { BASTIONS, type Bowl, type HazardZone, type MapDef, type Ridge } from './map-defs.ts'
import { bowlHeight, edgeColliders, lakeGround, stepsGround, tooDeep } from './caldera.ts'
import { DECK, deckLift, fortressFeatures, fortressGround, type GroundShape } from './fortress.ts'
import { trialGround, trialLayout } from './trial-field.ts'
import { outsideValley } from './outposts.ts'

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

/** The Map Forge arena being played (src/maps): it has its own ground. */
export let FORGED: ForgeArena | null = null

/** Switch the ground to another map (maps.ts `useMap`; after elements.ts `applyMapLayout`). */
export function applyMapTerrain(def: MapDef): void {
  FORGED = def.forge ?? null
  const t = def.terrain
  TERRAIN.hills = t.hills.map((h) => ({ ...h }))
  TERRAIN.seed = { ...t.seed }
  TERRAIN.plateauHeight = t.plateauHeight
  TERRAIN.plateauRadius = t.plateauRadius
  TERRAIN.plateauRamp = t.plateauRamp
  TERRAIN.rimHeight = t.rimHeight
  TERRAIN.rimStart = FIELD_LIMIT - t.rimInset
  TERRAIN.rimWidth = t.rimWidth
  // look plan Step 86: a crater bowl and a lake (Kagami Caldera), or none
  BOWL.def = t.bowl ?? null
  BOWL.lake = def.lake ?? null
  BOWL.steps = def.steps ?? []
  RIDGES.length = 0
  RIDGES.push(...def.ridges.map((r) => ({ ...r })))
  HAZARDS.length = 0
  HAZARDS.push(...def.hazards.map((h) => ({ ...h })))
  LAGOON.x = LAGOON_DRY.x = BASE_POS.water.x
  LAGOON.z = LAGOON_DRY.z = BASE_POS.water.z
  LAGOON.r = def.lagoon?.r ?? 0
  LAGOON_DRY.r = def.lagoon?.dry ?? 0
  planked = !!def.fortress
  setGroundShapes(def.fortress ? fortressGround(fortressFeatures(def.fortress)) : def.trial ? trialGround(trialLayout()) : [])
}

// ---- Fortress ground (MASTER_PLAN 10.2): trenches and the moat cut in, crossings filled back, the inner ward's
// rock and its ramp road, the valley's cliffs, flat pads under forts. Shapes are looked up through a coarse grid,
// so a point far from all of them costs one map lookup; maps without a fortress skip it all.

type Shaped = GroundShape & { c?: number }
const SHAPE_CELL = 16
const shapeGrid = new Map<number, Shaped[]>()
let groundCliff: Extract<GroundShape, { t: 'cliff' }> | null = null
let groundValley: Extract<GroundShape, { t: 'valley' }> | null = null
let shapeCount = 0
/** a fortress's planks and paving lie on `heightAt` */
let planked = false
const cellKey = (ix: number, iz: number) => (ix + 2048) * 4096 + (iz + 2048)

/** The shapes on the ground now (for tests and the painter). */
export function groundShapes(): number {
  return shapeCount
}

function setGroundShapes(list: GroundShape[]): void {
  shapeGrid.clear()
  groundCliff = null
  groundValley = null
  shapeCount = list.length
  for (const sh of list) {
    if (sh.t === 'cliff') {
      groundCliff = sh
      continue
    }
    if (sh.t === 'valley') {
      groundValley = sh
      continue
    }
    let x0: number, x1: number, z0: number, z1: number
    const it: Shaped = { ...sh }
    if (sh.t === 'cut') {
      x0 = Math.min(sh.ax, sh.bx) - sh.half
      x1 = Math.max(sh.ax, sh.bx) + sh.half
      z0 = Math.min(sh.az, sh.bz) - sh.half
      z1 = Math.max(sh.az, sh.bz) + sh.half
    } else if (sh.t === 'deck') {
      x0 = sh.x - sh.hx - DECK.skirt
      x1 = sh.x + sh.hx + DECK.skirt
      z0 = sh.z - sh.hz
      z1 = sh.z + sh.hz
    } else if (sh.t === 'fill') {
      x0 = sh.x - sh.hx - sh.edge
      x1 = sh.x + sh.hx + sh.edge
      z0 = sh.z - sh.hz - sh.edge
      z1 = sh.z + sh.hz + sh.edge
    } else if (sh.t === 'raise') {
      x0 = Math.min(sh.x0, sh.ramp.x - sh.ramp.w / 2 - 2)
      x1 = Math.max(sh.x1, sh.ramp.x + sh.ramp.w / 2 + 2)
      z0 = Math.min(sh.z0, sh.ramp.z0)
      z1 = sh.z1
    } else if (sh.t === 'hill') {
      x0 = sh.x - sh.r
      x1 = sh.x + sh.r
      z0 = sh.z - sh.r
      z1 = sh.z + sh.r
    } else {
      x0 = sh.x - sh.r - sh.edge
      x1 = sh.x + sh.r + sh.edge
      z0 = sh.z - sh.r - sh.edge
      z1 = sh.z + sh.r + sh.edge
      // a pad lies flat at the hills' height at its centre (the hills are already this map's)
      it.c = naturalHeight(sh.x, sh.z)
    }
    for (let ix = Math.floor(x0 / SHAPE_CELL); ix <= Math.floor(x1 / SHAPE_CELL); ix++) {
      for (let iz = Math.floor(z0 / SHAPE_CELL); iz <= Math.floor(z1 / SHAPE_CELL); iz++) {
        const k = cellKey(ix, iz)
        let cell = shapeGrid.get(k)
        if (!cell) shapeGrid.set(k, (cell = []))
        cell.push(it)
      }
    }
  }
}

/** How deep a channel cuts at `d` m from its line: full depth on its floor, sloping to 0 at `half`. */
export function cutDepth(d: number, half: number, side: number, depth: number): number {
  if (d >= half) return 0
  const floor = half - side
  if (d <= floor) return depth
  return depth * (1 - smooth01((d - floor) / side))
}

function shapeHeight(x: number, z: number, h: number): number {
  const cell = shapeGrid.get(cellKey(Math.floor(x / SHAPE_CELL), Math.floor(z / SHAPE_CELL)))
  if (cell) {
    let cut = 0
    let fill = 0
    let raise = 0
    for (const sh of cell) {
      if (sh.t === 'pad') {
        const c = sh.c ?? h
        h = c + (h - c) * blendFrom(x - sh.x, z - sh.z, sh.r, sh.edge)
      } else if (sh.t === 'cut') {
        const abx = sh.bx - sh.ax
        const abz = sh.bz - sh.az
        const t = Math.max(0, Math.min(1, ((x - sh.ax) * abx + (z - sh.az) * abz) / (abx * abx + abz * abz)))
        const d = Math.hypot(x - (sh.ax + abx * t), z - (sh.az + abz * t))
        cut = Math.max(cut, cutDepth(d, sh.half, sh.side, sh.depth))
      } else if (sh.t === 'fill') {
        const m = Math.max(Math.abs(x - sh.x) - sh.hx, Math.abs(z - sh.z) - sh.hz)
        fill = Math.max(fill, m <= 0 ? 1 : m >= sh.edge ? 0 : 1 - smooth01(m / sh.edge))
      } else if (sh.t === 'deck') {
        raise = Math.max(raise, deckLift(sh, x, z))
      } else if (sh.t === 'raise') {
        // the rock: full height a little inside its edges
        const m = Math.max(sh.x0 - x, x - sh.x1, sh.z0 - z, z - sh.z1)
        const rock = m >= 0 ? 0 : m <= -sh.edge ? sh.h : sh.h * smooth01(-m / sh.edge)
        // the ramp road climbs from its foot to the rock's full height
        const r = sh.ramp
        const side = Math.abs(x - r.x) - r.w / 2
        let ramp = 0
        if (side < 1.5 && z > r.z0) {
          const up = Math.min(1, (z - r.z0) / (r.z1 + sh.edge - r.z0))
          ramp = sh.h * up * (side <= 0 ? 1 : 1 - smooth01(side / 1.5))
        }
        raise = Math.max(raise, rock, ramp)
      } else if (sh.t === 'hill') {
        // a round hill with a flat top for the fort (the inner 45%), sloping smoothly to its foot
        const d = Math.hypot(x - sh.x, z - sh.z) / sh.r
        if (d < 1) raise = Math.max(raise, sh.h * (d <= 0.45 ? 1 : smooth01((1 - d) / 0.55)))
      }
    }
    h += raise - cut * (1 - fill)
  }
  const va = groundValley
  if (va) {
    // the Long Road's valley walls (10.16): rock rising outside its half width, closed past its ends
    const e = outsideValley(x, z, va.pts)
    if (e > 0) h += va.h * smooth01(Math.min(1, e / va.edge)) * (0.8 + 0.2 * valueNoise(x * 0.09, z * 0.09))
  }
  const cl = groundCliff
  if (cl) {
    // the valley's sides past the curtain wall's ends: rough rock rising over `edge` m
    const e = Math.min(Math.abs(x) - cl.x, z - cl.z)
    if (e > 0) h += cl.h * smooth01(Math.min(1, e / cl.edge)) * (0.85 + 0.15 * valueNoise(x * 0.15, z * 0.15))
  }
  return h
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

/** Look plan Step 86: the map's crater bowl and lake, if it has them (`applyMapTerrain`). */
export const BOWL: { def: Bowl | null; lake: MapDef['lake'] | null; steps: NonNullable<MapDef['steps']> } = { def: null, lake: null, steps: [] }

const bowlAt = (r: number, a: number) => (BOWL.def ? bowlHeight(BOWL.def, r, a) : 0)

/** Hills and ridges only (no flattening). */
export function naturalHeight(x: number, z: number): number {
  let h = BOWL.def ? bowlHeight(BOWL.def, Math.hypot(x, z), Math.atan2(x, z)) : 0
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
  if (FORGED) return FORGED.heightAt(x, z)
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
  if (shapeCount) h = shapeHeight(x, z, h)
  // Step 91: stepped terraces
  if (BOWL.steps.length) h = stepsGround(BOWL.steps, x, z, h, bowlAt)
  // the lake's island and causeways (Step 86)
  if (BOWL.lake) h = lakeGround(BOWL.lake, BASE_POS, x, z, h)
  return h
}

/** Look plan Step 86: is (x, z) lake water too deep to wade (fighters on foot stop at its edge; flight crosses)? */
export function inDeepLake(x: number, z: number): boolean {
  const l = BOWL.lake
  if (!l || x * x + z * z > l.r * l.r) return false
  return tooDeep(l, heightAt(x, z))
}

/** Look plan Step 86: the round field edge on a bowl map (colliders just outside `fieldLimit`), else none. */
export function edgeCircles(): { x: number; z: number; r: number }[] {
  return BOWL.def ? edgeColliders(FIELD_LIMIT) : []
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

/** How far the drawn ground may be off `heightAt` for feet to follow it, fading out up to the second (a step in the ground: the edge of a wall, a moat) (m). */
export const FOOT_GROUND = [0.14, 0.3] as const

/**
 * The ground under a boot. Bodies move on `heightAt`, the eye sees the mesh (`surfaceAt`): on a round rise the two are
 * centimetres apart, and boots set on the first float or sink. A fortress lays its planks and paving on `heightAt`
 * itself, so there the higher of the two counts.
 */
export function footGround(x: number, z: number): number {
  const h = heightAt(x, z)
  const d = surfaceAt(x, z) - h
  if (d < 0 && planked) return h
  const a = Math.abs(d)
  return a <= FOOT_GROUND[0] ? h + d : a >= FOOT_GROUND[1] ? h : h + d * ((FOOT_GROUND[1] - a) / (FOOT_GROUND[1] - FOOT_GROUND[0]))
}

/** Metres between the drawn ground mesh's vertices (world.ts builds the mesh from heightAt at this spacing). */
export const GROUND_CELL = 2

/**
 * Height of the ground as it is drawn: the mesh's flat triangles between the heightAt samples, which
 * can sit a few centimetres off heightAt itself. Things laid flat on the ground (footprints, twigs)
 * use this so they neither float nor sink under it. Matches three.js PlaneGeometry's triangle split.
 */
export function surfaceAt(x: number, z: number): number {
  if (FORGED) return FORGED.heightAt(x, z) // its mesh is drawn on the same triangles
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
