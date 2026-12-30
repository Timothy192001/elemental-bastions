// The boots of one body, led down to where they stand. Where and when they stand is the motion library's own and is not touched.
import { FPS } from '../../game/motion-clip.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEGS, LEG_BONES, phaseTime, solveLeg, type FootPath } from '../../game/motion-legs.ts'
import { smooth } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, type RigRest } from '../../game/motion-rig.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { LANDING, height, reach, slant } from './rules.ts'

/** The graph's stride clock (0..1 a stride; strides a second; the share of one each boot stands for) and the gaits it is mixed of. */
export type Stride = FullGraph & {
  readonly phase: number
  readonly pace: number
  readonly duty: number
  readonly gaits: readonly { readonly path: FootPath }[]
  readonly w: ArrayLike<number>
}

/** The share of a stride until the library sets a boot down (where its gaits together are sure enough that it stands); 1 when
 *  that is not within `LANDING.last`. */
function until({ gaits, w, duty, phase }: Stride, foot: number): number {
  const step = LANDING.last / LANDING.looks
  let before = 0
  for (let n = 0; n <= LANDING.looks; n++) {
    let sure = 0
    for (let i = 0; i < gaits.length; i++) {
      const k = w[i]
      if (k < 0.004) continue
      const { path } = gaits[i]
      const x = phaseTime(path, phase + n * step, duty) * FPS
      const f = Math.min(path.frames - 1, Math.floor(x))
      const a = path.down[f * 2 + foot]
      sure += k * (a + (path.down[Math.min(path.frames - 1, f + 1) * 2 + foot] - a) * (x - f))
    }
    if (sure > LEGS.on) return n ? (n - (sure - LEGS.on) / (sure - before)) * step : 0
    before = sure
  }
  return 1
}

const joints = makeJoints()
const ankle = new Float32Array(3)

export class Landing {
  /** how much of it is in (0..1) */
  private weight = 0
  /** per boot: the share of a stride that was left when its way down began (0: it is not on it), and how high it was (m) */
  private readonly whole = new Float64Array(2)
  private readonly from = new Float64Array(2)
  /** ... the same for the way back under the body, from where it was furthest ahead of the hips, and how far that was (m) */
  private readonly back = new Float64Array(2)
  private readonly out = new Float64Array(2)
  /** ... how far ahead it was a tick ago, and when it last came down (m), at which hour of the stride's clock, going which way; 0: never */
  private readonly was = new Float64Array(2)
  private readonly at = new Float64Array(2)
  private readonly due = new Float64Array(2)
  private readonly wayX = new Float64Array(2)
  private readonly wayZ = new Float64Array(2)
  private readonly held = new Uint8Array(2)
  /** ... what is laid on: up, and ahead (m) */
  readonly lift = new Float64Array(2)
  readonly push = new Float64Array(2)
  /** ... along which way */
  private readonly pushX = new Float64Array(2)
  private readonly pushZ = new Float64Array(2)

  /** Once a tick, on the pose the graph has just made. */
  apply(graph: Stride, rest: RigRest, input: MotionInput, dt: number): void {
    const { legs, pose, phase, pace } = graph
    const { whole, from, back, out, was, at, due, wayX, wayZ, held, lift, push, pushX, pushZ } = this
    const v = Math.sqrt(input.vx * input.vx + input.vz * input.vz)
    const on = !!legs && dt > 0 && dt <= LANDING.long && graph.state === 'loco' && input.grounded && !input.calm && v > LANDING.speed[0] && pace > 0.1
    const by = dt > 0 ? dt / LANDING.ease : 1
    this.weight += Math.max(-by, Math.min(by, (on ? slant(v, input.vz / v) : 0) - this.weight))
    const { weight } = this
    if (!legs || (weight <= 0 && Math.abs(lift[0]) + Math.abs(lift[1]) + Math.abs(push[0]) + Math.abs(push[1]) < 2e-4)) {
      this.clear()
      return
    }
    const { pos } = placeJoints(joints, pose, rest, BONE.ballR + 1)
    const x = v > 0 ? input.vx / v : 0
    const z = v > 0 ? input.vz / v : 1
    const hip = BONE.pelvis * 3
    for (let i = 0; i < 2; i++) {
      const foot = legs.feet[i]
      const leg = LEG_BONES[i]
      const b = leg.ball * 3
      const ahead = (pos[b] - pos[hip]) * x + (pos[b + 2] - pos[hip + 2]) * z
      const stood = legs.stands(i as 0 | 1)
      if (stood && !held[i]) {
        // (the library takes a tick or two to say so: it has been standing, and the body going on, since the clock came to `due`)
        let late = phase - due[i]
        late -= Math.floor(late)
        at[i] = ahead + (late < 0.15 ? (late / pace) * v : 0)
        wayX[i] = x
        wayZ[i] = z
      }
      held[i] = stood ? 1 : 0
      const left = on && !stood ? until(graph, i) : 1
      if (left >= 1) {
        // (it stands, or is not on its way down)
        whole[i] = back[i] = 0
        // (a rest of less than `rest` is taken up in the step onto the floor, and none of it by a boot that stands)
        const k = stood && Math.abs(push[i]) + lift[i] < LANDING.rest ? 0 : Math.exp(-dt / LANDING.gone)
        lift[i] *= k
        push[i] *= k
      } else {
        due[i] = phase + left
        const up = pos[b + 1] - rest.ball - foot.gy
        if (!whole[i]) {
          whole[i] = Math.max(0.04, left)
          from[i] = Math.max(0, up)
        }
        const s = 1 - left / whole[i]
        const inn = smooth(Math.min(1, s / LANDING.into)) * weight
        // only what it lacks of its way down is added, eased in where the two meet
        const lack = height(from[i], s) - up
        lift[i] = Math.min(LANDING.most, 0.5 * (lack + Math.sqrt(lack * lack + 1e-4))) * inn * (1 - smooth(Math.max(0, (s - 0.9) / 0.1)))
        // it comes back under the body from where it was furthest out, once: the library's own goes back, out again and back
        if (!back[i] && ahead < was[i] && at[i] > 0 && wayX[i] * x + wayZ[i] * z > LANDING.same) {
          back[i] = Math.max(0.04, left)
          out[i] = was[i]
          pushX[i] = x
          pushZ[i] = z
        }
        // (who changes their way meanwhile is let go: what they had is on another line, and fades there)
        if (back[i] > 0 && pushX[i] * x + pushZ[i] * z < LANDING.same) back[i] = -1
        if (back[i] > 0) {
          const k = 1 - left / back[i]
          const to = reach(out[i], at[i], (v / pace) * back[i], k) - ahead
          const own = 1 - smooth(Math.max(0, (k - LANDING.over) / (1 - LANDING.over)))
          push[i] = Math.max(-LANDING.most, Math.min(LANDING.most, to)) * own * weight
        } else push[i] *= Math.exp(-dt / LANDING.gone)
      }
      was[i] = ahead
      if (lift[i] < 2e-4 && Math.abs(push[i]) < 2e-4) continue
      const a = leg.foot * 3
      ankle[0] = pos[a] + push[i] * pushX[i]
      ankle[1] = pos[a + 1] + lift[i]
      ankle[2] = pos[a + 2] + push[i] * pushZ[i]
      solveLeg(pose, joints, rest, i as 0 | 1, ankle)
    }
  }

  clear(): void {
    this.weight = 0
    for (let i = 0; i < 2; i++) this.whole[i] = this.back[i] = this.at[i] = this.lift[i] = this.push[i] = this.held[i] = 0
  }
}
