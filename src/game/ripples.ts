// Ripple rules for the lagoon (MASTER_PLAN 3.6). Pure: no DOM, no three.js.
// A ripple is a ring that starts where something touched the water, travels outward and fades.
// The water shader draws up to RIPPLES.max of them; when full, the oldest one is replaced.

export const RIPPLES = {
  max: 16,
  life: 2.6, // seconds until a ring is gone
  speed: 1.7, // metres per second the ring travels outward
  start: 0.2, // ring radius at birth
  stepEvery: 0.42, // a wading fighter makes a ring this often
  minSpeed: 0.6, // ... while moving faster than this (m/s)
  teleport: 3, // a jump in position bigger than this is a respawn, not a stride
  step: 0.45, // ring strength: a wading step
  hit: 1, // a fighter hit standing in the water
  shot: 1.4, // a bending shot landing in the water
}

export interface Ripple {
  x: number
  z: number
  t0: number
  s: number
}

export function makeRipples(): Ripple[] {
  return Array.from({ length: RIPPLES.max }, () => ({ x: 0, z: 0, t0: -1e9, s: 0 }))
}

/** Start a ring at (x, z) at time t, replacing the oldest one. */
export function addRipple(list: Ripple[], x: number, z: number, t: number, s: number): void {
  let oldest = 0
  for (let i = 1; i < list.length; i++) if (list[i].t0 < list[oldest].t0) oldest = i
  const r = list[oldest]
  r.x = x
  r.z = z
  r.t0 = t
  r.s = s
}

/** How far the ring has travelled after `age` seconds. */
export function rippleFront(age: number): number {
  return RIPPLES.start + age * RIPPLES.speed
}

/** Ring strength after `age` seconds (0 before it starts and once it is gone). */
export function rippleAmp(age: number, s: number): number {
  if (age < 0 || age > RIPPLES.life) return 0
  return s * (1 - age / RIPPLES.life)
}

export interface Circle {
  x: number
  z: number
  r: number
}

/** Standing in open water: inside the lagoon (a little in from its edge) and off any dry pad. */
export function inWater(x: number, z: number, lagoon: Circle, pads: Circle[]): boolean {
  if (Math.hypot(x - lagoon.x, z - lagoon.z) > lagoon.r - 0.4) return false
  for (const p of pads) if (Math.hypot(x - p.x, z - p.z) < p.r) return false
  return true
}

export interface WadeState {
  px: number
  pz: number
  pt: number
  last: number
  fresh: boolean
}

export function makeWade(): WadeState {
  return { px: 0, pz: 0, pt: 0, last: -1e9, fresh: true }
}

/** A fighter moving through the water: returns the strength of a new ring now, or 0. */
export function stepWade(w: WadeState, x: number, z: number, t: number, wet: boolean): number {
  const dt = t - w.pt
  const d = Math.hypot(x - w.px, z - w.pz)
  const first = w.fresh || d > RIPPLES.teleport
  w.px = x
  w.pz = z
  w.pt = t
  w.fresh = false
  if (first || !wet || dt <= 0) return 0
  if (d / dt < RIPPLES.minSpeed) return 0
  if (t - w.last < RIPPLES.stepEvery) return 0
  w.last = t
  return RIPPLES.step
}
