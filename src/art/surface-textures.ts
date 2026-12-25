import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

export type SurfaceKind = 'flagstone' | 'ashlar' | 'timber' | 'forged'

const size = 512
const tau = 2 * Math.PI
const wrap = (n: number, period: number) => n - period * Math.floor(n / period)
const ramp = (n: number) => Math.max(0, Math.min(1, n))
const smooth = (x: number) => x * x * (3 - 2 * x)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// The lattice wraps before interpolation, including negative offsets from warped UVs.
function field(seed: number) {
  const values = Float32Array.from({ length: size * size }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  })
  function noise(u: number, v: number, cols: number, rows = cols) {
    const x = wrap(u, 1) * cols, y = wrap(v, 1) * rows
    const a = Math.floor(x), b = Math.floor(y)
    const right = (a + 1) % cols, lower = (b + 1) % rows
    const t = smooth(x - a)
    return mix(
      mix(values[a + b * size], values[right + b * size], t),
      mix(values[a + lower * size], values[right + lower * size], t),
      smooth(y - b),
    ) - .5
  }
  return { noise, values }
}

function texture(pixels: ImageData, color = false): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  canvas.getContext('2d')!.putImageData(pixels, 0, 0)
  const map = new CanvasTexture(canvas)
  map.wrapS = map.wrapT = RepeatWrapping
  if (color) map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

/**
 * One seamless set for MeshStandardMaterial, e.g. { ...surfaceTextures('timber', 7) }.
 * Generate once per material. The caller owns all three maps and their disposal.
 */
export function surfaceTextures(kind: SurfaceKind, seed = 71) {
  const { noise, values } = field(seed)
  const color = new ImageData(size, size)
  const normal = new ImageData(size, size)
  const rough = new ImageData(size, size)
  const height = new Float32Array(size * size)

  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = x + y * size
    const u = (x + .5) / size, v = (y + .5) / size
    const grit = values[i] - .5
    const cloud = noise(u, v, 5) + .6 * noise(u, v, 13)
    const flake = noise(u, v, 42) + .6 * noise(u, v, 118)
    let r: number, g: number, b: number, relief: number, roughness: number

    if (kind === 'timber') {
      const plank = wrap(v * 8 + .35, 8)
      const board = Math.floor(plank)
      const across = wrap(plank, 1) - .5
      const seam = ramp((.49 - Math.abs(across)) * 21)
      const bias = values[800 + board] - .5
      // Growth lines bend around one elliptical knot per plank.
      const dx = wrap(u + values[910 + board], 1) - .5
      const dy = across - bias * .45
      const knot = Math.sqrt(12 * dx * dx + dy * dy)
      const warp = noise(u, v, 4, 24) * .13 + noise(u, v, 10, 56) * .036
      const phase = across + warp + .18 * Math.exp(-9 * knot * knot) * Math.tanh(24 * dy)
      const ring = Math.pow(.5 + .5 * Math.sin(tau * (12 * phase + bias)), 5)
      const heart = ramp(1 - 7 * knot) * (.72 + .28 * Math.cos(100 * knot))
      const fiber = noise(u, v + warp * .035, 11, 280)
      const tone = 28 * bias + 32 * cloud + 48 * fiber - 32 * ring - 72 * heart + 12 * grit
      r = mix(42, 153 + tone, seam)
      g = mix(24, 87 + tone * .78, seam)
      b = mix(19, 47 + tone * .5, seam)
      relief = seam * (1.8 + .16 * fiber - .14 * ring - .45 * heart + .07 * grit)
      roughness = .89 - seam * .24 + .12 * fiber + .11 * ring + .09 * heart
    } else if (kind === 'forged') {
      // Offset rows of shallow overlapping hammer blows with raised lips.
      const px = u * 19 + .32 * flake, py = v * 19 + .25 * cloud
      let dent = 0, lip = 0
      for (let j = Math.floor(py) - 1; j <= Math.floor(py) + 1; j++) {
        for (let k = Math.floor(px) - 1; k <= Math.floor(px) + 1; k++) {
          const cell = wrap(k, 19) + 19 * wrap(j, 19)
          const dx = px - k - .2 - .6 * values[cell]
          const dy = py - j - .2 - .6 * values[cell + 400]
          const d = (dx * dx + 1.24 * dy * dy) / (.22 + .26 * values[cell + 800])
          dent = Math.max(dent, ramp(1 - d))
          lip = Math.max(lip, ramp(1 - 5 * Math.abs(d - 1)))
        }
      }
      const scratch = ramp((noise(u, v + u, 18, 250) - .31) * 7)
      const oxide = ramp((cloud + .4 * flake - .25) * 3)
      const steel = 93 + 22 * flake + 13 * grit - 15 * dent + 11 * lip + 21 * scratch
      r = steel + 29 * oxide
      g = steel + 8 - 13 * oxide
      b = steel + 18 - 40 * oxide
      relief = .14 * lip - 1.32 * dent + .28 * cloud + .07 * grit - .18 * scratch
      roughness = .43 + .26 * oxide + .15 * dent - .12 * lip + .08 * flake - .08 * scratch
    } else {
      const sand = kind === 'flagstone'
      const rows = sand ? 5 : 8
      const warp = sand ? 7 * cloud + 3 * flake : flake
      const fy = (y + .5 + warp + 17) * rows / size
      const course = wrap(Math.floor(fy), rows)
      const cols = sand ? 4 + course % 2 : 3
      const fx = (x + .5 + warp) * cols / size + (sand ? values[400 + course] : .5 * (course % 2))
      const bias = values[700 + course * 8 + wrap(Math.floor(fx), cols)] - .5
      const dx = (.5 - Math.abs(wrap(fx, 1) - .5)) * size / cols
      const dy = (.5 - Math.abs(wrap(fy, 1) - .5)) * size / rows
      const edge = Math.min(dx, dy, (dx + dy) * .71 - (sand ? 5 : 2)) + flake * 2 + grit
      const face = smooth(ramp((edge - .7) / (sand ? 4 : 3)))
      const groove = sand ? 0 : ramp(1 - Math.abs(edge - 8) * .74)
      const chisel = sand ? 0 : ramp((edge - 9) / 3) * Math.sin(tau * (v * 90 + 9 * u + cloud))
      const tone = 27 * cloud + 28 * flake + 21 * grit + 34 * bias - 21 * groove + 5 * chisel
      const joint = 29 * grit + 17 * flake
      r = mix((sand ? 133 : 57) + joint, (sand ? 210 : 145) + tone, face)
      g = mix((sand ? 102 : 52) + joint, (sand ? 174 : 137) + tone, face)
      b = mix((sand ? 67 : 49) + joint, (sand ? 121 : 122) + tone, face)
      relief = face * (2.7 + .55 * bias - .42 * groove + .09 * chisel) + .44 * flake + .18 * grit
      roughness = .94 - face * .19 + .09 * flake + .05 * grit + .09 * groove
    }
    height[i] = relief
    const p = i * 4
    color.data[p] = r
    color.data[p + 1] = g
    color.data[p + 2] = b
    rough.data[p] = rough.data[p + 1] = rough.data[p + 2] = roughness * 255
    color.data[p + 3] = rough.data[p + 3] = 255
  }

  // Central differences across the seam. Canvas rows run opposite to texture V.
  const at = (x: number, y: number) => height[wrap(x, size) + wrap(y, size) * size]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * .5
    const dy = (at(x, y + 1) - at(x, y - 1)) * .5
    const scale = 127.5 / Math.sqrt(1 + dx * dx + dy * dy)
    const p = 4 * (x + y * size)
    normal.data[p] = 127.5 + dx * scale
    normal.data[p + 1] = 127.5 + dy * scale
    normal.data[p + 2] = 127.5 + scale
    normal.data[p + 3] = 255
  }
  return { map: texture(color, true), normalMap: texture(normal), roughnessMap: texture(rough) }
}
