// Signature moves (MASTER_PLAN 7.1): one extra, very element-specific move per element, picked with the
// Swap button (R) in place of the Art and used with the Art button (E / right mouse). They run on an
// Energy bar that refills when you stop using them.
//   Fire  Flamethrower: hold the button; a roaring cone of flame until you let go or the energy runs out.
//   Water Water Whip:   a long whip of water lashes across in front, pulling and soaking whoever it hits.
//   Earth Fissure:      a stomp; a crack races along the ground to the foe and a rock spike bursts up
//                       under them, throwing them into the air.
//   Air   Tornado:      a tornado that wanders toward the nearest foe, pulling in and lifting anyone it
//                       catches.
// Pure: no DOM, no three.js, no randomness. signature-visuals.ts draws them; game.ts says when.
import type { ElementId } from './elements.ts'

export type SigSlot = 'art' | 'sig'

export const SIGNATURE = {
  name: { fire: 'Flamethrower', water: 'Water Whip', earth: 'Fissure', air: 'Tornado' } as Record<ElementId, string>,
  button: { fire: 'Flame', water: 'Whip', earth: 'Fissure', air: 'Tornado' } as Record<ElementId, string>,
  // Energy: full at `max`; refills at `regen` a second once `delay` s have passed since it was last used.
  energy: { max: 100, regen: 16, delay: 0.8 },
  // Flamethrower: drains `drain` a second while held (about 3.5 s from full); `start` is needed to light
  // it. A cone `reach` m long, `minDot` wide (about 26° each side); `dps` damage a second to everyone in
  // it, dealt every `tick` s, with a burn. Flames leave the hands at `speed` m/s.
  flame: { drain: 28, start: 8, reach: 8.5, minDot: 0.9, dps: 30, burn: 2.2, tick: 0.2, speed: 15, perSec: 240 },
  // Water Whip: costs `cost`; a short `windup`, then the whip sweeps `sweep` radians from right to left
  // in `time` s, `reach` m long. A hit does `damage`, pulls the target `pull` toward you, soaks and slows.
  whip: { cost: 30, windup: 0.14, time: 0.42, sweep: 2.1, reach: 9, lag: 0.12, damage: 24, pull: 9, slow: 1.4, width: 0.5 },
  // Fissure: costs `cost`; the stomp lands after `stomp` s, the crack runs at `speed` m/s up to `range`
  // m (to the nearest foe within the `seek` cone, or straight ahead); a crack mark every `step` m. The
  // spike rises in `rise` s, stays `hold` s, sinks in `sink` s; it hits everyone within `radius` m for
  // `damage` and throws them up at `launch` m/s.
  fissure: { cost: 45, stomp: 0.28, speed: 16, range: 16, seek: 0.55, step: 0.75, rise: 0.16, hold: 0.9, sink: 0.45, radius: 1.8, turn: 4, damage: 38, launch: 9, height: 3.2 },
  // Tornado: costs `cost`; lives `life` s, moves at `speed` m/s, turns at most `turn` rad/s toward the
  // nearest foe within `seek` m. Pulls in anyone within `reach` m (hardest near the middle), lifts those
  // within `radius` m and does `dps` damage a second to them, every `tick` s. `height` m tall.
  tornado: { cost: 60, life: 4.5, speed: 6.5, turn: 2.2, seek: 22, reach: 5.5, radius: 2.2, pull: 11, lift: 4.5, dps: 20, tick: 0.25, height: 7.5 },
} as const

/** The energy after `dt` s; `idle` is how long since a signature move last used energy. */
export function stepEnergy(energy: number, dt: number, idle: number, delay: number = SIGNATURE.energy.delay): number {
  const e = SIGNATURE.energy
  if (idle < delay) return energy
  return Math.min(e.max, energy + e.regen * dt)
}

/** The Swap button: Art → signature → Art. */
export function nextSlot(slot: SigSlot): SigSlot {
  return slot === 'art' ? 'sig' : 'art'
}

/** What a signature move costs to start (the flamethrower: enough to light it). */
export function sigCost(id: ElementId): number {
  const s = SIGNATURE
  return id === 'fire' ? s.flame.start : id === 'water' ? s.whip.cost : id === 'earth' ? s.fissure.cost : s.tornado.cost
}

/** Whether a spot (dx, dz) from the flamethrower's nozzle facing (fx, fz) is in the flame cone. */
export function inFlame(dx: number, dz: number, fx: number, fz: number, r = 0): boolean {
  const f = SIGNATURE.flame
  const d = Math.hypot(dx, dz)
  if (d > f.reach + r) return false
  if (d < 0.6) return true
  // a little wider for a fat target
  return (dx * fx + dz * fz) / d >= f.minDot - r / Math.max(1, d) * 0.5
}

/** The flame's damage this step: whole ticks over `acc` seconds held. */
export function flameTicks(acc: number): { n: number; acc: number } {
  const t = SIGNATURE.flame.tick
  const n = Math.floor(acc / t)
  return { n, acc: acc - n * t }
}

/**
 * The whip's sweep angle (radians from straight ahead; + is to the right) at `t` s after the wind-up.
 * Null before it starts and after it ends. Fast in the middle, like a lash.
 */
export function whipAngle(t: number): number | null {
  const w = SIGNATURE.whip
  if (t < 0 || t > w.time) return null
  const u = t / w.time
  const e = u * u * (3 - 2 * u)
  return w.sweep / 2 - w.sweep * e
}

/**
 * A point `u` (0 = hand, 1 = tip) along the whip at `t` s: angle from ahead (radians, + right), distance
 * out (m) and height above the hand (m). The tip lags behind the hand, so it curves like a lash; it
 * shoots out to full length over the first fifth of the sweep.
 */
export function whipPoint(u: number, t: number): { angle: number; d: number; y: number } {
  const w = SIGNATURE.whip
  const back = Math.max(0, t - w.lag * u)
  const a = whipAngle(Math.min(w.time, back)) ?? w.sweep / 2
  const out = Math.min(1, t / (w.time * 0.2))
  const d = w.reach * u * out
  return { angle: a, d, y: -0.35 * u + Math.sin(u * Math.PI) * 0.35 }
}

/** The smallest difference between two angles (radians), -π..π. */
export function angleDiff(a: number, b: number): number {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

/**
 * Where the fissure ends: at the nearest foe (dx, dz from the caster) inside the seek cone and range,
 * else straight ahead at full range. Returns the direction and length.
 */
export function fissureAim(fx: number, fz: number, foes: readonly { dx: number; dz: number }[]): { dirX: number; dirZ: number; len: number; index: number } {
  const f = SIGNATURE.fissure
  let best: { dx: number; dz: number; d: number; i: number } | null = null
  for (let i = 0; i < foes.length; i++) {
    const o = foes[i]
    const d = Math.hypot(o.dx, o.dz)
    if (d < 1 || d > f.range) continue
    if ((o.dx * fx + o.dz * fz) / d < f.seek) continue
    if (!best || d < best.d) best = { dx: o.dx, dz: o.dz, d, i }
  }
  if (!best) return { dirX: fx, dirZ: fz, len: f.range * 0.75, index: -1 }
  return { dirX: best.dx / best.d, dirZ: best.dz / best.d, len: best.d, index: best.i }
}

/** The spike's height (0..1 of full) `t` s after it starts to rise; -1 once it is gone. `hold`: how long it
 *  stands (longer in a one-on-one). */
export function spikeRise(t: number, hold: number = SIGNATURE.fissure.hold): number {
  const f = SIGNATURE.fissure
  if (t < 0) return 0
  if (t < f.rise) {
    const u = t / f.rise
    return 1 - (1 - u) * (1 - u) * (1 - u)
  }
  if (t < f.rise + hold) return 1
  if (t < f.rise + hold + f.sink) return 1 - (t - f.rise - hold) / f.sink
  return -1
}

/** Turn a heading (radians, atan2(x, z)) toward `want` by at most `max` radians. */
export function turnToward(heading: number, want: number, max: number): number {
  const d = angleDiff(want, heading)
  return heading + Math.max(-max, Math.min(max, d))
}

/** How hard the tornado pulls something `dist` m from its middle (0..1): strongest close in. */
export function tornadoPull(dist: number): number {
  const t = SIGNATURE.tornado
  if (dist >= t.reach) return 0
  const u = dist / t.reach
  return (1 - u) * (1 - u * 0.5)
}

/** The funnel's radius (m) at height `h01` (0 = ground, 1 = top): narrow at the foot, wide at the top. */
export function funnelRadius(h01: number): number {
  const t = SIGNATURE.tornado
  const h = Math.max(0, Math.min(1, h01))
  return t.radius * (0.25 + 1.35 * h * h + 0.2 * h)
}

/** The tornado's strength over its life (0..1): spins up, then dies away at the end. */
export function tornadoLevel(age: number): number {
  const t = SIGNATURE.tornado
  if (age < 0 || age >= t.life) return 0
  return Math.min(1, age / 0.35) * Math.min(1, (t.life - age) / 0.6)
}
