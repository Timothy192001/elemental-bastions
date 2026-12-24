// How things fly (pure). One parabola for thrown elements and cannon shells alike: what the preview draws, what the shot
// flies and what the crews aim by are the same three lines.
import type { RampartSpace } from './rampartWalkway.ts'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export const flightAt = (from: Vec3, v: Vec3, g: number, t: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 => {
  out.x = from.x + v.x * t
  out.y = from.y + v.y * t - 0.5 * g * t * t
  out.z = from.z + v.z * t
  return out
}

/** The speed that takes something from `a` to `b` in `t` seconds under `g`. */
export const throwIn = (a: Vec3, b: Vec3, g: number, t: number): Vec3 => ({
  x: (b.x - a.x) / t,
  y: (b.y - a.y) / t + 0.5 * g * t,
  z: (b.z - a.z) / t,
})

/** Does the flight pass over all masonry on its way (its last metre is the target's own ground). */
export function flightClear(space: RampartSpace, from: Vec3, v: Vec3, g: number, t: number): boolean {
  const flat = Math.hypot(v.x, v.z)
  const n = Math.min(160, Math.max(24, Math.ceil((flat * t) / 0.25)))
  const p = { x: 0, y: 0, z: 0 }
  for (let i = 1; i < n; i++) {
    flightAt(from, v, g, (t * i) / n, p)
    if (space.solidAt(p.x, p.y, p.z)) return false
  }
  return true
}

export interface Lob {
  v: Vec3
  time: number
  clear: boolean
}

/** A throw at about `speed` that lands on `to`: as flat as the battlements allow, higher where they are in the way. */
export function lobOver(space: RampartSpace, from: Vec3, to: Vec3, speed: number, g: number): Lob {
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
  let time = Math.max(0.18, d / speed)
  let v = throwIn(from, to, g, time)
  for (let i = 0; i < 16; i++) {
    if (flightClear(space, from, v, g, time)) return { v, time, clear: true }
    time = time * 1.12 + 0.03
    v = throwIn(from, to, g, time)
  }
  return { v, time, clear: false }
}

/** Where a shot let go like this comes down, and when. */
export function landing(from: Vec3, v: Vec3, g: number, ground: (x: number, z: number) => number, most = 8): Vec3 & { time: number } {
  const p = { x: 0, y: 0, z: 0 }
  let a = 0
  let b = most
  for (let t = 0.05; t < most; t += 0.05) {
    flightAt(from, v, g, t, p)
    if (p.y <= ground(p.x, p.z)) {
      b = t
      break
    }
    a = t
  }
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2
    flightAt(from, v, g, m, p)
    if (p.y <= ground(p.x, p.z)) b = m
    else a = m
  }
  flightAt(from, v, g, b, p)
  return { ...p, time: b }
}

/** The lower of the two angles (radians up) that carry a shot of `speed` over `flat` metres to `rise`; null: too far. */
export function pitchFor(flat: number, rise: number, speed: number, g: number): number | null {
  const s2 = speed * speed
  const d = s2 * s2 - g * (g * flat * flat + 2 * rise * s2)
  return d < 0 ? null : Math.atan2(s2 - Math.sqrt(d), g * flat)
}
