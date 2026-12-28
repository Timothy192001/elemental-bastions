// The four detail tiles every fighter shares, made once from seeded numbers (no files, no canvas needed: they run in
// node tests too). Each is seamless and linear (never sRGB). Three of them are packed alike:
//   R, G  the height's slope across u and v, 0.5 = flat, full range = +-SLOPE height units per tile unit
//   B     the height, 0..1 (yarn tops, pebble tops, the brushed face; 0 at the bottom of a crease or scratch)
//   A     what else the surface has: a yarn's own tone (weave), a crease (leather), a scratch or dent (metal)
// The fourth, `macro`, is four independent soft noises at a much larger scale: R tone, G grime / scuff, B the jagged
// line where worn edges stop, A dust.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'

export type TileKind = 'weave' | 'leather' | 'metal'

/** the steepest slope a tile stores, in height units per tile unit, divided by the tile's size in pixels */
export const SLOPE_PX = 0.3
/** the slope's full range in height units per tile unit for a tile of `size` pixels (the shader's `lpcaSlope`) */
export const slopeRange = (size: number): number => SLOPE_PX * size

export interface TileData {
  size: number
  data: Uint8Array<ArrayBuffer>
}

const wrapI = (i: number, n: number): number => ((i % n) + n) % n
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t: number): number => t * t * (3 - 2 * t)
const sstep = (a: number, b: number, v: number): number => smooth(clamp01((v - a) / (b - a)))

/** Seamless value noise: a lattice of `period` x `period` cells over the tile. */
class Lattice {
  private readonly v: Float32Array
  readonly period: number
  constructor(period: number, rng: () => number) {
    this.period = period
    this.v = new Float32Array(period * period)
    for (let i = 0; i < this.v.length; i++) this.v[i] = rng()
  }
  /** u, v in tile units (any value: it wraps) */
  at(u: number, v: number, stretchU = 1): number {
    const p = this.period
    const x = u * p * stretchU, y = v * p
    const xi = Math.floor(x), yi = Math.floor(y)
    const tx = smooth(x - xi), ty = smooth(y - yi)
    const pu = Math.max(1, Math.round(p * stretchU))
    const x0 = wrapI(xi, pu) % p, x1 = wrapI(xi + 1, pu) % p
    const y0 = wrapI(yi, p), y1 = wrapI(yi + 1, p)
    const a = this.v[x0 + y0 * p], b = this.v[x1 + y0 * p], c = this.v[x0 + y1 * p], d = this.v[x1 + y1 * p]
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
  }
}

function fbm(layers: Lattice[], u: number, v: number): number {
  let s = 0, w = 0, k = 1
  for (const l of layers) {
    s += l.at(u, v) * k
    w += k
    k *= 0.5
  }
  return s / w
}

/** Height and aux in floats -> packed bytes (slopes by central differences, wrapped). */
function pack(size: number, h: Float32Array, aux: Float32Array): TileData {
  const data = new Uint8Array(size * size * 4)
  // normalise the height to 0..1
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < h.length; i++) {
    if (h[i] < lo) lo = h[i]
    if (h[i] > hi) hi = h[i]
  }
  const span = hi - lo > 1e-6 ? hi - lo : 1
  for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) / span
  const range = slopeRange(size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = x + y * size
      const du = (h[wrapI(x + 1, size) + y * size] - h[wrapI(x - 1, size) + y * size]) * 0.5 * size
      const dv = (h[x + wrapI(y + 1, size) * size] - h[x + wrapI(y - 1, size) * size]) * 0.5 * size
      data[i * 4] = Math.round(255 * clamp01(0.5 + du / range * 0.5))
      data[i * 4 + 1] = Math.round(255 * clamp01(0.5 + dv / range * 0.5))
      data[i * 4 + 2] = Math.round(255 * h[i])
      data[i * 4 + 3] = Math.round(255 * clamp01(aux[i]))
    }
  }
  return { size, data }
}

/**
 * A 2/2 twill of round yarns, `YARNS` each way over the tile: warp along v, weft along u. Each yarn has its own
 * thickness and tone (slub), twisted fibres show as fine diagonal ridges, and loose fibres as streaks along the yarn.
 */
export const WEAVE = { yarns: 16, gap: 0.16, twist: 3, fuzz: 0.07, slub: 0.22 }

export function weaveTile(size: number, seed = 5101): TileData {
  const rng = makeRng(seed)
  const n = WEAVE.yarns
  const cell = size / n
  const warpTone = new Float32Array(n), weftTone = new Float32Array(n)
  const warpThick = new Float32Array(n), weftThick = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    warpTone[i] = rng()
    weftTone[i] = rng()
    warpThick[i] = 1 - WEAVE.slub * rng()
    weftThick[i] = 1 - WEAVE.slub * rng()
  }
  const fibreA = new Lattice(n * 8, rng), fibreB = new Lattice(n * 8, rng)
  const slubL = new Lattice(4, rng)
  const h = new Float32Array(size * size), aux = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = Math.floor(x / cell), j = Math.floor(y / cell)
      const fx = x / cell - i, fy = y / cell - j
      const warpOver = (i + j) % 4 < 2
      // round yarn cross sections with a gap between neighbours
      const across = warpOver ? fx : fy
      const r = (Math.abs(across - 0.5) * 2) / (warpOver ? warpThick[i] : weftThick[j])
      const round = r < 1 ? Math.sqrt(1 - r * r) : 0
      const body = sstep(1, 1 - WEAVE.gap * 2, r)
      // a float rises over two crossings and dives under at its ends
      const along = warpOver ? (((i + j) % 4) + fy) / 2 : (((i + j + 2) % 4) + fx) / 2
      const arch = Math.sin(Math.PI * clamp01(along))
      // twisted fibres: fine diagonal ridges across the yarn
      const t = (warpOver ? fx + fy * 0.55 : fy + fx * 0.55) * WEAVE.twist
      const twist = Math.sin(t * Math.PI * 2) * 0.5 + 0.5
      const u = x / size, v = y / size
      const fuzz = warpOver ? fibreA.at(u, v * 0.2) : fibreB.at(u * 0.2, v)
      h[x + y * size] = body * (0.45 * round + 0.35 * arch + 0.08 * twist) + WEAVE.fuzz * (fuzz - 0.5)
      const tone = warpOver ? warpTone[i] : weftTone[j]
      aux[x + y * size] = 0.5 + 0.3 * (tone - 0.5) + 0.25 * (slubL.at(u, v) - 0.5) - 0.18 * (1 - body)
    }
  }
  return pack(size, h, aux)
}

/**
 * Pebbled hide: raised grain cells (a seamless Voronoi of `CELLS` jittered points a side) with pores, and a few long
 * soft creases of wear that wander across them. A = crease.
 */
export const LEATHER = { cells: 22, pores: 0.004, creases: 3 }

export function leatherTile(size: number, seed = 6203): TileData {
  const rng = makeRng(seed)
  const c = LEATHER.cells
  const px = new Float32Array(c * c), py = new Float32Array(c * c), pr = new Float32Array(c * c)
  for (let k = 0; k < c * c; k++) {
    px[k] = 0.15 + 0.7 * rng()
    py[k] = 0.15 + 0.7 * rng()
    pr[k] = rng()
  }
  // creases: |sin| of a wavy periodic line with whole-number frequencies, so it wraps
  const cr: number[] = []
  for (let k = 0; k < LEATHER.creases; k++) {
    const a = 1 + Math.floor(rng() * 3), b = Math.floor(rng() * 4) - 1
    const wa = Math.floor(rng() * 3) + 1, wb = Math.floor(rng() * 3) + 1
    cr.push(a, b, wa, wb, rng() * 6.283, rng() * 6.283, 0.25 + 0.45 * rng())
  }
  const soft = new Lattice(6, rng), pore = new Lattice(Math.round(size / 3), rng)
  const h = new Float32Array(size * size), aux = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * c, v = y / size * c
      const ci = Math.floor(u), cj = Math.floor(v)
      let f1 = 9, f2 = 9, own = 0
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const k = wrapI(ci + di, c) + wrapI(cj + dj, c) * c
          const dx = ci + di + px[k] - u, dy = cj + dj + py[k] - v
          const d = Math.sqrt(dx * dx + dy * dy)
          if (d < f1) {
            f2 = f1
            f1 = d
            own = pr[k]
          } else if (d < f2) f2 = d
        }
      }
      const ridge = sstep(0, 0.32, f2 - f1)
      const top = ridge * (0.82 + 0.18 * own) * (1 - 0.25 * f1)
      const tu = x / size, tv = y / size
      let crease = 0
      for (let k = 0; k < cr.length; k += 7) {
        const w = Math.sin(6.2832 * (cr[k] * tu + cr[k + 1] * tv) + cr[k + 4] + 0.9 * Math.sin(6.2832 * (cr[k + 2] * tu - cr[k + 3] * tv) + cr[k + 5]))
        crease = Math.max(crease, (1 - sstep(0, 0.09, Math.abs(w))) * cr[k + 6])
      }
      const dot = pore.at(tu, tv) > 1 - LEATHER.pores * 30 ? 1 : 0
      h[x + y * size] = top * 0.8 + 0.15 * soft.at(tu, tv) - 0.2 * crease - 0.25 * dot * ridge
      aux[x + y * size] = clamp01(crease * 0.8 + 0.2 * (1 - ridge))
    }
  }
  return pack(size, h, aux)
}

/**
 * Worked steel: fine brushing along u, scratches (mostly near the brushing's angle, some across), and a few small
 * dents with a raised lip. A = how deep a scratch or dent goes, for brighter, rougher lines.
 */
export const METAL = { scratches: 150, dents: 12, brush: 0.14 }

export function metalTile(size: number, seed = 7307): TileData {
  const rng = makeRng(seed)
  const brushA = new Lattice(size / 2, rng), brushB = new Lattice(size / 8, rng)
  const h = new Float32Array(size * size), aux = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      // stretched 64x along u: long hairlines
      const b = 0.6 * brushA.at(u, v, 1 / 64) + 0.4 * brushB.at(u, v, 1 / 16)
      h[x + y * size] = 0.75 + METAL.brush * (b - 0.5)
    }
  }
  const groove = (cx: number, cy: number, depth: number, width: number): void => {
    const r = Math.ceil(width + 1)
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        const fx = cx + ox, fy = cy + oy
        const xi = Math.round(fx), yi = Math.round(fy)
        const dx = xi - cx, dy = yi - cy
        const d = Math.sqrt(dx * dx + dy * dy) / width
        if (d >= 1.6) continue
        const i = wrapI(xi, size) + wrapI(yi, size) * size
        // a V groove with the metal pushed up at its sides
        const cut = d < 1 ? (1 - d) * depth : -(1.6 - d) * depth * 0.18
        if (cut > 0) {
          h[i] = Math.min(h[i], 0.75 - cut)
          aux[i] = Math.max(aux[i], (1 - d) * depth * 1.6)
        } else h[i] -= cut * 0.5
      }
    }
  }
  for (let s = 0; s < METAL.scratches; s++) {
    const ang = rng() < 0.7 ? (rng() - 0.5) * 0.7 : rng() * Math.PI
    const len = size * (0.04 + 0.35 * rng() * rng())
    const depth = 0.12 + 0.45 * rng() * rng()
    const width = 0.55 + 1.1 * rng()
    let cx = rng() * size, cy = rng() * size
    const dx = Math.cos(ang), dy = Math.sin(ang)
    const bow = (rng() - 0.5) * 0.004
    for (let t = 0; t < len; t += 0.5) {
      // fades in and out at its ends, as a scratch does
      const k = Math.sin(Math.PI * t / len)
      groove(cx, cy, depth * (0.35 + 0.65 * k), width * (0.6 + 0.4 * k))
      cx += 0.5 * (dx - dy * bow * t)
      cy += 0.5 * (dy + dx * bow * t)
    }
  }
  for (let d = 0; d < METAL.dents; d++) {
    const cx = rng() * size, cy = rng() * size, rad = size * (0.006 + 0.016 * rng()), depth = 0.05 + 0.12 * rng()
    const r = Math.ceil(rad * 1.5)
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        const q = Math.sqrt(ox * ox + oy * oy) / rad
        if (q > 1.5) continue
        const i = wrapI(Math.round(cx) + ox, size) + wrapI(Math.round(cy) + oy, size) * size
        h[i] -= q < 1 ? depth * (1 - q * q) : -depth * 0.25 * (1.5 - q) * 2
        if (q < 1) aux[i] = Math.max(aux[i], 0.35 * (1 - q))
      }
    }
  }
  return pack(size, h, aux)
}

/** Four soft seamless noises: R tone, G grime / scuff, B the jagged stop of worn edges (finer), A dust. */
export function macroTile(size: number, seed = 8461): TileData {
  const rng = makeRng(seed)
  const layers = (periods: number[]) => periods.map((p) => new Lattice(p, rng))
  const R = layers([3, 6, 12]), G = layers([4, 8, 16, 32]), B = layers([16, 32, 64]), A = layers([2, 5, 10])
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = (x + y * size) * 4
      data[i] = Math.round(255 * clamp01(fbm(R, u, v)))
      data[i + 1] = Math.round(255 * clamp01((fbm(G, u, v) - 0.5) * 1.6 + 0.5))
      data[i + 2] = Math.round(255 * clamp01((fbm(B, u, v) - 0.5) * 1.8 + 0.5))
      data[i + 3] = Math.round(255 * clamp01(fbm(A, u, v)))
    }
  }
  return { size, data }
}

/** A tile as a texture: repeating, mipmapped (the detail fades into its average far off), linear. */
export function toTexture(t: TileData, name: string): THREE.DataTexture {
  const tex = new THREE.DataTexture(t.data, t.size, t.size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = name
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

export interface DetailMaps {
  weave: THREE.DataTexture
  leather: THREE.DataTexture
  metal: THREE.DataTexture
  macro: THREE.DataTexture
  /** pixels a side of the three detail tiles */
  size: number
  dispose(): void
}

/** Every map once, `size` pixels a side (256 on phones, 512 otherwise); the macro tile is always 128. */
export function makeMaps(size: number): DetailMaps {
  const weave = toTexture(weaveTile(size), 'lpca-weave')
  const leather = toTexture(leatherTile(size), 'lpca-leather')
  const metal = toTexture(metalTile(size), 'lpca-metal')
  const macro = toTexture(macroTile(128), 'lpca-macro')
  return {
    weave, leather, metal, macro, size,
    dispose() {
      weave.dispose()
      leather.dispose()
      metal.dispose()
      macro.dispose()
    },
  }
}
