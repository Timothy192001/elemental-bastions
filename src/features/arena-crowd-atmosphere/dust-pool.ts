// Pure: the dust a heavy blow kicks up. Every puff is written once, when it is thrown; where it is after that is worked out
// from its age alone (`puffAt` here, the same sum in dust.ts's shader), so nothing is sent to the card while it hangs.
import { makeRng, type Rng } from '../../bases/core/index.ts'

/** numbers a puff takes: from x y z, born at, velocity x y z, life, size, seed, the ground's height, how thick */
export const PUFF = 12
/** 1/s the air takes off a puff's speed */
export const DRAG = 2.6
/** m/s it goes on rising once it hangs */
export const LIFT = 0.16

export const PLUME = {
  /** puffs a full plume has: rolling out over the ground, and going up in the middle */
  ring: 15,
  column: 9,
  /** a knockout's plume has this many times as many */
  ko: 1.7,
} as const

type Height = (x: number, z: number) => number

export class DustPool {
  readonly max: number
  readonly data: Float32Array
  /** the rows thrown since the picture last took them: `from` and `count`, round the end of the array */
  from = 0
  count = 0
  private next = 0
  private last = -1
  private readonly rnd: Rng = makeRng(9241)

  constructor(max: number) {
    this.max = max
    this.data = new Float32Array(max * PUFF)
    // (born long ago: none of them shows)
    for (let i = 0; i < max; i++) this.data[i * PUFF + 3] = -1e4
  }

  live(t: number): boolean {
    return t < this.last
  }

  /** A plume at (x, z), `big` 0-1, blown along (dx, dz). `share`: of its puffs, how many there may be. Returns how many. */
  burst(t: number, x: number, z: number, dx: number, dz: number, big: number, share: number, ground: Height, ko = false): number {
    if (!this.count) this.from = this.next
    const k = (0.45 + 0.55 * big) * share * (ko ? PLUME.ko : 1)
    const ring = Math.max(3, Math.round(PLUME.ring * k))
    const column = Math.max(2, Math.round(PLUME.column * k))
    const n = Math.min(this.max, ring + column)
    const { rnd } = this
    const turn = rnd() * 6.283
    for (let i = 0; i < n; i++) {
      const o = this.next * PUFF
      const d = this.data
      const out = i < ring
      const a = turn + (out ? (i / ring) * 6.283 : rnd() * 6.283) + (rnd() - 0.5) * 0.5
      const [sx, cz] = [Math.sin(a), Math.cos(a)]
      const off = out ? 0.35 : 0.25 * rnd()
      const speed = out ? (4.2 + 4.6 * big) * (0.75 + 0.5 * rnd()) : 0.7 + rnd()
      d[o] = x + sx * off
      d[o + 2] = z + cz * off
      const size = (out ? 0.8 : 1) * (0.7 + 0.6 * rnd()) * (0.75 + 0.55 * big)
      const y = ground(d[o], d[o + 2])
      d[o + 1] = y + size * 0.3
      d[o + 3] = t + (out ? 0 : 0.05 * rnd())
      d[o + 4] = sx * speed + dx * 1.6 * big
      d[o + 5] = out ? 0.5 + 0.8 * rnd() : (4.4 + 5 * big) * (0.35 + 0.65 * ((i - ring + 1) / column))
      d[o + 6] = cz * speed + dz * 1.6 * big
      d[o + 7] = (1.3 + 1.1 * rnd()) * (0.8 + 0.5 * big)
      d[o + 8] = size
      d[o + 9] = rnd()
      d[o + 10] = y
      d[o + 11] = out ? 0.34 : 0.32
      this.last = Math.max(this.last, d[o + 3] + d[o + 7])
      this.next = (this.next + 1) % this.max
    }
    this.count = Math.min(this.max, this.count + n)
    return n
  }
}

/** Where puff `i` is at `t`, and its half width; null when there is none. */
export function puffAt(data: Float32Array, i: number, t: number): { x: number; y: number; z: number; size: number } | null {
  const o = i * PUFF
  const age = t - data[o + 3]
  const life = data[o + 7]
  if (age < 0 || age >= life) return null
  const go = (1 - Math.exp(-DRAG * age)) / DRAG
  return {
    x: data[o] + data[o + 4] * go,
    y: data[o + 1] + data[o + 5] * go + LIFT * age,
    z: data[o + 2] + data[o + 6] * go,
    size: data[o + 8] * (0.45 + 1.75 * Math.sqrt(age / life)),
  }
}
