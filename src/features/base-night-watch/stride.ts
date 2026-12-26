// A guard's walk and stand as recorded pictures of the bones (pure numbers). The townsfolk's skeleton costs about 2 kB of
// garbage a figure and frame; two loops played from one array cost none, and look the same: they are recorded from it.

/** Pictures in a whole stride and in the stand, and how many a second are recorded. */
export const FILM = { stride: 28, stand: 48, rate: 30, standRate: 6 } as const
/** Frames until the body has settled into what it does, and in which its stride is looked for. */
const SETTLE = 40
const SEEN = 78
/** A stride lasts between these (s). */
const STRIDE = [0.6, 1.9] as const

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))

/** One frame of the real body: walking or standing, at the clock `clock`. It writes `size` numbers to `out` at `at`. */
export type Pose = (walks: boolean, clock: number, dt: number, out: Float32Array, at: number) => void

/** Seconds from one step of the left foot to its next: where the film is most like its own beginning again. */
export function strideOf(film: Float32Array, size: number, frames: number): number {
  const off = (lag: number): number => {
    let sum = 0
    for (let f = 0; f + STRIDE[1] * FILM.rate < frames; f++) {
      for (let i = 0; i < size; i++) sum += (film[f * size + i] - film[(f + lag) * size + i]) ** 2
    }
    return sum
  }
  let best = 0
  let least = Infinity
  const errors: number[] = []
  for (let lag = Math.ceil(STRIDE[0] * FILM.rate); lag <= STRIDE[1] * FILM.rate; lag++) {
    errors[lag] = off(lag)
    // (two strides fit as well as one: the shorter wins unless the longer is clearly better)
    if (errors[lag] < least * 0.7) [best, least] = [lag, errors[lag]]
  }
  // between the frames: the low point of the curve through its neighbours
  const [a, b, c] = [errors[best - 1] ?? least, least, errors[best + 1] ?? least]
  const curve = a - 2 * b + c
  return (best + (curve > 0 ? clamp((a - c) / (2 * curve), -0.5, 0.5) : 0)) / FILM.rate
}

export class Stride {
  /** seconds a stride takes at the pace it was recorded at */
  readonly time: number
  private readonly size: number
  /** two strides (looking to one side, and to the other), then the stand */
  private readonly film: Float32Array

  /** `looks`: the two clocks at which a walking guard looks furthest left and right. */
  constructor(size: number, pose: Pose, looks: readonly [number, number]) {
    this.size = size
    const { stride, stand, rate, standRate } = FILM
    this.film = new Float32Array(size * (stride * 2 + stand))
    const long = SEEN + SETTLE + Math.ceil(STRIDE[1] * rate) * 2 + 2
    const raw = new Float32Array(size * long)
    const dt = 1 / rate
    for (let i = 0; i < SETTLE; i++) pose(true, looks[0], dt, raw, 0)
    for (let i = 0; i < long; i++) pose(true, looks[i < SEEN ? 0 : 1], dt, raw, i * size)
    this.time = strideOf(raw, size, SEEN)
    const second = Math.ceil((SEEN + SETTLE) / rate / this.time) * this.time
    for (let k = 0; k < 2; k++) for (let n = 0; n < stride; n++) {
      const at = ((k ? second : 0) + (n / stride) * this.time) * rate
      const f = Math.floor(at)
      for (let i = 0; i < size; i++) {
        const v = raw[f * size + i]
        this.film[(k * stride + n) * size + i] = v + (raw[(f + 1) * size + i] - v) * (at - f)
      }
    }
    for (let i = 0; i < SETTLE; i++) pose(false, 0, dt, raw, 0)
    for (let n = 0; n < stand; n++) pose(false, n / standRate, 1 / standRate, this.film, (stride * 2 + n) * size)
  }

  /** Writes the bones at `phase` strides, looking `look` (0..1) from side to side, `walk` of it walking and the rest
   *  standing for `clock` seconds. Allocates nothing. */
  play(phase: number, look: number, walk: number, clock: number, out: Float32Array, to: number): void {
    const { film, size } = this
    const { stride, stand, standRate } = FILM
    const p = (phase - Math.floor(phase)) * stride
    const p0 = Math.floor(p) % stride
    const pt = p - Math.floor(p)
    const a = p0 * size
    const b = ((p0 + 1) % stride) * size
    const other = stride * size
    // there and back again, so the stand has no seam
    const last = stand - 1
    const q = (clock * standRate) % (last * 2)
    const s = q > last ? last * 2 - q : q
    const s0 = Math.min(last - 1, Math.floor(s))
    const st = s - s0
    const c = (stride * 2 + s0) * size
    const d = c + size
    for (let i = 0; i < size; i++) {
      const l = film[a + i] + (film[b + i] - film[a + i]) * pt
      const r = film[other + a + i] + (film[other + b + i] - film[other + a + i]) * pt
      const still = film[c + i] + (film[d + i] - film[c + i]) * st
      out[to + i] = still + (l + (r - l) * look - still) * walk
    }
  }
}
