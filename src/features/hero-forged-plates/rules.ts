// The surface of forged gear as numbers and as one small picture: shallow hammer blows, tarnish and scratches. Pure: no DOM
// and no shader, so a test can look at it. README.md.
import { makeRng } from '../../bases/core/index.ts'

/** Pixels along one side of the picture, and how many hammer blows lie along it. Both wrap round. */
export const SIZE = 256
export const BLOWS = 10
/** The steepest slope the picture can hold (rise over run). */
export const STEEP = 0.5

/** What each of the gear's four surfaces takes of it, in the order of `SLOT` (leather, metal, lacquer, cord).
 *  `tile`: metres one picture covers. `relief`: how deep (below nothing: the blows stand out, which is the grain of leather).
 *  `rough`: the roughness of a clean place, and what tarnish adds. `clean`: the share of its colour a
 *  clean place keeps (steel is no mirror of the sky). `tone`: how much darker tarnish and hollows are.
 *  `scratch`: how much a scratch shows. */
export const LOOKS = [
  { tile: 0.034, relief: -0.55, rough: [0.6, 0.2], clean: 1.04, tone: 0.34, scratch: 0.1 },
  { tile: 0.19, relief: 0.4, rough: [0.38, 0.26], clean: 0.74, tone: 0.62, scratch: 0.55 },
  { tile: 0.21, relief: 0.2, rough: [0.4, 0.2], clean: 0.84, tone: 0.24, scratch: 0.35 },
  { tile: 0.02, relief: -0.5, rough: [0.84, 0.08], clean: 1, tone: 0.3, scratch: 0 },
] as const

/** What a plate reflects of sun and sky keeps its own strength up to `from` and comes no nearer than `most` (linear, before the camera's
 *  exposure): above it a plate would turn to plain white and light up the air round it. */
export const SHINE = { from: 0.22, most: 0.55 } as const

/** From this many metres a pixel the blows begin to run together, and from there they are only roughness. */
export const FAR = { from: 0.002, to: 0.011, rough: 0.14 } as const

const smooth = (x: number): number => x * x * (3 - 2 * x)

/** Smooth noise of 0..1 that repeats after `cells` in both directions. */
function cloud(rand: () => number, cells: number): (u: number, v: number) => number {
  const at = Float32Array.from({ length: cells * cells }, rand)
  return (u, v) => {
    const x = u * cells
    const y = v * cells
    const i = Math.floor(x)
    const j = Math.floor(y)
    const s = smooth(x - i)
    const t = smooth(y - j)
    const a = i % cells
    const b = (i + 1) % cells
    const c = (j % cells) * cells
    const d = ((j + 1) % cells) * cells
    return (at[a + c] * (1 - s) + at[b + c] * s) * (1 - t) + (at[a + d] * (1 - s) + at[b + d] * s) * t
  }
}

/** The picture, four bytes a pixel: the slope along u and v (128 = level), tarnish, scratches. */
export function forgedPicture(seed = 4177): Uint8Array<ArrayBuffer> {
  const rand = makeRng(seed)
  const n = BLOWS
  const px = Float32Array.from({ length: n * n }, () => 0.18 + rand() * 0.64)
  const py = Float32Array.from({ length: n * n }, () => 0.18 + rand() * 0.64)
  const wide = Float32Array.from({ length: n * n }, () => 0.62 + rand() * 0.3)
  const height = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = ((x + 0.5) / SIZE) * n
      const v = ((y + 0.5) / SIZE) * n
      const i = Math.floor(u)
      const j = Math.floor(v)
      // (each blow is a shallow bowl; where two meet, both count, so that no ridge is sharper than a pixel)
      let sum = 0
      for (let b = j - 1; b <= j + 1; b++) {
        for (let a = i - 1; a <= i + 1; a++) {
          const k = ((a + n) % n) + ((b + n) % n) * n
          const dx = u - a - px[k]
          const dy = v - b - py[k]
          const d = (dx * dx + dy * dy) / (wide[k] * wide[k])
          if (d < 1) sum += (1 - d) * (1 - d)
        }
      }
      height[x + y * SIZE] = -sum / (1 + 0.55 * sum) / n
    }
  }

  const scratches = new Float32Array(SIZE * SIZE)
  for (let s = 0; s < 46; s++) {
    let x = rand() * SIZE
    let y = rand() * SIZE
    let way = rand() * Math.PI * 2
    const turn = (rand() - 0.5) * 0.012
    const long = 18 + rand() * 80
    const deep = 0.35 + rand() * 0.65
    for (let t = 0; t < long; t++) {
      const k = (Math.floor(x + SIZE * 2) % SIZE) + (Math.floor(y + SIZE * 2) % SIZE) * SIZE
      scratches[k] = Math.max(scratches[k], deep * Math.sin(((t + 0.5) / long) * Math.PI))
      x = (x + Math.cos(way) + SIZE) % SIZE
      y = (y + Math.sin(way) + SIZE) % SIZE
      way += turn
    }
  }

  const broad = cloud(rand, 4)
  const mid = cloud(rand, 11)
  const fine = cloud(rand, 37)
  const out = new Uint8Array(SIZE * SIZE * 4)
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)))
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const k = x + y * SIZE
      const right = height[((x + 1) % SIZE) + y * SIZE]
      const left = height[((x + SIZE - 1) % SIZE) + y * SIZE]
      const down = height[x + ((y + 1) % SIZE) * SIZE]
      const up = height[x + ((y + SIZE - 1) % SIZE) * SIZE]
      const u = (x + 0.5) / SIZE
      const v = (y + 0.5) / SIZE
      const stain = 0.5 * broad(u, v) + 0.32 * mid(u, v) + 0.18 * fine(u, v)
      // tarnish stays where a cloth does not reach: in the bowls
      const hollow = -height[k] * n
      out[k * 4] = byte(0.5 + ((right - left) * SIZE) / 2 / STEEP / 2)
      out[k * 4 + 1] = byte(0.5 + ((down - up) * SIZE) / 2 / STEEP / 2)
      out[k * 4 + 2] = byte(smooth(Math.max(0, Math.min(1, (stain - 0.3) * 2.2))) * 0.7 + hollow * 0.3)
      out[k * 4 + 3] = byte(scratches[k])
    }
  }
  return out
}

/** What is left of a reflection this strong: the same as in the shader. */
export const shine = (v: number): number => (v <= SHINE.from ? v : SHINE.from + (SHINE.most - SHINE.from) * (1 - Math.exp(-(v - SHINE.from) / (SHINE.most - SHINE.from))))
