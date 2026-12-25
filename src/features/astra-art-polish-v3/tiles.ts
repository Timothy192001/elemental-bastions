import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { clamp, makeRng } from '../../bases/core/index.ts'

export type Tile = 'earth' | 'block' | 'grain' | 'timber' | 'weave' | 'hide'
const byte = (x: number) => Math.round(255 * clamp(x, 0, 1))
const tau = Math.PI * 2
const joint = (x: number) => Math.abs(x - Math.round(x))

// One linear fetch per surface. RG holds signed slopes, B roughness, A cavity
// visibility. Wrap both the height field and the finite differences at the seam.
export function tile(kind: Tile): DataTexture {
  const n = kind === 'earth' || kind === 'block' ? 256 : 128
  const rng = makeRng(3137 + kind.charCodeAt(0))
  const heights = new Float32Array(n * n)
  const pixels = new Uint8Array(n * n * 4)
  const at = (x: number, y: number) => (x & (n - 1)) + (y & (n - 1)) * n
  const noise = Float32Array.from(heights, () => rng() - 0.5)
  function field(x: number, y: number, scale: number): number {
    const a = Math.floor(x / scale), b = Math.floor(y / scale), mask = n / scale - 1
    const u = x / scale - a, v = y / scale - b
    const l = (a + 1) & mask, t = (b + 1) & mask
    return (noise[at(a,b)] * (1-u) + noise[at(l,b)] * u) * (1-v)
      + (noise[at(a,t)] * (1-u) + noise[at(l,t)] * u) * v
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = at(x, y), u = x / n, v = y / n
    const fine = noise[i], patch = field(x, y, 16), grit = field(x, y, 4)
    let h = fine * 0.13, rough = 0.76, pit = 0
    if (kind === 'earth') {
      const pebble = clamp((grit + fine * 0.19 - 0.19) * 4, 0, 1)
      pit = Math.max(0, -fine - grit) * 0.35 + 0.2 * pebble * (1 - pebble)
      h += pebble * 0.62 + grit * 0.38 + patch * 0.65 - pit
      rough = 0.87 - 0.19 * pebble + 0.18 * patch
    } else if (kind === 'block' || kind === 'grain') {
      // Only cut new courses on walls without existing carved joints.
      const row = v * 8 + grit * 0.045
      const edge = Math.min(joint(row), 2 * joint(u * 4 + Math.floor(row) * 0.5 + grit * 0.025))
      const seam = kind === 'block' ? clamp(1 - edge * 12, 0, 1) : 0
      pit = 0.45 * seam + Math.max(0, -grit - fine - 0.3) * 0.36
      h += 0.43 * grit + 0.63 * patch - seam * 0.8 - pit
      rough = 0.73 + 0.18 * seam + 0.25 * grit
    } else if (kind === 'timber') {
      const rings = Math.sin(tau * (u * 17 + patch * 0.36 + 0.12 * Math.sin(tau * v)))
      const split = Math.pow(0.5 + rings * 0.5, 8) * (0.59 + patch)
      pit = split * 0.34
      h += rings * 0.08 - split * 0.26 + grit * 0.08
      rough = 0.63 + pit + 0.21 * patch
    } else if (kind === 'weave') {
      const warp = Math.cos(tau * 24 * u), weft = Math.cos(tau * 24 * v)
      const over = 0.5 + 0.5 * Math.cos(tau * (12 * u - 12 * v))
      const yarn = warp * over + weft * (1 - over)
      h += yarn * 0.25
      pit = 0.11 * (1 - yarn)
      rough = 0.85 - yarn * 0.1
    } else {
      pit = 0.24 * Math.max(0, 1 - 11 * Math.abs(grit + patch * 0.4))
      h += 0.26 * grit - pit
      rough = 0.58 + patch * 0.28 + pit
    }
    heights[i] = h
    pixels[4*i+2] = byte(rough + fine * 0.12)
    pixels[4*i+3] = byte(1 - pit)
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = 4 * at(x,y)
    pixels[k] = byte(0.5 + 0.5 * (heights[at(x-1,y)] - heights[at(x+1,y)]))
    pixels[k+1] = byte(0.5 + 0.5 * (heights[at(x,y-1)] - heights[at(x,y+1)]))
  }
  const map = new DataTexture(pixels, n, n)
  map.name = 'micro-' + kind
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 2
  map.needsUpdate = true
  return map
}
