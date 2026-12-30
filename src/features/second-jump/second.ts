// The second jump on one body: laid over the finished pose, on its way to the bones.
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { quatMix } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT } from '../../game/motion-rig.ts'
import { fallShare, LEGS, PART, PARTS, SECOND, secondAt, stageOf, strideShare } from './rules.ts'

const RAD = Math.PI / 180
const joints = makeJoints()
/** what the jump wants (degrees), what the legs do now, and how far each bone is to be pitched (radians, + takes a hanging
 *  limb back) */
const want = new Float64Array(PARTS)
const now = new Float64Array(LEGS)
const pitch = new Float64Array(FINGER_START)
/** the bones of both arms, from the collar down */
const ARMS = [BONE.clavL, BONE.armL, BONE.armL + 1, BONE.armL + 2, BONE.clavR, BONE.armR, BONE.armR + 1, BONE.armR + 2] as const
/** `n`: numbers that change each tick, kept in one array so that none of them makes garbage */
const WEIGHT = 0, FADE = 1, VY = 2, DT = 3, SINCE = 4, STRIDE = 5, BACK = 6

/** What the jump needs of the motion graph (motion-graph.ts): the pose its next blend begins at (with the jump in it, the
 *  landing, a cast or a blow flows out of the jump), and whether such a blend has just begun. */
interface Graph {
  readonly state: string
  readonly now: Pose
  readonly inertia: { readonly live: boolean; readonly t: number }
}

const wrap = (a: number): number => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a)

/** How a limb from joint a to joint b hangs, about the figure's left-right line. */
function hang(pos: Float32Array, a: number, b: number): number {
  return Math.atan2(pos[b * 3 + 2] - pos[a * 3 + 2], pos[a * 3 + 1] - pos[b * 3 + 1])
}

export class SecondJump {
  /** the leg whose knee drives up (0 left, 1 right): the one that trailed in the first jump */
  knee: 0 | 1 = 0
  /** stepped off in the air, and nothing else has taken the body since */
  private on = false
  private told = false
  private readonly n = new Float64Array(7)
  /** how far the bones were pitched last (radians) */
  private readonly laid = new Float64Array(FINGER_START)
  /** the arms, `ARMS`, each bone's own turn, as they are when the fighter only stands: each element keeps its own guard */
  private readonly guard = new Float32Array(ARMS.length * 4)
  private guarded = false

  /** 0..1: how much of the jump is on the body. */
  get weight(): number {
    return this.n[WEIGHT]
  }

  clear(): void {
    this.on = this.told = this.guarded = false
    this.n.fill(0)
    this.laid.fill(0)
  }

  /** What the game says of this body, before the pose is made. */
  tell(dt: number, s: CaptainState, vx: number, vz: number, yaw: number): void {
    const n = this.n
    this.told = true
    n[DT] = dt
    n[VY] = s.vy
    if (s.doubleJumped) {
      const ahead = vx * Math.sin(yaw) + vz * Math.cos(yaw)
      n[STRIDE] = strideShare(ahead)
      n[BACK] = Math.min(1, Math.max(0, -ahead / SECOND.back))
      n[SINCE] = 0
      this.on = true
    }
    // a third press, a blow, a guard, a charge, a dash: the body is needed for something else
    if (this.on && (s.grounded || !s.alive || s.jumped || s.flipped || s.flying || s.dodging || s.blocking || s.charging ||
        s.stunned || s.staggered || s.pounding || s.downT >= 0 || s.dashT >= 0)) this.on = false
  }

  /** Lay the jump over `pose` in place. */
  lay(body: MotionBody, pose: Pose): void {
    if (!this.told) return
    this.told = false
    const n = this.n
    const graph = body.graph as unknown as Graph
    if (graph.state !== 'air') {
      this.on = false
      n[WEIGHT] = 0
      return
    }
    if (this.on) {
      n[SINCE] += n[DT]
      const x = Math.min(1, n[SINCE] / SECOND.into)
      n[WEIGHT] = x * x * (3 - 2 * x) * fallShare(n[VY])
      n[FADE] = 1
      this.aim(body, pose)
      this.pitch(pose, n[WEIGHT])
      this.pitch(graph.now, n[WEIGHT])
      return
    }
    if (n[WEIGHT] <= 0) return
    // over in the air. Where the graph has begun something else it blends out of the jump by itself, else it dies away here
    n[FADE] = Math.max(0, n[FADE] - n[DT] / SECOND.out)
    if (n[FADE] <= 0 || (graph.inertia.live && graph.inertia.t <= n[DT] * 1.01)) {
      n[WEIGHT] = 0
      return
    }
    const f = n[FADE] * n[FADE] * (3 - 2 * n[FADE])
    placeJoints(joints, pose, body.rest, FINGER_START)
    for (let b = 1; b < FINGER_START; b++) pitch[b] = this.laid[b] * f
    this.pitch(pose, f * n[WEIGHT])
    this.pitch(graph.now, f * n[WEIGHT])
  }

  /** Remember how the body is, once every layer has been over it. */
  seen(body: MotionBody, pose: Pose): void {
    const graph = body.graph as unknown as Graph
    if (graph.state === 'air') {
      if (this.on) return
      // (a second press may come any time now: the leg that is behind is the one to drive up)
      const pos = placeJoints(joints, pose, body.rest, FINGER_START).pos
      const l = hang(pos, LEG_BONES[0].thigh, LEG_BONES[0].calf)
      this.knee = l < hang(pos, LEG_BONES[1].thigh, LEG_BONES[1].calf) ? 0 : 1
      return
    }
    // (a pose that is still blending out of a blow is not yet the guard)
    if (graph.state !== 'idle' || graph.inertia.live) return
    const r = pose.rot
    for (let i = 0; i < ARMS.length; i++) for (let k = 0; k < 4; k++) this.guard[i * 4 + k] = r[ARMS[i] * 4 + k]
    this.guarded = true
  }

  /** How far each bone has to be pitched. */
  private aim(body: MotionBody, pose: Pose): void {
    const n = this.n
    const w = n[WEIGHT]
    const a = LEG_BONES[this.knee]
    const b = LEG_BONES[1 - this.knee]
    const pos = placeJoints(joints, pose, body.rest, FINGER_START).pos
    now[PART.kneeThigh] = hang(pos, a.thigh, a.calf)
    now[PART.kneeShin] = hang(pos, a.calf, a.foot)
    now[PART.pushThigh] = hang(pos, b.thigh, b.calf)
    now[PART.pushShin] = hang(pos, b.calf, b.foot)
    secondAt(want, stageOf(n[VY]), n[STRIDE], n[BACK])
    for (let i = 0; i < LEGS; i++) now[i] = wrap(now[i] - want[i] * RAD) * w
    const armA = this.knee === 0 ? BONE.armL : BONE.armR
    const armB = this.knee === 0 ? BONE.armR : BONE.armL
    // (without a guard to go by the arms stay the clip's)
    const by = RAD * w
    const arms = this.guarded ? by : 0
    const chest = want[PART.chest] * by
    const toes = want[PART.toes] * by
    pitch.fill(0)
    pitch[BONE.spine1] = chest * 0.4
    pitch[BONE.spine2] = chest * 0.75
    pitch[BONE.spine3] = pitch[BONE.clavL] = pitch[BONE.clavR] = chest
    // (the eyes stay on the foe: the neck takes half of it back, the head all)
    pitch[BONE.neck] = chest * 0.5
    pitch[a.thigh] = now[PART.kneeThigh]
    pitch[a.calf] = now[PART.kneeShin]
    pitch[a.foot] = pitch[a.ball] = now[PART.kneeShin] + toes
    pitch[b.thigh] = now[PART.pushThigh]
    pitch[b.calf] = now[PART.pushShin]
    pitch[b.foot] = pitch[b.ball] = now[PART.pushShin] + toes
    pitch[armA] = chest - want[PART.kneeUpper] * arms
    pitch[armA + 1] = pitch[armA + 2] = pitch[armA] - want[PART.kneeFore] * arms
    pitch[armB] = chest - want[PART.pushUpper] * arms
    pitch[armB + 1] = pitch[armB + 2] = pitch[armB] - want[PART.pushFore] * arms
    this.laid.set(pitch)
  }

  /** The guard's arms, `held` of them, then every bone pitched about the figure's left-right line, each told in its parent's
   *  own space. The arms' places are worked out again on the way down, for the guard has moved them. */
  private pitch(pose: Pose, held: number): void {
    const turn = joints.turn
    const guard = this.guard
    const r = pose.rot
    if (this.guarded) for (let i = 0; i < ARMS.length; i++) quatMix(r, ARMS[i] * 4, r, ARMS[i] * 4, guard, i * 4, held)
    for (let b = 1; b < FINGER_START; b++) {
      const parent = PARENT[b]
      const j = parent * 4
      const k = b * 4
      const half = (pitch[b] - pitch[parent]) * 0.5
      const rx = r[k], ry = r[k + 1], rz = r[k + 2], rw = r[k + 3]
      const px = turn[j], py = turn[j + 1], pz = turn[j + 2], pw = turn[j + 3]
      // (where the bone is before it is pitched: its children are told against this)
      turn[k] = pw * rx + px * rw + py * rz - pz * ry
      turn[k + 1] = pw * ry + py * rw + pz * rx - px * rz
      turn[k + 2] = pw * rz + pz * rw + px * ry - py * rx
      turn[k + 3] = pw * rw - px * rx - py * ry - pz * rz
      if (half === 0) continue
      const sn = Math.sin(half), c = Math.cos(half)
      const dx = sn * (1 - 2 * (py * py + pz * pz))
      const dy = 2 * sn * (px * py - pw * pz)
      const dz = 2 * sn * (px * pz + pw * py)
      r[k] = c * rx + dx * rw + dy * rz - dz * ry
      r[k + 1] = c * ry + dy * rw + dz * rx - dx * rz
      r[k + 2] = c * rz + dz * rw + dx * ry - dy * rx
      r[k + 3] = c * rw - dx * rx - dy * ry - dz * rz
    }
  }
}
