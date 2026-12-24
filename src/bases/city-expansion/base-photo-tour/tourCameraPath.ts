// The automated tour as a pure function of time: in through the War Gate, past the market and the forge, up over the
// walls, round behind the city and down to rest before its landmark. Keys joined by one smooth curve, then lifted over
// whatever is built below. The camera starts and ends at rest.
import { clamp } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'
import { ceilingOf, type TourSite } from './tourSite.ts'

/** Where the camera is, what it looks at (world metres), and how far it leans into a turn (radians). */
export interface Shot {
  x: number
  y: number
  z: number
  tx: number
  ty: number
  tz: number
  roll: number
}

export const makeShot = (): Shot => ({ x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, roll: 0 })

export const TOUR = {
  /** Seconds for a city as large as a match's (its walls 46 m from the middle), more for a larger one. */
  seconds: 28,
  secondsPerMetre: 0.12,
  longest: 60,
  /** Metres kept above roofs. */
  clearance: 2,
  /** Seconds before and after a roof that the camera is already up. */
  early: 2.4,
  /** The lean: radians for each radian a second of turning, and the most of it. */
  bank: 0.12,
  mostBank: 0.07,
  /** Seconds each view stands for players who asked for less motion. */
  still: 3,
} as const

export interface TourStop {
  /** Seconds in. */
  at: number
  label: string
}

export interface TourPath {
  readonly duration: number
  readonly stops: readonly TourStop[]
  /** The view at a time; `out` is filled and given back. */
  at(seconds: number, out: Shot): Shot
}

export interface TourOptions {
  /** The camera's vertical field of view in degrees, and its picture's width over its height. */
  fov: number
  aspect: number
  /** The whole tour's length. */
  seconds?: number
  /** Still views, cut from one to the next. */
  stills?: boolean
}

const RATE = 30
/** Looks at the roofs between two samples, so that a quick pass does not miss a tower. */
const FINE = 4
/** Samples either side that a corner is spread over (done twice). */
const SOFT = 16
const DEG = Math.PI / 180
const CHANNELS = 6

/** How far off something `half` wide and `top` high fills the picture. */
export function fitDistance(half: number, top: number, fov: number, aspect: number): number {
  const v = Math.tan((fov * DEG) / 2)
  return Math.max(top / 2 / v, half / (v * Math.max(0.1, aspect)))
}

interface Key {
  t: number
  /** x, height, z, and the same of what it looks at. */
  v: readonly number[]
}

/** A curve through the keys that keeps its speed from one to the next and rests at both ends. */
function curve(keys: readonly Key[], c: number, i: number, t: number): number {
  const a = keys[i]
  const b = keys[i + 1]
  const span = b.t - a.t
  const slope = (k: number): number => {
    if (k === 0 || k === keys.length - 1) return 0
    const [p, q, r] = [keys[k - 1], keys[k], keys[k + 1]]
    const s0 = (q.v[c] - p.v[c]) / (q.t - p.t)
    const s1 = (r.v[c] - q.v[c]) / (r.t - q.t)
    // (weighted to the nearer key: they are not evenly timed)
    return (s0 * (r.t - q.t) + s1 * (q.t - p.t)) / (r.t - p.t)
  }
  const u = clamp((t - a.t) / span, 0, 1)
  const u2 = u * u
  const u3 = u2 * u
  return a.v[c] * (2 * u3 - 3 * u2 + 1) + slope(i) * span * (u3 - 2 * u2 + u) + b.v[c] * (3 * u2 - 2 * u3) + slope(i + 1) * span * (u3 - u2)
}

function average(s: Float64Array, r: number): Float64Array {
  return s.map((_, i) => {
    let sum = 0
    for (let k = i - r; k <= i + r; k++) sum += s[clamp(k, 0, s.length - 1)]
    return sum / (2 * r + 1)
  })
}

function widest(s: Float64Array, r: number): Float64Array {
  return s.map((_, i) => {
    let m = -Infinity
    for (let k = Math.max(0, i - r); k <= Math.min(s.length - 1, i + r); k++) m = Math.max(m, s[k])
    return m
  })
}

/** Evenly spaced samples, read back smoothly. */
function sampled(s: Float64Array, at: number): number {
  const last = s.length - 1
  const i = clamp(Math.floor(at), 0, last - 1)
  const u = clamp(at - i, 0, 1)
  const p = s[Math.max(0, i - 1)]
  const a = s[i]
  const b = s[i + 1]
  const n = s[Math.min(last, i + 2)]
  return a + 0.5 * u * (b - p + u * (2 * p - 5 * a + 4 * b - n + u * (3 * (a - b) + n - p)))
}

export function planTour(site: TourSite, o: TourOptions): TourPath {
  const { gate, landmark, center, radius: R, wallTop } = site
  // The city's own directions: `f` metres from its middle toward the gate, `r` to the right of somebody facing it.
  const sin = Math.sin(gate.yaw)
  const cos = Math.cos(gate.yaw)
  const local = (p: Point): { f: number; r: number } => {
    const dx = p.x - center.x
    const dz = p.z - center.z
    return { f: dx * sin + dz * cos, r: dx * cos - dz * sin }
  }
  const G = local(gate)
  const M = local(site.market)
  const F = local(site.forge)
  const L = local(landmark)
  /** The side the market is on. */
  const side = M.r >= F.r ? 1 : -1

  type Place = [f: number, r: number, y: number]
  const keys: { v: number[]; stop?: string }[] = []
  /** How fast it gets to each key (m/s), beside the key. */
  const speeds: number[] = []
  const put = (speed: number, [f, r, y]: Place, [lf, lr, ly]: Place, stop?: string): void => {
    keys.push({
      v: [
        center.x + sin * f + cos * r, y, center.z + cos * f - sin * r,
        center.x + sin * lf + cos * lr, ly, center.z + cos * lf - sin * lr,
      ],
      stop,
    })
    speeds.push(speed)
  }

  // In through the gate at a rider's height.
  const low = Math.min(3.2, gate.clear * 0.45)
  if (gate.open) {
    put(0, [G.f + 26, G.r - side * 4, 7], [G.f, G.r, Math.min(9, wallTop * 0.7)], 'War Gate')
    put(8, [G.f + 10, G.r, low + 0.4], [G.f - 14, G.r, 4.5])
    put(7, [G.f, G.r, low], [G.f - 28, G.r * 0.5, 4])
  } else put(0, [G.f - 5, G.r, 4.6], [G.f - 30, G.r * 0.5, 4], 'War Gate')

  // The courtyard: one look at the market, one at the forge, the landmark between the two.
  const beside = (r: number): number => Math.sign(r) * clamp(Math.abs(r) - 11, 0, 9)
  const most = G.f - 12
  const stallF = Math.min(most, M.f + 8)
  const forgeF = Math.min(stallF - 3, F.f + 4)
  put(6.5, [stallF, beside(M.r), 3], [M.f, M.r, 1.9], 'Marketplace')
  put(5.5, [(stallF + forgeF) / 2, 0, 3.1], [L.f, L.r, landmark.top * 0.3])
  put(5.5, [forgeF, beside(F.r), 3.2], [F.f, F.r, 1.9], 'Blacksmith')

  // Up over the houses on the forge's side, and along the walls round the back.
  const round = (speed: number, deg: number, d: number, y: number, look: Place, stop?: string): void => {
    const a = side * deg * DEG
    put(speed, [Math.cos(a) * d, Math.sin(a) * d, y], look, stop)
  }
  const wide: Place = [L.f * 0.5, L.r * 0.5, Math.min(landmark.top, wallTop) * 0.35]
  // (wide of the forge: flown straight over, the view of it would whip round)
  round(7, -42, R * 0.52, wallTop * 0.5 + 5, [L.f, L.r, landmark.top * 0.4])
  const [from, to, steps] = [-100, -268, 7]
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    round(i ? 12.5 : 9, from + (to - from) * u, R + 7 + 4 * Math.sin(u * Math.PI), wallTop + 14 + 4 * u, wide, i ? undefined : 'The upper walls')
  }

  // Back in over the gate's side, to rest before the landmark.
  const fit = clamp(fitDistance(landmark.radius, landmark.top, o.fov, o.aspect) * 1.25, landmark.radius + 9, R * 2)
  const a = side * 16 * DEG
  const rest: Place = [L.f + Math.cos(a) * fit, L.r + Math.sin(a) * fit, landmark.top * 0.6 + 4]
  const b = side * 34 * DEG
  const reach = Math.max(R * 0.8, fit * 1.15)
  put(10, [L.f + Math.cos(b) * reach, L.r + Math.sin(b) * reach, Math.max(wallTop + 6, rest[2] + 5)], [L.f * 0.85, L.r * 0.85, landmark.top * 0.4], landmark.name)
  put(9, rest, [L.f, L.r, landmark.top * 0.47])

  // Times: by the way there is to go, but never whipping the view round, and slower at both ends.
  const timed: Key[] = []
  let t = 0
  keys.forEach((k, i) => {
    if (i > 0) {
      const p = keys[i - 1].v
      const way = Math.hypot(k.v[0] - p[0], k.v[1] - p[1], k.v[2] - p[2])
      const d = Math.atan2(k.v[3] - k.v[0], k.v[5] - k.v[2]) - Math.atan2(p[3] - p[0], p[5] - p[2])
      const turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) / DEG
      const end = i === 1 || i === keys.length - 1 ? 1.5 : 1
      t += Math.max(1, (way / speeds[i]) * end, turn / 24)
    }
    timed.push({ t, v: k.v })
  })
  const flown = clamp(o.seconds ?? clamp(TOUR.seconds + R * TOUR.secondsPerMetre, 0, TOUR.longest), 5, 600)

  // The curve, evenly sampled. It stands a moment at both ends, or the smoothing would start and stop it on the move.
  const n = Math.ceil(flown * RATE) + 1
  const step = flown / (n - 1)
  const hold = 2 * SOFT * step
  for (const k of timed) k.t = hold + (k.t / t) * (flown - 2 * hold)
  const track: Float64Array[] = Array.from({ length: CHANNELS }, () => new Float64Array(n))
  const need = new Float64Array(n).fill(-Infinity)
  const ceiling = ceilingOf(site)
  for (let i = 0, seg = 0; i < n; i++) {
    while (seg < timed.length - 2 && i * step > timed[seg + 1].t) seg++
    for (let c = 0; c < CHANNELS; c++) track[c][i] = curve(timed, c, seg, i * step)
  }
  // (the joins between a slow stretch and a quick one are felt as a jerk: spread over half a second)
  for (let c = 0; c < CHANNELS; c++) track[c] = average(average(track[c], SOFT), SOFT)
  for (let i = 0; i <= (n - 1) * FINE; i++) {
    const k = i / FINE
    const y = sampled(track[1], k)
    const near = Math.round(k)
    need[near] = Math.max(need[near], ceiling(sampled(track[0], k), sampled(track[2], k), y) + TOUR.clearance)
  }

  // The lift: up before a roof comes, down after it, and only as much as is missing.
  const early = Math.max(2, Math.round(TOUR.early / step))
  const half = Math.floor(early / 2)
  const high = average(average(widest(need, early + 12), half), half)
  const lift = average(average(high.map((h, i) => Math.max(0, h - track[1][i])), 6), 6)
  const up = track[1].map((y, i) => y + lift[i])
  // (the rounding takes a little off the top where the way itself bends: put that back, as softly)
  const short = average(average(widest(up.map((y, i) => Math.max(0, need[i] - y)), 30), 15), 15)
  track[1] = up.map((y, i) => y + short[i])

  // The lean, from how fast the view turns; level at both ends.
  let roll: Float64Array = new Float64Array(n)
  const yaw = (i: number): number => {
    const k = clamp(i, 0, n - 1)
    return Math.atan2(track[3][k] - track[0][k], track[5][k] - track[2][k])
  }
  for (let i = 0; i < n; i++) {
    const d = yaw(i + 5) - yaw(i - 5)
    const rate = Math.atan2(Math.sin(d), Math.cos(d)) / (10 * step)
    const ends = clamp((Math.min(i, n - 1 - i) * step) / 2, 0, 1)
    roll[i] = clamp(rate * TOUR.bank, -TOUR.mostBank, TOUR.mostBank) * ends
  }
  roll = average(average(roll, 12), 12)
  roll[0] = roll[n - 1] = 0

  const place = (at: number, out: Shot): Shot => {
    const i = clamp(at, 0, flown) / step
    out.x = sampled(track[0], i)
    out.y = site.floorY + sampled(track[1], i)
    out.z = sampled(track[2], i)
    out.tx = sampled(track[3], i)
    out.ty = site.floorY + sampled(track[4], i)
    out.tz = sampled(track[5], i)
    out.roll = sampled(roll, i)
    return out
  }

  const seen = keys.flatMap((k, i) => (k.stop ? [{ label: k.stop, key: timed[i].t }] : []))
  if (o.stills) {
    return {
      duration: seen.length * TOUR.still,
      stops: seen.map((s, i) => ({ label: s.label, at: i * TOUR.still })),
      at(seconds, out) {
        const i = clamp(Math.floor(seconds / TOUR.still), 0, seen.length - 1)
        place(i === seen.length - 1 ? flown : seen[i].key, out)
        out.roll = 0
        return out
      },
    }
  }
  return {
    duration: flown,
    // (a name comes up a little before its place is reached)
    stops: seen.map((s) => ({ label: s.label, at: Math.max(0, s.key - 1.6) })),
    at: place,
  }
}
