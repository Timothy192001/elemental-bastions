// Lamps at night as plain numbers: how dark it is, how a flame wavers, which lamps are worth a real light, and the
// shadow a lamp throws of somebody standing near it. Pure: no DOM, no Three.
import {
  FIRE, FIRE_LIGHT, firePoint, type AtmosphereLook, type CityPlaces, type FireKind,
} from '../../city-details/lighting-atmosphere/index.ts'

export interface Lamp {
  kind: FireKind
  /** The middle of its flame. */
  x: number
  y: number
  z: number
  /** The ground under it, and the way it faces. */
  ground: number
  yaw: number
  phase: number
  scale: number
}

/** The lamps of a city's own fires. `groundAt` gives the height of the ground (default: flat at 0). */
export function lampsFrom(places: Pick<CityPlaces, 'fires'>, groundAt: (x: number, z: number) => number = () => 0): Lamp[] {
  return places.fires.map((f) => {
    const p = firePoint(f)
    return { kind: f.kind, ...p, ground: groundAt(p.x, p.z), yaw: f.yaw, phase: f.phase, scale: f.scale }
  })
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** 0 by day .. 1 once it is dark: everything here is scaled by it, so by day nothing is added. */
export const nightShare = (look: Pick<AtmosphereLook, 'lamps'>): number => smooth(0.45, 0.95, look.lamps)

/** 0..1 of a full moon's light. Sun and moon change places in the dark, so this never jumps. */
export const moonShare = (look: Pick<AtmosphereLook, 'moon' | 'sunIntensity'>): number => (look.moon > 0.5 ? clamp01(look.sunIntensity / 0.7) : 0)

/** How far each kind wavers: a bare flame a good deal, one behind panes hardly at all. */
export const WAVER: Readonly<Record<FireKind, { breath: number; flutter: number; gust: number; sway: number }>> = {
  brazier: { breath: 0.1, flutter: 0.08, gust: 0.22, sway: 0.07 },
  hearth: { breath: 0.09, flutter: 0.06, gust: 0.1, sway: 0.05 },
  lantern: { breath: 0.035, flutter: 0.02, gust: 0.04, sway: 0.012 },
}

const hash = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}
/** Smooth noise, -1..1. */
const noise = (t: number): number => {
  const i = Math.floor(t)
  const f = t - i
  return (hash(i) + (hash(i + 1) - hash(i)) * f * f * (3 - 2 * f)) * 2 - 1
}

export interface Waver {
  /** Brightness, about 1. */
  level: number
  /** How far the flame leans, metres. */
  x: number
  z: number
  /** 0..1: how low it burns just now. A low flame is redder. */
  low: number
}

/** A flame at a time: it breathes, flutters, and every several seconds a draught presses it down. `calm` 0..1 stills it. */
export function waver(time: number, phase: number, kind: FireKind, calm = 0, out: Waver = { level: 1, x: 0, z: 0, low: 0 }): Waver {
  const w = WAVER[kind]
  const k = 1 - clamp01(calm)
  const t = time + phase * 7.3
  const gust = smooth(0.62, 1, noise(t * 0.45 + 31))
  const v = (noise(t * 1.1) * w.breath + noise(t * 4.3 + 9) * w.flutter - gust * w.gust) * k
  out.level = 1 + v
  out.x = noise(t * 1.7 + 51) * w.sway * k
  out.z = noise(t * 1.9 + 87) * w.sway * k
  out.low = clamp01(-v / 0.35)
  return out
}

type Point3 = Readonly<{ x: number; y: number; z: number }>

/** Lamps behind the camera count as this much farther: they light little that is seen. */
const BEHIND = 1.5
/** A light within this of a lamp (metres) already serves it. */
const SERVED = 1.4

/** Whether one of somebody else's lights burns at this lamp. */
export const servedBy = (lamp: Point3, taken: readonly Point3[]): boolean =>
  taken.some((t) => Math.hypot(t.x - lamp.x, t.y - lamp.y, t.z - lamp.z) < SERVED)

/** The lamps (by place in the list) worth a light, best first, at most `most`. `held` ones are favoured, so lights do
 *  not swap to and fro; lamps in `taken` have one already. `ahead` is the way the camera looks. */
export function rankLamps(
  lamps: readonly Lamp[], eye: Point3, ahead: Point3 | null, most: number, held: ReadonlySet<number>, taken: readonly Point3[],
): number[] {
  const scored: { i: number; d: number }[] = []
  lamps.forEach((l, i) => {
    const dx = l.x - eye.x
    const dy = l.y - eye.y
    const dz = l.z - eye.z
    let d = Math.hypot(dx, dy, dz)
    if (d >= FIRE.far || servedBy(l, taken)) return
    if (ahead && d > 6 && dx * ahead.x + dy * ahead.y + dz * ahead.z < 0) d *= BEHIND
    if (l.kind === 'lantern') d *= 1.2
    if (held.has(i)) d *= FIRE.keep
    scored.push({ i, d })
  })
  return scored.sort((a, b) => a.d - b.d || a.i - b.i).slice(0, most).map((s) => s.i)
}

export const PERSON = {
  height: 1.7,
  /** A lamp throws a shadow within this (metres), and it fades from here. */
  reach: 9,
  near: 5,
  /** Shortest and longest shadow. */
  least: 0.55,
  most: 3.2,
} as const

export interface PersonShadow {
  /** The way it falls, a unit vector over the ground. */
  x: number
  z: number
  length: number
  /** 0..1 */
  dark: number
}

/** The shadow lamps throw of somebody at (x, z). Between two lamps as bright as each other there is none, so it never
 *  jumps from one side to the other. `lit` is each lamp's light, 0..1. */
export function personShadow(
  x: number, y: number, z: number, lamps: readonly Lamp[], lit: ArrayLike<number>, out: PersonShadow = { x: 0, z: 1, length: 0, dark: 0 },
): PersonShadow {
  let best = 0
  let next = 0
  let from = -1
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i]
    if (!(lit[i] > 0)) continue
    const d = Math.hypot(l.x - x, l.z - z)
    if (d >= PERSON.reach) continue
    const h = l.y - y
    const e = (lit[i] * FIRE_LIGHT[l.kind].intensity * (1 - smooth(PERSON.near, PERSON.reach, d))) / (d * d + h * h + 0.5)
    if (e > best) {
      next = best
      best = e
      from = i
    } else if (e > next) next = e
  }
  out.dark = 0
  if (from < 0) return out
  const l = lamps[from]
  const d = Math.hypot(l.x - x, l.z - z)
  if (d > 1e-3) {
    out.x = (x - l.x) / d
    out.z = (z - l.z) / d
  }
  const over = Math.max(0.35, l.y - y - PERSON.height)
  out.length = Math.min(PERSON.most, Math.max(PERSON.least, (PERSON.height * d) / over))
  out.dark = clamp01(best * 1.6) * (1 - next / best)
  return out
}
