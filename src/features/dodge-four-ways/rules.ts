// Which way a dodge leaves, and which second of that way's clip is shown (pure: no page, no Three).
import type { RoleId } from '../../game/motion-roles.ts'

export type Way = 'dash.f' | 'dash.b' | 'dash.l' | 'dash.r'
export const WAYS = ['dash.f', 'dash.b', 'dash.l', 'dash.r'] as const satisfies readonly RoleId[]

export const TIME = {
  /** the share of the dodge's own clip (the fight's rules are timed by it) by which the push has carried the fighter most of
   *  the way: here the boots are down again */
  spin: 0.54,
  /** seconds of the four clips: they stand on guard at first. The fighter is off at once, so they begin where the knees are loaded ... */
  from: 0.1,
  /** ... and this is where they land */
  land: 0.5,
} as const

/** Within this of straight ahead or straight back (radians) it goes there; between them, to the side. */
const NARROW = Math.PI / 4 - 0.02

/** `x`, `z`: where the dodge goes in the world; `yaw`: the way the body faces (its left is cos yaw, -sin yaw). */
export function wayOf(x: number, z: number, yaw: number): Way {
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  const left = x * cos - z * sin
  const ahead = x * sin + z * cos
  const off = Math.abs(Math.atan2(left, ahead))
  if (off < NARROW) return 'dash.f'
  if (off > Math.PI - NARROW) return 'dash.b'
  return left > 0 ? 'dash.l' : 'dash.r'
}

/** The second of a clip `long` s long to show when the dodge's own, `whole` s long, would be at `t`. */
export function clipTime(t: number, whole: number, long: number): number {
  const { spin, from, land } = TIME
  const u = t / whole
  if (!(u > 0)) return from
  if (u < spin) return from + ((land - from) * u) / spin
  return u < 1 ? land + ((long - land) * (u - spin)) / (1 - spin) : long
}
