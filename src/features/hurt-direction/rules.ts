// Which way the mark of a blow points while the camera turns, and how strongly it shows. Pure: no DOM, no Three.js. See README.md.
import { HURT, arcAlpha } from '../../game/hurt.ts'

export const MARK = {
  /** how strongly a mark shows for the strength the game gives a blow (light: 0.55, heavy: 1). It is slim, so a light one has to
   *  show more than the wide smear did; a very small one (0.16) stays faint. */
  faint: 0.2,
  gain: 1.25,
  /** from this strength on it is the heavy blow's mark */
  heavy: HURT.arc.heavy,
} as const

/** The mark's opacity `t` seconds after a blow of strength `k`: in, held and out as the game's own. */
export function markAlpha(t: number, k: number): number {
  return arcAlpha(t, k <= 0 ? 0 : Math.min(1, MARK.faint + (k - 0.16) * MARK.gain))
}

/** Which way a camera turned like this looks over the ground (as `camYaw`: along (sin, cos)). */
export const headingOf = (q: { x: number; y: number; z: number; w: number }): number =>
  Math.atan2(-2 * (q.x * q.z + q.w * q.y), 2 * (q.x * q.x + q.y * q.y) - 1)

/** Where the mark points now (degrees clockwise from up, 0 to 360): `angle` was right for a camera that looked along `then`. */
export function angleNow(angle: number, then: number, now: number): number {
  const a = (angle + ((now - then) * 180) / Math.PI) % 360
  return a < 0 ? a + 360 : a
}

/** The angle in the `rotate(..deg)` of a style, or NaN. */
export function angleIn(transform: string): number {
  const m = /rotate\((-?[\d.]+)deg\)/.exec(transform)
  return m ? +m[1] : NaN
}
