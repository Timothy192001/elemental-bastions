// How somebody cheers (pure): arms thrown up, a fist, clapping overhead, swaying, and a jump now and then. Laid over the
// townsfolk's own standing pose, which goes on breathing and looking about underneath.
import { ARM, FOOT, P, type Pose } from '../../bases/city-details/living-citizens/rig.ts'

export interface Cheer {
  /** seconds, this person's own */
  clock: number
  /** 0..1, this person's own way */
  manner: number
  /** 0 standing about .. 1 as loud as they can */
  joy: number
  /** a basket hangs on the left hand */
  basket: boolean
  /** Reduce motion: nobody jumps */
  calm: boolean
}

export const CHEER = { hop: 0.17, beat: 2.35 } as const

const soft = (k: number): number => {
  const t = Math.max(0, Math.min(1, k))
  return t * t * (3 - 2 * t)
}

/** A hand to its place in front of the body, `k` of the way; `ex..ez`: the side the elbow bends to. */
function hand(p: Pose, side: 1 | -1, x: number, y: number, z: number, ex: number, ey: number, ez: number, k: number): void {
  const o = side === 1 ? P.aL : P.aR
  const to = (i: number, v: number): void => {
    p[o + i] += (v - p[o + i]) * k
  }
  to(ARM.x, x * side)
  to(ARM.y, y)
  to(ARM.z, z)
  to(ARM.follow, 1)
  to(ARM.ex, ex * side)
  to(ARM.ey, ey)
  to(ARM.ez, ez)
  to(ARM.wrist, 0)
}

export function cheer(p: Pose, c: Cheer): void {
  if (c.joy <= 0) return
  const { clock, manner } = c
  // nobody shouts without a breath: each has their own pauses, and the louder it is the fewer
  const pause = Math.sin(clock * (0.55 + manner * 0.3) + manner * 40)
  const k = soft((c.joy * 1.7 - 0.55 + pause * (1.05 - c.joy)) * 1.6) * soft(c.joy * 5)
  if (k <= 0) return
  const t = clock * CHEER.beat * Math.PI * (0.92 + manner * 0.16)
  const beat = Math.sin(t)
  const way = Math.floor(manner * 3.999)
  let lean = -0.05
  if (way === 0) {
    // both arms up, pumping
    for (const side of [1, -1] as const) if (side === -1 || !c.basket) hand(p, side, 0.33 + beat * 0.03, 1.82 + beat * 0.07, 0.1, 0.95, -0.1, 0.15, k)
  } else if (way === 1) {
    // a fist, up and down again
    hand(p, -1, 0.25, 1.68 + beat * 0.2, 0.17 + (1 - beat) * 0.05, 0.8, -0.5, 0.2, k)
    p[P.sYaw] += 0.12 * k
  } else if (way === 2 && !c.basket) {
    // clapping, over the brow
    const apart = 0.035 + 0.17 * Math.abs(Math.cos(t))
    for (const side of [1, -1] as const) hand(p, side, apart, 1.6, 0.34, 0.95, -0.55, -0.1, k)
    lean = -0.02
  } else {
    // an open hand high up, waving from side to side, the body going along
    const sway = Math.sin(t * 0.5)
    hand(p, -1, 0.2 - sway * 0.2, 1.86, 0.08, 0.9, -0.2, 0.1, k)
    p[P.sRoll] += sway * 0.09 * k
    p[P.px] += sway * 0.03 * k
  }
  p[P.sPitch] += lean * k
  p[P.hPitch] -= 0.13 * k
  if (c.calm || manner < 0.22) return
  // off the ground for the upper half of the beat; the knees give before and after
  const up = Math.max(0, Math.sin(t * 0.5 + 0.8)) ** 2 * soft((c.joy - 0.35) * 2.5) * k
  const lift = up * up * CHEER.hop
  p[P.py] += lift * 1.0 - (1 - up) * 0.03 * k
  for (const o of [P.fL, P.fR]) {
    p[o + FOOT.y] += lift
    p[o + FOOT.pitch] += up * 0.35 * k
  }
}
