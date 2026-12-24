// The people behind the counters: the faction's own fighters in everyday robes, standing as merchants stand. The body's
// clips know only a fighting stance, so its legs, back and arms are posed here: upright, elbows bent, hands together at
// the belt, and once a customer comes near, one hand resting on the counter and the other held out over the goods.

import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { BaseHero, HeroCustomization } from '../../hero/index.ts'
import type { MerchantId } from './goods.ts'
import type { StallPlace } from './layout.ts'

/** What stands behind a counter. `root`: feet at its origin, facing +z. */
export interface MerchantFigure {
  readonly root: THREE.Object3D
  /** `look`: where the customer is, as an angle to the merchant's left (+) or right; `level`: detail, 0 best .. 3;
   *  `greets`: somebody is at the counter. */
  update(dt: number, look: number, level: number, greets: boolean): void
  dispose(): void
}

const SKINS = ['own', 'fair', 'warm', 'golden', 'bronze', 'umber', 'deep']
const HAIRS = ['own', 'black', 'brown', 'chestnut', 'auburn', 'sand', 'ash']
const DYES: Readonly<Record<MerchantId, string>> = { quartermaster: 'moss', broker: 'slate', alchemist: 'indigo', weaver: 'madder', trader: 'ochre' }

/** A hand: where its wrist is (metres; x out to its own side), which way the fingers and the palm look. */
interface Hand { at: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3 }
const hand = (at: readonly number[], fingers: readonly number[], palm: readonly number[]): Hand =>
  ({ at: new THREE.Vector3(...at), fingers: new THREE.Vector3(...fingers).normalize(), palm: new THREE.Vector3(...palm).normalize() })

/** Heights are above the merchant's own feet; a wrist never needs a straight arm to get there. */
const HANDS = {
  under: hand([0.075, 0.99, 0.27], [-0.94, -0.12, 0.2], [0, -0.25, -1]),
  over: hand([0.095, 1.03, 0.3], [-0.95, -0.2, 0.12], [0, -0.3, -1]),
  rest: hand([0.27, 0.945, 0.35], [-0.25, -0.12, 1], [0, -1, -0.1]),
  offer: hand([0.24, 1.07, 0.37], [0.3, 0.02, 1], [-0.25, 1, -0.1]),
} as const

const UP = new THREE.Vector3(0, 1, 0), ACROSS = new THREE.Vector3(1, 0, 0)

interface Arm { side: 1 | -1; upper: THREE.Bone; fore: THREE.Bone; hand: THREE.Bone; middle: THREE.Bone; index: THREE.Bone; little: THREE.Bone; idle: Hand; greet: Hand }

/** Stands a body at a counter, over whatever its clips do. */
export class CounterPose {
  private readonly figure: THREE.Object3D
  private readonly bones = new Map<string, THREE.Bone>()
  private readonly rest: { bone: THREE.Bone; turn: THREE.Quaternion; at: THREE.Vector3 | null }[] = []
  private readonly arms: Arm[] = []
  private readonly phase: number
  private time = 0
  private greeting = 0
  private readonly v = Array.from({ length: 8 }, () => new THREE.Vector3())
  private readonly q = Array.from({ length: 4 }, () => new THREE.Quaternion())
  private readonly m = [new THREE.Matrix4(), new THREE.Matrix4()]

  /** `figure`: feet at its origin, facing +z. */
  constructor(figure: THREE.Object3D, seed: number) {
    this.figure = figure
    const rng = makeRng(seed)
    this.phase = rng() * 20
    figure.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      mesh.skeleton.bones.forEach((bone, i) => {
        if (!bone || this.bones.has(bone.name)) return
        this.bones.set(bone.name, bone)
        // legs and back as they were modelled: upright, feet under the hips
        if (!/^(pelvis|spine_|neck_|head$|thigh_[lr]$|calf_[lr]$|foot_[lr]$|ball_[lr]$|clavicle_)/i.test(bone.name)) return
        const up = mesh.skeleton.bones.indexOf(bone.parent as THREE.Bone)
        if (up < 0) return
        const local = new THREE.Matrix4().copy(mesh.skeleton.boneInverses[i]).invert().premultiply(mesh.skeleton.boneInverses[up])
        const at = new THREE.Vector3(), turn = new THREE.Quaternion()
        local.decompose(at, turn, new THREE.Vector3())
        this.rest.push({ bone, turn, at: /^pelvis$/i.test(bone.name) ? at : null })
      })
    })
    const flip = rng() < 0.5
    for (const [s, side] of [['l', 1], ['r', -1]] as const) {
      const get = (n: string): THREE.Bone | undefined => this.bones.get(`${n}_${s}`)
      const upper = get('upperarm'), fore = get('lowerarm'), wrist = get('hand'), middle = get('middle_01'), index = get('index_01'), little = get('pinky_01')
      if (!upper || !fore || !wrist || !middle || !index || !little) continue
      const first = (side > 0) === flip
      this.arms.push({ side, upper, fore, hand: wrist, middle, index, little, idle: first ? HANDS.over : HANDS.under, greet: first ? HANDS.offer : HANDS.rest })
    }
  }

  /** Whether this body has the bones for it. */
  get able(): boolean {
    return this.arms.length === 2 && this.rest.length > 12
  }

  apply(dt: number, look: number, greets: boolean): void {
    this.time += dt
    this.greeting += ((greets ? 1 : 0) - this.greeting) * (1 - Math.exp(-dt * 3.2))
    const t = this.time + this.phase, k = this.greeting
    for (const r of this.rest) {
      r.bone.quaternion.copy(r.turn)
      if (r.at) r.bone.position.copy(r.at)
    }
    this.figure.updateWorldMatrix(true, true)
    // breath, a slow shift of the weight, a slight bow to a customer
    const breath = Math.sin(t * 1.35), sway = Math.sin(t * 0.37) + 0.5 * Math.sin(t * 0.61 + 2)
    this.bend('spine_01', 0.035 + 0.05 * k, look * 0.1, 0.012 * sway)
    this.bend('spine_03', 0.02 + 0.012 * breath, look * 0.16, -0.008 * sway)
    this.bend('neck_01', 0.03, look * 0.3 + 0.03 * Math.sin(t * 0.29), 0)
    this.bend('Head', 0.045 - 0.05 * k + 0.012 * Math.sin(t * 0.53), look * 0.4 + 0.05 * Math.sin(t * 0.23 + 1) * (1 - k), 0.02 * Math.sin(t * 0.31))
    for (const a of this.arms) this.reach(a, k, t)
  }

  /** Turns a bone about the figure's own axes: forward, to its left, over to its side. */
  private bend(name: string, pitch: number, yaw: number, roll: number): void {
    const bone = this.bones.get(name)
    if (!bone) return
    const [d, one, figure] = this.q
    this.figure.getWorldQuaternion(figure)
    const v = this.v[0]
    d.setFromAxisAngle(v.set(0, 0, 1).applyQuaternion(figure), roll)
    d.premultiply(one.setFromAxisAngle(v.copy(ACROSS).applyQuaternion(figure), pitch))
    d.premultiply(one.setFromAxisAngle(v.copy(UP).applyQuaternion(figure), yaw))
    this.swing(bone, d)
  }

  /** Turns a bone by `d` in the world. */
  private swing(bone: THREE.Bone, d: THREE.Quaternion): void {
    const p = this.q[3]
    bone.parent!.getWorldQuaternion(p)
    // local' = parent^-1 d parent local
    bone.quaternion.premultiply(p).premultiply(d).premultiply(p.invert()).normalize()
    bone.updateWorldMatrix(false, true)
  }

  private point(bone: THREE.Bone, dir: THREE.Vector3, tip: THREE.Bone): void {
    const from = this.v[6].setFromMatrixPosition(bone.matrixWorld)
    const now = this.v[7].setFromMatrixPosition(tip.matrixWorld).sub(from).normalize()
    this.swing(bone, this.q[0].setFromUnitVectors(now, dir))
  }

  private reach(a: Arm, k: number, t: number): void {
    const [target, s, pole, dir, fingers, palm] = this.v
    const drift = 0.006 * Math.sin(t * 0.8 + a.side) * k
    target.lerpVectors(a.idle.at, a.greet.at, k)
    target.x *= a.side
    target.y += drift + 0.004 * Math.sin(t * 1.35) * (1 - k)
    target.applyMatrix4(this.figure.matrixWorld)
    const turn = this.q[2]
    this.figure.getWorldQuaternion(turn)
    s.setFromMatrixPosition(a.upper.matrixWorld)
    const l1 = dir.setFromMatrixPosition(a.fore.matrixWorld).distanceTo(s)
    const l2 = pole.setFromMatrixPosition(a.hand.matrixWorld).distanceTo(dir)
    dir.copy(target).sub(s)
    // (never quite straight)
    const d = Math.min(dir.length(), (l1 + l2) * 0.955)
    dir.normalize()
    target.copy(s).addScaledVector(dir, d)
    // elbows hang down, a little out and back
    pole.set(a.side * 0.42, -0.75, -0.5).applyQuaternion(turn)
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const c = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))
    const elbow = fingers.copy(s).addScaledVector(dir, l1 * c).addScaledVector(pole, l1 * Math.sqrt(1 - c * c))
    this.point(a.upper, dir.copy(elbow).sub(s).normalize(), a.fore)
    s.setFromMatrixPosition(a.fore.matrixWorld)
    this.point(a.fore, dir.copy(target).sub(s).normalize(), a.hand)

    // the hand: fingers and palm where they belong
    fingers.lerpVectors(a.idle.fingers, a.greet.fingers, k)
    palm.lerpVectors(a.idle.palm, a.greet.palm, k)
    fingers.x *= a.side
    palm.x *= a.side
    fingers.applyQuaternion(turn).normalize()
    palm.applyQuaternion(turn)
    const want = this.basis(this.m[0], fingers, palm)
    const at = s.setFromMatrixPosition(a.hand.matrixWorld)
    const along = dir.setFromMatrixPosition(a.middle.matrixWorld).sub(at).normalize()
    const across = pole.setFromMatrixPosition(a.index.matrixWorld).sub(at.setFromMatrixPosition(a.little.matrixWorld))
    // (out of the palm: across, thumb side first, and along, as each hand has them)
    const face = across.cross(along).multiplyScalar(a.side)
    const now = this.basis(this.m[1], along, face)
    this.q[0].setFromRotationMatrix(want.multiply(now.transpose()))
    this.swing(a.hand, this.q[0])
  }

  private basis(m: THREE.Matrix4, along: THREE.Vector3, face: THREE.Vector3): THREE.Matrix4 {
    const z = this.v[6].copy(face).addScaledVector(along, -face.dot(along)).normalize()
    return m.makeBasis(along, this.v[7].crossVectors(z, along), z)
  }
}

/** The faction's fighter in everyday robes, or null when their files cannot be had. */
export async function robedMerchant(place: StallPlace, faction: FactionId, seed: number): Promise<MerchantFigure | null> {
  const { createBaseHero } = await import('../../hero/index.ts')
  const rng = makeRng(seed)
  const pick = (list: readonly string[]): string => list[Math.floor(rng() * list.length)]
  const look: HeroCustomization = { skin: pick(SKINS), hair: pick(HAIRS), accent: DYES[place.merchant] }
  const hero: BaseHero | null = await createBaseHero(faction, look)
  if (!hero) return null
  const pose = new CounterPose(hero.root, seed)
  let yaw = 0, greets = false
  if (pose.able) {
    // (put in between the body's clips and its loose cloth, so that hood and sash hang from the body as it stands)
    const { animator } = hero.captain
    const move = animator.update.bind(animator)
    animator.update = (dt, state) => {
      move(dt, state)
      pose.apply(dt, yaw, greets)
    }
  }
  return {
    root: hero.root,
    update(dt, look, level, near) {
      yaw = look
      greets = near
      hero.update(dt, level)
    },
    dispose: () => hero.dispose(),
  }
}
