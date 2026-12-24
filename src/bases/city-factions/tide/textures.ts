// The Tide city's surfaces, painted in code: colour (with the height in alpha), normal and occlusion /
// roughness, all tileable. The painters are plain maths, so they run in node too; every city shares one set.
import * as THREE from 'three'
import { clamp, makeRng } from '../../core/index.ts'

export type SurfaceId = 'stone' | 'slate' | 'paving' | 'timber' | 'snow' | 'ice' | 'water'

/** How many metres one repeat of each surface covers. */
export const TILE: Readonly<Record<SurfaceId, number>> = { stone: 3.2, slate: 2, paving: 4, timber: 1.6, snow: 3, ice: 2.6, water: 3 }

export interface PaintedSurface {
  size: number
  /** sRGB colour, height 0-255 in alpha. */
  colour: Uint8Array<ArrayBuffer>
  normal: Uint8Array<ArrayBuffer>
  /** Red: occlusion. Green: roughness. */
  orm: Uint8Array<ArrayBuffer>
}

const TAU = Math.PI * 2
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Smooth noise, 0-1, that repeats at the edges: `cx` by `cy` bumps, with finer ones on top. */
export function tileNoise(size: number, cx: number, cy: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  let amp = 1
  let total = 0
  for (let o = 0; o < octaves; o++) {
    const nx = cx << o
    const ny = cy << o
    if (nx > size || ny > size) break
    const rnd = makeRng(seed * 131 + o)
    const grid = Float32Array.from({ length: nx * ny }, () => rnd())
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * ny
      const y0 = Math.floor(fy)
      const ty = (fy - y0) * (fy - y0) * (3 - 2 * (fy - y0))
      const r0 = y0 * nx
      const r1 = ((y0 + 1) % ny) * nx
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * nx
        const x0 = Math.floor(fx)
        const x1 = (x0 + 1) % nx
        const tx = (fx - x0) * (fx - x0) * (3 - 2 * (fx - x0))
        const a = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * tx
        const b = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * tx
        out[y * size + x] += (a + (b - a) * ty) * amp
      }
    }
    total += amp
    amp *= 0.5
  }
  for (let i = 0; i < out.length; i++) out[i] /= total
  return out
}

/** The nearest two of `n` x `n` scattered points: how close to the border between them, and whose cell it is. */
function cells(n: number, jitter: number, seed: number): (u: number, v: number) => { edge: number; id: number } {
  const rnd = makeRng(seed)
  const pts = Array.from({ length: n * n }, () => [0.5 + (rnd() - 0.5) * jitter, 0.5 + (rnd() - 0.5) * jitter])
  const hit = { edge: 0, id: 0 }
  return (u, v) => {
    const x = u * n
    const y = v * n
    const cx = Math.floor(x)
    const cy = Math.floor(y)
    let f1 = 9
    let f2 = 9
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const id = (((cy + j) % n) + n) % n * n + ((((cx + i) % n) + n) % n)
        const p = pts[id]
        const d = Math.hypot(cx + i + p[0] - x, cy + j + p[1] - y)
        if (d < f1) {
          f2 = f1
          f1 = d
          hit.id = id
        } else if (d < f2) f2 = d
      }
    }
    hit.edge = f2 - f1
    return hit
  }
}

interface Texel {
  /** Height in metres. */
  h: number
  r: number
  g: number
  b: number
  ao: number
  rough: number
}
type Painter = (u: number, v: number, i: number, t: Texel) => void

function stonePainter(size: number): Painter {
  const broad = tileNoise(size, 4, 4, 5, 11)
  const fine = tileNoise(size, 32, 32, 3, 12)
  const tool = tileNoise(size, 40, 10, 2, 13)
  const rnd = makeRng(14)
  const courses = 7
  // Each course has its own joints, never stacked on those below.
  const joints = Array.from({ length: courses }, (_, c) => {
    const n = 3 + (c % 2)
    return Array.from({ length: n }, (_, k) => (k + (c % 2 ? 0.5 : 0.08) + (rnd() - 0.5) * 0.34) / n)
  })
  const tone = Array.from({ length: courses * 5 }, () => rnd())
  return (u, v, i, t) => {
    const wob = (broad[i] - 0.5) * 0.012
    const y = (((v + wob) * courses) % courses + courses) % courses
    const c = Math.floor(y)
    const row = joints[c]
    let dx = 1
    let block = 0
    for (let k = 0; k < row.length; k++) {
      let d = u + wob - row[k]
      d -= Math.floor(d)
      const next = Math.min(d, 1 - d)
      if (next < dx) dx = next
      const far = row[(k + 1) % row.length] - row[k]
      if (d < far - Math.floor(far)) block = k
    }
    const fy = y - c
    const joint = Math.min(dx * TILE.stone, (Math.min(fy, 1 - fy) / courses) * TILE.stone)
    const face = smooth(0.003, 0.02, joint)
    const id = tone[c * 5 + block]
    // Glaze: where meltwater has run and frozen, the stone is darker, bluer and smooth.
    const glaze = smooth(0.56, 0.72, broad[i]) * face
    const rime = (1 - smooth(0.002, 0.03, joint)) * (0.25 + 0.5 * smooth(0.4, 0.65, broad[i])) + smooth(0.62, 0.85, fine[i]) * 0.16
    t.h = face * 0.022 + broad[i] * 0.012 + fine[i] * 0.004 + (tool[i] - 0.5) * 0.006 * face + id * 0.006
    const l = mix(0.62, 0.95, id * 0.55 + broad[i] * 0.45) - (0.5 - fine[i]) * 0.2
    t.r = mix(l * mix(0.95, 1, id) - glaze * 0.13, 0.95, rime)
    t.g = mix(l * 0.985 - glaze * 0.06, 0.975, rime)
    t.b = mix(l - glaze * 0.01, 1, rime)
    t.ao = mix(0.5, 1, smooth(0, 0.04, joint))
    t.rough = mix(mix(0.66, 0.84, fine[i]), 0.24, glaze * 0.85)
  }
}

function slatePainter(size: number): Painter {
  const broad = tileNoise(size, 3, 3, 4, 21)
  const grain = tileNoise(size, 24, 12, 3, 22)
  const rnd = makeRng(23)
  const rows = 10
  const across = 8
  const look = Array.from({ length: rows * across }, () => [rnd(), rnd(), rnd()])
  return (u, v, i, t) => {
    const y = v * rows
    const r = Math.floor(y) % rows
    const x = (u * across + (r % 2) * 0.5 + across) % across
    const c = Math.floor(x)
    const [tone, tilt, chip] = look[r * across + c]
    const fx = x - c
    // The lower edge sits proud over the row below, ragged and a little crooked.
    const ragged = (grain[i] - 0.5) * 0.1 + chip * 0.08 + (fx - 0.5) * (tilt - 0.5) * 0.14
    const fy = y - Math.floor(y) - ragged
    const gap = smooth(0.0, 0.035, Math.min(fx, 1 - fx))
    const lip = smooth(-0.01, 0.05, fy)
    t.h = (0.02 * (1 - clamp(fy, 0, 1)) + 0.004 * grain[i] + (tilt - 0.5) * 0.004) * gap * lip
    const l = mix(0.55, 0.95, tone * 0.65 + grain[i] * 0.35)
    const rime = (1 - smooth(0.02, 0.2, fy)) * 0.3 + smooth(0.58, 0.75, broad[i]) * 0.25
    const dark = mix(0.45, 1, gap * lip)
    t.r = mix(l * 0.97, 0.98, rime) * dark
    t.g = mix(l, 1, rime) * dark
    t.b = mix(l * (1 + tilt * 0.05), 1, rime) * dark
    t.ao = mix(0.45, 1, Math.min(gap, smooth(-0.02, 0.18, fy)))
    t.rough = mix(0.46, 0.72, grain[i]) + rime * 0.2
  }
}

function pavingPainter(size: number): Painter {
  const broad = tileNoise(size, 3, 3, 5, 31)
  const fine = tileNoise(size, 40, 40, 2, 32)
  const flags = cells(7, 0.62, 33)
  const rnd = makeRng(34)
  const tone = Array.from({ length: 49 }, () => rnd())
  return (u, v, i, t) => {
    const w = (broad[i] - 0.5) * 0.03
    const f = flags(u + w + 1, v - w + 1)
    const id = tone[f.id]
    const face = smooth(0.015, 0.075, f.edge)
    // Trodden hollows hold a skin of melt.
    const damp = smooth(0.52, 0.7, broad[i]) * face
    const rime = (1 - face) * (0.15 + 0.55 * smooth(0.42, 0.62, broad[i]))
    t.h = face * 0.016 + broad[i] * 0.01 + fine[i] * 0.003 + id * 0.005
    const l = mix(0.62, 0.92, id * 0.55 + broad[i] * 0.45) - (0.5 - fine[i]) * 0.1
    t.r = mix(l * 0.99 - damp * 0.2, 0.95, rime)
    t.g = mix(l - damp * 0.16, 0.97, rime)
    t.b = mix(l * 1.02 - damp * 0.12, 1, rime)
    t.ao = mix(0.55, 1, smooth(0, 0.16, f.edge))
    t.rough = mix(mix(0.62, 0.86, fine[i]), 0.2, damp * 0.85)
  }
}

function timberPainter(size: number): Painter {
  const grain = tileNoise(size, 48, 3, 3, 41)
  const broad = tileNoise(size, 6, 4, 4, 42)
  const rnd = makeRng(43)
  const planks = 8
  const tone = Array.from({ length: planks }, () => rnd())
  return (u, _v, i, t) => {
    const x = u * planks
    const p = Math.floor(x) % planks
    const fx = x - Math.floor(x)
    const seam = smooth(0.0, 0.06, Math.min(fx, 1 - fx))
    const ring = 0.5 + 0.5 * Math.sin(grain[i] * 26 + tone[p] * TAU)
    t.h = seam * 0.01 + ring * 0.0025 + broad[i] * 0.003
    const l = mix(0.5, 0.95, tone[p] * 0.4 + ring * 0.35 + broad[i] * 0.25)
    const rime = smooth(0.62, 0.82, broad[i]) * 0.35 + (1 - seam) * 0.2
    t.r = mix(l, 0.93, rime)
    t.g = mix(l * 0.97, 0.96, rime)
    t.b = mix(l * 0.95, 1, rime)
    t.ao = mix(0.55, 1, seam)
    t.rough = mix(0.66, 0.92, ring) - rime * 0.1
  }
}

function snowPainter(size: number): Painter {
  const broad = tileNoise(size, 3, 3, 6, 51)
  const ripple = tileNoise(size, 6, 14, 3, 52)
  const grain = tileNoise(size, 64, 64, 1, 53)
  return (_u, _v, i, t) => {
    t.h = broad[i] * 0.05 + ripple[i] * 0.02 + grain[i] * 0.003
    const l = mix(0.86, 1.02, broad[i] * 0.6 + ripple[i] * 0.4)
    t.r = l * 0.985
    t.g = l * 0.995
    t.b = l * 1.01
    t.ao = mix(0.85, 1, broad[i])
    t.rough = mix(0.72, 0.96, grain[i])
  }
}

function icePainter(size: number): Painter {
  const cloud = tileNoise(size, 3, 3, 5, 61)
  const warp = tileNoise(size, 5, 5, 3, 62)
  const fine = tileNoise(size, 32, 32, 2, 63)
  const big = cells(4, 0.95, 64)
  const small = cells(11, 0.95, 65)
  const bubbles = cells(26, 0.9, 66)
  return (u, v, i, t) => {
    const w = (warp[i] - 0.5) * 0.16
    const e1 = big(u + w + 1, v - w + 1).edge
    const e2 = small(u - w * 0.6 + 1, v + w * 0.6 + 1)
    const minor = (1 - smooth(0.0, 0.045, e2.edge)) * (e2.id % 3 === 0 ? 0.5 : 0.12)
    const crack = Math.max((1 - smooth(0.0, 0.022, e1)) * 0.9, minor * smooth(0.45, 0.65, cloud[i]))
    // A crack is a sheet going into the ice: it shows as a pale veil beside its line.
    const veil = (1 - smooth(0.0, 0.3, e1)) * 0.28 * warp[i]
    const b = bubbles(u + 1, v + 1)
    const bubble = b.id % 7 === 0 ? smooth(0.75, 0.95, b.edge) * 0.4 : 0
    const white = clamp(crack + veil + bubble + smooth(0.25, 0.85, cloud[i]) * 0.6 + (fine[i] - 0.5) * 0.12, 0, 1)
    t.h = cloud[i] * 0.05 + warp[i] * 0.04 + fine[i] * 0.0025 - crack * 0.003
    t.r = mix(0.52, 0.96, white)
    t.g = mix(0.72, 0.985, white)
    t.b = mix(0.8, 1, white)
    t.ao = 1 - crack * 0.1
    t.rough = clamp(0.07 + smooth(0.45, 0.85, cloud[i]) * 0.38 + crack * 0.25 + fine[i] * 0.08, 0.05, 1)
  }
}

function waterPainter(size: number): Painter {
  const broad = tileNoise(size, 5, 3, 4, 71)
  const fine = tileNoise(size, 14, 9, 3, 72)
  return (u, v, i, t) => {
    // Long ripples lying across the stream, broken up by the noise.
    const across = Math.sin(TAU * (v * 5 + broad[i] * 1.6)) * 0.5 + Math.sin(TAU * (v * 3 + u * 2 + fine[i])) * 0.3
    t.h = across * 0.012 + broad[i] * 0.05 + fine[i] * 0.022
    t.r = t.g = t.b = fine[i]
    t.ao = 1
    t.rough = 0.06
  }
}

const PAINTERS: Readonly<Record<SurfaceId, (size: number) => Painter>> = {
  stone: stonePainter,
  slate: slatePainter,
  paving: pavingPainter,
  timber: timberPainter,
  snow: snowPainter,
  ice: icePainter,
  water: waterPainter,
}

export function paintSurface(id: SurfaceId, size: number): PaintedSurface {
  const paint = PAINTERS[id](size)
  const count = size * size
  const heights = new Float32Array(count)
  const out: PaintedSurface = {
    size,
    colour: new Uint8Array(count * 4),
    normal: new Uint8Array(count * 4),
    orm: new Uint8Array(count * 4),
  }
  const t: Texel = { h: 0, r: 0, g: 0, b: 0, ao: 1, rough: 1 }
  const byte = (v: number): number => Math.round(clamp(v, 0, 1) * 255)
  let lo = Infinity
  let hi = -Infinity
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      paint((x + 0.5) / size, (y + 0.5) / size, i, t)
      heights[i] = t.h
      lo = Math.min(lo, t.h)
      hi = Math.max(hi, t.h)
      const o = i * 4
      out.colour[o] = byte(t.r)
      out.colour[o + 1] = byte(t.g)
      out.colour[o + 2] = byte(t.b)
      out.orm[o] = byte(t.ao)
      out.orm[o + 1] = byte(t.rough)
      out.orm[o + 3] = 255
    }
  }
  const perMetre = size / TILE[id] / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const row = y * size
      const dx = (heights[row + ((x + 1) % size)] - heights[row + ((x + size - 1) % size)]) * perMetre
      const dy = (heights[((y + 1) % size) * size + x] - heights[((y + size - 1) % size) * size + x]) * perMetre
      const len = Math.hypot(dx, dy, 1)
      const o = i * 4
      out.normal[o] = byte(0.5 - (dx / len) * 0.5)
      out.normal[o + 1] = byte(0.5 - (dy / len) * 0.5)
      out.normal[o + 2] = byte(0.5 + 0.5 / len)
      out.normal[o + 3] = 255
      out.colour[o + 3] = byte((heights[i] - lo) / (hi - lo || 1))
    }
  }
  return out
}

export interface SurfaceMaps {
  colour: THREE.DataTexture
  normal: THREE.DataTexture
  orm: THREE.DataTexture
}
export type TideMaps = Readonly<Record<SurfaceId, SurfaceMaps>>

function texture(data: Uint8Array<ArrayBuffer>, size: number, colour: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  if (colour) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

const shelf = new Map<number, { maps: TideMaps; users: number }>()

/** The shared set at this size, painted the first time somebody asks. Give it back with `releaseMaps`. */
export function borrowMaps(size: number): TideMaps {
  let held = shelf.get(size)
  if (!held) {
    const maps = {} as Record<SurfaceId, SurfaceMaps>
    for (const id of Object.keys(PAINTERS) as SurfaceId[]) {
      const p = paintSurface(id, size)
      maps[id] = { colour: texture(p.colour, size, true), normal: texture(p.normal, size, false), orm: texture(p.orm, size, false) }
    }
    held = { maps, users: 0 }
    shelf.set(size, held)
  }
  held.users++
  return held.maps
}

/** The last city to let go takes the pictures off the graphics card. */
export function releaseMaps(size: number): void {
  const held = shelf.get(size)
  if (!held || --held.users > 0) return
  for (const s of Object.values(held.maps)) for (const t of [s.colour, s.normal, s.orm]) t.dispose()
  shelf.delete(size)
}

/** How many cities hold the set at this size (for tests). */
export const mapUsers = (size: number): number => shelf.get(size)?.users ?? 0
