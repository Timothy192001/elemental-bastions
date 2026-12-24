// The thumbstick's rules (pure): where a thumb gets the stick, and what its push means.
import { moveVector, stickPush } from '../../../game/stick.ts'

export const CITY_PAD = {
  /** the thumb's side: the left share of the picture, below this share of its height; the rest looks */
  landscape: { side: 0.45, top: 0.2 },
  portrait: { side: 0.5, top: 0.42 },
  /** pushed to the rim it sprints, and goes on until the thumb comes back this far (no stutter at the rim) */
  sprint: 0.97,
  sprintOff: 0.84,
  /** a press on Fire this long before the cannon is loaded still counts (s) */
  buffer: 0.35,
  /** a mouse that moves less than this between down and up has clicked, not looked about (px) */
  click: 5,
} as const

/** Does a finger that comes down at `x, y` (px of a picture `w` by `h`) take the stick? */
export function inStickZone(x: number, y: number, w: number, h: number): boolean {
  const z = h > w ? CITY_PAD.portrait : CITY_PAD.landscape
  return x < w * z.side && y > h * z.top
}

export interface PadStick {
  /** where it stands (px): it goes along with a thumb that slides past the rim, so turning back is felt at once */
  ox: number
  oy: number
  /** the raw push, right and down, at most 1 long */
  x: number
  y: number
  sprint: boolean
}

export const makeStick = (x: number, y: number): PadStick => ({ ox: x, oy: y, x: 0, y: 0, sprint: false })

/** The thumb is at `tx, ty`; `left`, `bottom`: the edges of the usable screen, near which a shorter push is a full one. */
export function dragStick(s: PadStick, tx: number, ty: number, left: number, bottom: number): void {
  Object.assign(s, stickPush(s.ox, s.oy, tx, ty, left, bottom))
  s.sprint = Math.hypot(s.x, s.y) >= (s.sprint ? CITY_PAD.sprintOff : CITY_PAD.sprint)
}

/** The stick as a walk: right and ahead, through the match's own curve. */
export const stickWalk = (s: PadStick): [number, number] => moveVector(s.x, -s.y)
