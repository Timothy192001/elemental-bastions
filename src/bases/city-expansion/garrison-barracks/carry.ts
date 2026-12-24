// How arms hold what a soldier carries: both hands are put where a pole arm or a shield needs them, with the elbows bent
// and hanging as a person's do, over whatever the legs and the back are doing.
import * as THREE from 'three'
import type { HandRig } from '../../../game/captain.ts'

export type CarryClip = 'stand' | 'salute' | 'run'

/** Everything in arm's lengths (shoulder to wrist), from the shoulder: out to that side, up, forward. */
const REACH = {
  /** The right hand on a pole that stands on the ground; and carrying it at the double. */
  plant: [0.2, -0.5, 0.56],
  port: [0.06, -0.6, 0.48],
  /** The left hand behind a shield, and the same pushed up and out. */
  guard: [-0.5, -0.5, 0.5],
  raise: [-0.44, -0.24, 0.62],
  /** The left fist on the breastbone. */
  heart: [-0.42, -0.3, 0.4],
} as const
/** Where an elbow falls: out, up, forward. */
const ELBOW = { right: [0.5, -1, -0.55], left: [0.6, -1, -0.35], across: [0.95, -0.75, -0.1] } as const

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const X = new THREE.Vector3(1, 0, 0)
const v = (): THREE.Vector3 => new THREE.Vector3()

interface Arm {
  /** +1 the left (the figure's left is +x), -1 the right. */
  side: 1 | -1
  upper: THREE.Bone
  fore: THREE.Bone
  hand: THREE.Bone
  rig: HandRig
}

export class Carrier {
  /** The pole arm's place: its grip in the right hand, +y up the shaft. */
  readonly pole = new THREE.Matrix4()
  /** The shield's place: its middle, facing out along +z. */
  readonly shield = new THREE.Matrix4()
  private readonly right: Arm
  private readonly left: Arm
  private shielded = false
  /** The right hand's place on a planted pole: it does not move while the body breathes. */
  private planted: THREE.Vector3 | null = null

  constructor(skeleton: THREE.Skeleton, hands: readonly HandRig[]) {
    const bone = (name: string): THREE.Bone => {
      const b = skeleton.bones.find((x) => x.name === name)
      if (!b) throw new Error(`no bone ${name}`)
      return b
    }
    const arm = (s: 'l' | 'r'): Arm => {
      const rig = hands.find((h) => h.side === s)
      if (!rig) throw new Error(`no hand ${s}`)
      return { side: s === 'l' ? 1 : -1, upper: bone(`upperarm_${s}`), fore: bone(`lowerarm_${s}`), hand: bone(`hand_${s}`), rig }
    }
    this.right = arm('r')
    this.left = arm('l')
  }

  begin(shielded: boolean): void {
    this.shielded = shielded
    this.planted = null
  }

  /** Put the arms where they belong in this frame (`u`: how far through the clip). Returns the lesser elbow bend, degrees. */
  pose(clip: CarryClip, u: number): number {
    const { right, left } = this
    // ---- the pole ----
    const run = clip === 'run'
    const at = this.from(right, run ? REACH.port : REACH.plant)
    if (!run) at.copy((this.planted ??= at.clone()))
    // the salute: lifted a hand's breadth and brought down again
    const lift = clip === 'salute' ? 0.1 * smooth(0.04, 0.16, u) * (1 - smooth(0.86, 0.93, u)) : 0
    at.y += lift
    const shaft = run ? new THREE.Vector3(-0.1, 1, -0.5).normalize() : new THREE.Vector3(-0.035, 1, 0.02).normalize()
    // the palm looks in, the thumb up the shaft
    const ahead = v().crossVectors(shaft, X).normalize().negate()
    if (ahead.z < 0) ahead.negate()
    ahead.addScaledVector(X, 0.25).addScaledVector(shaft, -ahead.dot(shaft)).normalize()
    this.set(right, at, ELBOW.right, shaft, ahead, 1)
    const grip = this.gripOf(right)
    // (a planted pole stands on the ground whatever the hand's height is)
    const z = v().crossVectors(X, shaft).normalize()
    this.pole.makeBasis(v().crossVectors(shaft, z), shaft, z).setPosition(grip)
    if (!run) {
      const foot = 1.16
      this.pole.setPosition(grip.x - shaft.x * (grip.y - foot - lift), foot + lift, grip.z - shaft.z * (grip.y - foot - lift))
    }

    // ---- the other arm ----
    if (this.shielded) {
      const k = clip === 'salute' ? smooth(0.06, 0.2, u) * (1 - smooth(0.8, 0.94, u)) : 0
      const to = this.from(left, REACH.guard).lerp(this.from(left, REACH.raise), k)
      const along = new THREE.Vector3(-1, 0.1, 0.12).normalize()
      this.set(left, to, ELBOW.across, new THREE.Vector3(0, 1, 0.05).normalize(), along, 1)
      const elbow = left.fore.getWorldPosition(v())
      const mid = elbow.lerp(left.hand.getWorldPosition(v()), 0.62)
      const face = new THREE.Vector3(0.22, 0.03, 1).normalize()
      const y = new THREE.Vector3(0, 1, 0).addScaledVector(face, -face.y).normalize()
      this.shield.makeBasis(v().crossVectors(y, face), y, face).setPosition(mid.addScaledVector(face, 0.02).addScaledVector(y, -0.12))
    } else {
      this.shield.makeScale(0, 0, 0)
      if (clip === 'salute') {
        const k = smooth(0.08, 0.24, u) * (1 - smooth(0.78, 0.95, u))
        if (k > 0) {
          const was = left.hand.getWorldPosition(v())
          const to = was.clone().lerp(this.from(left, REACH.heart), k)
          to.z += Math.sin(k * Math.PI) * 0.1
          to.x += Math.sin(k * Math.PI) * 0.05
          this.set(left, to, ELBOW.across, new THREE.Vector3(0.1, 1, 0.1).normalize(), new THREE.Vector3(-1, 0.28, 0.1).normalize(), k)
        }
      }
    }
    return Math.min(this.bendOf(right), this.bendOf(left))
  }

  private length(a: Arm): number {
    return a.upper.getWorldPosition(v()).distanceTo(a.fore.getWorldPosition(v())) + a.fore.getWorldPosition(v()).distanceTo(a.hand.getWorldPosition(v()))
  }

  private from(a: Arm, r: readonly [number, number, number]): THREE.Vector3 {
    const l = this.length(a)
    return a.upper.getWorldPosition(v()).add(new THREE.Vector3(r[0] * a.side * l, r[1] * l, r[2] * l))
  }

  /** Where the middle of the closed hand is. */
  private gripOf(a: Arm): THREE.Vector3 {
    const q = a.hand.getWorldQuaternion(new THREE.Quaternion())
    return a.hand.getWorldPosition(v()).addScaledVector(a.rig.along.clone().applyQuaternion(q), 0.082).addScaledVector(a.rig.palm.clone().applyQuaternion(q), 0.034)
  }

  /** Two bones to a wrist: the elbow falls toward `fall`; the hand's thumb side points along `up`, its fingers along `along`. */
  private set(a: Arm, to: THREE.Vector3, fall: readonly [number, number, number], up: THREE.Vector3, along: THREE.Vector3, k: number): void {
    const s = a.upper.getWorldPosition(v())
    const e = a.fore.getWorldPosition(v())
    const w = a.hand.getWorldPosition(v())
    const l1 = s.distanceTo(e)
    const l2 = e.distanceTo(w)
    const line = to.clone().sub(s)
    // (never out to the arm's full length: the elbow keeps some forty degrees)
    const far = Math.min(line.length(), Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(0.72)))
    line.normalize()
    const c = (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far)
    const out = new THREE.Vector3(fall[0] * a.side, fall[1], fall[2])
    if (k < 1) out.normalize().lerp(e.clone().sub(s).addScaledVector(line, -e.clone().sub(s).dot(line)).normalize(), 1 - k)
    out.addScaledVector(line, -out.dot(line)).normalize()
    const elbow = s.clone().addScaledVector(line, l1 * c).addScaledVector(out, l1 * Math.sqrt(Math.max(0, 1 - c * c)))
    const wrist = s.clone().addScaledVector(line, far)
    swing(a.upper, e.sub(s), elbow.clone().sub(s))
    const e2 = a.fore.getWorldPosition(v())
    const w2 = a.hand.getWorldPosition(v())
    swing(a.fore, w2.sub(e2), wrist.sub(e2))

    // the hand: its own frame onto the one asked for, and half of the turn taken by the forearm, as the two bones in it do
    const { rig, hand } = a
    const mine = basis(rig.across, rig.along)
    const want = basis(up, along)
    const goal = new THREE.Quaternion().setFromRotationMatrix(want.multiply(mine.transpose()))
    const now = hand.getWorldQuaternion(new THREE.Quaternion())
    if (k < 1) goal.copy(now.clone().slerp(goal, k))
    const axis = a.hand.getWorldPosition(v()).sub(a.fore.getWorldPosition(v())).normalize()
    const by = goal.clone().multiply(now.clone().invert())
    if (by.w < 0) by.set(-by.x, -by.y, -by.z, -by.w)
    const twist = 2 * Math.atan2(by.x * axis.x + by.y * axis.y + by.z * axis.z, by.w)
    const f = a.fore.getWorldQuaternion(new THREE.Quaternion())
    setWorld(a.fore, new THREE.Quaternion().setFromAxisAngle(axis, twist * 0.55).multiply(f))
    setWorld(hand, goal)
  }

  private bendOf(a: Arm): number {
    const e = a.fore.getWorldPosition(v())
    const up = e.clone().sub(a.upper.getWorldPosition(v()))
    return (up.angleTo(a.hand.getWorldPosition(v()).sub(e)) * 180) / Math.PI
  }
}

const basis = (y: THREE.Vector3, z0: THREE.Vector3): THREE.Matrix4 => {
  const z = z0.clone().addScaledVector(y, -z0.dot(y)).normalize()
  return new THREE.Matrix4().makeBasis(v().crossVectors(y, z), y, z)
}

function setWorld(b: THREE.Object3D, q: THREE.Quaternion): void {
  const up = b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert()
  b.quaternion.copy(up.multiply(q))
  b.updateMatrixWorld(true)
}

/** Turn a bone by the shortest way that takes `from` onto `to` (both in the world). */
function swing(b: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
  const q = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
  setWorld(b, q.multiply(b.getWorldQuaternion(new THREE.Quaternion())))
}
