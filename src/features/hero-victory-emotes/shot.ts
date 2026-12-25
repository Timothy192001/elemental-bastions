// Where the camera goes when a fight is over: before the player and a little to one side, near enough to see the face and
// far enough for the whole gesture, with nobody and nothing in between. Pure.
import { clamp, mix, smooth, wrap } from '../../game/motion-math.ts'
import type { Kind } from './figures.ts'

export const SHOT = {
  /** s from the game's own picture to this one, and until it is still */
  glide: 1.35,
  settle: 7,
  /** how much nearer it comes meanwhile, and how far round it goes (rad) */
  dolly: 0.12,
  arc: 0.2,
  /** nobody stands nearer to its line than this (rad), when they are nearer than the camera */
  clear: 0.62,
  /** the least it is over the ground (m) */
  low: 0.4,
} as const

const RAD = Math.PI / 180
/** each kind: what of the body fills the picture (m), how much of its height (share), aim and eye over the feet (m) */
const FRAME: Readonly<Record<Kind, { tall: number; wide: number; fill: number; aim: number; eye: number }>> = {
  victory: { tall: 2.05, wide: 1.5, fill: 0.7, aim: 1.02, eye: 1.18 },
  rise: { tall: 1.5, wide: 1.7, fill: 0.62, aim: 0.62, eye: 0.98 },
  sink: { tall: 1.5, wide: 1.5, fill: 0.62, aim: 0.66, eye: 0.98 },
}
/** how far from straight ahead it may stand (degrees), the best first */
const SIDES = [34, 48, 62, 76, 90, 20, 106, 122, 140] as const

export interface Spot {
  x: number
  /** the ground they stand on */
  y: number
  z: number
}

export interface Shot {
  kind: Kind
  /** round the player, the way `yaw` counts */
  azimuth: number
  /** the way it goes on round */
  way: 1 | -1
  distance: number
}

/** How far off the camera has to be for a kind, with a field of view (degrees, upright) and the picture's shape. */
export function reachOf(kind: Kind, fov: number, aspect: number): number {
  const f = FRAME[kind]
  const half = Math.tan((fov * RAD) / 2)
  return clamp(Math.max(f.tall / f.fill / (2 * half), f.wide / 0.86 / (2 * half * aspect)), 2.5, 6.5)
}

/**
 * The best place for it. `from`: where the camera is now; `other`: whoever else is in the fight; `free`: whether the line
 * from the player's chest to a place is clear.
 */
export function shotFor(kind: Kind, me: Spot & { yaw: number }, from: Spot, other: Spot | null, fov: number, aspect: number, free: (x: number, y: number, z: number) => boolean): Shot {
  const now = Math.atan2(from.x - me.x, from.z - me.z)
  const far = reachOf(kind, fov, aspect)
  let best: Shot | null = null
  let least = Infinity
  for (const near of [1, 0.8, 0.64]) {
    const distance = far * near
    const there = other && Math.hypot(other.x - me.x, other.z - me.z) < distance + 0.6 ? Math.atan2(other.x - me.x, other.z - me.z) : null
    for (let i = 0; i < SIDES.length; i++)
      for (const side of [1, -1] as const) {
        const azimuth = me.yaw + side * SIDES[i] * RAD
        // round further the way it stands off, so the face is never left; away from whoever is there
        const way = there === null ? (SIDES[i] > 40 ? (-side as 1 | -1) : side) : wrap(azimuth - there) > 0 ? 1 : -1
        const last = azimuth + way * SHOT.arc
        let cost = i * 0.5 + Math.abs(wrap(azimuth - now)) * 0.55 + (1 - near) * 9
        if (there !== null && Math.abs(wrap(azimuth - there)) < SHOT.clear) cost += 30
        for (const a of [azimuth, (azimuth + last) / 2, last]) if (!free(me.x + Math.sin(a) * distance, me.y + FRAME[kind].eye, me.z + Math.cos(a) * distance)) cost += 40
        if (cost < least) {
          least = cost
          best = { kind, azimuth, way, distance }
        }
      }
  }
  return best!
}

/** The picture `t` seconds in: `eye` and `aim`, from where the camera was and looked (`cut`: there at once, and still). */
export function lookAt(shot: Shot, me: Spot, t: number, was: { eye: Spot; aim: Spot }, cut: boolean, eye: Spot, aim: Spot): void {
  const f = FRAME[shot.kind]
  const on = cut ? 0 : smooth(t / SHOT.settle)
  const far = shot.distance * (1 - SHOT.dolly * on)
  const a = shot.azimuth + shot.way * SHOT.arc * on
  // (a loser's face comes up, and the picture with it)
  const up = shot.kind === 'victory' ? 0 : 0.1 * (cut ? 1 : smooth((t - 1.5) / 2.5))
  const k = cut ? 1 : smooth(t / SHOT.glide)
  // round the player, not through them
  const x0 = was.eye.x - me.x
  const z0 = was.eye.z - me.z
  const a0 = Math.atan2(x0, z0)
  const turn = a0 + wrap(a - a0) * k
  const r = mix(Math.hypot(x0, z0), far, k)
  eye.x = me.x + Math.sin(turn) * r
  eye.y = mix(was.eye.y, me.y + f.eye, k)
  eye.z = me.z + Math.cos(turn) * r
  aim.x = mix(was.aim.x, me.x, k)
  aim.y = mix(was.aim.y, me.y + f.aim + up, k)
  aim.z = mix(was.aim.z, me.z, k)
}
