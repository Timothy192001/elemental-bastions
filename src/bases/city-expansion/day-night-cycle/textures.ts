// One small tiling noise picture that everything here is drawn with. Made in code, so it also works without a page.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'

export const NOISE_SIZE = 128

/** Tiling cloud noise, 0..1, `cells` lumps across in the coarsest of `octaves` layers. */
function cloud(seed: number, cells: number, octaves: number): Float32Array {
  const n = NOISE_SIZE
  const out = new Float32Array(n * n)
  let amp = 1
  let sum = 0
  for (let o = 0; o < octaves; o++) {
    const c = cells << o
    const r = makeRng(seed + o * 101)
    const g = Float32Array.from({ length: c * c }, () => r())
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const [fx, fy] = [(x / n) * c, (y / n) * c]
        const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
        const [tx, ty] = [fx - ix, fy - iy].map((t) => t * t * (3 - 2 * t))
        const [jx, jy] = [(ix + 1) % c, (iy + 1) % c]
        const top = g[iy * c + ix] * (1 - tx) + g[iy * c + jx] * tx
        const low = g[jy * c + ix] * (1 - tx) + g[jy * c + jx] * tx
        out[y * n + x] += (top * (1 - ty) + low * ty) * amp
      }
    sum += amp
    amp *= 0.55
  }
  // spread to the full range
  let lo = Infinity
  let hi = -Infinity
  for (const v of out) {
    lo = Math.min(lo, v)
    hi = Math.max(hi, v)
  }
  return out.map((v) => (v - lo) / (hi - lo || 1))
}

/** r and g: two soft clouds; b: fine grain; a: coarse grain. */
export function noisePixels(): Uint8Array<ArrayBuffer> {
  const layers = [cloud(11, 4, 5), cloud(23, 5, 4), cloud(37, 32, 2), cloud(53, 12, 3)]
  const out = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4)
  layers.forEach((l, k) => l.forEach((v, i) => (out[i * 4 + k] = Math.round(v * 255))))
  return out
}

let shared: THREE.DataTexture | null = null
let holders = 0

export function holdNoise(): THREE.DataTexture {
  holders++
  if (!shared) {
    shared = new THREE.DataTexture(noisePixels(), NOISE_SIZE, NOISE_SIZE)
    shared.wrapS = shared.wrapT = THREE.RepeatWrapping
    shared.magFilter = THREE.LinearFilter
    shared.minFilter = THREE.LinearMipmapLinearFilter
    shared.generateMipmaps = true
    shared.needsUpdate = true
  }
  return shared
}

export function dropNoise(): void {
  if (--holders > 0) return
  holders = 0
  shared?.dispose()
  shared = null
}
