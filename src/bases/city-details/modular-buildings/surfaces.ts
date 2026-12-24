// The surfaces, painted in code: each a tiling albedo, normal and occlusion/roughness map worked out from one
// height field, so light and colour agree. Plain numbers in, plain bytes out (it runs in node too).
import * as THREE from 'three'
import type { Masonry, RoofTile } from './themes.ts'
import type { Slot } from './mesh-kit.ts'

export type SurfaceId = Masonry | RoofTile | 'plaster' | 'wood' | 'cloth' | 'metal'

const SIZE = 256

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const wrap = (v: number, n: number): number => ((v % n) + n) % n
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Random numbers on a grid, worked out once for each noise that asks. Emptied after painting. */
const lattices = new Map<number, Float32Array>()

function lattice(nx: number, ny: number, s: number): Float32Array {
  const key = (nx * 256 + ny) * 256 + s
  let l = lattices.get(key)
  if (!l) {
    l = new Float32Array(nx * ny)
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) l[y * nx + x] = hash(x, y, s)
    lattices.set(key, l)
  }
  return l
}

/** Value noise on a grid of nx by ny cells that repeats over 0..1. */
function noise(u: number, v: number, nx: number, ny: number, s: number): number {
  const l = lattice(nx, ny, s)
  const x = u * nx
  const y = v * ny
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = smooth(0, 1, x - x0)
  const fy = smooth(0, 1, y - y0)
  const i0 = wrap(x0, nx)
  const i1 = i0 + 1 === nx ? 0 : i0 + 1
  const j0 = wrap(y0, ny) * nx
  const j1 = wrap(y0 + 1, ny) * nx
  const a = l[j0 + i0] + (l[j0 + i1] - l[j0 + i0]) * fx
  const b = l[j1 + i0] + (l[j1 + i1] - l[j1 + i0]) * fx
  return a + (b - a) * fy
}

function fbm(u: number, v: number, n: number, s: number): number {
  return noise(u, v, n, n, s) * 0.5 + noise(u, v, n * 2, n * 2, s + 1) * 0.3 + noise(u, v, n * 5, n * 5, s + 2) * 0.2
}

/** One texel: height 0..1, brightness, warmth (-1 cool .. 1 warm), roughness. */
type Texel = [h: number, tone: number, warm: number, rough: number]

const PAINT: Record<SurfaceId, { relief: number; at: (u: number, v: number) => Texel }> = {
  // Squared blocks in four courses, each block with its own face, tone and chipped edge.
  ashlar: {
    relief: 3.6,
    at: (u, v) => {
      const row = Math.floor(v * 4)
      const n = row % 2 ? 2 : 3
      const x = wrap(u * n + hash(row, 0, 5), n)
      const col = Math.floor(x)
      const ex = Math.min(x - col, 1 - (x - col)) / n
      const fy = v * 4 - row
      const ey = Math.min(fy, 1 - fy) / 4
      const rag = (noise(u, v, 24, 24, 9) - 0.5) * 0.008
      const face = smooth(0.004, 0.02, Math.min(ex, ey) + rag)
      const grain = fbm(u, v, 12, 20)
      const id = hash(col, row, 31)
      return [face * (0.72 + 0.12 * id) + grain * 0.16, 0.67 + face * (0.14 + 0.12 * id) + (grain - 0.5) * 0.2, (id - 0.5) * 0.6, 0.95 - face * 0.14]
    },
  },
  // Fitted field stones: cells round scattered points, with packed joints.
  rubble: {
    relief: 4.6,
    at: (u, v) => {
      const n = 6
      const bu = u + (noise(u, v, 8, 8, 2) - 0.5) * 0.03
      const bv = v + (noise(u, v, 8, 8, 3) - 0.5) * 0.03
      const x = Math.floor(bu * n)
      const y = Math.floor(bv * n)
      let a = 9
      let b = 9
      let id = 0
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const cx = wrap(x + i, n)
          const cy = wrap(y + j, n)
          const dx = (x + i + 0.18 + 0.64 * hash(cx, cy, 7) - bu * n) * 0.8
          const dy = y + j + 0.18 + 0.64 * hash(cx, cy, 8) - bv * n
          const d = Math.hypot(dx, dy)
          if (d < a) {
            b = a
            a = d
            id = hash(cx, cy, 11)
          } else if (d < b) b = d
        }
      }
      const face = smooth(0.02, 0.22, b - a)
      const grain = fbm(u, v, 10, 40)
      return [face * (0.6 + 0.2 * id) + grain * 0.2, 0.62 + face * (0.13 + 0.2 * id) + (grain - 0.5) * 0.24, (id - 0.5) * 0.9, 0.97 - face * 0.12]
    },
  },
  // Lime wash: trowel sweeps, blotches, a few hair cracks.
  plaster: {
    relief: 1.6,
    at: (u, v) => {
      const blot = fbm(u, v, 4, 50)
      const trowel = noise(u, v, 6, 26, 53)
      const fine = noise(u, v, 90, 90, 54)
      const crack = 1 - smooth(0, 0.012, Math.abs(noise(u, v, 5, 5, 57) - 0.5) + smooth(0.5, 0.62, noise(u, v, 3, 3, 58)) * 0.1)
      return [0.5 + blot * 0.2 + trowel * 0.18 + fine * 0.12 - crack * 0.35, 0.9 + (blot - 0.5) * 0.18 + (fine - 0.5) * 0.05 - crack * 0.16, (blot - 0.5) * 0.4, 0.9]
    },
  },
  // Grain runs along u: long streaks, darker late wood, checks and the odd knot.
  wood: {
    relief: 3,
    at: (u, v) => {
      let bend = (noise(u, v, 3, 5, 60) - 0.5) * 0.06
      let knot = 0
      for (let i = 0; i < 2; i++) {
        const du = wrap(u - hash(i, 1, 61) + 0.5, 1) - 0.5
        const dv = wrap(v - hash(i, 2, 61) + 0.5, 1) - 0.5
        const d = Math.hypot(du * 0.6, dv)
        knot = Math.max(knot, 1 - smooth(0.008, 0.03, d))
        bend += Math.sign(dv) * 0.03 * Math.exp(-d * d * 260)
      }
      const w = v + bend
      const late = Math.pow(noise(u, w, 4, 34, 63), 1.6)
      const fibre = noise(u, w, 10, 110, 64)
      const check = smooth(0.8, 0.9, noise(u, w, 5, 46, 65)) * smooth(0.45, 0.7, noise(u, v, 4, 4, 66))
      return [0.7 - late * 0.3 + fibre * 0.14 - check * 0.5 - knot * 0.2, 0.95 - late * 0.24 + (fibre - 0.5) * 0.16 - check * 0.3 - knot * 0.24, late * 0.3, 0.68 + late * 0.18 + check * 0.12]
    },
  },
  // Round cover tiles over channels. v runs uphill: every tile's lip is at its lower end.
  barrel: {
    relief: 9,
    at: (u, v) => {
      const x = u * 4
      const col = Math.floor(x)
      const f = x - col - 0.5
      const y = v * 4 + (Math.abs(f) < 0.27 ? 0.5 : 0)
      const row = wrap(Math.floor(y), 4)
      const along = y - Math.floor(y)
      const cover = Math.abs(f) < 0.27
      const round = cover ? 0.45 + 0.5 * Math.sqrt(1 - (f / 0.27) ** 2) : 0.12 + 0.9 * (Math.abs(f) - 0.27)
      const lip = smooth(0, 0.07, along)
      const id = hash(col, row, cover ? 70 : 71)
      const g = fbm(u, v, 8, 72)
      return [round * (0.78 + 0.22 * lip) + (1 - along) * 0.1, (cover ? 0.74 : 0.52) + 0.16 * round * lip + (id - 0.5) * 0.2 + (g - 0.5) * 0.24, (id - 0.5) * 0.5, 0.46 + g * 0.3]
    },
  },
  // Rounded slates, each row lapped over the one below it.
  scale: {
    relief: 6,
    at: (u, v) => {
      const n = 5
      let best = -1
      let bestId = 0
      let edge = 0
      const y = v * n
      // The row at this height, or, below its round edge, the one it lies on.
      for (let k = 0; k <= 1; k++) {
        const row = Math.floor(y) - k
        const x = u * n + (wrap(row, n) % 2 ? 0.5 : 0)
        const f = x - Math.floor(x) - 0.5
        const up = y - row - 0.6 * (1 - Math.sqrt(Math.max(0, 1 - (f / 0.5) ** 2)))
        if (up < 0 && k === 0) continue
        best = 1 - Math.min(1.9, up) * 0.45
        bestId = hash(wrap(Math.floor(x), n), wrap(row, n), 80)
        edge = Math.min(smooth(0, 0.08, up), smooth(0, 0.04, 0.5 - Math.abs(f)))
        break
      }
      const g = fbm(u, v, 9, 82)
      return [Math.max(0, best) * 0.8 + edge * 0.14 + g * 0.06, 0.54 + edge * (0.24 + bestId * 0.14) + (g - 0.5) * 0.18, (bestId - 0.5) * 0.7, 0.5 + g * 0.26]
    },
  },
  cloth: {
    relief: 2,
    at: (u, v) => {
      const weave = 0.5 + 0.25 * Math.sin(u * Math.PI * 2 * 48) + 0.25 * Math.sin(v * Math.PI * 2 * 48)
      const fold = noise(u, v, 5, 2, 90)
      return [weave * 0.3 + fold * 0.7, 0.86 + (fold - 0.5) * 0.24 + (weave - 0.5) * 0.1, 0, 0.94]
    },
  },
  metal: {
    relief: 2.4,
    at: (u, v) => {
      const dent = fbm(u, v, 9, 95)
      const worn = noise(u, v, 4, 4, 97)
      return [dent, 0.74 + (dent - 0.5) * 0.24 - worn * 0.1, worn * 0.2, 0.34 + worn * 0.3]
    },
  },
}

/** Metres one repeat of a surface covers. */
export const TILE: Readonly<Record<Slot, number>> = { stone: 2, plaster: 3, wood: 1, roof: 1.3, cloth: 1, metal: 0.6, glow: 1 }

export interface SurfaceBytes {
  size: number
  albedo: Uint8Array<ArrayBuffer>
  normal: Uint8Array<ArrayBuffer>
  /** Red: occlusion. Green: roughness. */
  orm: Uint8Array<ArrayBuffer>
}

export function paintSurface(id: SurfaceId, size = id === 'cloth' || id === 'metal' ? SIZE / 2 : SIZE): SurfaceBytes {
  const { relief, at } = PAINT[id]
  const n = size * size
  const h = new Float32Array(n)
  const albedo = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const orm = new Uint8Array(n * 4)
  const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255)
  for (let j = 0, i = 0; j < size; j++) {
    for (let k = 0; k < size; k++, i++) {
      const [height, tone, warm, rough] = at((k + 0.5) / size, (j + 0.5) / size)
      h[i] = height
      albedo[i * 4] = byte(tone * (1 + 0.06 * warm))
      albedo[i * 4 + 1] = byte(tone)
      albedo[i * 4 + 2] = byte(tone * (1 - 0.07 * warm))
      albedo[i * 4 + 3] = 255
      orm[i * 4 + 1] = byte(rough)
      orm[i * 4 + 3] = 255
    }
  }
  lattices.clear()
  const k = relief * (size / 256)
  const get = (x: number, y: number): number => h[wrap(y, size) * size + wrap(x, size)]
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const dx = (get(x + 1, y) - get(x - 1, y)) * k
      const dy = (get(x, y + 1) - get(x, y - 1)) * k
      const l = 1 / Math.hypot(dx, dy, 1)
      normal[i * 4] = byte(0.5 - dx * l * 0.5)
      normal[i * 4 + 1] = byte(0.5 - dy * l * 0.5)
      normal[i * 4 + 2] = byte(0.5 + l * 0.5)
      normal[i * 4 + 3] = 255
      const round = (get(x + 5, y) + get(x - 5, y) + get(x, y + 5) + get(x, y - 5)) / 4
      orm[i * 4] = byte(1 - Math.max(0, round - h[i]) * 1.1)
    }
  }
  return { size, albedo, normal, orm }
}

/** The window sheet: 4 by 2 cells. Rooms seen through the glass, then a dark room and a paper lantern. */
export const ROOMS = 6
export const DARK_CELL = 6
export const LANTERN_CELL = 7
/** Cell corner (u, v) and size on the window sheet. */
export function windowCell(i: number): { u: number; v: number; w: number; h: number } {
  return { u: (i % 4) / 4, v: Math.floor(i / 4) / 2, w: 1 / 4, h: 1 / 2 }
}

/** `glass` is what daylight shows, `lit` what a lamp inside gives off. */
export function paintWindows(cell = 128): { width: number; height: number; glass: Uint8Array<ArrayBuffer>; lit: Uint8Array<ArrayBuffer> } {
  const width = cell * 4
  const height = cell * 2
  const glass = new Uint8Array(width * height * 4)
  const lit = new Uint8Array(width * height * 4)
  const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = Math.floor(x / cell) + 4 * Math.floor(y / cell)
      const u = (x % cell) / cell
      const v = (y % cell) / cell
      const i = (y * width + x) * 4
      let r: number
      let g: number
      let b: number
      let l: number
      if (id === LANTERN_CELL) {
        const rib = 0.86 + 0.14 * Math.abs(Math.sin(v * Math.PI * 7))
        r = 0.95 * rib
        g = 0.82 * rib
        b = 0.6 * rib
        l = (0.6 + 0.4 * Math.sin(v * Math.PI)) * rib
      } else {
        const lampU = 0.25 + 0.5 * hash(id, 1, 5)
        const lampV = 0.62 + 0.16 * hash(id, 2, 5)
        l = 0.3 + 0.75 * Math.exp(-((u - lampU) ** 2 * 7 + (v - lampV) ** 2 * 5))
        // Shelves with pots, and a table, dark against the light.
        const shelf = Math.floor(v * 5)
        if (id % 3 !== 1 && shelf < 4 && shelf > 0) {
          const s = v * 5 - shelf
          const slot = Math.floor(u * 9)
          const tall = 0.25 + 0.5 * hash(slot, shelf, id + 9)
          if (s < 0.1 || (hash(slot, shelf, id + 3) > 0.35 && s < tall && Math.abs(u * 9 - slot - 0.5) < 0.34)) l *= 0.42
        }
        if (v < 0.24 && Math.abs(u - 0.5) < 0.36) l *= 0.4
        // Curtains, drawn aside.
        const drape = Math.min(u, 1 - u) - (0.08 + 0.12 * (1 - v) * (1 - v) + 0.05 * (id % 2))
        if (drape < 0) l = l * 0.55 * (0.75 + 0.25 * Math.sin(u * 80))
        if (id === DARK_CELL) l *= 0.07
        l *= 0.96 + 0.08 * noise(u, v, 9, 9, id)
        // By day: dim glass with the sky lying across it.
        const sky = 0.1 + 0.14 * smooth(0.35, 1, v + u * 0.3) + 0.05 * noise(u, v, 4, 4, 33)
        r = sky * 0.8 + l * 0.07
        g = sky * 0.95 + l * 0.055
        b = sky * 1.1 + l * 0.03
      }
      glass.set([byte(r), byte(g), byte(b), 255], i)
      lit.set([byte(l), byte(l * 0.68), byte(l * 0.32), 255], i)
    }
  }
  lattices.clear()
  return { width, height, glass, lit }
}

function texture(data: Uint8Array<ArrayBuffer>, w: number, h: number, colour: boolean, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

const made = new Map<string, THREE.MeshStandardMaterial>()

/** Seconds: the wind's clock, for all cloth on all buildings. */
export const clothClock = { value: 0 }

/** Loose cloth stirs: banners from their bar down, the hems of awnings. The alpha of a vertex says how still it stays. */
function stir(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = (s) => {
    s.uniforms.uClothTime = clothClock
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uClothTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_COLOR_ALPHA
        float loose = 1.0 - color.a;
        float turn = position.y * 1.3 + (position.x + position.z) * 0.9;
#ifdef USE_INSTANCING
        turn += instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
#endif
        float gust = 0.6 + 0.4 * sin(uClothTime * 0.37 + turn * 0.2);
        transformed.xz += loose * gust * 0.12 * vec2(sin(uClothTime * 1.6 + turn), sin(uClothTime * 2.1 + turn * 1.4));
#endif`)
  }
  m.customProgramCacheKey = () => 'eb-building-cloth'
}

/** The one material of a surface, shared by every building of every faction (their colours are in the vertices). */
export function surfaceMaterial(id: SurfaceId): THREE.MeshStandardMaterial {
  let m = made.get(id)
  if (!m) {
    const s = paintSurface(id)
    const orm = texture(s.orm, s.size, s.size, false, true)
    m = new THREE.MeshStandardMaterial({
      name: `eb-building-${id}`,
      vertexColors: true,
      map: texture(s.albedo, s.size, s.size, true, true),
      normalMap: texture(s.normal, s.size, s.size, false, true),
      roughnessMap: orm,
      aoMap: orm,
      roughness: 1,
      metalness: id === 'metal' ? 0.75 : 0,
      side: id === 'cloth' ? THREE.DoubleSide : THREE.FrontSide,
    })
    if (id === 'cloth') stir(m)
    made.set(id, m)
  }
  return m
}

/** The far model's one material: vertex colours only. */
export function farMaterial(): THREE.MeshStandardMaterial {
  let m = made.get('far')
  if (!m) {
    m = new THREE.MeshStandardMaterial({ name: 'eb-building-far', vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })
    made.set('far', m)
  }
  return m
}

/** How bright windows and lanterns are at noon and at midnight. */
export const GLOW = { day: 0.04, night: 1.9 }

/** Windows and lanterns. A copy for each owner, so one building can be lit alone; the textures are shared. */
export function glowMaterial(): THREE.MeshStandardMaterial {
  let m = made.get('glow')
  if (!m) {
    const w = paintWindows()
    m = new THREE.MeshStandardMaterial({
      name: 'eb-building-glow',
      vertexColors: true,
      map: texture(w.glass, w.width, w.height, true, false),
      emissiveMap: texture(w.lit, w.width, w.height, true, false),
      emissive: 0xffffff,
      emissiveIntensity: GLOW.day,
      roughness: 0.22,
    })
    made.set('glow', m)
  }
  return m.clone()
}

/** Lets go of every shared material and texture. Only once no building is left (leaving the city for good). */
export function disposeBuildingAssets(): void {
  for (const m of made.values()) {
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.emissiveMap]) t?.dispose()
    m.dispose()
  }
  made.clear()
}
