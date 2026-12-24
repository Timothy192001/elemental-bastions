// The camera's two flights as pure functions of time: over a city that is growing, and a tour of one that stands.
// Keys are laid round the city, joined by one smooth curve through time, and then lifted wherever the city is in the way.
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import { fitDistance, type CitySite } from './site.ts'
import type { ShowcaseTier } from './types.ts'

export type FlightKind = 'level-up' | 'tour'

/** Where the camera is, what it looks at, and how far it leans into a turn (radians). */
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

export interface FlightBeat {
  /** Seconds in. */
  at: number
  label: string
}

export interface Flight {
  readonly kind: FlightKind
  readonly duration: number
  readonly beats: readonly FlightBeat[]
  /** When the city starts to grow and how long it may take: only on a level-up. */
  readonly grow: Readonly<{ at: number; seconds: number }> | null
  at(t: number, out: Shot): Shot
}

export interface FlightOptions {
  kind: FlightKind
  site: CitySite
  tier: ShowcaseTier
  faction: FactionId
  seed: number
  /** The camera's vertical field of view in degrees, and its picture's width over its height. */
  fov: number
  aspect: number
  /** For players who asked for less motion: a few still views in place of a flight. */
  stills?: boolean
}

/** How each faction's city is flown over: `height` of the wide views, `pace` (higher is quicker), `bank` in turns. */
export const FLIGHT_STYLE: Readonly<Record<FactionId, Readonly<{ height: number; pace: number; bank: number; sweep: number }>>> = {
  stone: { height: 0.92, pace: 0.92, bank: 0.05, sweep: 0.9 },
  flame: { height: 0.96, pace: 1.1, bank: 0.13, sweep: 1.05 },
  gale: { height: 1.16, pace: 1, bank: 0.16, sweep: 1.15 },
  tide: { height: 1, pace: 0.97, bank: 0.09, sweep: 1 },
}

/** Metres kept above whatever is under the camera. */
export const CLEARANCE = 3
/** How long before and after an obstacle the camera is already up, in seconds. */
const LIFT = 1.3
/** The softness of the join between the free flight and the lift, in metres. */
const SOFT = 2.5
const RATE = 20
/** Looks at the ground below for each of them, so a quick pass does not miss a tower. */
const FINE = 6
const DEG = Math.PI / 180
const MAX_ROLL = 9 * DEG

interface Key {
  t: number
  /** x, y, z, tx, ty, tz. */
  v: number[]
}

/** A curve through the keys that keeps its speed from one to the next and rests at both ends. */
function curve(keys: readonly Key[], c: number, t: number): number {
  let i = 0
  while (i < keys.length - 2 && t > keys[i + 1].t) i++
  const a = keys[i]
  const b = keys[i + 1]
  const span = b.t - a.t
  const slope = (k: number): number => {
    if (k === 0 || k === keys.length - 1) return 0
    const p = keys[k - 1]
    const q = keys[k]
    const r = keys[k + 1]
    const s0 = (q.v[c] - p.v[c]) / (q.t - p.t)
    const s1 = (r.v[c] - q.v[c]) / (r.t - q.t)
    // Weighted to the nearer key, as the curve is not evenly timed.
    return (s0 * (r.t - q.t) + s1 * (q.t - p.t)) / (r.t - p.t)
  }
  const u = clamp((t - a.t) / span, 0, 1)
  const u2 = u * u
  const u3 = u2 * u
  return a.v[c] * (2 * u3 - 3 * u2 + 1) + slope(i) * span * (u3 - 2 * u2 + u)
    + b.v[c] * (3 * u2 - 2 * u3) + slope(i + 1) * span * (u3 - u2)
}

/** Evenly spaced samples, read back smoothly. */
function sampled(s: Float64Array, at: number): number {
  const last = s.length - 1
  const i = clamp(Math.floor(at), 0, Math.max(0, last - 1))
  const u = clamp(at - i, 0, 1)
  const p = s[Math.max(0, i - 1)]
  const a = s[i]
  const b = s[Math.min(last, i + 1)]
  const n = s[Math.min(last, i + 2)]
  return a + 0.5 * u * (b - p + u * (2 * p - 5 * a + 4 * b - n + u * (3 * (a - b) + n - p)))
}

function widest(s: Float64Array, r: number): Float64Array {
  return s.map((_, i) => {
    let m = 0
    for (let k = Math.max(0, i - r); k <= Math.min(s.length - 1, i + r); k++) m = Math.max(m, s[k])
    return m
  })
}

function average(s: Float64Array, r: number): Float64Array {
  return s.map((_, i) => {
    let sum = 0
    for (let k = i - r; k <= i + r; k++) sum += s[clamp(k, 0, s.length - 1)]
    return sum / (2 * r + 1)
  })
}

export function planFlight(o: FlightOptions): Flight {
  const { site, kind, tier } = o
  const style = FLIGHT_STYLE[o.faction]
  const rng = makeRng((o.seed >>> 0) ^ (tier * 0x9e37))
  const dir = rng() < 0.5 ? -1 : 1
  const turn = (rng() - 0.5) * 16
  const fit = fitDistance(site.half, o.fov, o.aspect)
  const R = site.half
  const core = Math.max(24, R * 0.3)
  const mid = Math.min(site.top, 40) * 0.3
  const total = (kind === 'tour' ? 20 + tier * 3 : 9.5 + tier * 0.8) / style.pace

  const keys: Key[] = []
  const put = (share: number, x: number, y: number, z: number, tx: number, ty: number, tz: number): void => {
    keys.push({ t: share * total, v: [site.x + x, y, z, site.x + tx, ty, tz] })
  }
  /** Round the middle: `a` degrees from the War Gate's side, `d` metres off. */
  const round = (share: number, a: number, d: number, y: number, look = mid): void => {
    const r = dir * a * DEG
    put(share, Math.sin(r) * d, y, site.z + Math.cos(r) * d, 0, look, site.z)
  }
  const arc = (
    s0: number, s1: number, a0: number, a1: number, d0: number, d1: number, y0: number, y1: number, skipFirst = false,
  ): void => {
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 24))
    for (let i = skipFirst ? 1 : 0; i <= n; i++) {
      const u = i / n
      round(s0 + (s1 - s0) * u, a0 + (a1 - a0) * u, d0 + (d1 - d0) * u, y0 + (y1 - y0) * u)
    }
  }

  let stops: number[]
  let labels: [number, string][]
  if (kind === 'level-up') {
    // Wide, so the new ground is in the picture; down and round as the walls rise; past the War Gate; and up again.
    const from = -72 * style.sweep + turn
    arc(0, 0.6, from, from + 118 * style.sweep, fit * 0.94, fit * 0.7, fit * 0.56 * style.height, fit * 0.2)
    round(0.76, 10, site.front - site.z + R * 0.3 + 14, R * 0.12 + 9)
    round(1, -30 + turn, fit * 0.92, fit * 0.4 * style.height)
    stops = [0, 0.76, 1]
    labels = [[0, 'The city grows'], [0.68, 'War Gate'], [0.84, 'The new city']]
  } else {
    const lane = site.front - site.z
    round(0, 38 + turn, fit, fit * 0.42 * style.height)
    put(0.15, dir * R * 0.1, R * 0.1 + 11, site.front + R * 0.34 + 16, 0, 7, site.front - 8)
    put(0.24, 0, 10, site.front + 8, 0, 6, site.front - Math.max(26, lane * 0.45))
    put(0.38, 0, 7.5, site.z + Math.max(core + 7, lane * 0.5), 0, 8, site.z)
    arc(0.46, 0.72, 0, 236, core, core * 1.2, R * 0.07 + 11, R * 0.16 + 15)
    arc(0.72, 0.86, 236, 306, core * 1.2, R * 0.86, R * 0.16 + 15, R * 0.24 + 10, true)
    round(1, 390 + turn, fit * 0.94, fit * 0.42 * style.height)
    stops = [0, 0.15, 0.38, 0.6, 0.84, 1]
    labels = [[0, 'The city'], [0.11, 'War Gate'], [0.26, 'The avenue'], [0.42, 'The Citadel'], [0.74, 'The districts'], [0.9, 'The whole city']]
  }

  // The lift: how high the camera must be all along the way, taken early, let go late, and smoothed.
  const n = Math.ceil(total * RATE) + 1
  const step = total / (n - 1)
  const reach = Math.max(2, Math.round(LIFT / step))
  const need = new Float64Array(n)
  for (let i = 0; i < n * FINE; i++) {
    const t = Math.min(total, (i / FINE) * step)
    const k = Math.floor(i / FINE)
    need[k] = Math.max(need[k], site.ceiling(curve(keys, 0, t), curve(keys, 2, t)) + CLEARANCE)
  }
  const high = average(average(widest(need, reach), Math.floor(reach / 2)), Math.floor(reach / 2))
  const lift = high.map((h, i) => {
    const d = h - curve(keys, 1, i * step)
    return 0.5 * (d + Math.sqrt(d * d + SOFT * SOFT))
  })

  const place = (t: number, out: Shot): Shot => {
    out.x = curve(keys, 0, t)
    out.y = curve(keys, 1, t) + sampled(lift, t / step)
    out.z = curve(keys, 2, t)
    out.tx = curve(keys, 3, t)
    out.ty = curve(keys, 4, t)
    out.tz = curve(keys, 5, t)
    out.roll = 0
    return out
  }

  // The lean, from how fast the view turns.
  const roll = new Float64Array(n)
  if (!o.stills) {
    const s = makeShot()
    const yaw = (t: number): number => {
      place(clamp(t, 0, total), s)
      return Math.atan2(s.tx - s.x, s.tz - s.z)
    }
    for (let i = 0; i < n; i++) {
      const d = yaw(i * step + 0.2) - yaw(i * step - 0.2)
      const rate = Math.atan2(Math.sin(d), Math.cos(d)) / 0.4
      // Level at both ends, where the camera is handed on.
      const ends = clamp(Math.min(i, n - 1 - i) * step / 1.5, 0, 1)
      roll[i] = clamp(rate * style.bank, -MAX_ROLL, MAX_ROLL) * ends
    }
    roll.set(average(roll, Math.round(0.4 / step)))
    roll[0] = roll[n - 1] = 0
  }

  return {
    kind,
    duration: total,
    beats: labels.map(([share, label]) => ({ at: share * total, label })),
    grow: kind === 'level-up' ? { at: 0.1 * total, seconds: 0.58 * total } : null,
    at(time, out) {
      const t = clamp(time, 0, total)
      if (o.stills) {
        // Each view holds until half way to the next; the last one is there for the end.
        let k = 0
        while (k < stops.length - 1 && t / total >= (k + 1) / stops.length) k++
        return place(stops[k] * total, out)
      }
      place(t, out)
      out.roll = sampled(roll, t / step)
      return out
    },
  }
}
