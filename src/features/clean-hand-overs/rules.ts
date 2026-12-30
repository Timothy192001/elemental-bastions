// When one clip takes over the feet from another (pure). README.md
import type { FootPath } from '../../game/motion-legs.ts'

export const HAND_OVER = {
  /** a clip that goes back or on by more than this in one tick (s) was begun anew or cut: the graph's own measure. A guard
   *  that is held sways to and fro by less */
  back: 0.05,
  skip: 0.2,
  /** places nearer to each other than this need no help (m): a loop that comes round, a stance that hardly differs */
  least: 0.02,
} as const

/** Whose feet a body stands on: the clip and its second, now and a tick ago, and where it had them then. */
export interface Aim {
  path: FootPath | null
  t: number
  was: FootPath | null
  wasT: number
  /** left x, z, yaw, right x, z, yaw (figure space) */
  readonly at: Float32Array
}
export const makeAim = (): Aim => ({ path: null, t: 0, was: null, wasT: 0, at: new Float32Array(6) })

/** Once a tick. `placed`: the feet go where a clip has them (`goal`), not along a stride and not through the air. Do they come
 *  from one clip into another now, which has them elsewhere? */
export function handsOver(a: Aim, placed: boolean, goal: Float32Array): boolean {
  const d = a.t - a.wasT
  let far = 0
  if (placed && a.was !== null && (a.path !== a.was || d < -HAND_OVER.back || d > HAND_OVER.skip))
    for (let i = 0; i < 6; i += 3) {
      const x = goal[i] - a.at[i]
      const z = goal[i + 1] - a.at[i + 1]
      far = Math.max(far, x * x + z * z)
    }
  a.was = placed ? a.path : null
  a.wasT = a.t
  for (let i = 0; i < 6; i++) a.at[i] = goal[i]
  return far > HAND_OVER.least * HAND_OVER.least
}
