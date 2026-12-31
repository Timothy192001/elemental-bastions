// A fighter who jumps while backing off comes down going backwards. When that is, and how long the boot they land on stands (pure).
import type { MotionInput } from '../../game/motion-types.ts'

export const HOP = {
  /** m/s: slower than this the landing has the legs, not the stride */
  from: 1.5,
  /** the cosine between the way they go and the way they face: straight back is -1, slantwise back -0.71 */
  back: -0.6,
  /** the boot is let go of when its leg would have to be this long (share of the leg), but not in the first moment, while the
   *  hips still come down to it, and in any case so long after the touch (s) */
  long: 1,
  least: 0.05,
  most: 0.2,
} as const

/** Do they go backwards, fast enough to step on out of a landing? */
export function backs(i: Pick<MotionInput, 'vx' | 'vz'>): boolean {
  const v = Math.sqrt(i.vx * i.vx + i.vz * i.vz)
  return v > HOP.from && i.vz < HOP.back * v
}
