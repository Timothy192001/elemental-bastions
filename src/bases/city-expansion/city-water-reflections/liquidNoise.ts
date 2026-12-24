// The one small picture every liquid is drawn from, made on the device. R, G: slope of a rolling noise; B: its height;
// A: how far from the nearest border between cells (0 on it): caustics, ice cracks and the seams of the crust.
import * as THREE from 'three'
import { clamp, makeRng } from '../../core/index.ts'

export const NOISE_SIZE = 128

function rolling(size: number, n: number, rng: () => number): Float32Array {
  const grid = Float32Array.from({ length: n * n }, rng)
  const out = new Float32Array(size * size)
  const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10)
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * n
    const iy = Math.floor(gy)
    const v = ease(gy - iy)
    const r0 = iy * n
    const r1 = ((iy + 1) % n) * n
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * n
      const ix = Math.floor(gx)
      const u = ease(gx - ix)
      const jx = (ix + 1) % n
      const top = grid[r0 + ix] + (grid[r0 + jx] - grid[r0 + ix]) * u
      const low = grid[r1 + ix] + (grid[r1 + jx] - grid[r1 + ix]) * u
      out[y * size + x] = top + (low - top) * v
    }
  }
  return out
}

/** The picture's bytes (RGBA). Tiles both ways, the same every time. */
export function liquidNoiseBytes(size = NOISE_SIZE): Uint8Array<ArrayBuffer> {
  const rng = makeRng(90210)
  const height = new Float32Array(size * size)
  for (const [n, amp] of [[4, 0.46], [8, 0.27], [16, 0.17], [32, 0.1]] as const) {
    const layer = rolling(size, n, rng)
    for (let i = 0; i < height.length; i++) height[i] += layer[i] * amp
  }
  const bendX = rolling(size, 7, rng)
  const bendY = rolling(size, 7, rng)
  const n = 6
  const points = Array.from({ length: n * n }, () => [0.12 + rng() * 0.76, 0.12 + rng() * 0.76] as const)
  const data = new Uint8Array(size * size * 4)
  const byte = (v: number): number => Math.round(clamp(v, 0, 1) * 255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const dx = height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)]
      const dy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]
      const gx = (x / size) * n + (bendX[i] - 0.5) * 0.7
      const gy = (y / size) * n + (bendY[i] - 0.5) * 0.7
      const cx = Math.floor(gx)
      const cy = Math.floor(gy)
      let near = 9
      let next = 9
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const p = points[((cy + b + n) % n) * n + ((cx + a + n) % n)]
          const d = Math.hypot(cx + a + p[0] - gx, cy + b + p[1] - gy)
          if (d < near) {
            next = near
            near = d
          } else if (d < next) next = d
        }
      }
      data[i * 4] = byte(0.5 + dx * 4)
      data[i * 4 + 1] = byte(0.5 + dy * 4)
      data[i * 4 + 2] = byte((height[i] - 0.5) * 1.8 + 0.5)
      data[i * 4 + 3] = byte((next - near) * 1.25)
    }
  }
  return data
}

let bytes: Uint8Array<ArrayBuffer> | null = null

export function liquidNoiseTexture(anisotropy: number): THREE.DataTexture {
  bytes ??= liquidNoiseBytes()
  const t = new THREE.DataTexture(bytes, NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat)
  t.name = 'eb-liquid-noise'
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = anisotropy
  t.needsUpdate = true
  return t
}
