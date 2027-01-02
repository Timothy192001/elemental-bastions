import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { needsLegs, type MotionDrive } from '../../game/motion-drive.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { quatAxis, quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatTurn, ramp, wrap } from '../../game/motion-math.ts'
import { makeJoints, makePose, parentTurn, placeJoints, turnBone, type Joints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import type { MotionClip, MotionPlace } from '../../game/motion-types.ts'

// Direct hand attacks used outside the normal combo clock, including the yard chains.
const HANDS = new Set([
  'fire.jab.l', 'fire.jab.r', 'fire.arc.l', 'fire.arc.r', 'air.volley', 'air.blade', 'air.push',
  'water.whip.1', 'water.whip.2', 'water.whip.3', 'water.whip.4', 'earth.gauntlets.hook',
  'earth.gauntlets.uppercut', 'Kata_Punch', 'Punch_Cross', 'Kata_Palm', 'Melee_Hook', 'Kata_Chop',
])

// Keep the elbow soft through extension, then let the live guard take over.
// Seconds relative to contact. Neither end changes the incoming pose or its velocity.
export function reach(t: number, reduced: boolean): number {
  const peak = reduced ? 0.036 : 0.072
  return (reduced ? 0.34 : 0.86) * ramp(t, -0.036, peak) * ramp(t, reduced ? 0.16 : 0.27, peak)
}

// Lead with the belt. The weight comes forward before the fist opens,
// peaks just past contact, then settles back while the elbow is still out.
export function transfer(t: number): number {
  const load = ramp(t, -0.16, -0.09) * ramp(t, -0.018, -0.09)
  const drive = ramp(t, -0.082, 0.033) * ramp(t, 0.22, 0.033)
  return drive - 0.48 * load
}

const q = new Float32Array(8)
const identity = new Float32Array([0, 0, 0, 1])

/** One planted boot. Turn the heel about the ball, keeping the sole's pitch on a slope. */
class Plant {
  private readonly ball = new Float32Array(3)
  private readonly sole = new Float32Array(4)
  readonly ankle = new Float32Array(3)
  readonly turn = new Float32Array(4)

  take(j: Joints, side: 0 | 1): void {
    const leg = LEG_BONES[side]
    for (let i = 0; i < 3; i++) this.ball[i] = j.pos[leg.ball * 3 + i]
    quatCopy(this.sole, 0, j.turn, leg.foot * 4)
  }

  aim(j: Joints, rest: RigRest, side: number, dx: number, dy: number, dz: number, yaw: number, pivot: number, weight: number, lift: number): void {
    const leg = LEG_BONES[side]
    const b = leg.ball * 3
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    quatAxis(q, 0, 0, 1, 0, yaw + pivot)
    quatMul(q, 4, q, 0, this.sole, 0)
    quatMix(this.turn, 0, j.turn, leg.foot * 4, q, 4, weight)
    quatTurn(this.ankle, 0, this.turn, 0, rest.offset[b], rest.offset[b + 1], rest.offset[b + 2])
    const x = dx + cos * this.ball[0] + sin * this.ball[2]
    const z = dz + cos * this.ball[2] - sin * this.ball[0]
    this.ankle[0] = j.pos[b] + (x - j.pos[b]) * weight - this.ankle[0]
    this.ankle[1] = j.pos[b + 1] + (dy + this.ball[1] - j.pos[b + 1]) * weight - this.ankle[1] + lift
    this.ankle[2] = j.pos[b + 2] + (z - j.pos[b + 2]) * weight - this.ankle[2]
  }
}

// Same skeleton access as the run hand-over. Read the final eased arms once.
// Writing the whole graph again would ease them twice and disturb cloth and fingers.
type Rig = { bones: (import('three').Object3D | null)[]; scale: number }

export class Strike {
  private readonly pose = makePose()
  private readonly joints = makeJoints()
  private readonly feet = [new Plant(), new Plant()]
  private readonly target = new Float32Array(8)
  private arm = BONE.armL
  private rear = 1
  private x = 0
  private y = 0
  private z = 0
  private yaw = 0
  private plant = false
  private clip: MotionClip | null = null
  private step = -1
  private last = 0
  private time = 0
  private release = 0
  private moving = false
  private support = 0
  private advance = 0
  private stepTime = 0
  private load = 0
  private age = 0
  private power = 0
  private readonly trailing = new Float32Array(8)
  private trailArm = BONE.armL
  private trail = 0

  reset(): void {
    this.clip = null
    this.moving = this.plant = false
    this.power = this.trail = this.load = 0
  }

  /** Take the clip's own strike, open its elbow partway and carry the wrist through the target.
   *  Use the authored shoulder line and preserve the wrist action from the telegraph. */
  private prepare(clip: MotionClip, rest: RigRest): void {
    const { joints, pose, target } = this
    placeJoints(joints, samplePose(pose, clip.clip, clip.strike + (clip.role?.startsWith('water.whip.') ? 0.04 : 0)), rest, FINGER_START)
    const p = joints.pos
    const left = !clip.role?.startsWith('water.whip.') && p[BONE.handL * 3 + 2] > p[BONE.handR * 3 + 2]
    const arm = this.arm = left ? BONE.armL : BONE.armR
    const a = arm * 3
    const f = a + 3
    const h = a + 6
    // Swing the forearm toward the upper arm in figure space. Keep the original elbow plane.
    quatBetween(q, 0, p[h] - p[f], p[h + 1] - p[f + 1], p[h + 2] - p[f + 2],
      p[f] - p[a], p[f + 1] - p[a + 1], p[f + 2] - p[a + 2])
    quatMix(q, 0, identity, 0, q, 0, 0.62)
    quatMul(q, 4, q, 0, joints.turn, (arm + 1) * 4)
    quatInvMul(target, 4, joints.turn, arm * 4, q, 4)
    quatTurn(q, 4, q, 0, p[h] - p[f], p[h + 1] - p[f + 1], p[h + 2] - p[f + 2])
    // Aim the extended arm across the centre line, retaining more arc on hooks and sweeps.
    const straight = clip.role === 'fire.jab.l' || clip.role === 'fire.jab.r'
    const across = straight ? 0.12 : 0.46
    quatBetween(q, 0, p[f] - p[a] + q[4], p[f + 1] - p[a + 1] + q[5], p[f + 2] - p[a + 2] + q[6],
      left ? -across : across, clip.role === 'earth.gauntlets.uppercut' ? 0.6 : -0.08, 1)
    quatMul(target, 0, q, 0, joints.turn, arm * 4)
  }

  private anchor(place: MotionPlace): void {
    this.x = place.x
    this.y = place.y
    this.z = place.z
    this.yaw = place.yaw
    const j = this.joints
    this.rear = j.pos[BONE.ballL * 3 + 2] < j.pos[BONE.ballR * 3 + 2] ? 0 : 1
    this.feet[0].take(j, 0)
    this.feet[1].take(j, 1)
    this.plant = true
    this.support = 1
    this.advance = this.stepTime = 0
  }

  private stand(place: MotionPlace, rest: RigRest, reduced: boolean, low: boolean, lunge: number, dt: number): void {
    const { feet, pose, joints, rear } = this
    const x = this.x - place.x
    const z = this.z - place.z
    const yaw = wrap(this.yaw - place.yaw)
    const cos = Math.cos(place.yaw)
    const sin = Math.sin(place.yaw)
    const side = x * cos - z * sin
    const forward = -(z * cos + x * sin)
    // In a match the opening impulse carries the root well past the guard.
    // Wait for actual forward travel (the yard and a wall give none). Step
    // into range, land before impact and only then collect the pushing leg.
    if (!this.advance && lunge > 0 && forward > 0.045 && this.time < -0.035 && Math.abs(side) < 0.04) {
      this.advance = Math.min(0.48, lunge * 0.68)
      this.stepTime = Math.min(0.125, -this.time)
    }
    if (this.release > 0) this.time += dt
    // Once the stride takes over, never pull a running foot back to an old mark.
    const excess = forward > this.advance ? forward - this.advance : Math.min(0, forward)
    const hold = this.support = Math.min(this.support, ramp(side * side + excess * excess, 0.09, 0.04), ramp(Math.abs(yaw), 0.7, 0.16))
    if (!hold) {
      this.plant = false
      return
    }
    const drive = this.load * hold * (reduced ? 0.32 : 1)
    const twist = (this.arm === BONE.armL ? -1 : 1) * drive
    const pivot = twist * (low ? 0.22 : 0.28)
    for (let i = 0; i < 2; i++) {
      // The rear boot replaces first. Lift each sole clear as it changes marks.
      const weight = hold * ramp(this.release, i === rear ? 0.12 : 0.22, i === rear ? 0 : 0.1)
      const step = !this.advance ? 0 : i === rear ? ramp(this.time, 0, 0.17) : ramp(this.time, -this.stepTime, -0.012)
      const travel = this.advance * step
      const lift = (reduced ? 0.14 : 0.24) * step * (1 - step)
      feet[i].aim(joints, rest, i, side + Math.sin(yaw) * travel, this.y - place.y, Math.cos(yaw) * travel - forward, yaw,
        i === rear ? pivot : 0, weight, weight * (lift + 0.14 * (1 - weight)))
    }
    if (drive) {
      // A little extra rotation low down, resisted by the ribs on the way
      // in. Counter the remaining yaw at the neck to keep sight of the mark.
      pose.hips[2] += 0.029 * drive
      pose.hips[1] -= 0.012 * Math.abs(drive)
      turnBone(pose, BONE.pelvis, 0, 1, 0, 0.115 * twist)
      turnBone(pose, BONE.spine1, 0, 1, 0, -0.045 * twist)
      turnBone(pose, BONE.neck, 0, 1, 0, -0.07 * twist)
      placeJoints(joints, pose, rest, FINGER_START)
    }
    // Give at the hips if a planted ankle would otherwise straighten a knee past its reach.
    for (let pass = 0; pass < 3; pass++) {
      const l = solveLeg(pose, joints, rest, 0, feet[0].ankle, null, feet[0].turn)
      const r = solveLeg(pose, joints, rest, 1, feet[1].ankle, null, feet[1].turn)
      const off = Math.max(l, r)
      if (off < 0.001 || pass === 2) break
      pose.hips[1] -= off * 1.15 / rest.leg
      placeJoints(joints, pose, rest, FINGER_START)
    }
  }

  update(drive: MotionDrive, s: CaptainState, dt: number, reduced: boolean, low: boolean): void {
    const { body, place, shown } = drive
    const speed2 = place.vx * place.vx + place.vz * place.vz
    const wasMoving = this.moving
    this.moving = speed2 > 0.09
    if (!this.clip && !this.plant && !this.trail && !drive.casting) return
    if (!s.alive || !s.grounded || s.flying || s.stunned || s.staggered || s.downT >= 0 || s.dodging ||
        s.dashT >= 0 || s.sliding || s.crouching || s.pounding) {
      this.reset()
      return
    }
    const step = s.comboStep
    const clip = drive.casting && !s.blocking && !s.charging ? shown.clip : null
    const { rest } = body
    const hit = step >= 0 ? COMBOS[drive.element][step] : null
    const t = hit ? s.comboT : shown.t
    let begin = false
    const fresh = clip && (clip !== this.clip || this.step !== step || t < this.last)
    if (this.clip && (!clip || fresh)) {
      // A cancel, a guard or the other fist can cut in at full extension.
      // Keep the last arm pose briefly, without advancing an aborted blow.
      if (this.power > 0) {
        this.trailArm = this.arm
        quatCopy(this.trailing, 0, this.pose.rot, this.arm * 4)
        quatCopy(this.trailing, 4, this.pose.rot, this.arm * 4 + 4)
        this.trail = 0.12
      }
      this.power = 0
      this.clip = null
    }
    if (fresh && !needsLegs(drive.playing) &&
        (hit ? hit.limb === 'fist' && hit.kind !== 'slam' : HANDS.has(drive.playing))) {
      // A chain starts from the previous landing, even partway through
      // replacing the boots. The next clip sample reuses the joint buffer.
      if (this.plant && (this.advance || this.release)) this.anchor(place)
      this.prepare(clip, rest)
      this.step = step
      this.clip = clip
      this.age = this.release = 0
      begin = !this.plant && !wasMoving && speed2 < 6.25
    }
    if (this.clip) {
      this.last = t
      this.time = hit ? t - hit.hitAt * s.comboDur / hit.dur : t - this.clip.strike
      this.age += dt
      const enter = ramp(this.age, 0, 0.06)
      this.load = transfer(this.time) * enter
      this.power = reach(this.time, reduced) * enter
    } else {
      this.release += dt
      this.load *= Math.max(0, 1 - dt / 0.05)
      if (this.release >= 0.22 || drive.playing) this.plant = false
    }
    const amount = this.power
    if (!amount && !this.plant && !begin && !this.trail) return
    const { bones, scale } = body as unknown as Rig
    const pelvis = bones[BONE.pelvis]
    if (!pelvis) return
    const { joints, pose, arm, target } = this
    const { rot, hips } = pose
    // Quaternion.toArray also serves ordinary arrays in the game. Mixing
    // those writes with typed storage boxes each component on Node 22.
    const legs = begin || this.plant
    for (let i = 1; i < FINGER_START; i++) {
      if (!legs && i === BONE.neck) i = BONE.clavL
      const v = bones[i]?.quaternion
      if (!v) continue
      const k = i * 4
      rot[k] = v.x
      rot[k + 1] = v.y
      rot[k + 2] = v.z
      rot[k + 3] = v.w
    }
    if (legs) {
      const at = BONE.pelvis * 3
      hips[0] = (pelvis.position.x * scale - rest.offset[at]) / rest.leg
      hips[1] = (pelvis.position.z * scale - rest.offset[at + 2]) / rest.leg
      hips[2] = (rest.offset[at + 1] - pelvis.position.y * scale) / rest.leg
      placeJoints(joints, pose, rest, FINGER_START)
      if (begin) this.anchor(place)
      this.stand(place, rest, reduced, low, s.speed < 0.3 && hit ? hit.lunge : 0, dt)
      if (this.plant) {
        pelvis.position.y = (rest.offset[at + 1] - hips[2] * rest.leg) / scale
        pelvis.position.z = (rest.offset[at + 2] + hips[1] * rest.leg) / scale
        for (let i = BONE.pelvis; i <= BONE.footR; i++) bones[i]?.quaternion.fromArray(rot, i * 4)
      }
    }
    if (this.trail > 0) {
      this.trail = Math.max(0, this.trail - dt)
      const weight = ramp(this.trail, 0, 0.12)
      for (let i = 0; i < 2; i++) {
        const bone = this.trailArm + i
        quatMix(rot, bone * 4, rot, bone * 4, this.trailing, i * 4, weight)
        bones[bone]?.quaternion.fromArray(rot, bone * 4)
      }
    }
    if (amount > 0) {
      // The clavicle is still moving. Express the target in its current space each frame.
      if (!legs) parentTurn(joints.turn, (arm - 1) * 4, pose, arm)
      quatInvMul(q, 0, joints.turn, (arm - 1) * 4, target, 0)
      quatMix(rot, arm * 4, rot, arm * 4, q, 0, amount)
      quatMix(rot, arm * 4 + 4, rot, arm * 4 + 4, target, 4, amount)
      bones[arm]?.quaternion.fromArray(rot, arm * 4)
      bones[arm + 1]?.quaternion.fromArray(rot, arm * 4 + 4)
    }
  }
}
