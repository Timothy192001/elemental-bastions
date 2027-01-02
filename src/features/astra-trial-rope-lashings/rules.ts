// Pure: where the straw lashings at the Drowned Field's rope ring lie, and every number of them. No Three.js, no page.
//
// One lashing is laid in a junction's own frame: the origin on the post's axis at the height the rope meets it
// (heightAt + ropeDrop(0)), y up, an angle `a` round the post giving the direction (sin a, cos a) in (x, z) as the game's
// angles do, `a` = 0 straight out of the ring. The rope leaves towards the next post at +SPAN and towards the previous one
// at -SPAN (just past the side, the ring being a polygon). Every cord is a path of centres; the cross-section is swept
// round it in cord.ts. Metres and radians.
import { TRIAL } from '../../game/trial-field.ts'

const TAU = Math.PI * 2

/** The post and the rope as trial-visuals.ts builds them (`CylinderGeometry(0.09, 0.11, 1, 7)` stretched 1.4x and
 *  stood 0.55 m up; `TubeGeometry(curve, 10, 0.065, 5)`). Read only: if they change there, change them here. */
export const POST = { top: 0.09, bottom: 0.11, high: 1.4, centre: 0.55, sides: 7 } as const
export const ROPE = { r: 0.065, sides: 5, segments: 10 } as const

/** The cord: a three-ply twisted straw cord, a little paler and fresher than the great rope. */
export const CORD = {
  /** radius (m): 3.2 cm thick, so it reads at the ring's edge on a phone */
  r: 0.016,
  /** the share of the radius pressed into the wood (pulled tight), and into the rope where it bears on it */
  bite: 0.14,
  ropeBite: 0.12,
  /** one strand's full turn along the cord (m): a straw cord's lay is a few times its thickness */
  lay: 0.12,
  strands: 3,
  /** where two cords cross, the upper one stands off this share of a cord's thickness over a band this wide (m) */
  rise: 1,
  riseBand: 0.05,
  /** the two turns' spacing (share of a thickness: they press into each other a little) and their lean (share of r):
   *  highest on the post's outer face, lowest on its inner one, a little low under the crossed loops over the spans */
  pitch: 0.98,
  lean: 0.24,
  leanAt: -Math.PI / 2,
} as const

/** The tucked tail: starts under the upper turn, runs under both and hangs out below the lower one, lying on the wood. */
export const TAIL = {
  r: 0.0125,
  /** length (m), lean off straight down (rad, either way), curl (rad/m, either way), how far round from the ring side */
  long: [0.095, 0.135] as const,
  lean: [0.12, 0.7] as const,
  curl: [1.5, 7] as const,
  spread: 1.2,
  /** the root's depth into the wood and the free part's (share of the tail's radius above the surface) */
  deep: 0.2,
  lie: 0.86,
  /** the cut end: how much thinner it gets over its last share */
  taper: 0.42,
  taperFrom: 0.62,
  /** its root's thickness where the upper turn presses it flat */
  tucked: 0.7,
  seed: TRIAL.seed * 31 + 7,
} as const

/** Quality tiers: around (vertices round a cord) and step (m between two rings along it). */
export type Tier = 'low' | 'medium' | 'high'
export const tierOf = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')
export const DETAIL: Readonly<Record<Tier, { around: number; step: number; tailRings: number }>> = {
  low: { around: 6, step: 0.022, tailRings: 6 },
  medium: { around: 8, step: 0.014, tailRings: 8 },
  high: { around: 10, step: 0.0095, tailRings: 11 },
}

/** The modes that are a menu or the walkable base, never a match. */
const NOT_MATCH: readonly string[] = ['menu', 'city', 'visit', 'base']

/** Lashings stand on the Drowned Field's ring (not Trial 2's meadow, which has none) from a match's intro until it is left. */
export function wanted(mode: string, phase: string, map: { trial?: boolean; meadow?: boolean }): boolean {
  return phase !== 'menu' && !NOT_MATCH.includes(mode) && map.trial === true && map.meadow !== true
}

/** The angle from straight out to the rope towards the next post (the previous one is at minus this). */
export const SPAN = Math.PI / 2 + Math.PI / TRIAL.rope.posts

/** The post's radius to its corners at `h` m above the rope's junction (it tapers upwards). */
export function postRadius(h: number): number {
  const y = TRIAL.rope.height + h - (POST.centre - POST.high / 2)
  return POST.bottom + ((POST.top - POST.bottom) * y) / POST.high
}

/** The seven-sided post's surface as a share of its corner radius at world angle `a` (1 on a corner, cos 26° mid-face).
 *  The posts are never turned, so their corners stand at k 2π/7 (CylinderGeometry's first vertex at angle 0). The
 *  shader does the same per instance (material.ts). */
export function flatShare(a: number): number {
  const seg = TAU / POST.sides
  const d = a - seg * Math.floor(a / seg) - seg / 2
  return Math.cos(seg / 2) / Math.cos(d)
}

/** Where the cord's centre runs over the wood at height h: on the corners' circle, pressed in by `bite` of a radius. */
export function wrapRadius(h: number, r: number = CORD.r, bite: number = CORD.bite): number {
  return postRadius(h) + r * (1 - bite)
}

/** The rope where the lashing bears on it, the same for every junction (each instance moves and leans it to fit). */
export interface Seat {
  /** the rope's centre over the junction at the cord's distance from the post's axis */
  c: number
  /** half the rope's height there (its five-sided section's) */
  e: number
}

/** The tight cord's rise over the rope: tangent lines from the two crossings (at -wl and +wr along the wood from the
 *  rope's side, both at the rope's centre height) to a circle of radius `rho` round the rope, and the arc over it. A tight
 *  cord on a post runs straight in the unrolled surface (a helix), so straight lines are what it does. */
export function tent(w: number, wl: number, wr: number, rho: number): number {
  const reach = w >= 0 ? wr : wl
  const x = w >= 0 ? w : -w
  const g = Math.PI / 2 - Math.acos(Math.min(1, rho / reach))
  const tx = rho * Math.sin(g)
  if (x <= tx) return Math.sqrt(Math.max(0, rho * rho - x * x))
  return (rho * Math.cos(g) * (reach - x)) / (reach - tx)
}

/** A point of a cord's centre line: where it is, and the angle round the post it lies at. */
export interface CordPoint {
  x: number
  y: number
  z: number
  a: number
}

/** The crossed loops' radius over the rope (m): the cord's centre clears the rope's top by a cord's radius, less a bite. */
export const seatRadius = (seat: Seat): number => seat.e + CORD.r * (1 - CORD.ropeBite)

/** Shortest angle between two angles. */
const gap = (a: number, b: number): number => {
  const d = a - b - TAU * Math.floor((a - b + Math.PI) / TAU)
  return d < 0 ? -d : d
}

/**
 * One crossed loop round the junction. `k` = +1 passes over the rope on the next post's side and under it on the
 * previous one's, -1 the other way: together they cross in an X on the post's outer face and again on its inner face, so
 * the rope is held between them on both sides. At the outer crossing loop +1 lies over the other, at the inner one -1 does
 * (a woven crossing, never two cords through each other). `n` points, closed (the first is not repeated).
 */
export function crossLoop(k: 1 | -1, seat: Seat, n: number): CordPoint[] {
  const rho = seatRadius(seat)
  const r0 = wrapRadius(seat.c)
  const wOut = r0 * SPAN
  const wIn = r0 * (Math.PI - SPAN)
  const out: CordPoint[] = []
  // a point exactly at each crossing and over each span, the rest spread evenly between them
  const keys = [0, SPAN, Math.PI, TAU - SPAN, TAU]
  for (let q = 0; q < 4; q++) {
    const m = Math.max(3, Math.round((n * (keys[q + 1] - keys[q])) / TAU))
    for (let i = 0; i < m; i++) {
      const a = keys[q] + ((keys[q + 1] - keys[q]) * i) / m
      // the next post's side is a in [0, π]; the previous one's (π, 2π)
      const next = a <= Math.PI
      const w = next ? r0 * (a - SPAN) : r0 * (a - (TAU - SPAN))
      const over = next === (k === 1)
      const lift = tent(w, next ? wOut : wIn, next ? wIn : wOut, rho)
      const y = seat.c + (over ? lift : -lift)
      // stand off over the other cord where they cross: the outer face for +1, the inner for -1
      const face = k === 1 ? 0 : Math.PI
      const dw = r0 * gap(a, face)
      const rise = CORD.rise * 2 * CORD.r * Math.exp(-(dw * dw) / (CORD.riseBand * CORD.riseBand))
      const r = wrapRadius(y) + rise
      out.push({ x: r * Math.sin(a), y, z: r * Math.cos(a), a })
    }
  }
  return out
}

/** The two tight turns' centre heights (the upper one sits on the crossed loops' lowest point, the other under it). */
export function turnHeights(seat: Seat): [number, number] {
  const first = seat.c - seatRadius(seat) - 2 * CORD.r * CORD.pitch
  return [first, first - 2 * CORD.r * CORD.pitch]
}

/** A turn's centre height at angle `a` round the post (it leans a little). */
export const turnY = (h: number, a: number): number => h + CORD.lean * CORD.r * Math.sin(a - CORD.leanAt)

/** One tight turn round the post at centre height `h`, leaning a little (both lean alike, so they lie side by side). */
export function turn(h: number, n: number): CordPoint[] {
  const out: CordPoint[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU
    const y = turnY(h, a)
    const r = wrapRadius(y)
    out.push({ x: r * Math.sin(a), y, z: r * Math.cos(a), a })
  }
  return out
}

/** A tail's look, drawn from the fixed seed. */
export interface TailLook {
  /** the angle round the post where it comes out (mostly on the ring's side, where it is seen) */
  at: number
  /** off straight down (rad, + towards larger angles round the post) */
  lean: number
  /** how its line curves as it goes (rad/m) */
  curl: number
  long: number
}

/** A seeded source (mulberry32, as src/bases/core makeRng): the same seed, the same numbers. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Every junction's tail, the same every time. */
export function tailLooks(count: number, seed: number = TAIL.seed): TailLook[] {
  const next = rng(seed)
  const out: TailLook[] = []
  for (let i = 0; i < count; i++) {
    const side = next() < 0.5 ? -1 : 1
    const lean = side * (TAIL.lean[0] + next() * (TAIL.lean[1] - TAIL.lean[0]))
    const curl = (next() < 0.5 ? -1 : 1) * (TAIL.curl[0] + next() * (TAIL.curl[1] - TAIL.curl[0]))
    const at = Math.PI + (next() * 2 - 1) * TAIL.spread
    const long = TAIL.long[0] + next() * (TAIL.long[1] - TAIL.long[0])
    out.push({ at, lean, curl, long })
  }
  return out
}

/** A point of the tail: its centre, its angle round the post, and its radius there (it thins to the cut end). */
export interface TailPoint extends CordPoint {
  r: number
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * The tail's centre line, `n` + 1 points from its root (under the upper turn, pressed to the wood, so no end shows) down
 * under the lower turn and out below it, lying on the wood the whole way at its lean and curl.
 */
export function tailPath(look: TailLook, turns: readonly [number, number], n: number): TailPoint[] {
  const root = turnY(turns[0], look.at)
  const r0 = wrapRadius(turns[1])
  const out: TailPoint[] = []
  let w = 0
  let y = root
  const ds = look.long / n
  for (let i = 0; i <= n; i++) {
    const s = i * ds
    if (i > 0) {
      // a half step of curl either side, so the line is the same however finely it is cut
      const dir = look.lean + look.curl * (s - ds / 2)
      w += Math.sin(dir) * ds
      y -= Math.cos(dir) * ds
    }
    const a = look.at + w / r0
    // squashed flat where it is tucked under the upper turn, thinning to its cut end
    const r = TAIL.r * (1 - TAIL.taper * smooth(TAIL.taperFrom, 1, s / look.long)) * (TAIL.tucked + (1 - TAIL.tucked) * smooth(0, 0.025, s))
    // deep under the turns, then out onto the wood once clear of the lower one (where it is, at this angle)
    const lower = turnY(turns[1], a)
    const free = smooth(lower - CORD.r * 0.9, lower - CORD.r * 1.9, y)
    const lie = TAIL.deep + (TAIL.lie - TAIL.deep) * free
    const rad = postRadius(y) + r * lie
    out.push({ x: rad * Math.sin(a), y, z: rad * Math.cos(a), a, r })
  }
  return out
}

/** How many points a closed cord of about `long` metres gets on a tier (never fewer than a few per face of the post). */
export const pointsFor = (long: number, tier: Tier): number => Math.max(POST.sides * 4, Math.ceil(long / DETAIL[tier].step))

/** A closed loop's lay, nudged so a whole number of strand turns fit round it (no seam where the twist meets itself). */
export function layFor(long: number): number {
  return long / Math.max(1, Math.round(long / CORD.lay))
}
