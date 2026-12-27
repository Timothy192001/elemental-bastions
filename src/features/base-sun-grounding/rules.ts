// What stands in a base's yard throws a shadow on the ground, worked out from its footprint, its height and where the sun
// is (pure: no page, no three.js). `ground.ts` draws it.
import type { Shape } from '../../bases/walker/index.ts'

export const SUN = {
  /** half the side (m) of the ground that is drawn, and of how many metres it moves on at a time (whole pixels: see `stepOf`) */
  half: 40,
  step: 10,
  /** pixels across that ground */
  pixels: 1024,
  /** a shadow is never longer than this many times what throws it is high (a low sun's would cross the whole yard) */
  longest: 2.6,
  /** the darkest a shadow gets, by day; what the moon leaves of it */
  dark: 0.5,
  moon: 0.45,
  /** drawn anew once the end of a one-metre shadow has moved this far (m) */
  moved: 0.02,
  /** things lower than this throw none; an endless one (it only stops the walker) counts as so high, and none as higher than `most` */
  least: 0.25,
  endless: 1.8,
  most: 12,
  /** people whose shadows are drawn, and how far off (m) they are gone */
  people: 24,
  far: 34,
  /** beyond the War Gate the street is no longer flat (m): the yard's shadows end there */
  gate: 41,
} as const

export interface Slope {
  /** where the top of something one metre high throws its shadow, seen from its foot (m) */
  x: number
  z: number
  /** how dark, 0..1 */
  dark: number
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** From the way to the sun (any length) and how much of the light is the moon's, into `out`. */
export function slopeOf(x: number, y: number, z: number, moon: number, out: Slope): Slope {
  const flat = Math.sqrt(x * x + z * z)
  const long = Math.sqrt(flat * flat + y * y) || 1
  const reach = y > 0 ? Math.min(SUN.longest, flat / Math.max(1e-6, y)) : SUN.longest
  const k = flat > 1e-6 ? -reach / flat : 0
  out.x = x * k
  out.z = z * k
  // a sun on the horizon lights the ground no more than the sky does
  out.dark = SUN.dark * clamp01((y / long - 0.05) / 0.22) * (1 - (1 - SUN.moon) * clamp01(moon))
  return out
}

/** The middle of the drawn ground for somebody at `v`: it moves on in steps, and only once they have left its middle part. */
export function stepOf(v: number, now: number): number {
  return Math.abs(v - now) < SUN.step * 0.75 ? now : Math.round(v / SUN.step) * SUN.step
}

export interface Opening { minX: number; maxX: number; minZ: number }

/** How high (m) a shape throws its shadow from; 0 = it throws none. The War Gate's leaves swing, and would leave theirs behind. */
export function throwsFrom(s: Shape, gate: Opening): number {
  if (s.minZ > gate.minZ - 5 && s.minX > gate.minX - 0.6 && s.maxX < gate.maxX + 0.6) return 0
  if (s.height < SUN.least) return 0
  return s.height === Infinity ? SUN.endless : Math.min(SUN.most, s.height)
}

/** Triangles of a flat outline: corner numbers, three a triangle (three.js's own, handed in). */
export type Cut = (pts: Shape['pts']) => readonly (readonly number[])[]

/**
 * Everything that stands there as one list of corners (x, height, z): each outline on the ground, once more at its top, and
 * its sides. Slid along the sun by their height and laid flat, they cover just the ground that is in shadow.
 */
export function shadowBodies(shapes: readonly Shape[], gate: Opening, cut: Cut): Float32Array {
  const out: number[] = []
  for (const s of shapes) {
    const h = throwsFrom(s, gate)
    if (!h) continue
    for (const t of cut(s.pts)) {
      for (const y of [0, h]) for (const i of t) out.push(s.pts[i][0], y, s.pts[i][1])
    }
    for (let i = 0; i < s.pts.length; i++) {
      const [ax, az] = s.pts[i]
      const [bx, bz] = s.pts[(i + 1) % s.pts.length]
      out.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az)
    }
  }
  return new Float32Array(out)
}

/** Where somebody's shadow lies: on the floor they last stood on, further off the higher they are over it. */
export class Footing {
  y = 0
  private was = 0
  private known = false
  private flying = false
  private still = 0

  /** `y` (m) of their feet, `dt` seconds later. Returns how high they are off that floor. */
  step(y: number, dt: number): number {
    const rise = this.known && dt > 0 ? (y - this.was) / dt : 0
    this.was = y
    this.known = true
    // no stairs are climbed as fast as a jump goes off; it is over where they come down, or stay up (on a higher floor)
    if (rise > 3) this.flying = true
    this.still = Math.abs(rise) < 0.3 ? this.still + dt : 0
    if (y <= this.y || this.still > 0.25) this.flying = false
    if (!this.flying) this.y = y
    return y - this.y
  }
}
