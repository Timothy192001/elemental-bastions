// A swinging foot of a body that goes sideways or backwards clears the floor (pure). The stride's clock, where the feet go,
// their landings and every planted foot are the motion library's own: all that is laid over them is height, while a foot is in
// the air.
import { FPS } from '../../game/motion-clip.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEGS, LEG_BONES, phaseTime, solveLeg, type FootPath } from '../../game/motion-legs.ts'
import { ramp, smooth } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, type RigRest } from '../../game/motion-rig.ts'
import type { MotionInput } from '../../game/motion-types.ts'

export const STEP = {
  /** m/s: from where to where it comes in (a creeping figure takes single steps of its own) */
  speed: [0.7, 1.5],
  /** the cosine between the way it goes and the way it faces: all of it below the first, none above the second (a run ahead
   *  or slantwise ahead is the settled gait and never touched) */
  ahead: [0.5, 0.68],
  /** how high the ball of a swinging foot goes at the least, at 1.5 and at 5 m/s, in leg lengths */
  high: [0.075, 0.115],
  /** the share of a swing in which it goes up, and in which it comes down */
  up: 0.26,
  down: 0.34,
  /** a swing shorter than this share of the stride goes the less high (some sidesteps set the leading foot down twice) */
  short: 0.3,
  /** the shortest time a foot is off the ground (s) */
  least: 0.15,
  /** in how many places of a stride it is looked where a foot comes down, and how much of one sooner than that it is down */
  looks: 48,
  early: 0.02,
  /** seconds in which it comes in, and in which what is left of it goes when a foot is down or the stride ends */
  ease: 0.16,
  gone: 0.025,
  /** a frame longer than this is no stride to be followed (s) */
  long: 0.06,
}

/** The graph's stride clock (0..1 a stride; strides a second; the share of one each foot stands for), and what the stride is
 *  mixed of: the gaits (where their feet go) and how much there is of each. */
export type Stride = FullGraph & {
  readonly phase: number
  readonly pace: number
  readonly duty: number
  readonly gaits: readonly { readonly path: FootPath }[]
  readonly w: ArrayLike<number>
}

/** Whether the legs are striding: with the guard up they go on under it, and the graph has another name for that. */
export const striding = (state: string): boolean => state === 'loco' || state === 'guard:loco'

/** How surely the gaits have a foot on the ground at `phase` (0..1). */
function stands({ gaits, w, duty }: Stride, foot: number, phase: number): number {
  let sure = 0
  for (let i = 0; i < gaits.length; i++) {
    const k = w[i]
    if (k < 0.004) continue
    const { path } = gaits[i]
    const { down, frames } = path
    const x = phaseTime(path, phase, duty) * FPS
    const f = Math.min(frames - 1, Math.floor(x))
    const a = down[f * 2 + foot]
    sure += k * (a + (down[Math.min(frames - 1, f + 1) * 2 + foot] - a) * (x - f))
  }
  return sure
}

/** How much of a stride it is until the library next sets a foot down: where the gaits have it on the ground, but not sooner
 *  than it can be there (it lets go of a foot the body has left behind, and first has to bring it back under it). */
function until(g: Stride, foot: number): number {
  for (let n = Math.ceil(STEP.least * g.pace * STEP.looks); n < STEP.looks; n++)
    if (stands(g, foot, g.phase + n / STEP.looks) > LEGS.on) return n / STEP.looks
  return 1
}

/** How much of a swinging foot's height it has at `u` (0 let go of, 1 down again). */
export const arc = (u: number): number =>
  u <= 0 || u >= 1 ? 0 : smooth(Math.min(1, u / STEP.up)) * smooth(Math.min(1, (1 - u) / STEP.down))

const joints = makeJoints()
const ankle = new Float32Array(3)

/** The feet of one body. */
export class Footwork {
  /** how much of it is in (0..1) */
  private weight = 0
  /** per foot: the stride's clock when it was let go of, how much of the stride it then has until it is down (0: not in the
   *  air), and how much higher than the library's it is now (m) */
  private readonly left = new Float64Array(2)
  private readonly whole = new Float64Array(2)
  readonly lift = new Float64Array(2)

  /** Once a tick, on the pose the graph has just made. */
  apply(graph: Stride, rest: RigRest, input: MotionInput, dt: number): void {
    const { legs, pose, phase } = graph
    const { left, whole, lift } = this
    if (!(dt > 0) || dt > STEP.long || !legs) {
      this.weight = lift[0] = lift[1] = whole[0] = whole[1] = 0
      return
    }
    const v = Math.sqrt(input.vx * input.vx + input.vz * input.vz)
    const on = striding(graph.state) && input.grounded && !input.calm && v > STEP.speed[0]
    const want = on ? ramp(v, STEP.speed[0], STEP.speed[1]) * (1 - ramp(input.vz / v, STEP.ahead[0], STEP.ahead[1])) : 0
    const by = dt / STEP.ease
    this.weight += Math.max(-by, Math.min(by, want - this.weight))
    const { weight } = this
    if (weight <= 0 && lift[0] < 2e-4 && lift[1] < 2e-4) {
      lift[0] = lift[1] = whole[0] = whole[1] = 0
      return
    }
    const { pos } = placeJoints(joints, pose, rest, BONE.ballR + 1)
    const high = rest.leg * weight * (STEP.high[0] + (STEP.high[1] - STEP.high[0]) * ramp(v, 1.5, 5))
    for (let i = 0; i < 2; i++) {
      const foot = legs.feet[i]
      const leg = LEG_BONES[i]
      if (!on || legs.stands(i as 0 | 1)) {
        whole[i] = 0
        lift[i] *= Math.exp(-dt / STEP.gone)
      } else {
        let gone = phase - left[i]
        gone -= Math.floor(gone)
        // (let go of just now; or not set down where the gaits would have it: on to the next place)
        if (!whole[i] || (gone > whole[i] + STEP.early * 3 && gone < 0.9)) {
          left[i] = phase
          whole[i] = until(graph, i) - STEP.early
          gone = 0
        }
        const up = arc(gone / whole[i])
        // only what it lacks of a clear step is added, eased in where the two meet
        const lack = high * up * Math.min(1, whole[i] / STEP.short) - (pos[leg.ball * 3 + 1] - rest.ball - foot.gy)
        lift[i] = 0.5 * (lack + Math.sqrt(lack * lack + 1e-4)) * Math.min(1, up * 4) * weight
      }
      if (lift[i] < 2e-4) continue
      const a = leg.foot * 3
      ankle[0] = pos[a]
      ankle[1] = pos[a + 1] + lift[i]
      ankle[2] = pos[a + 2]
      solveLeg(pose, joints, rest, i as 0 | 1, ankle)
    }
  }
}
