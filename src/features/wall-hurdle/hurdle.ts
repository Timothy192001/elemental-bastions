// A hurdle over a low wall on one body: laid over the finished pose, on its way to the bones.
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { quatMix } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT } from '../../game/motion-rig.ts'
import type { LowObstacle } from '../../game/traverse.ts'
import { HURDLE, LIMBS, PART, PARTS, hurdleAt, landingPhase, leadLeg, lowAt, peakOver, shareAt } from './rules.ts'

const RAD = Math.PI / 180
const joints = makeJoints()
/** what the hurdle wants (degrees), how the limbs hang now, how far each bone is to be pitched (radians, + takes a hanging
 *  limb back) and turned outward */
const want = new Float64Array(PARTS)
const now = new Float64Array(LIMBS)
const pitch = new Float64Array(FINGER_START)
const roll = new Float64Array(FINGER_START)
/** 1 for the bones a blow, a cast or a guard may have on the way over: all but the hips and the legs */
const UPPER = new Uint8Array(FINGER_START).fill(1)
UPPER[0] = UPPER[BONE.pelvis] = 0
for (const l of LEG_BONES) UPPER[l.thigh] = UPPER[l.calf] = UPPER[l.foot] = UPPER[l.ball] = 0
/** `n`: numbers that change each tick, kept in one array so that none of them makes garbage */
const SHARE = 0, PEAK = 1, SINCE = 2, WEIGHT = 3, FADE = 4, DT = 5, HEIGHT = 6, ARM = 7, VX = 8, VZ = 9

/** What the hurdle needs of the motion graph (motion-graph.ts): the stride's clock, the pose its next blend begins at (with
 *  the hurdle in it, the landing flows out of it), whether such a blend has just begun, and whether a blow, a cast or a
 *  guard has the arms. */
interface Graph {
  readonly state: string
  phase: number
  readonly now: Pose
  readonly inertia: { readonly live: boolean; readonly t: number }
  readonly over: { readonly on: boolean }
}

const wrap = (a: number): number => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a)
const running = (state: string): boolean => state === 'loco' || state === 'start'

/** How a limb from joint a to joint b hangs, about the figure's left-right line. */
function hang(pos: Float32Array, a: number, b: number): number {
  return Math.atan2(pos[b * 3 + 2] - pos[a * 3 + 2], pos[a * 3 + 1] - pos[b * 3 + 1])
}

/** The pitches of the limbs of `PART`, with that leg in front. */
function read(o: Float64Array, pose: Pose, body: MotionBody, lead: 0 | 1): void {
  const pos = placeJoints(joints, pose, body.rest, FINGER_START).pos
  const a = LEG_BONES[lead]
  const b = LEG_BONES[1 - lead]
  const back = lead === 0 ? BONE.armL : BONE.armR
  const front = lead === 0 ? BONE.armR : BONE.armL
  o[PART.leadThigh] = hang(pos, a.thigh, a.calf)
  o[PART.leadShin] = hang(pos, a.calf, a.foot)
  o[PART.trailThigh] = hang(pos, b.thigh, b.calf)
  o[PART.trailShin] = hang(pos, b.calf, b.foot)
  o[PART.backUpper] = hang(pos, back, back + 1)
  o[PART.backFore] = hang(pos, back + 1, back + 2)
  o[PART.frontUpper] = hang(pos, front, front + 1)
  o[PART.frontFore] = hang(pos, front + 1, front + 2)
}

export class Hurdle {
  lead: 0 | 1 = 0
  /** on the way over, and nothing else has taken the body since */
  private on = false
  private fresh = false
  private told = false
  /** off the ground in a way that has been looked at already */
  private known = false
  private readonly n = new Float64Array(10)
  /** the stride's limbs as they were last seen, left leg first, and how fast they were swinging (radians, a second) */
  private readonly run = new Float64Array(LIMBS)
  private readonly rate = new Float64Array(LIMBS)
  private ran = false
  /** The body as the stride left it, every bone's own turn and the hips: the hurdle is laid on this and not on what the graph
   *  makes of the air. (Laid on that, each new blend of the graph begins with the hurdle in it and gets another on top.) */
  private readonly base = new Float32Array(FINGER_START * 4)
  private readonly baseHips = new Float32Array(3)
  /** ... and as the hurdle left it */
  private readonly held = new Float32Array(FINGER_START * 4)
  private readonly heldHips = new Float32Array(3)

  /** 0..1: how much of the hurdle is on the body. */
  get weight(): number {
    return this.n[WEIGHT]
  }

  /** 0..1: how much of the way over is done. */
  get share(): number {
    return this.n[SHARE]
  }

  clear(): void {
    this.on = this.fresh = this.told = this.known = this.ran = false
    this.n.fill(0)
  }

  /** The body was put somewhere else at one go. On its way over a wall that is the wall's doing (a taller one beside it holds
   *  the hero back and lets them go on the far side), and the hurdle goes on: a body given to somebody else ends it by itself. */
  moved(): void {
    if (!this.on || this.fresh) this.clear()
  }

  /** Is this body on its way over something the game does not say what it is? (In a vault it goes up and down with no speed
   *  of its own: a jump, a fall and a throw all have one.) */
  asks(s: CaptainState): boolean {
    if (s.grounded) this.known = false
    return !s.grounded && !this.known && s.vy === 0 && s.height > 0 && this.free(s)
  }

  /** ... and is there a wall under it? `lows` are the walls near by. */
  begin(x: number, z: number, vx: number, vz: number, s: CaptainState, light: boolean, lows: readonly LowObstacle[]): void {
    this.known = true
    const peak = peakOver(x, z, vx, vz, s.height, light, lows)
    if (!peak) return
    this.n[PEAK] = peak
    this.n[SHARE] = this.n[HEIGHT] = 0
    this.on = this.fresh = true
  }

  private free(s: CaptainState): boolean {
    return s.alive && !s.jumped && !s.doubleJumped && !s.flipped && !s.flying && !s.dodging && !s.blocking && !s.charging && !s.stunned &&
      !s.staggered && !s.pounding && s.downT < 0 && s.dashT < 0
  }

  /** What the game says of this body, before the pose is made. */
  tell(dt: number, s: CaptainState, place: { vx: number; vz: number }): void {
    const n = this.n
    this.told = true
    n[DT] = dt
    if (!this.on) return
    if (s.grounded) {
      // the last step of a crossing is what is left of it, often next to nothing: the body would take it for a stop and set
      // off again on the other foot
      const v = place.vx * place.vx + place.vz * place.vz
      if (v < n[VX] * n[VX] + n[VZ] * n[VZ]) {
        place.vx = n[VX]
        place.vz = n[VZ]
      }
      this.on = false
      return
    }
    n[VX] = place.vx
    n[VZ] = place.vz
    // (between two frames about the top it is not known yet that it goes down: never back)
    n[SHARE] = Math.max(n[SHARE], shareAt(s.height, n[PEAK], s.height < n[HEIGHT]))
    n[HEIGHT] = s.height
    // a guard, a charge, a blow, a dash: the body is needed for something else
    if (s.vy !== 0 || !this.free(s)) this.on = false
  }

  /** Lay the hurdle over `pose` in place. */
  lay(body: MotionBody, pose: Pose): void {
    if (!this.told) return
    this.told = false
    const n = this.n
    const graph = body.graph as unknown as Graph
    if (this.on && (graph.state === 'air' || running(graph.state))) {
      if (this.fresh) {
        this.fresh = false
        this.lead = leadLeg(graph.phase)
        n[SINCE] = n[WEIGHT] = 0
        n[ARM] = 1
        if (!this.ran) this.take(body, pose, 0)
      }
      n[SINCE] += n[DT]
      const x = Math.min(1, n[SINCE] / HURDLE.into)
      n[WEIGHT] = x * x * (3 - 2 * x)
      n[FADE] = 1
      // the stride goes on where the lead leg comes down
      if (graph.state === 'air') graph.phase = landingPhase(this.lead)
      // (a blow or a cast on the way over has the arms and the chest; they come back softly)
      const arm = graph.over.on ? 0 : 1
      n[ARM] += Math.max(-n[DT] / HURDLE.out, Math.min(n[DT] / HURDLE.out, arm - n[ARM]))
      this.onto(pose, this.base, this.baseHips, 1, n[ARM])
      this.onto(graph.now, this.base, this.baseHips, 1, n[ARM])
      this.aim(body, pose)
      this.turn(pose)
      this.turn(graph.now)
      let low = HURDLE.low * lowAt(n[SHARE]) * n[WEIGHT]
      if (n[SHARE] > HURDLE.near) {
        const pos = placeJoints(joints, pose, body.rest, FINGER_START).pos
        const ball = Math.min(pos[LEG_BONES[0].ball * 3 + 1], pos[LEG_BONES[1].ball * 3 + 1])
        // (the leg reaches for the ground: on short legs or a short step it is there before the game says so)
        low = Math.min(low, (ball + n[HEIGHT] - HURDLE.sole) / body.rest.leg)
      }
      pose.hips[1] -= low
      graph.now.hips[1] -= low
      this.keep(pose, this.held, this.heldHips)
      return
    }
    this.on = false
    if (n[WEIGHT] <= 0) return
    // over. Where the graph has begun something else it blends out of the hurdle by itself, else it dies away here
    n[FADE] = Math.max(0, n[FADE] - n[DT] / HURDLE.out)
    if (n[FADE] <= 0 || (graph.inertia.live && graph.inertia.t <= n[DT] * 1.01)) {
      n[WEIGHT] = 0
      return
    }
    const f = n[FADE] * n[FADE] * (3 - 2 * n[FADE])
    this.onto(pose, this.held, this.heldHips, f, f)
    this.onto(graph.now, this.held, this.heldHips, f, f)
  }

  /** Remember how the stride stands, once every layer has been over it. */
  seen(body: MotionBody, pose: Pose): void {
    if (this.on) return
    if (running(body.graph.state)) this.take(body, pose, this.ran ? this.n[DT] : 0)
    else this.ran = false
  }

  private take(body: MotionBody, pose: Pose, dt: number): void {
    read(now, pose, body, 0)
    for (let i = 0; i < LIMBS; i++) {
      this.rate[i] = dt > 0 ? Math.max(-20, Math.min(20, wrap(now[i] - this.run[i]) / dt)) : 0
      this.run[i] = now[i]
    }
    this.keep(pose, this.base, this.baseHips)
    this.ran = true
  }

  private keep(pose: Pose, rot: Float32Array, hips: Float32Array): void {
    const r = pose.rot
    for (let i = 0; i < rot.length; i++) rot[i] = r[i]
    for (let i = 0; i < 3; i++) hips[i] = pose.hips[i]
  }

  /** The body of `pose` to a kept one: `legs` of the way with the hips and the legs, `upper` with the rest. */
  private onto(pose: Pose, rot: Float32Array, hips: Float32Array, legs: number, upper: number): void {
    const r = pose.rot
    for (let b = 1; b < FINGER_START; b++) quatMix(r, b * 4, r, b * 4, rot, b * 4, UPPER[b] ? upper : legs)
    for (let i = 0; i < 3; i++) pose.hips[i] += (hips[i] - pose.hips[i]) * legs
  }

  /** How far each bone has to be pitched and turned: from where the stride left the limbs, its swing dying away, into the
   *  hurdle. */
  private aim(body: MotionBody, pose: Pose): void {
    const n = this.n
    const w = n[WEIGHT]
    const lead = this.lead
    read(now, pose, body, lead)
    hurdleAt(want, n[SHARE])
    const swing = HURDLE.swing * (1 - Math.exp(-n[SINCE] / HURDLE.swing))
    for (let i = 0; i < LIMBS; i++) {
      // (the stride is kept left leg first, and the left arm goes back with it)
      const j = lead === 0 ? i : i ^ 2
      const from = this.run[j] + this.rate[j] * swing
      now[i] = wrap(now[i] - (from + (want[i] * RAD - from) * w))
    }
    const arms = n[ARM]
    const front = LEG_BONES[lead]
    const rear = LEG_BONES[1 - lead]
    const back = lead === 0 ? BONE.armL : BONE.armR
    const ahead = lead === 0 ? BONE.armR : BONE.armL
    const chest = want[PART.chest] * RAD * w * arms
    pitch.fill(0)
    roll.fill(0)
    pitch[BONE.spine1] = chest * 0.4
    pitch[BONE.spine2] = chest * 0.75
    pitch[BONE.spine3] = pitch[BONE.clavL] = pitch[BONE.clavR] = chest
    // (the eyes stay on the way ahead: the neck takes half of it back, the head all)
    pitch[BONE.neck] = chest * 0.5
    pitch[front.thigh] = now[PART.leadThigh]
    pitch[front.calf] = now[PART.leadShin]
    // toes up over the wall, down again for the ground
    pitch[front.foot] = pitch[front.ball] = now[PART.leadShin] + (18 * n[SHARE] - 8) * RAD * w
    pitch[rear.thigh] = now[PART.trailThigh]
    pitch[rear.calf] = now[PART.trailShin]
    pitch[rear.foot] = pitch[rear.ball] = now[PART.trailShin]
    pitch[back] = chest + (now[PART.backUpper] - chest) * arms
    pitch[back + 1] = pitch[back + 2] = chest + (now[PART.backFore] - chest) * arms
    pitch[ahead] = chest + (now[PART.frontUpper] - chest) * arms
    pitch[ahead + 1] = pitch[ahead + 2] = chest + (now[PART.frontFore] - chest) * arms
    // the trailing leg goes round the wall's side of the hips, all of it in one
    const open = want[PART.open] * RAD * w * (lead === 0 ? -1 : 1)
    roll[rear.thigh] = roll[rear.calf] = roll[rear.foot] = roll[rear.ball] = open
  }

  /** Turn the bones about the figure's left-right line, then about its forward one, each told in its parent's own space. */
  private turn(pose: Pose): void {
    const turn = joints.turn
    const r = pose.rot
    for (let b = 1; b < FINGER_START; b++) {
      const parent = PARENT[b]
      const pb = pitch[b] * 0.5, pp = pitch[parent] * 0.5, rb = roll[b] * 0.5, rp = roll[parent] * 0.5
      if (pb === pp && rb === rp) continue
      // the turn wanted of a bone in the figure's space is roll * pitch; what its parent has had already is taken off first
      const sb = Math.sin(pb), cb = Math.cos(pb), sp = Math.sin(pp), cp = Math.cos(pp)
      const tb = Math.sin(rb), ub = Math.cos(rb), tp = Math.sin(rp), up = Math.cos(rp)
      const bx = ub * sb, by = tb * sb, bz = tb * cb, bw = ub * cb
      const ax = -up * sp, ay = -tp * sp, az = -tp * cp, aw = up * cp
      const x = aw * bx + ax * bw + ay * bz - az * by
      const y = aw * by + ay * bw + az * bx - ax * bz
      const z = aw * bz + az * bw + ax * by - ay * bx
      const w = aw * bw - ax * bx - ay * by - az * bz
      // ... and told in the parent's space as it was before
      const j = parent * 4
      const qx = turn[j], qy = turn[j + 1], qz = turn[j + 2], qw = turn[j + 3]
      const cx = 2 * (y * qz - z * qy), cy = 2 * (z * qx - x * qz), cz = 2 * (x * qy - y * qx)
      const dx = x + qw * cx + cy * qz - cz * qy
      const dy = y + qw * cy + cz * qx - cx * qz
      const dz = z + qw * cz + cx * qy - cy * qx
      const i = b * 4
      const rx = r[i], ry = r[i + 1], rz = r[i + 2], rw = r[i + 3]
      r[i] = w * rx + dx * rw + dy * rz - dz * ry
      r[i + 1] = w * ry + dy * rw + dz * rx - dx * rz
      r[i + 2] = w * rz + dz * rw + dx * ry - dy * rx
      r[i + 3] = w * rw - dx * rx - dy * ry - dz * rz
    }
  }
}
