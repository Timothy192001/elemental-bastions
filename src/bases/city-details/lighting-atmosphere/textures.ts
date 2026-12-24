// Textures made at load, from a seed: the soft noise that smoke, flame, mist and light beams are drawn with,
// and matching colour / normal / roughness maps for the fixtures. Plain bytes, so they also work in node.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'

/** Tileable value noise, several octaves, 0..1. */
function tileNoise(seed: number, cells: number, octaves: number): (u: number, v: number) => number {
  const rnd = makeRng(seed)
  const grids = Array.from({ length: octaves }, (_, o) => {
    const n = cells << o
    return { n, v: Float32Array.from({ length: n * n }, () => rnd()) }
  })
  const smooth = (t: number): number => t * t * (3 - 2 * t)
  return (u, v) => {
    let sum = 0
    let amp = 0.5
    let all = 0
    for (const { n, v: g } of grids) {
      const x = (u - Math.floor(u)) * n
      const y = (v - Math.floor(v)) * n
      const x0 = Math.floor(x) % n
      const y0 = Math.floor(y) % n
      const x1 = (x0 + 1) % n
      const y1 = (y0 + 1) % n
      const fx = smooth(x - Math.floor(x))
      const fy = smooth(y - Math.floor(y))
      const top = g[y0 * n + x0] * (1 - fx) + g[y0 * n + x1] * fx
      const low = g[y1 * n + x0] * (1 - fx) + g[y1 * n + x1] * fx
      sum += (top * (1 - fy) + low * fy) * amp
      all += amp
      amp *= 0.5
    }
    return sum / all
  }
}

function texture(data: Uint8Array<ArrayBuffer>, size: number, color: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

/** R: billows, G: finer billows, B: long soft streaks along v, A: full. */
export function airNoise(seed: number): THREE.DataTexture {
  const size = 128
  const a = tileNoise(seed, 4, 5)
  const b = tileNoise(seed + 1, 8, 4)
  const c = tileNoise(seed + 2, 16, 2)
  const px = new Uint8Array(size * size * 4)
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      const u = x / size
      const v = y / size
      px[i] = a(u, v) * 255
      px[i + 1] = b(u, v) * 255
      px[i + 2] = c(u, v * 0.125) * 255
      px[i + 3] = 255
    }
  }
  return texture(px, size, false)
}

export interface SurfaceMaps {
  map: THREE.DataTexture
  normalMap: THREE.DataTexture
  roughnessMap: THREE.DataTexture
}

/** One tile covers this many metres on the fixtures. */
export const TILE = 1.1

/** Dressed stone (grain, chisel marks, chips, laid in courses if asked) or forged metal (hammer marks, scale, rust in the low spots). */
export function surfaceMaps(kind: 'stone' | 'courses' | 'metal', hex: number, seed: number, size = 256): SurfaceMaps {
  const broad = tileNoise(seed, 3, 4)
  const grain = tileNoise(seed + 11, 32, 3)
  const dents = tileNoise(seed + 23, kind === 'metal' ? 12 : 9, 2)
  const base = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
  const height = new Float32Array(size * size)
  const joint = new Float32Array(size * size)
  const tone = new Float32Array(size * size)
  const rows = 4
  const rnd = makeRng(seed + 31)
  const blocks = Array.from({ length: rows * 2 }, () => rnd())
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const u = x / size
      const v = y / size
      const g = grain(u, v)
      const d = dents(u, v)
      let h = kind === 'metal' ? Math.abs(d - 0.5) * 1.3 + g * 0.18 : broad(u, v) * 0.5 + g * 0.3 + Math.max(0, d - 0.35) * 0.5
      if (kind === 'courses') {
        // running bond, the joints a little ragged
        const wob = (broad(u, v) - 0.5) * 0.05
        const r = (v + wob) * rows
        const row = ((Math.floor(r) % rows) + rows) % rows
        const c = (u + wob) * 2 + (row % 2) * 0.5
        const col = ((Math.floor(c) % 2) + 2) % 2
        const e = Math.min((r - Math.floor(r)) / rows, (Math.ceil(r) - r) / rows, (c - Math.floor(c)) / 2, (Math.ceil(c) - c) / 2)
        const j = 1 - Math.min(1, Math.max(0, (e - 0.008) / 0.018))
        joint[i] = j
        tone[i] = (blocks[row * 2 + col] - 0.5) * 0.28
        h = h * (1 - j * 0.6) + (blocks[row * 2 + col] - 0.5) * 0.15 - j * 0.9
      }
      height[i] = h
    }
  }
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)]
  const col = new Uint8Array(size * size * 4)
  const nor = new Uint8Array(size * size * 4)
  const rough = new Uint8Array(size * size * 4)
  const bump = ((kind === 'metal' ? 2.2 : 3.4) * size) / 256
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const o = i * 4
      const h = height[i]
      const wide = broad(x / size, y / size) - 0.5
      const shade = (kind === 'metal' ? 0.8 + h * 0.5 : 0.78 + h * 0.34) + wide * 0.35 + tone[i] - joint[i] * 0.3
      // rust gathers on the metal, warm lichen and damp on the stone
      const warm = kind === 'metal' ? Math.max(0, wide + 0.02) * 1.5 : wide * 0.22
      col[o] = Math.min(255, Math.max(0, base[0] * shade * (1 + warm)))
      col[o + 1] = Math.min(255, Math.max(0, base[1] * shade * (1 + warm * 0.25)))
      col[o + 2] = Math.min(255, Math.max(0, base[2] * shade * (1 - warm * 0.35)))
      col[o + 3] = 255
      const nx = (at(x - 1, y) - at(x + 1, y)) * bump
      const ny = (at(x, y - 1) - at(x, y + 1)) * bump
      const l = 127 / Math.hypot(nx, ny, 1)
      nor[o] = 128 + nx * l
      nor[o + 1] = 128 + ny * l
      nor[o + 2] = 128 + l
      nor[o + 3] = 255
      const r = kind === 'metal' ? 0.42 + Math.max(0, wide) * 1.1 + (1 - h) * 0.12 : 0.95 - h * 0.18
      rough[o] = 255
      rough[o + 1] = Math.min(255, Math.max(60, r * 255))
      rough[o + 2] = 255
      rough[o + 3] = 255
    }
  }
  return { map: texture(col, size, true), normalMap: texture(nor, size, false), roughnessMap: texture(rough, size, false) }
}
