// What a trebuchet throws and what is left of it (pure): how a shot tumbles, what trails behind it, and the pieces it breaks
// into. Where it flies, when it lands and whom it strikes are the fight's own (`siege-ram-catapult`). No page, no Three.
import type { FactionId } from '../../bases/core/index.ts'

export const HURLED = {
  /** m from its middle to its side, in the sling as in the air */
  size: 0.72,
  /** m over the arm's end while it lies in the sling; let go, it leaves from the end itself (rules.ts there, `tip`) */
  lies: 0.5,
  /** how finely it is cut, and a piece of it: 20 x (n + 1) x (n + 1) triangles */
  detail: 5,
  chip: 2,
  /** bits a second that come off it in the air */
  trail: 26,
  /** m/s² on its pieces; what a bounce leaves of their fall and of their way; slower than `still` m/s they lie */
  g: 15,
  bounce: 0.34,
  drag: 0.55,
  still: 1.7,
  /** seconds a piece lies there, and sinks away */
  lie: 2.6,
  sink: 0.7,
  /** on a wall's walk the pieces fly this share as far: they would hang in the air past its edge */
  walk: 0.4,
  /** most pieces there are at once: the oldest go first */
  most: 72,
} as const

export interface HurledLook {
  /** turns a second about the axis across its way */
  spin: number
  /** pieces it breaks into, m of the largest and the smallest, m/s outward and up */
  pieces: number
  big: number
  small: number
  out: number
  up: number
}

/** Stone comes apart in a few heavy lumps, ice in many quick splinters, a fire pot wide, sandstone low. */
export const LOOKS: Readonly<Record<FactionId, HurledLook>> = {
  stone: { spin: 0.7, pieces: 10, big: 0.42, small: 0.13, out: 3.6, up: 5.2 },
  flame: { spin: 1, pieces: 9, big: 0.3, small: 0.11, out: 4.2, up: 4.6 },
  tide: { spin: 0.85, pieces: 13, big: 0.34, small: 0.1, out: 4.6, up: 5 },
  gale: { spin: 1.5, pieces: 11, big: 0.28, small: 0.1, out: 5.4, up: 3.4 },
}

/** Numbers of a piece in `Pieces.d`. */
export const P = { x: 0, y: 1, z: 2, vx: 3, vy: 4, vz: 5, floor: 6, size: 7, ax: 8, ay: 9, az: 10, turn: 11, spin: 12, age: 13, wide: 14, long: 15 } as const
export const EACH = 16

/** The pieces on the ground of one fight: fixed numbers, nothing made while they fly. */
export class Pieces {
  /** (doubles: a number read back out of singles costs as much and drifts) */
  readonly d = new Float64Array(HURLED.most * EACH)
  count = 0

  /** Breaks a shot at (x, y, z), `y` the ground there, into `n` pieces that fly on the way it came (`wx`, `wz`, one long). */
  shatter(f: FactionId, x: number, y: number, z: number, wx: number, wz: number, walk: boolean, n: number, ground: (x: number, z: number) => number, rand: () => number): void {
    const L = LOOKS[f]
    const far = walk ? HURLED.walk : 1
    const { d } = this
    for (let i = 0; i < n; i++) {
      if (this.count === HURLED.most) this.drop(0)
      const o = this.count++ * EACH
      const a = ((i + rand() * 0.8) / n) * Math.PI * 2
      // (a large piece goes less far than a small one)
      const k = i / Math.max(1, n - 1)
      const size = L.big + (L.small - L.big) * k
      const v = L.out * (0.45 + 0.55 * k + rand() * 0.45) * far
      const sin = Math.sin(a), cos = Math.cos(a)
      d[o + P.x] = x + sin * 0.3
      d[o + P.y] = y + 0.25 + rand() * 0.35
      d[o + P.z] = z + cos * 0.3
      d[o + P.vx] = sin * v + wx * 1.6 * far
      d[o + P.vy] = L.up * (0.55 + 0.35 * k + rand() * 0.5)
      d[o + P.vz] = cos * v + wz * 1.6 * far
      // the ground where it will come down: asked once, for the game's ground is not free to ask
      const t = (2 * d[o + P.vy]) / HURLED.g
      d[o + P.floor] = walk ? y : ground(d[o + P.x] + d[o + P.vx] * t, d[o + P.z] + d[o + P.vz] * t)
      d[o + P.size] = size
      const up = rand() * 2 - 1, r = Math.sqrt(1 - up * up), b = rand() * Math.PI * 2
      d[o + P.ax] = Math.sin(b) * r
      d[o + P.ay] = up
      d[o + P.az] = Math.cos(b) * r
      d[o + P.turn] = rand() * Math.PI * 2
      d[o + P.spin] = (5 + rand() * 9) * (rand() < 0.5 ? -1 : 1)
      d[o + P.age] = 0
      d[o + P.wide] = 0.75 + rand() * 0.4
      d[o + P.long] = 0.9 + rand() * 0.7
    }
  }

  step(dt: number): void {
    const { d } = this
    for (let i = this.count - 1; i >= 0; i--) {
      const o = i * EACH
      d[o + P.age] += dt
      if (d[o + P.age] > HURLED.lie + HURLED.sink) {
        this.drop(i)
        continue
      }
      if (d[o + P.spin] === 0) continue
      d[o + P.vy] -= HURLED.g * dt
      d[o + P.x] += d[o + P.vx] * dt
      d[o + P.y] += d[o + P.vy] * dt
      d[o + P.z] += d[o + P.vz] * dt
      d[o + P.turn] += d[o + P.spin] * dt
      const low = d[o + P.floor] + d[o + P.size] * 0.4
      if (d[o + P.y] > low || d[o + P.vy] > 0) continue
      d[o + P.y] = low
      if (-d[o + P.vy] * HURLED.bounce < HURLED.still) d[o + P.vx] = d[o + P.vy] = d[o + P.vz] = d[o + P.spin] = 0
      else {
        d[o + P.vy] *= -HURLED.bounce
        d[o + P.vx] *= HURLED.drag
        d[o + P.vz] *= HURLED.drag
        d[o + P.spin] *= HURLED.drag
      }
    }
  }

  /** Out of the list; the others keep their order, oldest first. */
  private drop(i: number): void {
    this.d.copyWithin(i * EACH, (i + 1) * EACH, this.count * EACH)
    this.count--
  }

  clear(): void {
    this.count = 0
  }
}

/** How far a piece has sunk away, 0..1. */
export const sunk = (age: number): number => (age <= HURLED.lie ? 0 : Math.min(1, (age - HURLED.lie) / HURLED.sink))
