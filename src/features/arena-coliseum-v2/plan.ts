// Pure: the coliseum's plan as numbers. Four banks of stone seats take the place of the arena's timber stands (their first
// five rows are where `arena-crowd-atmosphere` seats its people), four gates stand between them, and over both an upper
// tier and an arcade run all the way round.
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { SIDES, STAND, type Bay, type Tier } from '../arena-crowd-atmosphere/rules.ts'

export const BOWL = {
  /** the wall behind the lower rows, and the gates' front, from the middle (m) */
  wall: STAND.from + STAND.rows * STAND.depth,
  /** the walkway on it, its parapet, and how far it is over the highest lower row */
  walk: 1.8,
  parapet: 0.7,
  over: 1,
  /** the upper tier: the wall under its first row, rows, a row's depth and rise */
  podium: 1.1,
  rows: 8,
  depth: 1.2,
  rise: 0.72,
  /** a seat: the share of a row's depth to walk on, and the bench's height */
  tread: 0.6,
  bench: 0.38,
  /** the arcade over the last row */
  attic: 5.2,
  arch: 3.7,
  /** half the width of the stairs, and a place along a row (m) */
  stair: 0.62,
  place: 0.78,
  /** how many bays a gate's front has */
  gate: 5,
} as const

/** Where the upper tier's first and last row begin and end. */
export const UPPER = { from: BOWL.wall + BOWL.walk, to: BOWL.wall + BOWL.walk + BOWL.rows * BOWL.depth } as const

const QUARTER = Math.PI / 2
/** a stand bay's angle, and half of a gate's */
export const STEP = (STAND.half * 2) / STAND.bays
export const LANE = QUARTER / 2 - STAND.half

/** One flat piece of the ring, from angle `a0` to `a1` (x = sin a, z = cos a). */
export interface Piece {
  readonly a0: number
  readonly a1: number
  readonly kind: 'stand' | 'gate'
  /** which stand it is or lies next to */
  readonly faction: FactionId
  /** place in its stand (0-6) or gate (0-4, 2 the middle) */
  readonly i: number
}

/** The whole ring, in turn, closed. */
export function ringPieces(): Piece[] {
  const out: Piece[] = []
  for (let q = 0; q < 4; q++) {
    const lane = (LANE * 2) / BOWL.gate
    for (let i = 0; i < BOWL.gate; i++) {
      const a0 = q * QUARTER - LANE + i * lane
      out.push({ a0, a1: a0 + lane, kind: 'gate', faction: SIDES[i < BOWL.gate / 2 ? (q + 3) % 4 : q], i })
    }
    for (let i = 0; i < STAND.bays; i++) {
      const a0 = q * QUARTER + LANE + i * STEP
      out.push({ a0, a1: a0 + STEP, kind: 'stand', faction: SIDES[q], i })
    }
  }
  return out
}

/** The corners of the ring lie this much further out than its flat faces. */
export const CORNER = 1 / Math.cos(STEP / 2)

export interface Levels {
  /** the walkway, the first upper row's floor, the last one's, and the arcade's top */
  readonly walk: number
  readonly first: number
  readonly last: number
  readonly top: number
}

export function levels(bays: readonly Bay[]): Levels {
  let floor = 0
  for (const b of bays) floor = Math.max(floor, b.y)
  const walk = floor + STAND.rows * STAND.rise + BOWL.over
  const first = walk + BOWL.podium
  const last = first + (BOWL.rows - 1) * BOWL.rise
  return { walk, first, last, top: last + BOWL.attic }
}

/** Where the arcade has fallen: middle (rad) and half width. The great city shows through the first. */
const FALLEN = [{ a: 0.2, half: 0.26 }, { a: 3.72, half: 0.16 }] as const
export const fallen = (a: number): boolean => FALLEN.some((f) => Math.abs(Math.atan2(Math.sin(a - f.a), Math.cos(a - f.a))) < f.half)

/** Angles of the upper tier's stairs. */
export function stairs(): number[] {
  return [0, 1, 2, 3].flatMap((q) => [-3.5, -1.5, 1.5, 3.5].map((k) => QUARTER * (q + 0.5) + k * STEP))
}

// ---- fires -----------------------------------------------------------------------------------------------------------

/** One fire, as seen from the nearest gate's middle: angle from it, distance out, height, size. Each is there eight times,
 *  left and right of every gate, so a shader finds the three nearest by folding the ring (fire.ts). */
export interface Fire { readonly a: number; readonly r: number; readonly y: number; readonly size: number }

export function fires(l: Levels): readonly [Fire, Fire, Fire] {
  return [
    { a: (LANE * 2 * 1.5) / BOWL.gate, r: BOWL.wall - 0.5, y: 3.3, size: 0.95 },
    { a: LANE, r: BOWL.wall + 0.15, y: l.walk + BOWL.parapet + 0.55, size: 1.1 },
    { a: LANE + STEP * 2, r: UPPER.to - 0.55, y: l.last + 2.7, size: 1.3 },
  ]
}

export function firePlaces(l: Levels): { x: number; y: number; z: number; size: number }[] {
  return fires(l).flatMap(({ a, r, y, size }) => [0, 1, 2, 3].flatMap((q) => [-1, 1].map((s) => ({
    x: Math.sin(q * QUARTER + s * a) * r, y, z: Math.cos(q * QUARTER + s * a) * r, size,
  }))))
}

// ---- the people upstairs ---------------------------------------------------------------------------------------------

export const WATCHERS: Readonly<Record<Tier, number>> = { low: 700, medium: 1300, high: 2100 }
/** puffs of low dust along the seats' foot */
export const DRIFTS: Readonly<Record<Tier, number>> = { low: 12, medium: 24, high: 40 }

export interface Watcher {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  /** the faction's place in `SIDES` */
  readonly fan: number
  readonly seed: number
  readonly tall: number
}

/** Places on the upper tier, and on the boxes where a lower stand has fewer rows. Any first part of them is spread over
 *  the whole ring, the lower rows a little fuller. */
export function seatWatchers(bays: readonly Bay[], most: number, seed = 8123): Watcher[] {
  const rnd = makeRng(seed)
  const l = levels(bays)
  const steps = stairs()
  const out: (Watcher & { key: number })[] = []
  const add = (a: number, d: number, along: number, y: number, home: number, key: number): void => {
    out.push({
      x: Math.sin(a) * d + Math.cos(a) * along, y, z: Math.cos(a) * d - Math.sin(a) * along,
      yaw: a + Math.PI + (rnd() - 0.5) * 0.5,
      fan: rnd() < 0.13 ? Math.floor(rnd() * 4) : home, seed: rnd(), tall: 0.9 + rnd() * 0.18, key: key + rnd(),
    })
  }
  const row = (p: { a0: number; a1: number }, d: number, y: number, home: number, key: number): void => {
    const a = (p.a0 + p.a1) / 2
    const half = d * Math.tan((p.a1 - p.a0) / 2)
    const n = Math.floor((half * 2) / BOWL.place)
    for (let i = 0; i < n; i++) {
      const along = (i + 0.5 - n / 2) * BOWL.place + (rnd() - 0.5) * 0.2
      const at = a + Math.atan2(along, d)
      if (steps.some((s) => Math.abs(Math.atan2(Math.sin(at - s), Math.cos(at - s))) * d < BOWL.stair + 0.3)) continue
      add(a, d + (rnd() - 0.5) * 0.16, along, y, home, key)
    }
  }
  for (const p of ringPieces()) {
    const home = SIDES.indexOf(p.faction)
    for (let r = 0; r < BOWL.rows; r++) row(p, UPPER.from + (r + 0.42) * BOWL.depth, l.first + r * BOWL.rise, home, r * 0.05)
  }
  for (const b of bays) for (let r = b.rows; r < STAND.rows; r++)
    row({ a0: b.a - STEP / 2, a1: b.a + STEP / 2 }, STAND.from + (r + 0.82) * STAND.depth, l.walk, SIDES.indexOf(b.faction), 0)
  return out.sort((a, b) => a.key - b.key).slice(0, most)
}

// ---- banners ---------------------------------------------------------------------------------------------------------

/** A cloth hanging from the middle of its upper edge at (x, y, z), its face to the court. */
export interface Hanging {
  readonly faction: FactionId
  readonly long: boolean
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  readonly wide: number
  readonly high: number
}

export function hangBanners(bays: readonly Bay[]): Hanging[] {
  const l = levels(bays)
  const out: Hanging[] = []
  const put = (faction: FactionId, long: boolean, a: number, d: number, y: number, wide: number, high: number): void => {
    out.push({ faction, long, x: Math.sin(a) * d, y, z: Math.cos(a) * d, yaw: a + Math.PI, wide, high })
  }
  SIDES.forEach((f, q) => {
    const mid = QUARTER * (q + 0.5)
    for (const k of [-3, -1, 1, 3]) {
      const a = mid + k * STEP
      if (!fallen(a)) put(f, true, a, UPPER.to - 0.42, l.top - 0.15, 2.3, 4.7)
    }
  })
  for (const p of ringPieces()) if (p.kind === 'gate' && (p.i === 0 || p.i === BOWL.gate - 1))
    put(p.faction, true, (p.a0 + p.a1) / 2, BOWL.wall - 0.2, l.walk - 0.1, 2.2, 4.3)
  for (const b of bays) put(b.faction, false, b.a, STAND.from - 0.44, b.y + 0.7, 3.1, 0.95)
  return out
}

/** Every faction has its cloth on the walls. */
export const allFlown = (h: readonly Hanging[]): boolean => FACTION_IDS.every((f) => h.some((b) => b.long && b.faction === f))
