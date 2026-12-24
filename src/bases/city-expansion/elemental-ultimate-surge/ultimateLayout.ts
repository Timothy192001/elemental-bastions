// Where the pieces of two of the ultimates stand: the Glacier Tidal Wave's blades of ice and the Tectonic Shatter's plates of
// ground, each up as the front comes by. Pure: `ultimateMeshes.ts` draws them.
import { clamp, makeRng } from '../../core/index.ts'
import { ULTIMATES, blastHalf } from './ultimates.ts'

export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export interface Blade {
  ahead: number
  left: number
  tall: number
  wide: number
  /** seconds after the blow that it stands up */
  at: number
  turn: number
  /** leans on ahead by this, and out to its side by that (rad) */
  lean: number
  out: number
}

/** When a front running ahead passes `ahead` metres: `blastFront` the other way round. */
const tideAt = (ahead: number, reach: number): number => ULTIMATES.tide.run * (1 - (1 - clamp(ahead / reach, 0, 1)) ** (1 / 1.35))

/** The glacier: small blades in the wave's wake, a rampart of great ones where it stops. */
export function glacier(count: number, reach: number, seed: number): Blade[] {
  const rnd = makeRng(Math.floor(seed * 1e6) + 5)
  const out: Blade[] = []
  const rampart = Math.ceil(count * 0.55)
  for (let i = 0; i < rampart; i++) {
    const u = ((i + 0.5) / rampart) * 2 - 1, back = i % 2
    const left = u * (blastHalf('tide', reach, reach) - 0.5) + (rnd() - 0.5) * 0.35
    const ahead = reach - 0.75 - 1.1 * u * u - back * 0.85
    const tall = (back ? 1.7 : 2.7) * (1 - 0.45 * u * u) * (0.8 + rnd() * 0.45)
    out.push({ ahead, left, tall, wide: 0.5 + tall * 0.13 + rnd() * 0.12, at: tideAt(ahead, reach) + 0.05, turn: rnd() * 6.28, lean: 0.12 + rnd() * 0.3, out: u * 0.3 + (rnd() - 0.5) * 0.25 })
  }
  for (let i = rampart; i < count; i++) {
    const u = (i - rampart + rnd() * 0.7) / Math.max(1, count - rampart)
    const ahead = 2.4 + u * (reach - 5), side = i % 2 ? 1 : -1
    const left = side * (0.3 + rnd() * 0.65) * blastHalf('tide', ahead, reach)
    out.push({ ahead, left, tall: 0.5 + rnd() * 0.75, wide: 0.24 + rnd() * 0.2, at: tideAt(ahead, reach) + 0.12, turn: rnd() * 6.28, lean: 0.2 + rnd() * 0.4, out: side * (0.1 + rnd() * 0.35) })
  }
  return out
}

/** How much of something that broke up out of the ground stands over it, `t` seconds after it did, `left` before it is over. */
export function risen(t: number, left: number, quick = 0.13): number {
  if (t <= 0) return 0
  const up = Math.min(1, t / quick)
  return (up < 1 ? 1.08 * (1 - (1 - up) ** 2) : 1 + 0.08 * Math.exp(-(t - quick) * 14)) * smooth(0, 0.5, left)
}


export interface Plate {
  out: number
  angle: number
  tall: number
  wide: number
  thick: number
  at: number
  lean: number
  twist: number
}

const RINGS: readonly { at: number; share: number; tall: number; lean: number }[] = [
  { at: 0.27, share: 0.2, tall: 1.1, lean: 0.75 },
  { at: 0.57, share: 0.35, tall: 1.75, lean: 0.62 },
  { at: 0.9, share: 0.45, tall: 2.6, lean: 0.48 },
]

/** The plates of a Tectonic Shatter: three broken rings, the furthest the tallest, all leaning out from the blow. */
export function plates(count: number, reach: number, seed: number): Plate[] {
  const rnd = makeRng(Math.floor(seed * 1e6) + 9)
  const { run } = ULTIMATES.stone
  const out: Plate[] = []
  RINGS.forEach((ring, k) => {
    const n = k === RINGS.length - 1 ? count - out.length : Math.round(count * ring.share)
    const turn = rnd() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const r = reach * ring.at * (0.93 + rnd() * 0.12)
      const tall = ring.tall * (0.65 + rnd() * 0.6)
      out.push({
        out: r, angle: turn + ((i + (rnd() - 0.5) * 0.5) / n) * Math.PI * 2, tall,
        // as wide as its share of the ring, less a gap to walk through
        wide: Math.min(2.4, ((Math.PI * 2 * r) / n) * (0.62 + rnd() * 0.2)), thick: 0.42 + tall * 0.16 + rnd() * 0.15,
        at: run * (1 - (1 - Math.min(1, r / reach)) ** (1 / 1.8)), lean: ring.lean * (0.75 + rnd() * 0.5), twist: (rnd() - 0.5) * 0.6,
      })
    }
  })
  return out
}
