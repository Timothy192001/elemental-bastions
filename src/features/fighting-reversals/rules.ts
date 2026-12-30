// A fighter who changes their mind at a fighting pace: right to left, in and out. The numbers, and when there is one (pure).
import type { MotionInput } from '../../game/motion-types.ts'

export const REVERSE = {
  /** they brake for it when they go this fast (m/s) and the stick points this much the other way (cosine) */
  from: 2.4,
  against: -0.5,
  /** the way has turned round when it points this much against the one the stride still has (cosine); a stride and a way
   *  slower than these are none (m/s) */
  round: -0.3,
  stride: 0.4,
  way: 0.02,
  /** slower than this as they brake, they are on the new way already (m/s): the library would let them stand for one tick */
  over: 0.4,
  /** a body that is itself turned faster than this has its own way round (radians a second) */
  spin: 3,
  /** how hard the game brakes (m/s2) */
  brake: 43,
  /** seconds in which the old stride flows into the braking one, and that into the new one */
  plant: 0.085,
  push: 0.16,
  /** the boot that brakes comes down so much further ahead than they will slide, and the one that pushes off is so far behind
   *  if neither stands yet (share of the leg) */
  room: 0.16,
  behind: 0.22,
  /** the new stride is looked for as it is at this speed (m/s) */
  pace: 3.5,
  /** the boot is let go of when its leg would have to be this long (share; the hips give a little), or so many seconds after they went the other way */
  long: 1.02,
  most: 0.26,
  /** the hips sink so far over the boot (m), and take about so long to go down and to come up again (s) */
  sink: 0.1,
  down: 0.12,
  up: 0.24,
  /** a metre of that makes the leg so much shorter (its height over its length, for a boot well behind) */
  nearer: 0.85,
  /** it turns on its ball when the hips have come this much further round (radians), by this share of the rest a tick of a
   *  60th of a second */
  twist: 0.6,
  turn: 0.3,
  /** in how many places of a stride it is looked for the one that fits best */
  looks: 32,
  /** what a place costs whose boot does not stand (m2), and how much the other boot counts */
  loose: 0.6,
  other: 0.3,
} as const

/** Do the legs have the body to themselves? */
export const running = (state: string): boolean => state === 'loco' || state === 'guard:loco'

/** Is the stick pulled back against the way they go, fast enough for a boot to be planted? */
export function brakes(i: MotionInput): boolean {
  const v = Math.sqrt(i.vx * i.vx + i.vz * i.vz)
  const w = Math.sqrt(i.wishX * i.wishX + i.wishZ * i.wishZ)
  return v > REVERSE.from && w > 0.3 && i.vx * i.wishX + i.vz * i.wishZ < REVERSE.against * v * w
}

/** Do they go against the stride (sx, sz) that is still played? */
export function turned(i: MotionInput, sx: number, sz: number): boolean {
  const { vx, vz } = i
  const v = Math.sqrt(vx * vx + vz * vz)
  const s = Math.sqrt(sx * sx + sz * sz)
  return v > REVERSE.way && s > REVERSE.stride && vx * sx + vz * sz < REVERSE.round * v * s
}
