// The people who come with a caravan: the visitors' own fighters in everyday robes. They walk beside the oxen with the
// game's own walk; standing, the clips know only a fighting stance, so back, legs and arms are posed here: upright, the
// weight on both feet, elbows bent, hands together at the belt, and one held out over the goods for a customer.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { BaseHero, HeroCustomization } from '../../hero/index.ts'

/** Somebody on foot. `root`: feet at its origin, facing +z. */
export interface CaravanPerson {
  readonly root: THREE.Object3D
  /** `speed`: m/s over the ground; `look`: where the customer is, to the left (+) or right of straight ahead; `greets`:
   *  one is near; `level`: detail, 0 best .. 3. */
  update(dt: number, speed: number, look: number, greets: boolean, level: number): void
  dispose(): void
}
export type PersonMaker = (visitor: FactionId, seed: number) => Promise<CaravanPerson | null>

interface Hand { readonly at: THREE.Vector3; readonly fingers: THREE.Vector3; readonly palm: THREE.Vector3 }
const hand = (at: readonly number[], fingers: readonly number[], palm: readonly number[]): Hand =>
  ({ at: new THREE.Vector3(...at), fingers: new THREE.Vector3(...fingers).normalize(), palm: new THREE.Vector3(...palm).normalize() })
/** A wrist (metres above the feet; x out to its own side), the way its fingers point and its palm looks. */
const HANDS = {
  under: hand([0.075, 0.99, 0.27], [-0.94, -0.12, 0.2], [0, -0.25, -1]),
  over: hand([0.095, 1.03, 0.3], [-0.95, -0.2, 0.12], [0, -0.3, -1]),
  offer: hand([0.25, 1.06, 0.36], [0.35, 0.02, 1], [-0.25, 1, -0.1]),
} as const

interface Arm { side: 1 | -1; upper: THREE.Bone; fore: THREE.Bone; hand: THREE.Bone; middle: THREE.Bone; index: THREE.Bone; little: THREE.Bone; idle: Hand; greet: Hand }

export class StandingPose {
  private readonly figure: THREE.Object3D
  private readonly bones = new Map<string, THREE.Bone>()
  private readonly rest: { bone: THREE.Bone; turn: THREE.Quaternion; at: THREE.Vector3 | null }[] = []
  private readonly before: { bone: THREE.Bone; turn: THREE.Quaternion; at: THREE.Vector3 }[] = []
  private readonly arms: Arm[] = []
  private time: number
  private greeting = 0
  private readonly v = Array.from({ length: 8 }, () => new THREE.Vector3())
  private readonly q = Array.from({ length: 4 }, () => new THREE.Quaternion())
  private readonly m = [new THREE.Matrix4(), new THREE.Matrix4()]

  constructor(figure: THREE.Object3D, seed: number) {
    this.figure = figure
    const rng = makeRng(seed)
    this.time = rng() * 20
    figure.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      mesh.skeleton.bones.forEach((bone, i) => {
        if (!bone || this.bones.has(bone.name)) return
        this.bones.set(bone.name, bone)
        const arm = /^(upperarm|lowerarm|hand)_[lr]$/.test(bone.name)
        const trunk = /^(pelvis|spine_\d+|neck_\d+|head|thigh_[lr]|calf_[lr]|foot_[lr]|ball_[lr]|clavicle_[lr])$/i.test(bone.name)
        if (arm || trunk) this.before.push({ bone, turn: new THREE.Quaternion(), at: new THREE.Vector3() })
        if (!trunk) return
        // legs and back as they were modelled: upright, the feet under the hips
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
      this.arms.push({ side, upper, fore, hand: wrist, middle, index, little, idle: first ? HANDS.over : HANDS.under, greet: first ? HANDS.offer : HANDS.under })
    }
  }

  /** Whether this body has the bones for it. */
  get able(): boolean {
    return this.arms.length === 2 && this.rest.length > 12
  }

  /** The bend of an elbow in degrees (0: a straight arm). */
  elbow(side: 1 | -1): number {
    const a = this.arms.find((x) => x.side === side)!
    const [s, e, w] = this.v
    s.setFromMatrixPosition(a.upper.matrixWorld)
    e.setFromMatrixPosition(a.fore.matrixWorld)
    w.setFromMatrixPosition(a.hand.matrixWorld)
    return THREE.MathUtils.radToDeg(w.sub(e).angleTo(e.clone().sub(s)))
  }

  /** `share`: 0 leaves the walk as it is, 1 stands. */
  apply(dt: number, share: number, look: number, greets: boolean): void {
    this.time += dt
    this.greeting += ((greets ? 1 : 0) - this.greeting) * (1 - Math.exp(-dt * 3.2))
    if (share < 0.002) return
    for (const b of this.before) { b.turn.copy(b.bone.quaternion); b.at.copy(b.bone.position) }
    const t = this.time, k = this.greeting
    for (const r of this.rest) {
      r.bone.quaternion.copy(r.turn)
      if (r.at) r.bone.position.copy(r.at)
    }
    this.figure.updateWorldMatrix(true, true)
    const breath = Math.sin(t * 1.35), sway = Math.sin(t * 0.37) + 0.5 * Math.sin(t * 0.61 + 2)
    this.bend('spine_01', 0.03 + 0.05 * k, look * 0.1, 0.012 * sway)
    this.bend('spine_03', 0.02 + 0.012 * breath, look * 0.16, -0.008 * sway)
    this.bend('neck_01', 0.03, look * 0.3 + 0.03 * Math.sin(t * 0.29), 0)
    this.bend('Head', 0.03 - 0.03 * k + 0.012 * Math.sin(t * 0.53), look * 0.4 + 0.12 * Math.sin(t * 0.23 + 1) * (1 - k), 0.02 * Math.sin(t * 0.31))
    for (const a of this.arms) this.reach(a, k, t)
    if (share > 0.998) return
    for (const b of this.before) {
      b.bone.quaternion.copy(b.turn.slerp(b.bone.quaternion, share))
      b.bone.position.copy(b.at.lerp(b.bone.position, share))
    }
    this.figure.updateWorldMatrix(false, true)
  }

  /** Turns a bone about the figure's own axes: forward, to its left, over to its side. */
  private bend(name: string, pitch: number, yaw: number, roll: number): void {
    const bone = this.bones.get(name)
    if (!bone) return
    const [d, one, figure] = this.q
    this.figure.getWorldQuaternion(figure)
    const v = this.v[0]
    d.setFromAxisAngle(v.set(0, 0, 1).applyQuaternion(figure), roll)
    d.premultiply(one.setFromAxisAngle(v.set(1, 0, 0).applyQuaternion(figure), pitch))
    d.premultiply(one.setFromAxisAngle(v.set(0, 1, 0).applyQuaternion(figure), yaw))
    this.swing(bone, d)
  }

  /** Turns a bone by `d` in the world. */
  private swing(bone: THREE.Bone, d: THREE.Quaternion): void {
    const p = this.q[3]
    bone.parent!.getWorldQuaternion(p)
    // new = parent^-1 d parent old
    const old = bone.quaternion.clone()
    bone.quaternion.copy(p).invert().multiply(d).multiply(p).multiply(old).normalize()
    bone.updateWorldMatrix(false, true)
  }

  private point(bone: THREE.Bone, dir: THREE.Vector3, tip: THREE.Bone): void {
    const from = this.v[6].setFromMatrixPosition(bone.matrixWorld)
    const now = this.v[7].setFromMatrixPosition(tip.matrixWorld).sub(from).normalize()
    this.swing(bone, this.q[0].setFromUnitVectors(now, dir))
  }

  private reach(a: Arm, k: number, t: number): void {
    const [target, s, pole, dir, fingers, palm] = this.v
    target.lerpVectors(a.idle.at, a.greet.at, k)
    target.x *= a.side
    target.y += 0.006 * Math.sin(t * 0.8 + a.side) * k + 0.004 * Math.sin(t * 1.35) * (1 - k)
    target.applyMatrix4(this.figure.matrixWorld)
    const turn = this.q[2]
    this.figure.getWorldQuaternion(turn)
    s.setFromMatrixPosition(a.upper.matrixWorld)
    const l1 = dir.setFromMatrixPosition(a.fore.matrixWorld).distanceTo(s)
    const l2 = pole.setFromMatrixPosition(a.hand.matrixWorld).distanceTo(dir)
    dir.copy(target).sub(s)
    // (never quite straight)
    const d = Math.min(dir.length(), (l1 + l2) * 0.95)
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

const SKINS = ['own', 'fair', 'warm', 'golden', 'bronze', 'umber', 'deep']
const HAIRS = ['own', 'black', 'brown', 'chestnut', 'auburn', 'sand', 'ash']
const DYES = ['moss', 'slate', 'indigo', 'madder', 'ochre']

/** The visitors' own fighter in robes, or null when their files cannot be had. */
export const robedTrader: PersonMaker = async (visitor, seed) => {
  // (only fetched once a caravan is really built in a page)
  const { createBaseHero } = await import('../../hero/index.ts')
  const rng = makeRng(seed)
  const pick = (list: readonly string[]): string => list[Math.floor(rng() * list.length)]
  const look: HeroCustomization = { skin: pick(SKINS), hair: pick(HAIRS), accent: pick(DYES) }
  const hero: BaseHero | null = await createBaseHero(visitor, look)
  if (!hero) return null
  const pose = new StandingPose(hero.root, seed)
  let share = 0, yaw = 0, greets = false
  if (pose.able) {
    // (between the body's clips and its loose cloth, so that skirt and hood hang from the body as it stands)
    const { animator } = hero.captain
    const move = animator.update.bind(animator)
    animator.update = (dt, state) => {
      move(dt, state)
      pose.apply(dt, share * share * (3 - 2 * share), yaw, greets)
    }
  }
  return {
    root: hero.root,
    update(dt, speed, look, near, level) {
      share = Math.min(1, Math.max(0, share + (speed < 0.12 ? dt / 0.55 : -dt / 0.4)))
      yaw = look
      greets = near
      hero.state.speed = speed
      hero.update(dt, level)
    },
    dispose: () => hero.dispose(),
  }
}
