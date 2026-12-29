// A leap out of a run on one body: laid over the finished pose, on its way to the bones.
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { quatMix } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT } from '../../game/motion-rig.ts'
import { LEAP, PART, PARTS, landingPhase, leadLeg, leapAt, leapShare, stageOf } from './rules.ts'

const RAD = Math.PI / 180
const joints = makeJoints()
/** what the leap wants (degrees), and how far each bone is to be pitched (radians, + takes a hanging limb back) */
const want = new Float64Array(PARTS)
const pitch = new Float64Array(FINGER_START)
const now = new Float64Array(PARTS)
/** the bones of both arms, from the collar down */
const ARMS = [BONE.clavL, BONE.armL, BONE.armL + 1, BONE.armL + 2, BONE.clavR, BONE.armR, BONE.armR + 1, BONE.armR + 2] as const
/** `leap.n`: numbers that change each tick, kept in one array so that none of them makes garbage */
const [WEIGHT, SHARE, FADE, VY, DT, SINCE] = [0, 1, 2, 3, 4, 5]

/** What the leap needs of the motion graph (motion-graph.ts): the stride's clock, the pose its next blend begins at (with
 *  the leap in it, a landing, a cast or a blow flows out of the leap), and whether such a blend has just begun. */
interface Graph {
  readonly state: string
  phase: number
  readonly now: Pose
  readonly inertia: { readonly live: boolean; readonly t: number }
}

const wrap = (a: number): number => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a)

/** How a limb from joint a to joint b hangs, about the figure's left-right line. */
function hang(pos: Float32Array, a: number, b: number): number {
  return Math.atan2(pos[b * 3 + 2] - pos[a * 3 + 2], pos[a * 3 + 1] - pos[b * 3 + 1])
}

/** The pitches of the parts of `PART`, with that leg in front. */
function read(o: Float64Array, pose: Pose, body: MotionBody, lead: 0 | 1): void {
  const { pos } = placeJoints(joints, pose, body.rest, FINGER_START)
  const front = LEG_BONES[lead]
  const rear = LEG_BONES[1 - lead]
  const back = lead === 0 ? BONE.armL : BONE.armR
  const ahead = lead === 0 ? BONE.armR : BONE.armL
  o[PART.leadThigh] = hang(pos, front.thigh, front.calf)
  o[PART.leadShin] = hang(pos, front.calf, front.foot)
  o[PART.trailThigh] = hang(pos, rear.thigh, rear.calf)
  o[PART.trailShin] = hang(pos, rear.calf, rear.foot)
  o[PART.backUpper] = hang(pos, back, back + 1)
  o[PART.backFore] = hang(pos, back + 1, back + 2)
  o[PART.frontUpper] = hang(pos, ahead, ahead + 1)
  o[PART.frontFore] = hang(pos, ahead + 1, ahead + 2)
  o[PART.chest] = 0
}

export class Leap {
  lead: 0 | 1 = 0
  /** in the air out of a run, and nothing else has taken the body since */
  private on = false
  private fresh = false
  private told = false
  private readonly n = new Float64Array(6)
  /** the stride's last pitches as they were seen, for both legs in front (the leap begins where the run stood) */
  private readonly run = [new Float64Array(PARTS), new Float64Array(PARTS)]
  private ran = false
  /** what was left between the run and the jump's own clip as it took off, and how far the bones were pitched last (radians) */
  private readonly carry = new Float64Array(PARTS)
  private readonly laid = new Float64Array(FINGER_START)
  /** The arms as the run last had them (the jump's own clip holds them out sideways, where no swing looks like one), and
   *  as the leap last had them: `ARMS`, each bone's own turn. */
  private readonly runArms = new Float32Array(ARMS.length * 4)
  private readonly leapArms = new Float32Array(ARMS.length * 4)

  /** 0..1: how much of the leap is on the body. */
  get weight(): number {
    return this.n[WEIGHT]
  }

  clear(): void {
    this.on = this.fresh = this.told = this.ran = false
    this.n.fill(0)
    this.laid.fill(0)
  }

  /** What the game says of this body, before the pose is made. */
  tell(dt: number, s: CaptainState, vx: number, vz: number, yaw: number): void {
    const { n } = this
    this.told = true
    n[DT] = dt
    n[VY] = s.vy
    const speed = Math.sqrt(vx * vx + vz * vz)
    const share = leapShare(speed, vx * Math.sin(yaw) + vz * Math.cos(yaw))
    if (s.jumped && !s.doubleJumped && !s.flipped && share > 0) {
      this.on = this.fresh = true
      n[SHARE] = share
    }
    if (!this.on) return
    // a wall in the way, a second press, a blow, a guard, a charge, a dash: the body is needed for something else
    if ((s.grounded && !s.jumped) || !s.alive || s.doubleJumped || s.flipped || s.flying || s.dodging || s.blocking || s.charging ||
        s.stunned || s.staggered || s.pounding || s.downT >= 0 || s.dashT >= 0 || share <= 0) this.on = false
  }

  /** Lay the leap over `pose` in place. */
  lay(body: MotionBody, pose: Pose): void {
    if (!this.told) return
    this.told = false
    const { n, laid } = this
    const graph = body.graph as unknown as Graph
    if (graph.state !== 'air') {
      // (a jump that is told a tick before the body leaves the ground waits for it)
      if (n[WEIGHT] > 0) this.clear()
      return
    }
    if (this.on) {
      if (this.fresh) {
        this.fresh = false
        this.lead = leadLeg(graph.phase)
        n[WEIGHT] = n[SINCE] = 0
        if (!this.ran) this.keep(pose, this.runArms)
        read(now, pose, body, this.lead)
        for (let i = 0; i < PARTS; i++) this.carry[i] = this.ran && i < PART.backUpper ? wrap(this.run[this.lead][i] - now[i]) : 0
      }
      n[SINCE] += n[DT]
      const x = Math.min(1, n[SINCE] / LEAP.into)
      const k = x * x * (3 - 2 * x)
      n[WEIGHT] = k * n[SHARE]
      n[FADE] = 1
      // the run goes on where the leg in front comes down
      graph.phase = landingPhase(this.lead)
      // the run's arms from the first moment on, let go again where it is less of a leap
      const held = Math.max(1 - k, n[SHARE])
      this.arms(pose, this.runArms, held)
      this.arms(graph.now, this.runArms, held)
      this.aim(body, pose, 1 - k)
      this.turn(pose)
      this.turn(graph.now)
      this.keep(pose, this.leapArms)
      // (the arms are kept by their turns: only what the chest does to them is left to die away)
      for (let i = 0; i < ARMS.length; i++) laid[ARMS[i]] = laid[BONE.spine3]
      return
    }
    if (n[WEIGHT] <= 0) return
    // over in the air. Where the graph has begun something else it blends out of the leap by itself, else it dies away here
    n[FADE] = Math.max(0, n[FADE] - n[DT] / LEAP.out)
    if (n[FADE] <= 0 || (graph.inertia.live && graph.inertia.t <= n[DT] * 1.01)) {
      this.clear()
      return
    }
    const f = n[FADE] * n[FADE] * (3 - 2 * n[FADE])
    this.arms(pose, this.leapArms, f)
    this.arms(graph.now, this.leapArms, f)
    placeJoints(joints, pose, body.rest, FINGER_START)
    for (let b = 1; b < FINGER_START; b++) pitch[b] = laid[b] * f
    this.turn(pose)
    this.turn(graph.now)
  }

  /** Remember how the run stands, once every layer has been over it. */
  seen(body: MotionBody, pose: Pose): void {
    const { state } = body.graph
    this.ran = state === 'loco' || state === 'start'
    if (!this.ran) return
    this.keep(pose, this.runArms)
    read(this.run[0], pose, body, 0)
    // (the same joints, told for the other leg in front)
    const a = this.run[0]
    const b = this.run[1]
    b[0] = a[2]; b[1] = a[3]; b[2] = a[0]; b[3] = a[1]
    b[4] = a[6]; b[5] = a[7]; b[6] = a[4]; b[7] = a[5]
  }

  private keep(pose: Pose, o: Float32Array): void {
    const r = pose.rot
    for (let i = 0; i < ARMS.length; i++) for (let k = 0; k < 4; k++) o[i * 4 + k] = r[ARMS[i] * 4 + k]
  }

  private arms(pose: Pose, to: Float32Array, w: number): void {
    const r = pose.rot
    for (let i = 0; i < ARMS.length; i++) quatMix(r, ARMS[i] * 4, r, ARMS[i] * 4, to, i * 4, w)
  }

  /** How far each bone has to be pitched, `left` of the run's own pose still in it. */
  private aim(body: MotionBody, pose: Pose, left: number): void {
    const { n, carry, laid, lead } = this
    const w = n[WEIGHT]
    read(now, pose, body, lead)
    leapAt(want, stageOf(n[VY]))
    // current - (current mixed with what the leap wants) - what the run left behind
    for (let i = 0; i < PARTS; i++) now[i] = (now[i] - want[i] * RAD) * w - carry[i] * left
    const front = LEG_BONES[lead]
    const rear = LEG_BONES[1 - lead]
    const back = lead === 0 ? BONE.armL : BONE.armR
    const ahead = lead === 0 ? BONE.armR : BONE.armL
    const chest = want[PART.chest] * RAD * w
    pitch.fill(0)
    pitch[BONE.spine1] = chest * 0.4
    pitch[BONE.spine2] = chest * 0.75
    pitch[BONE.spine3] = pitch[BONE.clavL] = pitch[BONE.clavR] = chest
    // (the eyes stay on the way ahead: the neck takes half of it back, the head all)
    pitch[BONE.neck] = chest * 0.5
    pitch[front.thigh] = now[PART.leadThigh]
    pitch[front.calf] = now[PART.leadShin]
    // toes up for the ground in front, pointed after the push behind
    pitch[front.foot] = pitch[front.ball] = now[PART.leadShin] - 6 * RAD * w
    pitch[rear.thigh] = now[PART.trailThigh]
    pitch[rear.calf] = now[PART.trailShin]
    pitch[rear.foot] = pitch[rear.ball] = now[PART.trailShin] + 12 * RAD * w
    pitch[back] = now[PART.backUpper]
    pitch[back + 1] = pitch[back + 2] = now[PART.backFore]
    pitch[ahead] = now[PART.frontUpper]
    pitch[ahead + 1] = pitch[ahead + 2] = now[PART.frontFore]
    laid.set(pitch)
  }

  /** Pitch the bones about the figure's left-right line, each told in its parent's own space. */
  private turn(pose: Pose): void {
    const { turn } = joints
    const r = pose.rot
    for (let b = 1; b < FINGER_START; b++) {
      const parent = PARENT[b]
      const half = (pitch[b] - pitch[parent]) * 0.5
      if (half === 0) continue
      const j = parent * 4
      const k = b * 4
      const x = turn[j], y = turn[j + 1], z = turn[j + 2], w = turn[j + 3]
      const sn = Math.sin(half), c = Math.cos(half)
      const dx = sn * (1 - 2 * (y * y + z * z))
      const dy = 2 * sn * (x * y - w * z)
      const dz = 2 * sn * (x * z + w * y)
      const rx = r[k], ry = r[k + 1], rz = r[k + 2], rw = r[k + 3]
      r[k] = c * rx + dx * rw + dy * rz - dz * ry
      r[k + 1] = c * ry + dy * rw + dz * rx - dx * rz
      r[k + 2] = c * rz + dz * rw + dx * ry - dy * rx
      r[k + 3] = c * rw - dx * rx - dy * ry - dz * rz
    }
  }
}
