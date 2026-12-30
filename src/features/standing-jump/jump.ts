// A jump out of a stance on one body: laid over the finished pose, on its way to the bones.
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { quatMix } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT } from '../../game/motion-rig.ts'
import { fallShare, JUMP, jumpAt, LEGS, PART, PARTS, stageOf, standShare } from './rules.ts'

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
const [WEIGHT, SHARE, FADE, VY, DT, SINCE, BACK] = [0, 1, 2, 3, 4, 5, 6]

/** What the jump needs of the motion graph (motion-graph.ts): the pose its next blend begins at (with the jump in it, a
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

/** The pitches of both legs, `front` (0 left, 1 right) first. */
function read(o: Float64Array, pose: Pose, body: MotionBody, front: 0 | 1): void {
  const { pos } = placeJoints(joints, pose, body.rest, FINGER_START)
  const a = LEG_BONES[front]
  const b = LEG_BONES[1 - front]
  o[PART.frontThigh] = hang(pos, a.thigh, a.calf)
  o[PART.frontShin] = hang(pos, a.calf, a.foot)
  o[PART.rearThigh] = hang(pos, b.thigh, b.calf)
  o[PART.rearShin] = hang(pos, b.calf, b.foot)
}

export class StandingJump {
  /** the leg that stood in front as the body left the ground (0 left, 1 right) */
  front: 0 | 1 = 0
  /** in the air out of a stance, and nothing else has taken the body since */
  private on = false
  private fresh = false
  private told = false
  /** the body has been seen on the ground */
  private stood = false
  private readonly n = new Float64Array(7)
  /** the legs as they last stood, that leg in front (radians), and what was left between them and the clip at the push-off */
  private readonly legs = new Float64Array(LEGS)
  private readonly carry = new Float64Array(LEGS)
  /** how far the bones were pitched last (radians) */
  private readonly laid = new Float64Array(FINGER_START)
  /** The arms, `ARMS`, each bone's own turn: as they were as the body left the ground, as they are when it only stands
   *  (a jump out of a run or a blow comes back to that guard), and what they flow through from the one to the other. */
  private readonly arms = new Float32Array(ARMS.length * 4)
  private readonly rest = new Float32Array(ARMS.length * 4)
  private readonly guard = new Float32Array(ARMS.length * 4)
  private rested = false

  /** 0..1: how much of the jump is on the body. */
  get weight(): number {
    return this.n[WEIGHT]
  }

  clear(): void {
    this.on = this.fresh = this.told = this.stood = this.rested = false
    this.n.fill(0)
    this.laid.fill(0)
  }

  /** What the game says of this body, before the pose is made. */
  tell(dt: number, s: CaptainState, vx: number, vz: number, yaw: number): void {
    const { n } = this
    this.told = true
    n[DT] = dt
    n[VY] = s.vy
    if (s.jumped && !s.doubleJumped && !s.flipped) {
      const ahead = vx * Math.sin(yaw) + vz * Math.cos(yaw)
      n[SHARE] = standShare(Math.sqrt(vx * vx + vz * vz), ahead)
      n[BACK] = Math.min(1, Math.max(0, -ahead / JUMP.back))
      this.on = this.fresh = n[SHARE] > 0
    }
    if (!this.on) return
    // a second press, a blow, a guard, a charge, a dash: the body is needed for something else
    if ((s.grounded && !s.jumped) || !s.alive || s.doubleJumped || s.flipped || s.flying || s.dodging || s.blocking || s.charging ||
        s.stunned || s.staggered || s.pounding || s.downT >= 0 || s.dashT >= 0) this.on = false
  }

  /** Lay the jump over `pose` in place. */
  lay(body: MotionBody, pose: Pose): void {
    if (!this.told) return
    this.told = false
    const { n, laid } = this
    const graph = body.graph as unknown as Graph
    if (graph.state !== 'air') {
      // (a jump that is told a tick before the body leaves the ground waits for it)
      if (n[WEIGHT] > 0) {
        this.on = false
        n[WEIGHT] = 0
      }
      return
    }
    if (this.on && this.stood) {
      if (this.fresh) {
        this.fresh = false
        n[SINCE] = 0
        read(now, pose, body, this.front)
        for (let i = 0; i < LEGS; i++) this.carry[i] = wrap(this.legs[i] - now[i])
      }
      n[SINCE] += n[DT]
      const x = Math.min(1, n[SINCE] / JUMP.into)
      const k = x * x * (3 - 2 * x)
      const y = Math.min(1, n[SINCE] / JUMP.guard)
      const g = this.rested ? y * y * (3 - 2 * y) : 0
      for (let i = 0; i < ARMS.length; i++) quatMix(this.guard, i * 4, this.arms, i * 4, this.rest, i * 4, g)
      const share = n[SHARE] * fallShare(n[VY])
      n[WEIGHT] = k * share
      n[FADE] = 1
      this.aim(body, pose, 1 - k)
      // the guard from the first moment on, less of it where it is less of a standing jump
      this.pitch(pose, share)
      this.pitch(graph.now, share)
      return
    }
    if (n[WEIGHT] <= 0) return
    // over in the air. Where the graph has begun something else it blends out of the jump by itself, else it dies away here
    n[FADE] = Math.max(0, n[FADE] - n[DT] / JUMP.out)
    if (n[FADE] <= 0 || (graph.inertia.live && graph.inertia.t <= n[DT] * 1.01)) {
      n[WEIGHT] = 0
      return
    }
    const f = n[FADE] * n[FADE] * (3 - 2 * n[FADE])
    placeJoints(joints, pose, body.rest, FINGER_START)
    for (let b = 1; b < FINGER_START; b++) pitch[b] = laid[b] * f
    this.pitch(pose, f * n[SHARE])
    this.pitch(graph.now, f * n[SHARE])
  }

  /** Remember how the body stands, once every layer has been over it. */
  seen(body: MotionBody, pose: Pose): void {
    if (body.graph.state === 'air') return
    this.stood = true
    const { arms, legs } = this
    const r = pose.rot
    for (let i = 0; i < ARMS.length; i++) for (let k = 0; k < 4; k++) arms[i * 4 + k] = r[ARMS[i] * 4 + k]
    // (a pose that is still blending out of a blow is not yet the guard)
    if (body.graph.state === 'idle' && !(body.graph as unknown as Graph).inertia.live) {
      this.rest.set(arms)
      this.rested = true
    }
    read(legs, pose, body, 0)
    const { pos } = joints
    this.front = pos[LEG_BONES[0].foot * 3 + 2] >= pos[LEG_BONES[1].foot * 3 + 2] ? 0 : 1
    if (this.front === 0) return
    const [a, b] = [legs[0], legs[1]]
    legs[0] = legs[2]
    legs[1] = legs[3]
    legs[2] = a
    legs[3] = b
  }

  /** How far each bone has to be pitched, `left` of the stance's own legs still in it. */
  private aim(body: MotionBody, pose: Pose, left: number): void {
    const { n, carry, laid, front } = this
    const w = n[WEIGHT]
    read(now, pose, body, front)
    jumpAt(want, stageOf(n[VY]), n[BACK])
    // current - (current mixed with what the jump wants) - what the stance left behind
    for (let i = 0; i < LEGS; i++) now[i] = (now[i] - want[i] * RAD) * w - carry[i] * left * n[SHARE]
    const a = LEG_BONES[front]
    const b = LEG_BONES[1 - front]
    const armA = front === 0 ? BONE.armL : BONE.armR
    const armB = front === 0 ? BONE.armR : BONE.armL
    const by = RAD * w
    const chest = want[PART.chest] * by
    const toes = want[PART.toes] * by
    pitch.fill(0)
    pitch[BONE.spine1] = chest * 0.4
    pitch[BONE.spine2] = chest * 0.75
    pitch[BONE.spine3] = pitch[BONE.clavL] = pitch[BONE.clavR] = chest
    // (the eyes stay on the foe: the neck takes half of it back, the head all)
    pitch[BONE.neck] = chest * 0.5
    pitch[a.thigh] = now[PART.frontThigh]
    pitch[a.calf] = now[PART.frontShin]
    pitch[a.foot] = pitch[a.ball] = now[PART.frontShin] + toes
    pitch[b.thigh] = now[PART.rearThigh]
    pitch[b.calf] = now[PART.rearShin]
    pitch[b.foot] = pitch[b.ball] = now[PART.rearShin] + toes
    pitch[armA] = chest - want[PART.frontUpper] * by
    pitch[armA + 1] = pitch[armA + 2] = pitch[armA] - want[PART.frontFore] * by
    pitch[armB] = chest - want[PART.rearUpper] * by
    pitch[armB + 1] = pitch[armB + 2] = pitch[armB] - want[PART.rearFore] * by
    laid.set(pitch)
  }

  /** The guard's arms, `held` of them, then every bone pitched about the figure's left-right line, each told in its parent's
   *  own space. The arms' places are worked out again on the way down, for the guard has moved them. */
  private pitch(pose: Pose, held: number): void {
    const { turn } = joints
    const { guard } = this
    const r = pose.rot
    for (let i = 0; i < ARMS.length; i++) quatMix(r, ARMS[i] * 4, r, ARMS[i] * 4, guard, i * 4, held)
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
