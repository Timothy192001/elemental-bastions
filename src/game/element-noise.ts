// The procedural pictures the elements share (moved here from Trial 2's water so that every mode's water, ice, dust
// and broken ground read the same one): made once on the device, no file to load.
import * as THREE from 'three'
import { mulberry } from './bending-world.ts'

/** Tileable value noise, `n` cells across the picture. */
function rolling(size: number, n: number, rnd: () => number): Float32Array {
  const lat = Float32Array.from({ length: n * n }, rnd)
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * n, iy = Math.floor(gy), fy = gy - iy, v = fy * fy * (3 - 2 * fy)
    const r0 = iy * n, r1 = ((iy + 1) % n) * n
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * n, ix = Math.floor(gx), fx = gx - ix, u = fx * fx * (3 - 2 * fx), jx = (ix + 1) % n
      const a = lat[r0 + ix], b = lat[r0 + jx], c = lat[r1 + ix], d = lat[r1 + jx]
      out[y * size + x] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
    }
  }
  return out
}

/** Tileable cells: 0 on the borders between them, growing toward their middles; `wx` / `wy` bend the borders. */
function cells(size: number, n: number, rnd: () => number, wx?: Float32Array, wy?: Float32Array): Float32Array {
  const px = Float32Array.from({ length: n * n }, () => 0.08 + rnd() * 0.84)
  const py = Float32Array.from({ length: n * n }, () => 0.08 + rnd() * 0.84)
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const q = y * size + x
      const gx = (x / size + (wx ? wx[q] : 0)) * n, gy = (y / size + (wy ? wy[q] : 0)) * n
      const ix = Math.floor(gx), iy = Math.floor(gy)
      let f1 = 9, f2 = 9
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = ((iy + j + n) % n) * n + ((ix + i + n) % n)
          const d = Math.hypot(ix + i + px[k] - gx, iy + j + py[k] - gy)
          if (d < f1) { f2 = f1; f1 = d } else if (d < f2) f2 = d
        }
      }
      out[q] = f2 - f1
    }
  }
  return out
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

export function picture(size: number, data: Uint8Array<ArrayBuffer>, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 2
  t.needsUpdate = true
  return t
}

/**
 * Tileable: R / G = the slope of a rolling noise (ripples), B = its height, A = sea foam: 1 where it lies thick, torn
 * fringes and holes below that, so a falling threshold goes from a few flecks over drifting lace to a white cover.
 */
export function waterNoise(size = 128): THREE.DataTexture {
  const rnd = mulberry(4711)
  const mix = (parts: readonly (readonly [number, number])[]): Float32Array => {
    const out = new Float32Array(size * size)
    let sum = 0
    for (const [n, amp] of parts) {
      const r = rolling(size, n, rnd)
      sum += amp
      for (let i = 0; i < out.length; i++) out[i] += r[i] * amp
    }
    for (let i = 0; i < out.length; i++) out[i] /= sum
    return out
  }
  const h = mix([[4, 1], [8, 0.62], [16, 0.36], [32, 0.2]])
  const bend = (): Float32Array => mix([[4, 0.65], [9, 0.35]]).map((v) => (v - 0.5) * 0.17)
  const wx = bend(), wy = bend()
  const c5 = cells(size, 5, rnd, wx, wy), c10 = cells(size, 10, rnd, wx, wy), c21 = cells(size, 21, rnd, wx, wy)
  const foam = new Float32Array(size * size)
  let lo = 9, hi = -9
  for (let i = 0; i < foam.length; i++) {
    const f = 0.5 * (1 - clamp01(c5[i] * 1.7)) + 0.3 * (1 - clamp01(c10[i] * 1.7)) + 0.2 * (1 - clamp01(c21[i] * 1.6))
    foam[i] = f * (0.35 + 1.15 * clamp01((h[i] - 0.3) / 0.4))
    lo = Math.min(lo, foam[i])
    hi = Math.max(hi, foam[i])
  }
  const data = new Uint8Array(size * size * 4)
  const byte = (v: number): number => Math.round(clamp01(v) * 255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const dx = h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)]
      const dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]
      data[i * 4] = byte(0.5 + dx * 3.4)
      data[i * 4 + 1] = byte(0.5 + dy * 3.4)
      data[i * 4 + 2] = byte((h[i] - 0.5) * 1.7 + 0.5)
      data[i * 4 + 3] = byte((foam[i] - lo) / (hi - lo))
    }
  }
  return picture(size, data, true)
}

let shared: THREE.DataTexture | null = null
/** `waterNoise`, made the first time somebody asks and then shared by every element's shaders. */
export function elementNoise(): THREE.DataTexture {
  return (shared ??= waterNoise())
}
