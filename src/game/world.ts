import { lookFor } from './map-look.ts'
import { splitInstances } from './instance-cells.ts'
import { ridgeRockColliders, ridgeRocks } from './ridge-rocks.ts'
import * as THREE from 'three'
import { CORE_BODY, CORE_SIGN } from './arena.ts'
import { seeThroughWorld } from './see-through.ts'
import {
  ELEMENTS,
  FIELD_LIMIT,
  inLand,
  landIndex,
  LAYOUTS,
  ORDER,
  ROAD_LIST,
  WORLD_HALF,
  type ElementId,
} from './elements.ts'
import type { ConcreteTier } from './perf.ts'
import { buildArenaSet } from './arena-set-visuals.ts'
import { GROUND_DETAIL, SOIL_ALPHA, blackTexel, buildNature, detailGround, rockDetail, useScannedRock } from './nature.ts'
import { aoSize, contactMap } from './contact-ao.ts'
import { RUINS, ruinAt } from './ruins.ts'
import { buildRuins } from './ruin-visuals.ts'
import { buildFortress, type FortressLooks } from './fortress-visuals.ts'
import { fortressColliders, fortressFeatures } from './fortress.ts'
import { buildBackdrop } from './backdrop.ts'
import { buildCanyon, buildFarRidges } from './skyline.ts'
import { SKIES, sunDirection } from './sky.ts'
import { buildLife } from './life.ts'
import { ROAD, roadX } from './outposts.ts'
import { currentMap } from './maps.ts'
import { buildGroundChunks, type GroundChunks } from './ground-chunks.ts'
import { GROUND_LOD, usesLevels } from './ground-lod.ts'
import { BOWL, HAZARDS as TERRAIN_HAZARDS, LAGOON, LAGOON_DRY, edgeCircles, heightAt, naturalHeight } from './terrain.ts'
import { distToSegment } from './sim.ts'
import { CITY, STONE_LOOK } from './base-plan.ts'
import { buildBases } from './bases.ts'
import { buildRoadLanterns } from './road-props.ts'
import { buildCaldera } from './caldera-visuals.ts'
import { buildTrialField, type TrialLooks } from './trial-visuals.ts'
import { buildSurfaces } from './surfaces.ts'

export interface Hazard {
  x: number
  z: number
  r: number
  kind: 'lava' | 'ice'
}

export interface CoreNodes {
  faction: ElementId
  root: THREE.Group
  crystal: THREE.Mesh
  beam: THREE.Mesh
  light: THREE.PointLight
  fill: THREE.Mesh
  rubble: THREE.Group
  label: THREE.Sprite
}

export interface World {
  colliders: { x: number; z: number; r: number }[]
  /** which part of the world added each run of colliders: [first index, part] (the hook `colliderAudit`) */
  colliderParts: [number, string][]
  hazards: Hazard[]
  cores: Record<ElementId, CoreNodes>
  /** Move each core (and its collider) to its city spot in LAYOUTS now, and show the ones `show` keeps (arena). */
  placeCores(show: (id: ElementId) => boolean): void
  banners: { pivot: THREE.Object3D; phase: number }[]
  /** cam = camera position (falling leaves drift around it). */
  update(time: number, cam: { x: number; y: number; z: number }): void
  /** Press the grass flat around a landing (strength 0..1). */
  pressGrass(x: number, z: number, strength: number): void
  /** Flatten the grass in a ring rolling out from (x, z) (an air slam or gust, MASTER_PLAN 6.4). */
  waveGrass(x: number, z: number, strength: number): void
  /** Look plan Step 77.1: a big blast at (x, z) (0..1) scatters the birds near it. */
  startle(x: number, z: number, strength: number): void
  /** The player standing in the grass: blades part around them (strength 0..1). */
  treadGrass(x: number, z: number, strength: number): void
  /** Something touched the lagoon at (x, z): a ripple ring if it is open water (MASTER_PLAN 3.6). */
  ripple(x: number, z: number, strength: number): void
  /** True when (x, z) is open lagoon water. */
  wetAt(x: number, z: number): boolean
  /** The lava pools, for the heat shimmer pass. */
  heat: { x: number; y: number; z: number; r: number }[]
  /** Plant and leaf counts for the quality tier (MASTER_PLAN 3.3). */
  setPlantDetail(tier: ConcreteTier): void
  /** Build the ground's fine levels around (x, z) now (a match start on a big map: no coarse ground underfoot). */
  primeGround(x: number, z: number): void
  /** The ground chunks: count per level, triangles, levels built, chunks waiting for theirs (10.15). */
  groundInfo(): ReturnType<GroundChunks['info']>
  /** The fortress's breakable looks on a fortress map (10.9: `setBreak(id, share)`), else null. */
  fortress: FortressLooks | null
  /** Trial's field (trial-visuals.ts) on the Drowned Field, else null. */
  trial: TrialLooks | null
  /** Take everything this world added out of the scene and free its GPU memory (a map switch, MASTER_PLAN 8.7). */
  dispose(): void
}

/** Free a removed object's geometries, materials and their textures (three.js uploads them again if reused). */
function freeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    mesh.geometry?.dispose()
    // its places and colours are buffers of its own: without this every map switch left all the plants' on the card
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose()
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
      m.dispose()
    }
  })
}

// Hazards and the lagoon now live in terrain.ts (the ground lies flat under them).
const HAZARDS: Hazard[] = TERRAIN_HAZARDS

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(ix: number, iy: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function noise(x: number, y: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = hash2(x0, y0)
  const b = hash2(x0 + 1, y0)
  const c = hash2(x0, y0 + 1)
  const d = hash2(x0 + 1, y0 + 1)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** Smoothstep. Works for reversed ranges (a > b) too. */
function smooth(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function rgbOf(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
}

// ---------------------------------------------------------------------------
// Ground painting. Everything below runs once at init, on the CPU, into the one
// 1024 canvas. The painters write into the scratch colour (pr, pg, pb) so the
// per-pixel loop allocates nothing.
// ---------------------------------------------------------------------------

let pr = 0
let pg = 0
let pb = 0
/** Per-pixel speckle hash, set once per pixel and read by the painters. */
let gFine = 0

function mixTo(r: number, g: number, b: number, k: number): void {
  pr += (r - pr) * k
  pg += (g - pg) * k
  pb += (b - pb) * k
}

let vF1 = 0
let vF2 = 0
let vId = 0

/** Jittered-cell Voronoi. Leaves nearest/second distance and the nearest cell's hash in vF1/vF2/vId. */
function voronoi(x: number, y: number): void {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  let d1 = 8
  let d2 = 8
  let id = 0
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const h = hash2(xi + i, yi + j)
      const dx = i + 0.12 + 0.76 * h - fx
      const dy = j + 0.12 + 0.76 * ((h * 131.7) % 1) - fy
      const d = dx * dx + dy * dy
      if (d < d1) {
        d2 = d1
        d1 = d
        id = h
      } else if (d < d2) {
        d2 = d
      }
    }
  }
  vF1 = Math.sqrt(d1)
  vF2 = Math.sqrt(d2)
  vId = id
}

let fS = 1
let fM = 0
let fId = 0

/** Staggered flagstone pattern. Leaves stone shade, mortar amount (0..1) and stone id. */
function flags(x: number, z: number, size: number, rot: number): void {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  const u = (x * c - z * s) / size
  const w = (x * s + z * c) / size
  const row = Math.floor(w)
  const uu = u + (row & 1) * 0.5
  const col = Math.floor(uu)
  const fu = uu - col
  const fw = w - row
  fId = hash2(col + 31, row - 17)
  fS = 0.86 + fId * 0.22
  const edge = Math.min(fu, 1 - fu, fw, 1 - fw)
  fM = 1 - smooth(0.025, 0.075, edge)
}

function paintEarth(x: number, z: number, nl: number, nm: number): void {
  const g = lookFor(currentMap().id).land.earth.ground
  const a = lookFor(currentMap().id).land.earth.groundAlt
  const body = nl * 0.4
  pr = g[0] + (a[0] - g[0]) * body
  pg = g[1] + (a[1] - g[1]) * body
  pb = g[2] + (a[2] - g[2]) * body
  // grass tufts
  const tuft = noise(x * 0.8 + 3.1, z * 0.8 - 1.7)
  const sh = 0.84 + tuft * 0.32
  pr *= sh
  pg *= sh
  pb *= sh
  if (gFine > 0.9) {
    pr += 14
    pg += 24
    pb += 2
  } else if (gFine < 0.07) {
    pr *= 0.8
    pg *= 0.82
    pb *= 0.85
  }
  // bare earth patches with pebbles
  const dirt = smooth(0.54, 0.6, nm)
  if (dirt > 0) {
    mixTo(120, 96, 66, dirt * 0.85)
    if (gFine > 0.86) mixTo(150, 142, 126, dirt * 0.8)
    else if (gFine < 0.12) mixTo(70, 56, 40, dirt * 0.7)
  }
  // stratified rock outcrops
  const rock = smooth(0.68, 0.73, nm)
  if (rock > 0) {
    const strata = 0.9 + 0.1 * Math.sin(z * 1.3 + x * 0.7 + tuft * 6)
    mixTo(116 * strata, 112 * strata, 100 * strata, rock * 0.9)
  }
}

function paintFire(x: number, z: number, nl: number, nm: number): void {
  const g = lookFor(currentMap().id).land.fire.ground
  const a = lookFor(currentMap().id).land.fire.groundAlt
  voronoi(x * 0.3 + 7.7, z * 0.3 - 3.3)
  const edge = vF2 - vF1
  const ox = clamp01(nl * 1.3 - 0.15)
  pr = a[0] + (g[0] - a[0]) * ox * 0.8
  pg = a[1] + (g[1] - a[1]) * ox * 0.8
  pb = a[2] + (g[2] - a[2]) * ox * 0.8
  // basalt plates: per-plate tone, darker bevel toward the seams
  const k = (0.78 + vId * 0.4) * (0.72 + 0.28 * smooth(0, 0.34, edge))
  pr *= k
  pg *= k
  pb *= k
  const ash = smooth(0.56, 0.7, nm)
  mixTo(112, 102, 98, ash * 0.4 * (0.6 + 0.4 * gFine))
  // seams: dark fissures everywhere, molten where the rock is bare
  const glow = smooth(0.48, 0.3, nm)
  const crack = 1 - smooth(0.02, 0.12, edge)
  if (crack > 0) {
    mixTo(16, 9, 9, crack * 0.85 * (1 - ash * 0.6))
    if (glow > 0) {
      const core = 1 - smooth(0, 0.06, edge)
      mixTo(255, 118, 30, crack * glow * 0.95)
      mixTo(255, 214, 120, core * glow * 0.7)
    }
  }
  const halo = (1 - smooth(0.04, 0.36, edge)) * glow * 0.3
  pr += 60 * halo
  pg += 22 * halo
  pb += 4 * halo
  if (gFine > 0.992) mixTo(255, 150, 50, 0.9)
}

function paintAir(x: number, z: number, nl: number, nm: number): void {
  const g = lookFor(currentMap().id).land.air.ground
  const a = lookFor(currentMap().id).land.air.groundAlt
  pr = g[0] + (a[0] - g[0]) * nl * 0.55
  pg = g[1] + (a[1] - g[1]) * nl * 0.55
  pb = g[2] + (a[2] - g[2]) * nl * 0.55
  // wind-combed streaks, long along the wind and narrow across it
  const s = x * 0.6 - z * 0.8
  const w = x * 0.8 + z * 0.6
  const st = noise(s * 0.85 + nm * 5, w * 0.05)
  mixTo(224, 231, 232, smooth(0.5, 0.78, st) * 0.65)
  mixTo(a[0] - 14, a[1] - 12, a[2] - 6, smooth(0.4, 0.18, st) * 0.5)
  const rip = 0.975 + 0.035 * Math.sin(s * 4.4 + nm * 11)
  pr *= rip
  pg *= rip
  pb *= rip
  // terrace contours: a dark ledge line with a lit lip under it
  const band = nl * 5.5
  const fr = band - Math.floor(band)
  const ledge = 1 - smooth(0, 0.07, fr)
  const lit = smooth(0.07, 0.11, fr) * (1 - smooth(0.11, 0.2, fr))
  const m = 1 - 0.13 * ledge + 0.05 * lit
  pr *= m
  pg *= m
  pb *= m
  mixTo(238, 244, 246, smooth(0.72, 0.8, nm) * 0.55)
  if (gFine > 0.95) {
    pr += 20
    pg += 20
    pb += 18
  } else if (gFine < 0.04) {
    pr *= 0.9
    pg *= 0.9
    pb *= 0.92
  }
}

function paintWater(x: number, z: number, nl: number, nm: number): void {
  const g = lookFor(currentMap().id).land.water.ground
  const a = lookFor(currentMap().id).land.water.groundAlt
  const R = LAGOON.r
  const dx = x - LAGOON.x
  const dz = z - LAGOON.z
  const de = Math.sqrt(dx * dx + dz * dz) + (nm - 0.5) * 3.4 + (nl - 0.5) * 1.5
  // the lagoon is a moat round the city (MASTER_PLAN 8.2): the city floor inside it stays dry
  const inner = de - LAGOON_DRY.r
  if (de < R && inner > 0) {
    // lagoon bed: shallow turquoise to deep blue, with sandbars and caustics
    const depth = clamp01(Math.min(R - de, inner) / 7)
    pr = 92 - 62 * depth
    pg = 172 - 86 * depth
    pb = 176 - 58 * depth
    mixTo(172, 170, 140, smooth(0.58, 0.7, nm) * (1 - smooth(0.25, 0.6, depth)) * 0.7)
    const c1 = 1 - Math.abs(noise(x * 0.45 + 2, z * 0.45 - 4) * 2 - 1)
    const c2 = 1 - Math.abs(noise(x * 0.7 - 8, z * 0.62 + 3) * 2 - 1)
    const caustic = Math.pow(c1, 5) * 0.6 + Math.pow(c2, 5) * 0.4
    pr += 34 * caustic
    pg += 62 * caustic
    pb += 58 * caustic
  } else {
    const land = nl * 0.6
    pr = g[0] + (a[0] - g[0]) * land
    pg = g[1] + (a[1] - g[1]) * land
    pb = g[2] + (a[2] - g[2]) * land
    if (gFine > 0.92) mixTo(150, 190, 200, 0.55)
    else if (gFine < 0.05) mixTo(14, 50, 76, 0.5)
    // frozen sheets: cracked plates with frosted seams
    const ice = smooth(0.54, 0.64, nm) * smooth(R + 2.5, R + 6, de)
    if (ice > 0) {
      voronoi(x * 0.23 + 1.3, z * 0.23 - 8.1)
      const edge = vF2 - vF1
      const tone = 0.92 + (0.5 - vF1) * 0.14
      mixTo((134 + vId * 44) * tone, (194 + vId * 28) * tone, (216 + vId * 18) * tone, ice * 0.92)
      mixTo(38, 82, 130, (1 - smooth(0.02, 0.07, edge)) * ice * 0.85)
      mixTo(236, 248, 252, smooth(0.07, 0.12, edge) * (1 - smooth(0.12, 0.26, edge)) * ice * 0.35)
    }
    // wet sand where the lagoon laps the shore
    const sand = 1 - smooth(1.2, 4.5, de - R)
    if (sand > 0) {
      const tone = 0.78 + 0.22 * smooth(0, 3, de - R)
      mixTo(168 * tone, 166 * tone, 138 * tone, sand * 0.9)
      if (gFine > 0.9) mixTo(110, 124, 128, sand * 0.7)
    }
  }
  // foam line on the waterline, lacy
  const foam = 1 - smooth(0, 0.8, Math.abs(de - (R - 0.6)))
  if (foam > 0) mixTo(236, 248, 250, foam * 0.9 * (0.55 + 0.45 * noise(x * 1.2, z * 1.2)))
  const swell = 1 - smooth(0, 0.45, Math.abs(de - (R - 3.6)))
  if (swell > 0) mixTo(214, 238, 244, swell * 0.3 * noise(x * 0.9 + 4, z * 0.9))
}

const BIOME_PAINTERS = [paintEarth, paintFire, paintAir, paintWater]

const ROAD_COLORS: [number, number, number][] = [
  [152, 128, 88],
  [112, 88, 74],
  [206, 208, 202],
  [150, 160, 150],
]
const STONE_COLORS: [number, number, number][] = [
  [118, 114, 96],
  [74, 62, 58],
  [200, 206, 208],
  [112, 140, 156],
]
const MORTAR_COLORS: [number, number, number][] = [
  [62, 80, 48],
  [84, 38, 24],
  [150, 160, 168],
  [60, 96, 124],
]
/** How far trodden earth lowers the painting's alpha (of 255): the ground shader reads it back (`SOIL_ALPHA`), and never blends by it. */
const PAINT_SOIL = 255 * SOIL_ALPHA
/**
 * The ground's painted texture (smoothness pass, Tim: "very slow and laggy to start"). Painting all
 * 1024 x 1024 pixels took ~3 s of a desktop's CPU in one go before the menu could show (far longer on a
 * phone), so a 128 x 128 version is painted at once and the full one in short slices between frames,
 * then swapped in. `cancel()` stops it (the world is being replaced).
 */
// Look plan Step 60: the painted ground's pixels, kept so effects can take the colour of the ground they come from
// (the biggest painting done so far; sRGB bytes, rows along z)
let groundPx: { data: Uint8ClampedArray; size: number; world: number } | null = null

/** The painted ground colour (0xRRGGBB, sRGB) at (x, z); a plain soil brown before the ground is painted. */
export function groundColorAt(x: number, z: number): number {
  const g = groundPx
  if (!g) return 0x8a7a5e
  const fx = Math.max(0, Math.min(g.size - 1, Math.round((x / g.world + 0.5) * (g.size - 1))))
  const fz = Math.max(0, Math.min(g.size - 1, Math.round((z / g.world + 0.5) * (g.size - 1))))
  const o = (fz * g.size + fx) * 4
  return (g.data[o] << 16) | (g.data[o + 1] << 8) | g.data[o + 2]
}

/** A 256 px (at most) copy of a painting's colours for `groundColorAt` (1 MB at most, not the whole picture). */
function keepColors(data: Uint8ClampedArray, size: number): { data: Uint8ClampedArray; size: number; world: number } {
  const n = Math.min(256, size)
  const step = size / n
  const out = new Uint8ClampedArray(n * n * 4)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = ((Math.floor(y * step) * size) + Math.floor(x * step)) * 4
      const d = (y * n + x) * 4
      out[d] = data[o]
      out[d + 1] = data[o + 1]
      out[d + 2] = data[o + 2]
    }
  }
  return { data: out, size: n, world: WORLD_HALF * 2 }
}

function paintGround(): { tex: THREE.CanvasTexture; full(onDone: (tex: THREE.CanvasTexture) => void): () => void } {
  // a big map (10.15, the Long Road's 1.6 km) keeps about the same metres a pixel on a computer: 2048 px;
  // a phone stays at 1024 (16 MB more texture memory is too much there)
  const big = usesLevels(WORLD_HALF)
  const fullSize = big && !matchMedia('(pointer: coarse)').matches ? 2048 : 1024
  const small = paintCanvas(big ? 256 : 128)
  for (const _ of small.rows) void _
  small.finish()
  return {
    tex: small.tex,
    full(onDone) {
      const big = paintCanvas(fullSize)
      let stop = false
      const slice = () => {
        if (stop) return
        const until = performance.now() + 10
        while (performance.now() < until) {
          if (big.rows.next().done) {
            big.finish()
            onDone(big.tex)
            return
          }
        }
        setTimeout(slice, 0)
      }
      setTimeout(slice, 0)
      return () => {
        stop = true
      }
    },
  }
}

/** One painted size: `rows` paints a row each step; `finish` puts the pixels in the texture. */
function paintCanvas(size: number): { rows: Generator<void>; finish(): void; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not paint the field')
  const img = ctx.createImageData(size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return {
    rows: paintRows(size, img.data),
    finish() {
      ctx.putImageData(img, 0, 0)
      tex.needsUpdate = true
      if (!groundPx || groundPx.size < Math.min(size, 256) || groundPx.world !== WORLD_HALF * 2) groundPx = keepColors(img.data, size)
    },
    tex,
  }
}

function* paintRows(size: number, data: Uint8ClampedArray): Generator<void> {
  const world = WORLD_HALF * 2
  const anchors = ORDER.map((id) => ({ x: LAYOUTS[id].x, z: LAYOUTS[id].z }))
  const accents = ORDER.map((id) => rgbOf(ELEMENTS[id].armor))

  // Smooth fields (biome weights, road distance, low-frequency noise, base distance)
  // are evaluated on a 257x257 grid and interpolated, instead of per pixel.
  const C = 256
  const CS = size / C
  const CN = C + 1
  // channel 8: distance to the nearest ruin's edge (MASTER_PLAN 8.8; far away on maps without ruins)
  // channel 9: how far the fortress shaped the ground (10.2): + dug (trenches, the moat), - raised (the rock, cliffs)
  const CH = 10
  const fortress = !!currentMap().fortress
  // the Trial's field is one meadow: every land is painted as grass and earth, and it has no flagstone plaza
  const trialMap = !!currentMap().trial
  const arenaMap = !!currentMap().arena
  const roadMap = !!currentMap().fortress?.road
  const noCities = fortress || !!currentMap().arena
  const field = new Float32Array(CN * CN * CH)
  for (let cy = 0; cy < CN; cy++) {
    for (let cx = 0; cx < CN; cx++) {
      const x = ((cx * CS) / (size - 1) - 0.5) * world
      const z = ((cy * CS) / (size - 1) - 0.5) * world
      const o = (cy * CN + cx) * CH
      let wsum = 0
      let baseD = 999
      for (let i = 0; i < 4; i++) {
        const dx = x - anchors[i].x
        const dz = z - anchors[i].z
        const d2 = dx * dx + dz * dz
        const w = 1 / (d2 * 0.0009 + 0.18)
        const w3 = w * w * w
        field[o + i] = w3
        wsum += w3
        baseD = Math.min(baseD, Math.sqrt(d2))
      }
      for (let i = 0; i < 4; i++) field[o + i] /= wsum
      let road = 12
      for (const seg of ROAD_LIST) {
        road = Math.min(road, distToSegment(x, z, seg.x1, seg.z1, seg.x2, seg.z2))
      }
      field[o + 4] = road
      field[o + 5] = noise(x * 0.045, z * 0.045) * 0.7 + noise(x * 0.11, z * 0.11) * 0.3
      field[o + 6] =
        noise(x * 0.07 + 13.7, z * 0.07 - 7.3) * 0.65 + noise(x * 0.17 - 3.1, z * 0.17 + 9.4) * 0.35
      field[o + 7] = baseD
      let ruin = 99
      for (const s of RUINS) ruin = Math.min(ruin, Math.hypot(x - s.x, z - s.z) - s.r)
      field[o + 8] = ruin
      field[o + 9] = fortress ? naturalHeight(x, z) - heightAt(x, z) : 0
    }
  }

  const S = new Float32Array(CH)
  for (let py = 0; py < size; py++) {
    const fy = py / CS
    const iy = Math.min(C - 1, fy | 0)
    const ty = fy - iy
    for (let px = 0; px < size; px++) {
      const fx = px / CS
      const ix = Math.min(C - 1, fx | 0)
      const tx = fx - ix
      const o00 = (iy * CN + ix) * CH
      const o10 = o00 + CH
      const o01 = o00 + CN * CH
      const o11 = o01 + CH
      const w00 = (1 - tx) * (1 - ty)
      const w10 = tx * (1 - ty)
      const w01 = (1 - tx) * ty
      const w11 = tx * ty
      for (let k = 0; k < CH; k++) {
        S[k] = field[o00 + k] * w00 + field[o10 + k] * w10 + field[o01 + k] * w01 + field[o11 + k] * w11
      }
      const x = (px / (size - 1) - 0.5) * world
      const z = (py / (size - 1) - 0.5) * world
      const nl = S[5]
      const nm = S[6]
      gFine = hash2(Math.floor(x * 3.3), Math.floor(z * 3.3))

      // biomes, cross-faded by weight
      let r = 0
      let g = 0
      let b = 0
      let wsum = 0
      let best = 0
      let bestW = -1
      for (let i = 0; i < 4; i++) {
        const w = S[i]
        if (w > bestW) {
          bestW = w
          best = i
        }
        if (w < 0.05) continue
        ;(trialMap ? paintEarth : BIOME_PAINTERS[i])(x, z, nl, nm)
        r += pr * w
        g += pg * w
        b += pb * w
        wsum += w
      }
      pr = r / wsum
      pg = g / wsum
      pb = b / wsum

      // roads, tinted by the land they cross, with ragged shoulders and ruts
      const rd = S[4]
      let soil = 0 // how much of the ground here is trodden earth, not grass (the ground shader's: nature.ts)
      if (rd < 7.2) {
        const rag = noise(x * 0.55 + 5, z * 0.55 + 2)
        const k = clamp01(1 - (rd + (rag - 0.5) * 1.6) / 6.3)
        if (k > 0) {
          let rr = 0
          let rg = 0
          let rb = 0
          for (let i = 0; i < 4; i++) {
            rr += ROAD_COLORS[i][0] * S[i]
            rg += ROAD_COLORS[i][1] * S[i]
            rb += ROAD_COLORS[i][2] * S[i]
          }
          // Step 70: two cart ruts worn into it (darker, a pale ridge between)
          const rut = 1 - smooth(0, 0.38, Math.abs(rd - 1.15))
          const crown = 1 - smooth(0, 0.5, rd)
          const tone = 0.94 + gFine * 0.12 - rut * 0.2 + crown * 0.05
          mixTo(rr * tone, rg * tone, rb * tone, 0.6 * smooth(0, 0.75, k))
          soil = smooth(0.1, 0.7, k) * (1 - S[2]) // (the wind city's roads are pale stone)
          // stepping stones out from each city's gate onto its road
          if (!noCities && S[7] < CITY.wallR + 18) {
            const step = (1 - smooth(CITY.wallR + 7, CITY.wallR + 18, S[7] + (rag - 0.5) * 3)) * (1 - smooth(1.7, 2.7, rd))
            if (step > 0) {
              flags(x, z, 1.15, 0.4)
              mixTo(150 * fS, 142 * fS, 128 * fS, step * 0.75 * (1 - fM))
              mixTo(70, 62, 52, step * 0.6 * fM)
              soil *= 1 - step * (1 - fM)
            }
          }
        }
        // worn, paler grass along the shoulders
        const edge = smooth(3.2, 4.6, rd) * (1 - smooth(5.2, 7.2, rd))
        if (edge > 0) {
          mixTo(pr * 1.1 + 8, pg * 1.05 + 5, pb * 0.9, edge * 0.32)
          soil = Math.max(soil, edge * 0.3 * (1 - S[2]))
        }
      }

      // central plaza: flagstones with an element-coloured inlay ring
      const cd = Math.sqrt(x * x + z * z)
      if (cd < 17 && !fortress && !trialMap && !(arenaMap && currentMap().court)) {
        const k = 1 - smooth(11.5, 16.5, cd + (noise(x * 0.4, z * 0.4) - 0.5) * 3)
        if (k > 0) {
          soil *= 1 - k
          flags(x, z, 1.5, 0.3)
          let r2 = (158 + (fId - 0.5) * 18) * fS
          let g2 = (140 + (fId - 0.5) * 16) * fS
          let b2 = (106 + (fId - 0.5) * 14) * fS
          const m = fM * 0.7
          r2 += (92 - r2) * m
          g2 += (80 - g2) * m
          b2 += (64 - b2) * m
          pr += (r2 - pr) * k
          pg += (g2 - pg) * k
          pb += (b2 - pb) * k
          const quad = landIndex(x, z)
          const ring = 1 - smooth(0.2, 0.6, Math.abs(cd - 8.8))
          if (ring > 0) mixTo(accents[quad][0], accents[quad][1], accents[quad][2], ring * 0.85)
          const thin = 1 - smooth(0.08, 0.22, Math.abs(cd - 6.2))
          if (thin > 0) mixTo(60, 50, 40, thin * 0.6)
          const hub = 1 - smooth(0.1, 0.3, Math.abs(cd - 2.4))
          if (hub > 0) mixTo(214, 174, 74, hub * 0.9)
        }
      }

      // ruins (MASTER_PLAN 8.8): an old paved floor, cracked and half buried, then trodden dust round it
      const ruinD = S[8]
      if (ruinD < 3.5) {
        const edge = ruinD + (noise(x * 0.35 - 4, z * 0.35 + 7) - 0.5) * 4
        const dust = 1 - smooth(-1, 3.5, edge)
        if (dust > 0) mixTo(128 + nl * 30, 112 + nl * 24, 88 + nl * 18, dust * 0.75)
        const floor = 1 - smooth(-4.5, -1.5, edge)
        if (floor > 0) {
          flags(x, z, 1.25, 0.4)
          // worn grey-tan slabs, dark cracks between, and earth filling where slabs are gone
          const gone = smooth(0.62, 0.72, fId * 0.6 + nm * 0.6)
          let r2 = (150 + (fId - 0.5) * 26) * fS
          let g2 = (138 + (fId - 0.5) * 22) * fS
          let b2 = (116 + (fId - 0.5) * 18) * fS
          r2 += (70 - r2) * fM * 0.9
          g2 += (60 - g2) * fM * 0.9
          b2 += (48 - b2) * fM * 0.9
          r2 += (112 - r2) * gone
          g2 += (96 - g2) * gone
          b2 += (72 - b2) * gone
          mixTo(r2, g2, b2, floor * 0.85)
        }
      }

      // bastion courtyards: element-tinted paving that frays into the land
      const bd = S[7]
      // the paving fills the whole walled city (MASTER_PLAN 8.2) and frays out past the wall
      if (!noCities && bd < CITY.wallR + 6.5) {
        const k = 1 - smooth(CITY.wallR + 0.5, CITY.wallR + 4.9, bd + (noise(x * 0.5 + 9, z * 0.5 - 5) - 0.5) * 3.2)
        if (k > 0) {
          flags(x, z, 1.7, 0)
          const st = STONE_COLORS[best]
          const mo = MORTAR_COLORS[best]
          let r2 = st[0] * fS
          let g2 = st[1] * fS
          let b2 = st[2] * fS
          const m = fM * 0.8
          r2 += (mo[0] - r2) * m
          g2 += (mo[1] - g2) * m
          b2 += (mo[2] - b2) * m
          if (best === 0 && nm > 0.55) {
            const moss = smooth(0.55, 0.65, nm) * (0.4 + 0.6 * fId)
            r2 += (70 - r2) * moss * 0.6
            g2 += (104 - g2) * moss * 0.6
            b2 += (56 - b2) * moss * 0.6
          } else if (best === 1 && gFine > 0.985) {
            r2 = 255
            g2 = 140
            b2 = 40
          } else if (best === 3) {
            const frost = fM * smooth(0.4, 0.7, nm)
            r2 += (230 - r2) * frost * 0.5
            g2 += (244 - g2) * frost * 0.5
            b2 += (250 - b2) * frost * 0.5
          }
          pr += (r2 - pr) * k * 0.92
          pg += (g2 - pg) * k * 0.92
          pb += (b2 - pb) * k * 0.92
        }
      }

      // hazards: lava gets a crust and glow around its pool, ice is a crisp glassy disc
      for (const h of HAZARDS) {
        const dx = x - h.x
        const dz = z - h.z
        const lim = h.r * 2.1
        const d2 = dx * dx + dz * dz
        if (d2 > lim * lim) continue
        const d = Math.sqrt(d2)
        const e = d - h.r + (noise(x * 0.9 + h.x, z * 0.9 + h.z) - 0.5) * 0.9
        if (h.kind === 'lava') {
          if (e < 0) {
            mixTo(255, 100, 22, 1)
          } else {
            mixTo(26, 14, 12, (1 - smooth(0, h.r * 0.7, e)) * 0.8)
            mixTo(255, 96, 24, (1 - smooth(0, 0.7, e)) * 0.55)
            const heat = (1 - smooth(0, h.r * 1.1, e)) * 0.2
            pr += 50 * heat
            pg += 14 * heat
          }
        } else if (e < 0) {
          const centre = 1 - d / h.r
          mixTo(206 + centre * 24, 236 + centre * 12, 244 + centre * 8, 1)
          voronoi(x * 1.1 + h.x, z * 1.1 + h.z)
          mixTo(108, 168, 200, (1 - smooth(0.03, 0.09, vF2 - vF1)) * 0.8)
          mixTo(86, 148, 192, smooth(-0.5, 0, e) * 0.85)
        } else {
          mixTo(226, 242, 248, (1 - smooth(0, h.r * 0.5, e)) * 0.5)
          if (gFine > 0.9) mixTo(250, 253, 255, (1 - smooth(0, h.r * 0.5, e)) * 0.8)
          // Step 76.2: frost creeps out onto the grass in fingers
          mixTo(214, 232, 240, (1 - smooth(0, h.r * 0.95, e)) * smooth(0.42, 0.68, noise(x * 0.55 + h.z, z * 0.55 - h.x)) * 0.45)
        }
      }

      // the fortress's ground (10.2): churned earth down trench and moat sides, wet mud on their floors, bare stone on
      // the inner ward's rock, darker rock up the valley's cliffs
      if (fortress) {
        const dig = S[9]
        if (dig > 0.12) {
          mixTo(104 + nl * 20, 84 + nl * 16, 62 + nl * 12, smooth(0.12, 0.8, dig) * 0.85)
          const mud = smooth(1.1, 1.7, dig)
          if (mud > 0) mixTo(64 + gFine * 10, 54 + gFine * 8, 42 + gFine * 6, mud * 0.75)
        } else if (dig < -0.4) {
          const up = -dig
          mixTo(128 + nl * 26, 121 + nl * 22, 110 + nl * 18, smooth(0.4, 2.5, up) * 0.8)
          if (up > 8) mixTo(86 + nm * 20, 80 + nm * 18, 74 + nm * 16, smooth(8, 18, up) * 0.65)
        }
        // the Long Road (10.16): a packed earth road up the valley, two cart ruts, worn grass at its edges
        if (roadMap && z < ROAD.road.end + 12) {
          const rd = Math.abs(x - roadX(z)) + (nm - 0.5) * 1.6
          const half = ROAD.road.w / 2
          const fade = 1 - smooth(ROAD.road.end - 4, ROAD.road.end + 12, z)
          const k = (1 - smooth(half - 0.8, half + 1.4, rd)) * fade
          if (k > 0) {
            const rut = 1 - smooth(0, 0.45, Math.abs(rd - half * 0.42))
            mixTo(150 + nl * 18 - rut * 26, 126 + nl * 14 - rut * 22, 92 + nl * 10 - rut * 16, k * 0.82)
            soil = Math.max(soil, k)
          }
          const worn = (1 - smooth(half + 0.6, half + 4, rd)) * (1 - k) * fade
          if (worn > 0) {
            mixTo(132 + nl * 16, 118 + nl * 12, 78 + nl * 8, worn * 0.4)
            soil = Math.max(soil, worn * 0.4)
          }
        }
      }

      const edge = Math.max(Math.abs(x), Math.abs(z)) / WORLD_HALF
      const shade = 1 - Math.max(0, edge - 0.72) * 0.8
      const grain = (0.94 + nl * 0.12) * shade
      const i = (py * size + px) * 4
      data[i] = pr * grain
      data[i + 1] = pg * grain
      data[i + 2] = pb * grain
      data[i + 3] = 255 - Math.round(soil * PAINT_SOIL)
    }
    yield
  }
}

/** The stone of the platforms the cores stand on: scanned flagstones, tinted per land (`PAD_TINT`). */
function padTileTexture(): THREE.Texture {
  const tex = new THREE.TextureLoader().load('./textures/monastery_stone_floor_col.jpg')
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6.5, 6.5)
  tex.anisotropy = 4
  return tex
}

// ---------------------------------------------------------------------------
// Terrain props: vertex-coloured, slightly irregular geometry, drawn as one
// InstancedMesh per kind.
// ---------------------------------------------------------------------------

/** Nudge vertices by a hash of their position, so shared and seam vertices move together. */
function roughen(geo: THREE.BufferGeometry, xz: number, y: number, salt: number): void {
  const pos = geo.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const yy = pos.getY(i)
    const z = pos.getZ(i)
    const kx = Math.round(x * 64)
    const ky = Math.round(yy * 64)
    const kz = Math.round(z * 64)
    const h1 = hash2(kx * 7 + salt, ky * 13 + kz)
    const h2 = hash2(ky * 5 + salt, kz * 11 + kx)
    const h3 = hash2(kz * 3 + salt, kx * 17 + ky)
    pos.setXYZ(i, x + (h1 - 0.5) * xz, yy + (h2 - 0.5) * y, z + (h3 - 0.5) * xz)
  }
  pos.needsUpdate = true
}

/** Height gradient through the given colour stops, with per-vertex jitter and optional ring banding. */
function paintVertices(
  geo: THREE.BufferGeometry,
  stops: number[],
  jitter: number,
  salt: number,
  bands = 0,
  bandAmt = 0,
): void {
  geo.computeBoundingBox()
  const bb = geo.boundingBox
  if (!bb) return
  const pos = geo.getAttribute('position')
  const cols = stops.map((h) => new THREE.Color(h))
  const out = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  const span = Math.max(1e-6, bb.max.y - bb.min.y)
  for (let i = 0; i < pos.count; i++) {
    const t = clamp01((pos.getY(i) - bb.min.y) / span)
    const seg = Math.min(cols.length - 1.001, t * (cols.length - 1))
    const s0 = Math.floor(seg)
    c.copy(cols[s0]).lerp(cols[s0 + 1], seg - s0)
    const jit = (hash2(i * 7 + salt, i * 13) - 0.5) * jitter
    const band = bands > 0 ? (Math.round(t * bands) % 2 === 0 ? 1 : -1) * bandAmt : 0
    c.multiplyScalar(1 + jit + band)
    out[i * 3] = c.r
    out[i * 3 + 1] = c.g
    out[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3))
}

interface Prop {
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
  rx: number
  ry: number
  rz: number
  tone: number
}

function prop(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  tone: number,
  rx = 0,
  ry = 0,
  rz = 0,
): Prop {
  return { x, y, z, sx, sy, sz, rx, ry, rz, tone }
}

function addInstanced(
  scene: THREE.Scene,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  props: Prop[],
): void {
  if (props.length === 0) return
  const mesh = new THREE.InstancedMesh(geo, mat, props.length)
  const o = new THREE.Object3D()
  const c = new THREE.Color()
  for (let i = 0; i < props.length; i++) {
    const p = props[i]
    o.position.set(p.x, p.y, p.z)
    o.rotation.set(p.rx, p.ry, p.rz)
    o.scale.set(p.sx, p.sy, p.sz)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
    c.setScalar(p.tone)
    mesh.setColorAt(i, c)
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = true
  mesh.frustumCulled = false
  scene.add(mesh)
}

function makeLabel(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const g = canvas.getContext('2d')
  if (!g) throw new Error('label')
  g.clearRect(0, 0, 512, 128)
  g.font = '600 72px Palatino, Georgia, serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = color
  g.fillText(text, 256, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(7.2, 1.8, 1)
  return sprite
}

function bannerTexture(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 128
  const g = canvas.getContext('2d')
  if (!g) throw new Error('banner')
  g.fillStyle = color
  g.fillRect(0, 0, 64, 128)
  g.strokeStyle = '#e2b84a'
  g.lineWidth = 4
  g.strokeRect(6, 6, 52, 116)
  g.beginPath()
  g.arc(32, 48, 12, 0, Math.PI * 2)
  g.stroke()
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Japanese dry-stone masonry (Poly Haven, CC0) for walls and tower bases, in the element's stone (base-plan.ts).
let stoneTex: { map: THREE.Texture; normal: THREE.Texture } | null = null
function stoneMaterial(faction: ElementId, repeatX: number, repeatY: number): THREE.MeshStandardMaterial {
  if (!stoneTex) {
    const loader = new THREE.TextureLoader()
    const map = loader.load('./textures/japanese_stone_wall_col.jpg')
    map.colorSpace = THREE.SRGBColorSpace
    const normal = loader.load('./textures/japanese_stone_wall_nor.jpg')
    for (const t of [map, normal]) t.wrapS = t.wrapT = THREE.RepeatWrapping
    stoneTex = { map, normal }
  }
  const map = stoneTex.map.clone()
  const normal = stoneTex.normal.clone()
  for (const t of [map, normal]) t.repeat.set(repeatX, repeatY)
  return new THREE.MeshStandardMaterial({
    color: STONE_LOOK[faction].color,
    map,
    normalMap: normal,
    roughness: STONE_LOOK[faction].rough,
    metalness: 0,
  })
}

export function createWall(faction: ElementId): THREE.Group {
  const group = new THREE.Group()
  const mat = stoneMaterial(faction, 2.2, 0.85)
  const plank = new THREE.Mesh(new THREE.BoxGeometry(3.15, 1.18, 0.46), mat)
  plank.position.y = 0.6
  plank.castShadow = true
  plank.receiveShadow = true
  const postGeo = new THREE.BoxGeometry(0.34, 1.55, 0.52)
  const left = new THREE.Mesh(postGeo, mat)
  left.position.set(-1.45, 0.78, 0)
  left.castShadow = true
  const right = new THREE.Mesh(postGeo, mat)
  right.position.set(1.45, 0.78, 0)
  right.castShadow = true
  group.add(plank, left, right)
  return group
}

export function createTower(faction: ElementId): THREE.Group {
  const el = ELEMENTS[faction]
  const group = new THREE.Group()
  const stone = stoneMaterial(faction, 2.5, 0.75)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.95, 1.25, 7), stone)
  base.position.y = 0.62
  base.castShadow = true
  base.receiveShadow = true
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.52, 1.7, 6), stone)
  shaft.position.y = 1.95
  shaft.castShadow = true
  const crystalMat = new THREE.MeshStandardMaterial({
    color: el.accent,
    emissive: el.accent,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.1,
    flatShading: true,
  })
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), crystalMat)
  crystal.position.y = 3.05
  crystal.name = 'crystal'
  crystal.castShadow = true
  group.add(base, shaft, crystal)
  addTowerTop(group, faction, crystal)
  return group
}

// Each element's tower type (MASTER_PLAN 5.3, towers.ts): a brazier bowl (Fire), a catapult cradle with its
// boulder (Earth), an ice ring (Water), wind vanes (Air). The crystal glows as the tower winds up a shot.
const TOWER_WOOD = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.85 })
const TOWER_BRONZE = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.45, metalness: 0.75 })
const TOWER_ICE = new THREE.MeshStandardMaterial({ color: 0xcfefff, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.85 })
const TOWER_CLOTH = new THREE.MeshStandardMaterial({ color: 0xece4d2, roughness: 0.9, side: THREE.DoubleSide })

function addTowerTop(group: THREE.Group, faction: ElementId, crystal: THREE.Mesh): void {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(0, ry, rz)
    m.castShadow = true
    group.add(m)
    return m
  }
  if (faction === 'fire') {
    add(new THREE.CylinderGeometry(0.62, 0.34, 0.42, 9, 1, true), TOWER_BRONZE, 0, 2.95, 0)
    add(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 9), TOWER_BRONZE, 0, 2.76, 0)
    crystal.position.y = 3.25
  } else if (faction === 'earth') {
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.14, 1.1, 0.14), TOWER_WOOD, side * 0.5, 3.2, 0)
    add(new THREE.BoxGeometry(1.2, 0.14, 0.16), TOWER_WOOD, 0, 3.72, 0)
    add(new THREE.BoxGeometry(0.12, 0.12, 1.3), TOWER_WOOD, 0, 3.0, -0.25, 0, 0).rotation.x = -0.5
    const rock = add(new THREE.DodecahedronGeometry(0.3, 0), stoneMaterial(faction, 1, 0.5), 0, 3.25, -0.75)
    rock.rotation.set(0.4, 0.7, 0.2)
    crystal.position.y = 3.15
    crystal.scale.setScalar(0.8)
  } else if (faction === 'water') {
    const ring = add(new THREE.TorusGeometry(0.58, 0.07, 6, 18), TOWER_ICE, 0, 3.05, 0)
    ring.rotation.x = Math.PI / 2
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      add(new THREE.ConeGeometry(0.09, 0.55, 5), TOWER_ICE, Math.sin(a) * 0.58, 3.3, Math.cos(a) * 0.58, a, 0)
    }
  } else {
    add(new THREE.CylinderGeometry(0.03, 0.05, 1.5, 5), TOWER_WOOD, 0, 3.6, 0)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      const vane = add(new THREE.PlaneGeometry(0.75, 0.3), TOWER_CLOTH, Math.sin(a) * 0.4, 3.75, Math.cos(a) * 0.4, a + Math.PI / 2)
      vane.castShadow = false
    }
  }
}

export function ghostify(group: THREE.Group): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const src = mesh.material as THREE.MeshStandardMaterial
    const mat = src.clone()
    mat.transparent = true
    mat.opacity = 0.42
    mat.depthWrite = false
    mesh.material = mat
    mesh.castShadow = false
    mesh.receiveShadow = false
  })
}

function clearOfRoads(x: number, z: number, pad: number): boolean {
  if (Math.hypot(x, z) < 14) return false
  for (const id of ORDER) {
    if (Math.hypot(x - LAYOUTS[id].x, z - LAYOUTS[id].z) < CITY.wallR + 8) return false
  }
  for (const seg of ROAD_LIST) {
    if (distToSegment(x, z, seg.x1, seg.z1, seg.x2, seg.z2) < pad) return false
  }
  if (Math.abs(x) > FIELD_LIMIT - 2 || Math.abs(z) > FIELD_LIMIT - 2) return false
  return true
}

const PAD_TINT: Record<ElementId, number> = {
  earth: 0x8a8c74,
  fire: 0x5c4a46,
  air: 0xd2d8da,
  water: 0x7c9db0,
}
const PAD_ROUGH: Record<ElementId, number> = { earth: 0.95, fire: 0.85, air: 0.6, water: 0.72 }

// Grey-brown boulders heaped along each ridge crest (already at terrain height).
function addRidgeRocks(scene: THREE.Scene): void {
  const geo = new THREE.DodecahedronGeometry(1, 0)
  const mat = new THREE.MeshStandardMaterial({ color: 0x6f675c, roughness: 0.95, flatShading: true })
  const spots: THREE.Matrix4[] = []
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  // ridge-rocks.ts: the same rocks the colliders are made from
  for (const k of ridgeRocks()) {
    e.set(k.rx, k.ry, k.rz)
    q.setFromEuler(e)
    spots.push(new THREE.Matrix4().compose(new THREE.Vector3(k.x, k.y, k.z), q, new THREE.Vector3(k.size * k.sx, k.size * k.sy, k.size * k.sz)))
  }
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length)
  spots.forEach((m, i) => mesh.setMatrixAt(i, m))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData.onTerrain = true
  // Mark so the lift pass skips it (instances are already at terrain height).
  mesh.name = 'ridge-rocks'
  const cells = splitInstances(mesh)
  useScannedRock(cells, 'rock_07', 1, 0xffffff)
  scene.add(...cells)
}

export function buildWorld(scene: THREE.Scene): World {
  const colliders: { x: number; z: number; r: number }[] = []
  const colliderParts: [number, string][] = []
  const part = (name: string): void => {
    colliderParts.push([colliders.length, name])
  }
  part('cores')
  const banners: { pivot: THREE.Object3D; phase: number }[] = []

  const before = new Set(scene.children)
  // The ground follows terrain.ts: 2 m between vertices near you, in chunks with coarser levels far off on
  // a big map (10.15, ground-chunks.ts), shaped by heightAt.
  const paint = paintGround()
  const groundMat = new THREE.MeshStandardMaterial({ map: paint.tex, roughness: 0.94, metalness: 0.02 })
  const stopPaint = paint.full((tex) => {
    const was = groundMat.map
    groundMat.map = tex
    was?.dispose()
  })
  const detail = detailGround(groundMat)
  groundMat.userData.solid = true // never see-through (Step 51)
  const ground = buildGroundChunks(WORLD_HALF, groundMat, heightAt)
  scene.add(ground.group)
  const groundBudget = matchMedia('(pointer: coarse)').matches ? GROUND_LOD.builds.touch : GROUND_LOD.builds.desktop
  // (The old flat boundary ring is gone: the ground now climbs into a rim past the field edge.)

  const cores = {} as Record<ElementId, CoreNodes>
  const coreCircles = {} as Record<ElementId, { x: number; z: number; r: number }>
  // an arena (Last Stand on the Ruined Plain) has no cities, roads, city banners or city-land props
  const arena = !!currentMap().arena
  // a fortress map (10.1) has no cities either
  const cityless = arena || !!currentMap().fortress
  const padTile = padTileTexture()

  for (const id of ORDER) {
    const el = ELEMENTS[id]
    const lay = LAYOUTS[id]
    const root = new THREE.Group()
    root.position.set(lay.x, 0, lay.z)
    scene.add(root)

    const padMat = new THREE.MeshStandardMaterial({
      // the scan is darker than plain stone: lift the tint to match
      color: new THREE.Color(PAD_TINT[id]).multiplyScalar(3.2),
      map: padTile,
      roughness: PAD_ROUGH[id],
    })
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(12.4, 13, 0.28, 24), padMat)
    pad.position.y = -0.08
    pad.receiveShadow = true
    // in an arena the core is the Heartstone, set into the court's own paving
    pad.visible = !(arena && currentMap().court)
    root.add(pad)

    // The city walls, towers, houses and their colliders come from bases.ts (MASTER_PLAN 8.2).

    const cc = { x: lay.x, z: lay.z, r: 1.55 }
    colliders.push(cc)
    coreCircles[id] = cc
    root.name = CORE_BODY
    root.userData.solid = cc
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.55, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: 0x4e4942, roughness: 0.7 }),
    )
    pedestal.position.y = 0.35
    pedestal.castShadow = true
    root.add(pedestal)
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 1.05, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: 0x6a645c, roughness: 0.55 }),
    )
    cap.position.y = 0.78
    root.add(cap)

    const crystalMat = new THREE.MeshStandardMaterial({
      color: el.accent,
      emissive: el.accent,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.12,
      flatShading: true,
    })
    const crystalGeo = new THREE.OctahedronGeometry(0.72, 0)
    crystalGeo.scale(0.85, 1.85, 0.85)
    const crystal = new THREE.Mesh(crystalGeo, crystalMat)
    crystal.position.y = 2.15
    crystal.castShadow = true
    root.add(crystal)

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.85, 18, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: el.accent,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    beam.position.y = 11
    beam.name = CORE_SIGN
    root.add(beam)

    // the light stands in the scene, not in the core: a hidden core (the arena) must not change how many lights
    // there are, or every lit material is rebuilt (a freeze of seconds on a phone) (speed pass)
    const light = new THREE.PointLight(el.accent, 16, 22, 2)
    light.position.set(lay.x, 2.4, lay.z)
    scene.add(light)

    const bar = new THREE.Group()
    bar.position.y = 4.15
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x1a120e }),
    )
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.1),
      new THREE.MeshBasicMaterial({ color: el.accent }),
    )
    fill.position.z = 0.02
    bar.add(bg, fill)
    root.add(bar)

    const label = makeLabel(arena ? 'Heartstone' : el.bastion, '#f3e6c8')
    label.position.y = 4.7
    label.name = CORE_SIGN
    root.add(label)

    const rubble = new THREE.Group()
    rubble.visible = false
    for (let i = 0; i < 5; i++) {
      const rock = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.28 + (i % 3) * 0.08, 0),
        new THREE.MeshStandardMaterial({ color: el.armorDark, flatShading: true, roughness: 0.8 }),
      )
      rock.position.set(Math.cos(i) * 0.7, 0.2, Math.sin(i * 1.7) * 0.7)
      rubble.add(rock)
    }
    root.add(rubble)

    const fx = Math.sin(lay.yaw)
    const fz = Math.cos(lay.yaw)
    const rx = Math.cos(lay.yaw)
    const rz = -Math.sin(lay.yaw)
    for (const side of cityless ? [] : [-1, 1]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 3.2, 5),
        new THREE.MeshStandardMaterial({ color: 0x3a332c, roughness: 0.8 }),
      )
      const px = lay.x + fx * 12.5 + rx * side * 3.2
      const pz = lay.z + fz * 12.5 + rz * side * 3.2
      pole.position.set(px, 1.6, pz)
      pole.castShadow = true
      scene.add(pole)
      const cloth = new THREE.Mesh(
        new THREE.PlaneGeometry(0.7, 1.15),
        new THREE.MeshStandardMaterial({
          map: bannerTexture(ELEMENTS[id] ? `#${el.armor.toString(16).padStart(6, '0')}` : '#fff'),
          roughness: 0.7,
          side: THREE.DoubleSide,
        }),
      )
      const pivot = new THREE.Group()
      pivot.position.set(px, 2.7, pz)
      pivot.rotation.y = lay.yaw
      cloth.position.set(side * 0.35, -0.4, 0)
      pivot.add(cloth)
      scene.add(pivot)
      banners.push({ pivot, phase: side })
    }

    cores[id] = { faction: id, root, crystal, beam, light, fill, rubble, label }
  }

  // The lagoon, lava pools and ice pools (surfaces.ts).
  const surfaces = buildSurfaces(scene, LAGOON, LAGOON_DRY, HAZARDS, BOWL.lake ?? null)

  const rand = mulberry32(11)
  const scatter = (
    pred: (x: number, z: number) => boolean,
    count: number,
    build: (x: number, z: number, n: number) => void,
  ) => {
    let placed = 0
    let guard = 0
    // the city-land props (volcanic rock, ice spikes, ...) belong to the cities; an arena has none
    if (cityless) return
    while (placed < count && guard < count * 30) {
      guard++
      const x = (rand() * 2 - 1) * (FIELD_LIMIT - 4)
      const z = (rand() * 2 - 1) * (FIELD_LIMIT - 4)
      if (!pred(x, z) || !clearOfRoads(x, z, 7) || ruinAt(x, z, 2)) continue
      build(x, z, rand())
      placed++
    }
  }
  // Visual variation uses its own hash, so the seeded stream above (and with it every
  // prop position and collider) is exactly what it was before.
  const tone = (x: number, z: number): number => 0.86 + hash2(Math.floor(x * 10), Math.floor(z * 10)) * 0.28

  const rockGeo = new THREE.DodecahedronGeometry(1, 0)
  roughen(rockGeo, 0.22, 0.16, 5)
  paintVertices(rockGeo, [0x4a4034, 0x6d634f, 0x7f8a5e], 0.18, 1)
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.8, 5)
  paintVertices(trunkGeo, [0x2b2018, 0x4a3a2a], 0.12, 2)
  const crownGeo = new THREE.ConeGeometry(0.7, 1.5, 6, 2)
  roughen(crownGeo, 0.12, 0.05, 6)
  paintVertices(crownGeo, [0x1f4e27, 0x2f6a32, 0x5a9a44], 0.2, 3)
  const shardGeo = new THREE.ConeGeometry(1, 1, 5, 3)
  roughen(shardGeo, 0.16, 0.08, 7)
  paintVertices(shardGeo, [0x8a3414, 0x2a1d1c, 0x15100f], 0.22, 4)
  const spireGeo = new THREE.ConeGeometry(1, 1, 6, 5)
  roughen(spireGeo, 0.1, 0, 8)
  paintVertices(spireGeo, [0x8c98a3, 0xc9d3d6, 0xf4f8f8], 0.1, 5, 5, 0.06)
  const iceGeo = new THREE.ConeGeometry(1, 1, 5, 3)
  roughen(iceGeo, 0.1, 0.05, 9)
  paintVertices(iceGeo, [0x4a9cc2, 0xaee6f2, 0xf2ffff], 0.1, 6)

  const white = (m: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, ...m })
  const rockMat = white({ roughness: 0.9 })
  const barkMat = white({ roughness: 0.9 })
  const leafMat = white({ roughness: 0.85 })
  const shardMat = white({ roughness: 0.45, metalness: 0.12 })
  const paleMat = white({ roughness: 0.62 })
  const iceMat = white({
    emissive: 0x8fd0dd,
    emissiveIntensity: 0.15,
    roughness: 0.2,
    transparent: true,
    opacity: 0.88,
  })

  part('land-props')
  const rocks: Prop[] = []
  const trunks: Prop[] = []
  const crowns: Prop[] = []
  scatter(
    (x, z) => inLand('earth', x, z, 8),
    16,
    (x, z, n) => {
      const s = 0.7 + n * 1.1
      rocks.push(prop(x, 0.4 + n * 0.3, z, s, s * 0.85, s, tone(x, z), n * 3, n * 2, n))
      if (n > 0.4) colliders.push({ x, z, r: 0.7 + n })
      if (n > 0.55) {
        const k = 0.85 + n * 0.4
        trunks.push(prop(x + 1.4, 0.4, z + 0.4, 1, 1, 1, tone(z, x)))
        crowns.push(prop(x + 1.4, 0.65 + 0.75 * k, z + 0.4, k, k, k, tone(x + 3, z)))
      }
    },
  )
  addInstanced(scene, rockGeo, rockMat, rocks)
  addInstanced(scene, trunkGeo, barkMat, trunks)
  addInstanced(scene, crownGeo, leafMat, crowns)

  const shards: Prop[] = []
  scatter(
    (x, z) => inLand('fire', x, z, 8),
    12,
    (x, z, n) => {
      const r = 0.45 + n * 0.5
      shards.push(prop(x, 0.7 + n, z, r, 1.4 + n * 2.4, r, tone(x, z), 0, n * 6))
      if (n > 0.45) colliders.push({ x, z, r: 0.6 + n * 0.4 })
    },
  )
  addInstanced(scene, shardGeo, shardMat, shards)

  const spires: [number, number, number, number][] = [
    // outside Galehorn's walls, either side of the city (MASTER_PLAN 8.2)
    [-122, 38, 13, 2.1],
    [-134, 36, 10, 1.5],
    [-36, 122, 8, 1.3],
    [-45, 134, 7.5, 1.6],
  ]
  const spireProps: Prop[] = []
  for (const [x, z, h, r] of spires) {
    spireProps.push(prop(x, h / 2, z, r, h, r, tone(x, z), 0, x))
    colliders.push({ x, z, r: r * 0.85 })
  }

  scatter(
    (x, z) => inLand('air', x, z, 8),
    8,
    (x, z, n) => {
      const r = 0.35 + n * 0.4
      spireProps.push(prop(x, 1 + n, z, r, 2 + n * 3, r, tone(x, z), 0, n * 6))
    },
  )
  addInstanced(scene, spireGeo, paleMat, spireProps)

  const iceProps: Prop[] = []
  scatter(
    (x, z) => inLand('water', x, z, 8),
    12,
    (x, z, n) => {
      const r = 0.28 + n * 0.35
      iceProps.push(prop(x, 0.6 + n * 0.5, z, r, 1.2 + n * 1.8, r, tone(x, z), 0, n * 6, (n - 0.5) * 0.4))
    },
  )
  addInstanced(scene, iceGeo, iceMat, iceProps)

  const crystals: THREE.Mesh[] = ORDER.map((id) => cores[id].crystal)

  // Ridges: rocky outcrops along each crest, and colliders so fighters go around them.
  addRidgeRocks(scene)
  // Tim 16 Dec: the ridge's tall rocks block, one each; the gaps between them are open (ridge-rocks.ts)
  part('ridges')
  for (const c of ridgeRockColliders()) colliders.push(c)
  part('edge')
  // look plan Step 86: a bowl map's round field edge
  for (const c of edgeCircles()) colliders.push(c)
  // look plan Step 88: the Mirror Shrine's island and the causeways on a lake map
  const caldera = BOWL.lake ? buildCaldera(scene, BOWL.lake, BOWL.steps) : null
  part('caldera')
  if (caldera) for (const c of caldera.colliders) colliders.push(c)
  // Trial's Drowned Field (Tim 16 Dec): craters' water, mud, the rope ring, torii, banners and Fogline's kit
  const trialLooks = currentMap().trial ? buildTrialField(scene, currentMap().meadow === true) : null
  part('arena-set')
  if (trialLooks) for (const c of trialLooks.solids) colliders.push(c)
  // the columns, temple walls or sandstone stacks that make an arena its own (arena-set.ts)
  for (const c of buildArenaSet(scene, currentMap())) colliders.push(c)
  // Trees, grass, bushes and rocks (already at terrain height); tree trunks block movement.
  const nature = buildNature(scene)
  part('nature')
  for (const c of nature.colliders) colliders.push(c)
  part('cities')
  // The bastions' walls, landmarks and props (bases.ts).
  const bases = cityless ? null : buildBases(scene)
  if (bases) for (const c of bases.colliders) colliders.push(c)
  // Stone lanterns along the roads (look plan Step 70; no colliders, placed at world height).
  if (!cityless) buildRoadLanterns(scene)
  // The Ruined Plain's fallen buildings (MASTER_PLAN 8.8; none on maps without ruins).
  buildRuins(scene)
  part('ruins')
  for (const site of RUINS) for (const c of site.colliders) colliders.push(c)
  // The Hollow Citadel's castle (Fortress Siege 10.4; placed at world height itself).
  const fortDef = currentMap().fortress
  const fortFeats = fortDef ? fortressFeatures(fortDef) : null
  const fortLooks = fortFeats ? buildFortress(scene, fortFeats) : null
  // the props its art drew solid (yard stores, farmhouses, carts, fences, the hills' stakes)
  part('fortress-props')
  if (fortLooks) for (const c of fortLooks.solids) colliders.push(c)
  part('end')
  // Tim 13 Dec: soft contact shading on the ground at the foot of everything solid (contact-ao.ts); a fortress's
  // walls and gates are the game's colliders, not the world's, so they are added here for the look only
  const aoHalf = WORLD_HALF
  const aoPx = aoSize(aoHalf, matchMedia('(pointer: coarse)').matches)
  const aoCircles = fortFeats ? colliders.concat(fortressColliders(fortFeats)) : colliders
  const aoTex = new THREE.DataTexture(contactMap(aoCircles, aoHalf, aoPx), aoPx, aoPx, THREE.RedFormat)
  aoTex.magFilter = THREE.LinearFilter
  aoTex.minFilter = THREE.LinearFilter
  aoTex.needsUpdate = true
  GROUND_DETAIL.ao.value = aoTex
  GROUND_DETAIL.aoHalf.value = aoHalf
  // The land past the rim and, on some maps, a great city on the horizon (scenery only).
  buildBackdrop(scene, currentMap().backdrop ?? null)
  // Look plan Step 75.3: layered far mountains in haze on maps with no backdrop (not the citadel's road)
  const farRidges = !currentMap().backdrop && !currentMap().fortress
  const look = currentMap().look
  if (look?.canyon) buildCanyon(scene, sunDirection(SKIES[look.time ?? 'canyon']), rockDetail())
  else if (farRidges) buildFarRidges(scene, rockDetail())
  // Step 77: birds over the field and, past the far ridges, a distant battle
  // (not over the Trial's field: a duel, and the far flashes read as red smudges on a midday sky)
  const life = buildLife(scene, farRidges && !currentMap().trial)

  // Everything above was placed on flat ground at y = 0: lift it onto the terrain.
  for (const child of scene.children) {
    if (before.has(child) || child === ground.group || child.userData.onTerrain) continue
    const inst = child as THREE.InstancedMesh
    if (inst.isInstancedMesh) {
      const m = new THREE.Matrix4()
      const p = new THREE.Vector3()
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m)
        p.setFromMatrixPosition(m)
        m.setPosition(p.x, p.y + heightAt(p.x, p.z), p.z)
        inst.setMatrixAt(i, m)
      }
      inst.instanceMatrix.needsUpdate = true
      inst.computeBoundingSphere()
    } else {
      child.position.y += heightAt(child.position.x, child.position.z)
    }
  }

  const added = scene.children.filter((c) => !before.has(c))
  // Step 51: tall world parts get a dithered hole round the camera's sight line to the player (see-through.ts)
  let seeMats = 0
  for (const o of added) if (o !== ground.group) seeMats += seeThroughWorld(o)
  ;(scene.userData as { seeMats?: number }).seeMats = seeMats

  return {
    dispose() {
      stopPaint()
      if (GROUND_DETAIL.ao.value === aoTex) GROUND_DETAIL.ao.value = blackTexel()
      aoTex.dispose()
      ground.dispose()
      detail.dispose()
      for (const o of added) {
        scene.remove(o)
        freeObject(o)
      }
      added.length = 0
    },
    primeGround: (x: number, z: number) => ground.prime(x, z),
    groundInfo: () => ground.info(),
    fortress: fortLooks,
    trial: trialLooks,
    colliders,
    colliderParts,
    hazards: HAZARDS,
    cores,
    placeCores(show: (id: ElementId) => boolean) {
      for (const id of ORDER) {
        const lay = LAYOUTS[id]
        cores[id].root.position.set(lay.x, heightAt(lay.x, lay.z), lay.z)
        cores[id].root.visible = show(id)
        cores[id].light.position.set(lay.x, cores[id].root.position.y + 2.4, lay.z)
        if (!show(id)) cores[id].light.intensity = 0
        coreCircles[id].x = lay.x
        coreCircles[id].z = lay.z
      }
    },
    banners,
    pressGrass(x: number, z: number, strength: number) {
      nature.press(x, z, strength)
    },
    waveGrass(x: number, z: number, strength: number) {
      nature.wave(x, z, strength)
      life.startle(x, z, strength)
    },
    startle(x: number, z: number, strength: number) {
      life.startle(x, z, strength)
    },
    treadGrass(x: number, z: number, strength: number) {
      nature.tread(x, z, strength)
    },
    ripple(x: number, z: number, strength: number) {
      surfaces.ripple(x, z, strength)
    },
    wetAt(x: number, z: number) {
      return surfaces.wet(x, z)
    },
    heat: surfaces.heat,
    setPlantDetail(tier: ConcreteTier) {
      nature.setDetail(tier)
      life.setTier(tier)
      // look plan Step 14.3: Low has no bloom, so the brazier flames get soft halos there
      bases?.setHalos(tier === 'low')
    },
    update(time: number, cam: { x: number; y: number; z: number }) {
      ground.update(cam.x, cam.z, groundBudget)
      nature.update(time, cam)
      life.update(time)
      bases?.update(time, cam)
      surfaces.update(time)
      caldera?.update(time)
      trialLooks?.update(time)
      for (const crystal of crystals) {
        crystal.rotation.y = time * 0.6
        crystal.position.y = 2.15 + Math.sin(time * 2) * 0.06
      }
      for (const banner of banners) {
        banner.pivot.rotation.z = Math.sin(time * 2.2 + banner.phase) * 0.12
      }
    },
  }
}
