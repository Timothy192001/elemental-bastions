// Puts a flip on a fighter: over whatever clip plays, on any body of the shared skeleton (motion-rig.ts names: V68, every
// exported fighter, the samurai). Call `update` once a frame after the body's own animation.
//
// The clip's pose is only ever the thing blended from and back to; nothing of the skeleton is changed for good. A planted
// foot is held where it stands in the world and the leg is bent to reach it, so no foot slides or sinks.

import * as THREE from 'three'
import { FLIP_ENDS, FLIP_LIMBS } from '../../../game/flip-arc.ts'
import { FLIP_AXES, evaluateFlip, flipDuration, flipEvents, footTimes, impactSpeed, makeFlipSample, smooth, type Foot, type FlipEvent, type FlipSample } from './biomechanicsSolver.ts'
import { JOINT_LIMITS, LEG, timingOf, type FlipKind, type FlipPhase } from './flipKeyframes.ts'

const RAD = Math.PI / 180
/** The turn goes round a point this far over the hips (m, for a leg of LEG): the middle of the weight. */
const MIDDLE = 0.12
/** A flip let go of early gives the body back in this time (s). */
const LET_GO = 0.16
/** The last share of a leg's length that is given out softly. */
const SOFT = 0.05

export interface FootPlant {
  foot: Foot
  kind: FlipKind
  /** where the ball of the foot came down (world) */
  x: number
  y: number
  z: number
  /** the way the body was carried over the ground (world, a unit) */
  dirX: number
  dirZ: number
  /** how hard: 1 for the first foot of a backflip */
  strength: number
  /** seconds into the flip it happened: exact, whatever the frame's length */
  at: number
}

export interface KarateFlipOptions {
  /** Moves the fighter over the ground (world m). Left out: the figure's own position is moved. A body with a collider or a
   *  walker of its own passes that on here; where it is stopped, the feet land where it really is. */
  carry?: (dx: number, dz: number) => void
  onPhase?: (phase: FlipPhase, kind: FlipKind) => void
  onTakeoff?: (kind: FlipKind) => void
  onFootPlant?: (plant: FootPlant) => void
  onEnd?: (kind: FlipKind) => void
}

interface Joint {
  bone: THREE.Object3D
  /** the clip's turn, and the one written here last: the clip has run again if the bone no longer has the latter */
  was: THREE.Quaternion
  put: THREE.Quaternion
}
/** Two bones and what hangs at their end. */
interface Limb {
  upper: Joint
  lower: Joint
  end: THREE.Object3D
  /** in the upper bone's own space: along it, and the axis its joint bends about */
  along: THREE.Vector3
  hinge: THREE.Vector3
  /** the least bend (radians) */
  least: number
}
interface Leg extends Limb {
  foot: Joint
  ball: THREE.Object3D
  /** where the foot is held, and how it lies there (world) */
  at: THREE.Vector3
  lies: THREE.Quaternion
  /** the same as the flip began, seen from the figure: the stance it lands in again */
  home: THREE.Vector3
  homeLies: THREE.Quaternion
  down: boolean
}

const v1 = new THREE.Vector3()
const v2 = new THREE.Vector3()
const v3 = new THREE.Vector3()
const v4 = new THREE.Vector3()
const v5 = new THREE.Vector3()
const v6 = new THREE.Vector3()
const q1 = new THREE.Quaternion()
const q2 = new THREE.Quaternion()
const q3 = new THREE.Quaternion()
const m1 = new THREE.Matrix4()
const m2 = new THREE.Matrix4()

const spot = (o: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 => out.setFromMatrixPosition(o.matrixWorld)

/** The turn that takes (along, hinge) to (toAlong, toHinge); each pair is square. */
function basis(along: THREE.Vector3, hinge: THREE.Vector3, toAlong: THREE.Vector3, toHinge: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  m1.makeBasis(along, hinge, v6.crossVectors(along, hinge)).transpose()
  m2.makeBasis(toAlong, toHinge, v6.crossVectors(toAlong, toHinge)).multiply(m1)
  return out.setFromRotationMatrix(m2)
}

/** A leg asked to reach `d` when `most` is all it has. */
function softReach(d: number, most: number, soft: number): number {
  const s = most * soft
  if (s < 1e-6) return Math.min(d, most)
  const from = most - s
  return d <= from ? d : most - s * Math.exp((from - d) / s)
}

export class KarateFlip {
  /** the flip as it is now: read it for the camera, a trail, a sound */
  readonly sample: FlipSample = makeFlipSample()
  /** the seconds into it, and which it is (null: none) */
  time = 0
  kind: FlipKind | null = null

  private readonly figure: THREE.Object3D
  private readonly on: KarateFlipOptions
  private readonly pelvis: Joint
  private readonly pelvisWas = new THREE.Vector3()
  private readonly pelvisPut = new THREE.Vector3()
  private readonly spine: Joint[]
  private readonly head: Joint[]
  private readonly arms: Limb[]
  private readonly legs: Leg[]
  private readonly joints: Joint[]
  /** this body's leg against LEG */
  private size = 1
  private events: readonly FlipEvent[] = []
  private next = 0
  /** what is left of a flip that was let go of (1 = all) */
  private left = 1
  private going = false
  /** how much of the way it has been carried (m, for a leg of LEG) */
  private carried = 0
  private readonly face = new THREE.Quaternion()

  /** The flip for a body, or null if it is not one of the shared skeleton. `figure`: stands at the feet and faces its +Z. */
  static find(figure: THREE.Object3D, options: KarateFlipOptions = {}): KarateFlip | null {
    const names = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'hand_l', 'hand_r', ...FLIP_LIMBS, ...FLIP_ENDS]
    return names.every((n) => figure.getObjectByName(n)) ? new KarateFlip(figure, options) : null
  }

  private constructor(figure: THREE.Object3D, options: KarateFlipOptions) {
    this.figure = figure
    this.on = options
    const bone = (n: string): THREE.Object3D => figure.getObjectByName(n)!
    const joint = (n: string): Joint => ({ bone: bone(n), was: new THREE.Quaternion(), put: new THREE.Quaternion(NaN) })
    const limb = (a: string, b: string, end: string, least: number): Limb => ({ upper: joint(a), lower: joint(b), end: bone(end), along: new THREE.Vector3(), hinge: new THREE.Vector3(), least: least * RAD })
    this.pelvis = joint('pelvis')
    this.pelvisPut.setScalar(NaN)
    this.spine = ['spine_01', 'spine_02', 'spine_03'].map(joint)
    this.head = ['neck_01', 'Head'].map(joint)
    this.arms = ['l', 'r'].map((s) => limb(`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, JOINT_LIMITS.elbow[0]))
    this.legs = ['l', 'r'].map((s) => ({ ...limb(`thigh_${s}`, `calf_${s}`, `foot_${s}`, JOINT_LIMITS.knee[0]), foot: joint(`foot_${s}`), ball: bone(`ball_${s}`), at: new THREE.Vector3(), lies: new THREE.Quaternion(), home: new THREE.Vector3(), homeLies: new THREE.Quaternion(), down: true }))
    this.joints = [this.pelvis, ...this.spine, ...this.head, ...[...this.arms, ...this.legs].flatMap((l) => [l.upper, l.lower]), ...this.legs.map((l) => l.foot)]
  }

  get active(): boolean {
    return this.kind !== null
  }

  /** Off the ground now. */
  get airborne(): boolean {
    if (!this.kind) return false
    const [l, r] = footTimes(this.kind)
    return this.time > Math.max(l.off, r.off) && this.time < Math.min(l.on, r.on)
  }

  /** Begin one, from the ground. False while another still runs (one that is only getting up again is cut short for it). */
  start(kind: FlipKind): boolean {
    if (this.kind && !this.landed) return false
    this.takeBack()
    this.figure.updateWorldMatrix(true, true)
    this.kind = kind
    this.time = 0
    this.next = 0
    this.left = 1
    this.carried = 0
    this.going = false
    this.events = flipEvents(kind)
    for (const l of [...this.arms, ...this.legs]) this.measure(l)
    const [leg] = this.legs
    this.size = (spot(leg.upper.bone, v1).distanceTo(spot(leg.lower.bone, v2)) + v2.distanceTo(spot(leg.end, v3))) / LEG
    const face = this.figure.getWorldQuaternion(this.face).clone().invert()
    for (const l of this.legs) {
      spot(l.ball, l.at)
      l.foot.bone.getWorldQuaternion(l.lies)
      l.home.copy(l.at).sub(spot(this.figure, v1)).applyQuaternion(face)
      l.homeLies.copy(face).multiply(l.lies)
      l.down = true
    }
    evaluateFlip(kind, 0, this.sample)
    return true
  }

  /** Both feet are down again: the fighter may move, and `letGo` works. */
  get landed(): boolean {
    if (!this.kind) return true
    const [l, r] = footTimes(this.kind)
    return this.time >= Math.max(l.on, r.on)
  }

  /** The fighter wants to run or strike: once it has landed, give the body back quickly. In the air nothing happens. */
  letGo(): void {
    if (this.kind && this.landed) this.going = true
  }

  /** Stop at once (a teleport, a respawn, the end of the scene). No event is called. */
  cancel(): void {
    this.takeBack()
    this.kind = null
  }

  /** Once a frame, after the body's own animation and before its loose cloth. True while there is a flip. */
  update(dt: number): boolean {
    const { kind, sample } = this
    if (!kind) return false
    dt = Math.max(0, dt)
    this.takeBack()
    this.time = Math.min(flipDuration(kind), this.time + dt)
    if (this.going) this.left = Math.max(0, this.left - dt / LET_GO)

    evaluateFlip(kind, this.time, sample)
    const step = (sample.travel - this.carried) * this.size
    this.carried = sample.travel
    this.figure.updateWorldMatrix(true, false)
    const { way, axis } = FLIP_AXES[kind]
    this.figure.getWorldQuaternion(this.face)
    const dir = v1.set(way[0], 0, way[1]).applyQuaternion(this.face).setY(0).normalize()
    const dirX = dir.x
    const dirZ = dir.z
    if (step > 0) this.carry(dirX * step, dirZ * step)
    this.figure.updateWorldMatrix(true, true)

    const over = this.left <= 0 || this.time >= flipDuration(kind)
    if (!over) this.pose(axis, dirX, dirZ)
    else for (const l of this.legs) this.stand(l) // (one long frame can go from the air to the end)
    this.tell(kind, dirX, dirZ)
    // (what was called may have cancelled it or begun another)
    if (over && this.kind === kind && this.time > 0) {
      this.kind = null
      this.on.onEnd?.(kind)
    }
    return this.kind !== null
  }

  private carry(dx: number, dz: number): void {
    if (this.on.carry) return this.on.carry(dx, dz)
    const { figure } = this
    spot(figure, v2)
    v2.x += dx
    v2.z += dz
    figure.position.copy(figure.parent ? figure.parent.worldToLocal(v2) : v2)
  }

  /** Every bone that still has what was written here gets the clip's pose again (its animation may not run every frame). */
  private takeBack(): void {
    for (const j of this.joints) if (j.bone.quaternion.equals(j.put)) j.bone.quaternion.copy(j.was)
    if (this.pelvis.bone.position.equals(this.pelvisPut)) this.pelvis.bone.position.copy(this.pelvisWas)
    for (const j of this.joints) j.put.set(NaN, NaN, NaN, NaN)
    this.pelvisPut.setScalar(NaN)
  }

  /** Which way a joint bends on this skeleton, seen where it is bent; the skeleton's own x where it is nearly straight. */
  private measure(l: Limb): void {
    const a = spot(l.upper.bone, v1)
    const b = spot(l.lower.bone, v2)
    const u = v3.subVectors(b, a).normalize()
    const f = v4.subVectors(spot(l.end, v5), b).normalize()
    const back = l.upper.bone.getWorldQuaternion(q1).invert()
    l.along.copy(u).applyQuaternion(back)
    l.hinge.crossVectors(u, f)
    if (l.hinge.length() > 0.2) l.hinge.applyQuaternion(back)
    else l.hinge.set(1, 0, 0)
    l.hinge.addScaledVector(l.along, -l.hinge.dot(l.along)).normalize()
  }

  /** Hold a foot where the stance has it, seen from where the figure is now. (Not where the clip has it: a clip that plants
   *  its own feet takes little steps after a body that is carried off.) */
  private stand(l: Leg): void {
    spot(this.figure, l.at).add(v6.copy(l.home).applyQuaternion(this.face))
    l.lies.copy(this.face).multiply(l.homeLies)
  }

  /** Turn a joint to `want` (world) by the share `w`. */
  private turn(j: Joint, want: THREE.Quaternion, w: number): void {
    const { bone } = j
    const parent = bone.parent!.getWorldQuaternion(q3).invert()
    bone.quaternion.slerp(parent.multiply(want), w)
    bone.updateWorldMatrix(false, false)
  }

  /** Turn a joint about a way in the world, on top of what it has. */
  private bend(j: Joint, about: THREE.Vector3, angle: number): void {
    j.bone.updateWorldMatrix(true, false)
    this.turn(j, q1.setFromAxisAngle(about, angle).multiply(j.bone.getWorldQuaternion(q2)), 1)
  }

  private pose(axis: readonly [number, number, number], dirX: number, dirZ: number): void {
    const { sample, face, size, left, pelvis } = this
    const p = sample.pose
    const w = sample.hold * smooth(left)
    for (const j of this.joints) j.was.copy(j.bone.quaternion)
    this.pelvisWas.copy(pelvis.bone.position)

    // the feet: where they stood until they leave, where the stance will be once it has carried on to the end
    const more = (timingOf(this.kind!).reach - sample.travel) * size
    this.legs.forEach((l, i) => {
      const foot = sample.feet[i]
      if (!foot.landing) return
      if (!l.down || foot.contact < 1) {
        this.stand(l)
        l.at.x += dirX * more
        l.at.z += dirZ * more
      }
      l.down = foot.contact >= 1
    })
    const clip = this.legs.map((l) => ({ at: spot(l.ball, new THREE.Vector3()), lies: l.foot.bone.getWorldQuaternion(new THREE.Quaternion()) }))

    // the hips: square to the way they face, turned over about the middle of the weight, up and down with it
    const right = v1.set(1, 0, 0).applyQuaternion(face)
    const spin = new THREE.Quaternion().setFromAxisAngle(v2.set(...axis).applyQuaternion(face), (sample.spin > 0.5 ? sample.angle - Math.PI * 2 : sample.angle) * smooth(left))
    const hipLine = v3.subVectors(spot(this.legs[0].upper.bone, v3), spot(this.legs[1].upper.bone, v4)).normalize()
    const square = new THREE.Quaternion().slerp(q1.setFromUnitVectors(hipLine, right), w)
    const at = spot(pelvis.bone, v4)
    const off = v5.set(0, -MIDDLE * size, 0)
    at.sub(off)
    at.y += sample.rise * size * smooth(left)
    at.add(off.applyQuaternion(spin))
    pelvis.bone.position.copy(pelvis.bone.parent!.worldToLocal(at))
    const body = spin.clone().multiply(face)
    this.turn(pelvis, q1.copy(spin).multiply(square).multiply(pelvis.bone.getWorldQuaternion(q2)), 1)

    // the back and the head, on top of the clip's; the shoulders come square as the hips did
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(body)
    const y = new THREE.Vector3(0, 1, 0).applyQuaternion(body)
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(body)
    const top = this.spine[1]
    this.figure.updateWorldMatrix(false, true)
    const shoulders = v3.subVectors(spot(this.arms[0].upper.bone, v3), spot(this.arms[1].upper.bone, v4)).normalize()
    square.identity().slerp(q1.setFromUnitVectors(shoulders, x), w)
    this.turn(top, q1.copy(square).multiply(top.bone.getWorldQuaternion(q2)), 1)
    this.spine.forEach((j, i) => {
      this.bend(j, x, p.bend[i] * w)
      this.bend(j, z, -p.lean[i] * w)
      this.bend(j, y, (p.twist / 3) * w)
    })
    for (const j of this.head) {
      this.bend(j, x, (p.nod / 2) * w)
      this.bend(j, z, (-p.tip / 2) * w)
    }

    this.figure.updateWorldMatrix(false, true)
    this.arms.forEach((l, i) => this.fold(l, i * 15, body, w))
    this.legs.forEach((l, i) => {
      this.fold(l, i * 15 + 6, body, w)
      const { contact, heel } = sample.feet[i]
      const toe = v1.fromArray(p.limbs, i * 15 + 12).applyQuaternion(body)
      l.foot.bone.updateWorldMatrix(true, true)
      const now = v2.subVectors(spot(l.ball, v2), spot(l.end, v3)).normalize()
      this.turn(l.foot, q1.setFromUnitVectors(now, toe).multiply(l.foot.bone.getWorldQuaternion(q2)), w)
      // (as the body is given back the foot goes to where the clip has it)
      const back = l.down && sample.feet[i].landing ? 1 - w : 0
      if (contact > 0) this.plant(l, v5.copy(l.at).lerp(clip[i].at, back), l.lies.clone().slerp(clip[i].lies, back), heel * w, contact, w)
    })
    for (const j of this.joints) j.put.copy(j.bone.quaternion)
    this.pelvisPut.copy(pelvis.bone.position)
    this.figure.updateWorldMatrix(false, true)
  }

  /** Two bones to the ways the pose has for them (from `limbs[at]`), by the share `w`. */
  private fold(l: Limb, at: number, body: THREE.Quaternion, w: number): void {
    const { limbs } = this.sample.pose
    const u = v1.fromArray(limbs, at).applyQuaternion(body)
    const f = v2.fromArray(limbs, at + 3).applyQuaternion(body)
    const hinge = v3.crossVectors(u, f).normalize()
    l.upper.bone.updateWorldMatrix(true, false)
    this.turn(l.upper, basis(l.along, l.hinge, u, hinge, q1), w)
    l.lower.bone.updateWorldMatrix(false, true)
    const now = v4.subVectors(spot(l.end, v4), spot(l.lower.bone, v5)).normalize()
    this.turn(l.lower, q1.setFromUnitVectors(now, f).multiply(l.lower.bone.getWorldQuaternion(q2)), w)
    l.lower.bone.updateWorldMatrix(false, true)
    this.ease(l, w)
  }

  /** The bend of a joint about its own hinge (radians, below 0 = the wrong way). */
  private bent(l: Limb): number {
    const q = l.upper.bone.getWorldQuaternion(q1)
    const a = v1.copy(l.along).applyQuaternion(q)
    const h = v2.copy(l.hinge).applyQuaternion(q)
    const f = v3.subVectors(spot(l.end, v3), spot(l.lower.bone, v4)).normalize()
    return Math.atan2(v5.crossVectors(a, f).dot(h), a.dot(f))
  }

  /** Between the clip and the pose no elbow or knee goes under its least bend either. */
  private ease(l: Limb, w: number): void {
    const short = l.least * w - this.bent(l)
    if (short <= 0) return
    this.bend(l.lower, v2, short)
    l.lower.bone.updateWorldMatrix(false, true)
  }

  /** Bend a leg so that the ball of its foot is at `at` and the foot lies as `lies` with the heel up, by the share `w`.
   *  `give`: how much of the body the flip has (a clip may well stand on a straight leg). */
  private plant(l: Leg, at: THREE.Vector3, lies: THREE.Quaternion, heel: number, w: number, give: number): void {
    const want = q1.setFromAxisAngle(v6.set(1, 0, 0).applyQuaternion(this.face), heel).multiply(lies).clone()
    // from the ball back to the ankle, as the foot will lie
    const ankle = l.ball.position.clone().multiply(l.foot.bone.getWorldScale(v6)).applyQuaternion(want).negate().add(at)
    const hip = spot(l.upper.bone, new THREE.Vector3())
    const knee = spot(l.lower.bone, new THREE.Vector3())
    const end = spot(l.end, new THREE.Vector3())
    const a = hip.distanceTo(knee)
    const b = knee.distanceTo(end)
    // no further than the leg goes, and the last of that softly: a knee neither locks nor snaps
    const most = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(l.least * give))
    ankle.sub(hip)
    const far = ankle.length()
    ankle.multiplyScalar(softReach(far, most, SOFT * give) / far).add(hip)
    const line = ankle.lerpVectors(end, ankle, w).sub(hip)
    const d = Math.min(most, Math.max(Math.abs(a - b) * 1.01, line.length()))
    line.normalize()
    // the knee points where its own hinge has it, also in a leg that is nearly straight
    const pole = new THREE.Vector3().crossVectors(line, v2.copy(l.hinge).applyQuaternion(l.upper.bone.getWorldQuaternion(q2))).normalize()
    const cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)))
    const kneeAt = hip.clone().addScaledVector(line, a * cos).addScaledVector(pole, a * Math.sqrt(1 - cos * cos))
    this.turn(l.upper, q1.setFromUnitVectors(knee.sub(hip).normalize(), v1.subVectors(kneeAt, hip).normalize()).multiply(l.upper.bone.getWorldQuaternion(q2)), 1)
    l.lower.bone.updateWorldMatrix(false, true)
    const shin = v1.subVectors(spot(l.end, v1), spot(l.lower.bone, v2)).normalize()
    const to = v3.copy(hip).addScaledVector(line, d).sub(v2).normalize()
    this.turn(l.lower, q1.setFromUnitVectors(shin, to).multiply(l.lower.bone.getWorldQuaternion(q2)), 1)
    l.foot.bone.updateWorldMatrix(false, false)
    this.turn(l.foot, want, w)
  }

  /** Call for everything that has happened since the last frame, in its order. */
  private tell(kind: FlipKind, dirX: number, dirZ: number): void {
    const { events, on } = this
    while (this.kind === kind && this.events === events && this.next < events.length && events[this.next].at <= this.time + 1e-9) {
      const e = events[this.next++]
      if (e.type === 'phase') on.onPhase?.(e.phase, kind)
      else if (e.type === 'takeoff') on.onTakeoff?.(kind)
      else if (e.type === 'plant') {
        const { at } = this.legs[e.foot === 'left' ? 0 : 1]
        const strength = (impactSpeed(kind) / impactSpeed('backflip')) * (events.find((o) => o.type === 'plant') === e || kind === 'backflip' ? 1 : 0.7)
        on.onFootPlant?.({ foot: e.foot, kind, x: at.x, y: at.y, z: at.z, dirX, dirZ, strength, at: e.at })
      }
    }
  }
}
