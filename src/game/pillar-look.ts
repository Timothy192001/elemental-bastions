// Earth's jump pillar (Tim 23 Dec: "multi-layered sedimentary strata, jagged chiseled vertical facets and fractured
// ledges, bursting cracked soil and boulders at the base"), pure: the beds it is made of, how it comes up under the
// feet, stands and goes back. The rules of the launch (one an airtime, its cool-down, its top) are move.ts `PILLAR`;
// the shape is cut in bending-earth-geo.ts, drawn by pillar-visuals.ts.
import { PILLAR } from './move.ts'

export const PILLAR_LOOK = {
  /** the column goes this far on under the ground when it stands at its full height (m) */
  root: 0.7,
  /** it cannot come up slower than this, or stand lower (m/s, m) */
  speed: 11,
  least: 1.4,
  /** seconds it stands once it is up, then how long it takes to go back into the ground */
  stand: 1.15,
  sink: 0.85,
  /** the collar of torn ground and boulders: up in, how long it stays after the column, gone in (s) */
  collarUp: 0.16,
  collarStay: 1.6,
  collarSink: 0.7,
  /** how far it leans the way it throws them (radians, at a full run) */
  lean: 0.13,
  /** pebbles, boulders and dust of the burst; dust a second while it comes up and while it goes */
  pebbles: 26,
  boulders: 9,
  burst: 16,
  plume: 70,
  crumble: 34,
} as const

/** One layer of the column: from its own foot up (m), how far its sides stand out (m), what it is made of. */
export interface Bed {
  y0: number
  y1: number
  r: number
  stone: Stone
}

export type Stone = 'sand' | 'rust' | 'shale' | 'cream' | 'grey'

/** The stones' colours (linear, over the scanned rock; the rock itself is grey). */
export const STONES: Record<Stone, readonly [number, number, number]> = {
  sand: [1.5, 1.06, 0.64],
  rust: [1.24, 0.66, 0.4],
  shale: [0.52, 0.47, 0.44],
  cream: [1.95, 1.66, 1.22],
  grey: [0.98, 0.9, 0.79],
}

const LAYERS: readonly (readonly [Stone, number, number])[] = [
  ['grey', 0.86, 0.92], ['shale', 0.2, 0.74], ['sand', 0.62, 0.84], ['cream', 0.13, 0.9], ['rust', 0.44, 0.75],
  ['sand', 0.3, 0.86], ['shale', 0.17, 0.68], ['grey', 0.58, 0.79], ['cream', 0.17, 0.85], ['rust', 0.3, 0.7],
  ['sand', 0.52, 0.78], ['shale', 0.14, 0.64], ['grey', 0.77, 0.75],
]

/** The beds from the column's foot to its head: exactly the highest pillar and its root. */
export const BEDS: readonly Bed[] = (() => {
  const all = LAYERS.reduce((n, l) => n + l[1], 0)
  const k = (PILLAR.height + PILLAR_LOOK.root) / all
  let y = 0
  return LAYERS.map(([stone, h, r]) => ({ stone, r, y0: y, y1: (y += h * k) }))
})()

/** The whole column's length (m). */
export const PILLAR_LENGTH = BEDS[BEDS.length - 1].y1

/** Which bed a height (m from the column's foot) is in. */
export function bedAt(y: number): Bed {
  return BEDS.find((b) => y < b.y1) ?? BEDS[BEDS.length - 1]
}

/** How high it will carry feet at `y` that leave at `vy` and lose `slow` m/s a second: the pillar's own height (m). */
export function pillarHeight(y: number, vy: number, slow: number): number {
  const top = y + Math.max(0, vy) ** 2 / (2 * slow)
  return Math.min(PILLAR.height, Math.max(PILLAR_LOOK.least, top - 0.12))
}

/** The column's top now, given where it was: it follows the feet it carries up to `high`, never past it and never down. */
export function pillarTop(was: number, feet: number, high: number, dt: number): number {
  const up = was + PILLAR_LOOK.speed * dt
  return Math.min(high, Math.max(was, up, Math.min(feet - 0.03, was + PILLAR_LOOK.speed * 4 * dt)))
}

const ease = (u: number): number => u * u * (3 - 2 * u)

/** What share of it still stands, `t` seconds after it was all the way up. */
export function pillarStands(t: number, stand: number = PILLAR_LOOK.stand, sink: number = PILLAR_LOOK.sink): number {
  const u = (t - stand) / sink
  return u <= 0 ? 1 : u >= 1 ? 0 : 1 - ease(u)
}

/** The collar: 0 under the ground .. 1 thrown up (a little over at first). `t` since the launch, `left` since the column went. */
export function collarUp(t: number, left: number, stay: number = PILLAR_LOOK.collarStay, sink: number = PILLAR_LOOK.collarSink): number {
  const L = PILLAR_LOOK
  if (left > stay) return Math.max(0, 1 - ease(Math.min(1, (left - stay) / sink)))
  const u = Math.min(1, t / L.collarUp)
  const v = (t - L.collarUp) / 0.14
  return 1 - (1 - u) ** 3 + (v > 0 && v < 1 ? 0.07 * Math.sin(Math.PI * v) : 0)
}
