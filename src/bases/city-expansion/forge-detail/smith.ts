// The smith: one of the faction's own fighters in work clothes, hammer in the right hand and tongs in the left. The body's
// clips know no smithing, so legs, back and arms are posed here from the work's clock (plan.ts): each arm is solved from
// the shoulder to its tool, short of straight, with the elbow hanging where an elbow hangs.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { BaseHero, HeroCustomization } from '../../hero/index.ts'
import { SMITH, SPOTS, type P3, type Station, type WorkPose } from './plan.ts'

export interface SmithFigure {
  readonly root: THREE.Object3D
  /** `hammer` and `tongs` get where the tools are, in the space the figure's root stands in. */
  update(dt: number, work: WorkPose, level: number, hammer: THREE.Matrix4, tongs: THREE.Matrix4): void
  /** The bend of both elbows just now, in degrees (0 = straight): for checks. */
  elbows(): [left: number, right: number]
  dispose(): void
}

/** An arm is never stretched past this share of its length. */
export const REACH = 0.94

/** From the smith's feet to a place of the forge. */
const from = (p: P3): THREE.Vector3 => new THREE.Vector3(p.x - SMITH.x, p.y, p.z - SMITH.z)
/** At each station: the hot end, the hand that holds the tongs, and how far the body turns to it. */
const STATIONS: Readonly<Record<Station, { tip: THREE.Vector3; hand: THREE.Vector3; turn: number; stoop: number }>> = {
  anvil: { tip: from(SPOTS.anvil), hand: new THREE.Vector3(0.36, 1.05, 0.16), turn: 0.08, stoop: 0.24 },
  trough: { tip: from(SPOTS.trough), hand: new THREE.Vector3(0.36, 1.3, 0.16), turn: 0.85, stoop: 0.36 },
  fire: { tip: from(SPOTS.fire), hand: new THREE.Vector3(0.46, 1.14, -0.2), turn: 1.05, stoop: 0.08 },
}
/** From the hand on the tongs to the hot end of the work. */
export const TONGS = 0.66
/** The hammer's grip and the way its haft looks (radians above level): down on the work, at the top, and at rest. */
const HAMMER = {
  hit: { at: new THREE.Vector3(-0.07, 0.995, 0.215), tilt: -0.03, side: 0.1 },
  top: { at: new THREE.Vector3(-0.3, 1.5, 0.16), tilt: 1.75, side: -0.1 },
  rest: { at: new THREE.Vector3(-0.3, 1.04, 0.2), tilt: 0.35, side: 0.25 },
} as const
/** From the grip to the middle of the head. */
export const HAFT = 0.33
/** How a haft lies across the palm: this far (radians) from square to the fingers. */
const DIAGONAL = 0.42

/** Each finger joint's turn from the hand's line toward the palm, and the thumb's three (along the hand, off the palm, to its own side). */
const CURL = [0.85, 2.15, 3.2]
const THUMB = [[0.6, 0.6, 0.55], [0.75, 0.65, 0.05], [0.7, 0.3, -0.45]]
/** The height of a smith's shoulders (m): fighters of every size are brought to it, so that the anvil suits them all. */
const SHOULDERS = 1.5

const UP = new THREE.Vector3(0, 1, 0), ACROSS = new THREE.Vector3(1, 0, 0), AHEAD = new THREE.Vector3(0, 0, 1)

interface Arm { side: 1 | -1; fingers: readonly (readonly THREE.Bone[])[]; thumb: readonly THREE.Bone[]; upper: THREE.Bone; fore: THREE.Bone; hand: THREE.Bone; middle: THREE.Bone; index: THREE.Bone; little: THREE.Bone; bend: number }
interface Leg { thigh: THREE.Bone; calf: THREE.Bone; foot: THREE.Bone; at: THREE.Vector3; turn: number }

/** Works a body at the anvil, over whatever its clips do. `figure`: feet at its origin, facing +z. */
export class SmithPose {
  private readonly figure: THREE.Object3D
  private readonly bones = new Map<string, THREE.Bone>()
  private readonly rest: { bone: THREE.Bone; turn: THREE.Quaternion; at: THREE.Vector3 | null }[] = []
  private readonly arms: Arm[] = []
  private readonly legs: Leg[] = []
  private time = 0
  /** The figure's place without its size: the forge's metres. */
  private readonly frame = new THREE.Matrix4()
  private readonly v = Array.from({ length: 12 }, () => new THREE.Vector3())
  private readonly q = Array.from({ length: 5 }, () => new THREE.Quaternion())
  private readonly m = Array.from({ length: 3 }, () => new THREE.Matrix4())

  constructor(figure: THREE.Object3D) {
    this.figure = figure
    figure.updateWorldMatrix(true, true)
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
    for (const [s, side] of [['l', 1], ['r', -1]] as const) {
      const get = (n: string): THREE.Bone | undefined => this.bones.get(`${n}_${s}`)
      const [upper, fore, hand, middle, index, little] = ['upperarm', 'lowerarm', 'hand', 'middle_01', 'index_01', 'pinky_01'].map(get)
      if (upper && fore && hand && middle && index && little) this.arms.push({
        side, fingers: ['index', 'middle', 'ring', 'pinky'].map((f) => this.finger(f, s)), thumb: this.finger('thumb', s), upper, fore, hand, middle, index, little, bend: 0,
      })
      const [thigh, calf, foot] = ['thigh', 'calf', 'foot'].map(get)
      // a smith's stand: the left foot ahead, the right behind, toes out
      if (thigh && calf && foot) this.legs.push({ thigh, calf, foot, at: new THREE.Vector3(side * 0.16, 0, side > 0 ? 0.13 : -0.17), turn: side > 0 ? 0.18 : -0.55 })
    }
    // (its shoulders as modelled, from the first skeleton that has them)
    figure.traverse((o) => {
      const skeleton = (o as THREE.SkinnedMesh).isSkinnedMesh ? (o as THREE.SkinnedMesh).skeleton : null
      const i = skeleton && this.size === 1 ? skeleton.bones.indexOf(this.bones.get('upperarm_l')!) : -1
      if (i >= 0) this.size = THREE.MathUtils.clamp(SHOULDERS / this.v[0].setFromMatrixPosition(this.m[0].copy(skeleton!.boneInverses[i]).invert()).y, 0.8, 1.25) || 1
    })
  }

  /** How large to draw this body for its shoulders to be at the right height. */
  size = 1

  /** Whether this body has the bones for it. */
  get able(): boolean {
    return this.arms.length === 2 && this.legs.length === 2 && this.rest.length > 12
  }

  private finger(name: string, s: string): THREE.Bone[] {
    return [`${name}_01_${s}`, `${name}_02_${s}`, `${name}_03_${s}`, `${name}_04_leaf_${s}`].map((n) => this.bones.get(n)).filter((b): b is THREE.Bone => !!b)
  }

  elbows(): [number, number] {
    return [this.arms[0]?.bend ?? 0, this.arms[1]?.bend ?? 0]
  }

  apply(dt: number, w: WorkPose, hammer: THREE.Matrix4, tongs: THREE.Matrix4): void {
    this.time += dt
    const t = this.time
    for (const r of this.rest) {
      r.bone.quaternion.copy(r.turn)
      if (r.at) r.bone.position.copy(r.at)
    }
    this.figure.updateWorldMatrix(true, true)
    this.frame.compose(this.v[0].setFromMatrixPosition(this.figure.matrixWorld), this.figure.getWorldQuaternion(this.q[0]), this.v[1].set(1, 1, 1))
    const a = STATIONS[w.from]
    const b = STATIONS[w.to]
    const k = w.move
    const turn = a.turn + (b.turn - a.turn) * k
    // the back goes down with the blow and comes up with the hammer
    const down = w.swing * (1 - w.lift)
    const stoop = a.stoop + (b.stoop - a.stoop) * k + 0.07 * down - 0.05 * w.swing
    const breath = Math.sin(t * 1.7) * 0.012

    // feet first: where they stand now, then the hips sink and the legs find them again
    const [feet, left] = [this.v[8], this.v[9]]
    const heights = this.legs.map((l) => feet.setFromMatrixPosition(l.foot.matrixWorld).applyMatrix4(this.m[2].copy(this.figure.matrixWorld).invert()).y)
    const soles = this.legs.map((l) => l.foot.getWorldQuaternion(new THREE.Quaternion()))
    const pelvis = this.bones.get('pelvis')
    if (pelvis) {
      left.set(0.02 * turn, -0.045 - 0.02 * down, -0.03 - 0.05 * stoop).applyQuaternion(this.figure.getWorldQuaternion(this.q[0]))
      pelvis.getWorldPosition(feet).add(left)
      pelvis.parent!.worldToLocal(feet)
      pelvis.position.copy(feet)
      pelvis.updateWorldMatrix(false, true)
    }
    this.turnBone('pelvis', 0.06, turn * 0.28, 0)
    this.turnBone('spine_01', stoop * 0.5, turn * 0.2, 0)
    this.turnBone('spine_02', stoop * 0.35, turn * 0.2 - 0.05 * w.swing * w.lift, 0.03 * w.swing * w.lift)
    this.turnBone('spine_03', stoop * 0.25 + breath, turn * 0.2 - 0.09 * w.swing * w.lift, 0.03 * w.swing * w.lift)
    // the eyes stay on the work
    this.turnBone('neck_01', 0.14, turn * 0.12, 0)
    this.turnBone('Head', 0.24 - stoop * 0.35, turn * 0.42 + 0.02 * Math.sin(t * 0.6), 0)
    for (let i = 0; i < this.legs.length; i++) this.stand(this.legs[i], heights[i], soles[i])

    // left hand: the tongs, from the hand to the hot end; it swings clear of the anvil between two stations
    const [grip, tool] = [this.v[10], this.v[11]]
    const arc = Math.sin(Math.PI * k) * (w.from === w.to ? 0 : 0.14)
    grip.lerpVectors(a.hand, b.hand, k)
    tool.lerpVectors(a.tip, b.tip, k)
    grip.y += arc * 0.6
    tool.y += arc
    // (a blow jars it; in the fire it is turned over)
    grip.y -= 0.008 * down
    const end = this.v[9].copy(tool)
    tool.sub(grip).normalize()
    // (the work is always as long: the hand gives way, not the hot end)
    grip.copy(end).addScaledVector(tool, -TONGS)
    this.hold(this.arms[0], grip, tool)
    this.toolAt(tongs, grip, tool, UP)

    // right hand: the hammer
    const up = w.lift
    const s = w.swing
    grip.lerpVectors(HAMMER.hit.at, HAMMER.top.at, up)
    // the swing is an arc about the shoulder, not a line
    grip.z += 0.1 * Math.sin(Math.PI * up)
    grip.lerp(HAMMER.rest.at, 1 - s)
    const tilt = (HAMMER.hit.tilt + (HAMMER.top.tilt - HAMMER.hit.tilt) * up) * s + HAMMER.rest.tilt * (1 - s)
    const aside = (HAMMER.hit.side + (HAMMER.top.side - HAMMER.hit.side) * up) * s + HAMMER.rest.side * (1 - s)
    tool.set(Math.sin(aside) * Math.cos(tilt), Math.sin(tilt), Math.cos(aside) * Math.cos(tilt))
    this.hold(this.arms[1], grip, tool)
    this.toolAt(hammer, grip, tool, UP)
  }

  /** A tool's place (figure's parent space is the caller's to add): +y along `way`, +z the side that strikes. */
  private toolAt(out: THREE.Matrix4, grip: THREE.Vector3, way: THREE.Vector3, up: THREE.Vector3): void {
    // the striking side looks down when the haft is level
    const z = this.v[0].copy(up).multiplyScalar(-1).addScaledVector(way, way.dot(up))
    if (z.lengthSq() < 1e-4) z.copy(AHEAD)
    // past upright the face still looks ahead, as the wrist holds it
    z.normalize()
    if (way.z < 0) z.negate()
    out.makeBasis(this.v[1].crossVectors(way, z), way, z).setPosition(grip)
  }

  /** Turns a bone about the figure's own axes: forward, to its left, over to its side. */
  private turnBone(name: string, pitch: number, yaw: number, roll: number): void {
    const bone = this.bones.get(name)
    if (!bone) return
    const [d, one, figure] = this.q
    this.figure.getWorldQuaternion(figure)
    const v = this.v[0]
    d.setFromAxisAngle(v.copy(AHEAD).applyQuaternion(figure), roll)
    d.premultiply(one.setFromAxisAngle(v.copy(ACROSS).applyQuaternion(figure), pitch))
    d.premultiply(one.setFromAxisAngle(v.copy(UP).applyQuaternion(figure), yaw))
    this.swing(bone, d)
  }

  /** Turns a bone by `d` in the world. */
  private swing(bone: THREE.Bone, d: THREE.Quaternion): void {
    const p = this.q[3]
    bone.parent!.getWorldQuaternion(p)
    bone.quaternion.premultiply(p).premultiply(d).premultiply(p.invert()).normalize()
    bone.updateWorldMatrix(false, true)
  }

  private point(bone: THREE.Bone, dir: THREE.Vector3, tip: THREE.Bone): void {
    const at = this.v[6].setFromMatrixPosition(bone.matrixWorld)
    const now = this.v[7].setFromMatrixPosition(tip.matrixWorld).sub(at).normalize()
    this.swing(bone, this.q[0].setFromUnitVectors(now, dir))
  }

  /** Two bones to a place in the world, the joint between them toward `pole`. Gives the joint's bend in degrees. */
  private solve(upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3, most: number): number {
    const [, s, dir, joint] = this.v
    s.setFromMatrixPosition(upper.matrixWorld)
    const l1 = dir.setFromMatrixPosition(lower.matrixWorld).distanceTo(s)
    const l2 = joint.setFromMatrixPosition(end.matrixWorld).distanceTo(dir)
    dir.copy(target).sub(s)
    const d = Math.min(dir.length(), (l1 + l2) * most)
    dir.normalize()
    target.copy(s).addScaledVector(dir, d)
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const c = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))
    joint.copy(s).addScaledVector(dir, l1 * c).addScaledVector(pole, l1 * Math.sqrt(1 - c * c))
    this.point(upper, dir.copy(joint).sub(s).normalize(), lower)
    s.setFromMatrixPosition(lower.matrixWorld)
    this.point(lower, dir.copy(target).sub(s).normalize(), end)
    return 180 - THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)))))
  }

  private stand(l: Leg, height: number, sole: THREE.Quaternion): void {
    const figure = this.figure.getWorldQuaternion(this.q[2])
    const target = this.v[4].copy(l.at)
    target.y = height
    target.applyMatrix4(this.figure.matrixWorld)
    const pole = this.v[5].set(Math.sin(l.turn), 0.1, Math.cos(l.turn)).applyQuaternion(figure)
    this.solve(l.thigh, l.calf, l.foot, target, pole, 0.995)
    // the sole flat, toes out
    const want = this.q[1].setFromAxisAngle(this.v[0].copy(UP).applyQuaternion(figure), l.turn).multiply(sole)
    this.swing(l.foot, this.q[4].copy(want).multiply(l.foot.getWorldQuaternion(this.q[0]).invert()))
  }

  /** Closes a hand on a tool: `grip` in the palm, `way` along it past the thumb. Both in the figure's frame. */
  private hold(a: Arm, grip: THREE.Vector3, way: THREE.Vector3): void {
    const [, , , , target, pole] = this.v
    const figure = this.figure.getWorldQuaternion(this.q[2])
    const at = this.v[8].copy(grip).applyMatrix4(this.frame)
    const h = this.v[9].copy(way).applyQuaternion(figure)
    // the wrist is found in rounds: it depends on the forearm, and the forearm on it
    target.copy(at)
    for (let i = 0; i < 3; i++) {
      // elbows hang down, a little out and back
      pole.set(a.side * 0.5, -0.72, -0.42).applyQuaternion(figure)
      a.bend = this.solve(a.upper, a.fore, a.hand, target, pole, REACH)
      const fore = this.v[1].setFromMatrixPosition(a.hand.matrixWorld).sub(this.v[2].setFromMatrixPosition(a.fore.matrixWorld)).normalize()
      // fingers: across the haft on the forearm's side of it, a little along it
      const along = this.v[2].copy(fore).addScaledVector(h, -fore.dot(h))
      if (along.lengthSq() < 0.01) along.set(0, -1, 0).applyQuaternion(figure).addScaledVector(h, h.y)
      along.normalize().multiplyScalar(Math.cos(DIAGONAL)).addScaledVector(h, Math.sin(DIAGONAL))
      const across = this.v[3].copy(h).addScaledVector(along, -h.dot(along)).normalize()
      const face = this.v[0].crossVectors(across, along).multiplyScalar(-a.side)
      const want = this.basis(this.m[0], along, face)
      const wrist = this.v[1].setFromMatrixPosition(a.hand.matrixWorld)
      const nowAlong = this.v[2].setFromMatrixPosition(a.middle.matrixWorld).sub(wrist)
      const palm = nowAlong.length()
      nowAlong.divideScalar(palm)
      const nowAcross = this.v[3].setFromMatrixPosition(a.index.matrixWorld).sub(this.v[4].setFromMatrixPosition(a.little.matrixWorld))
      const nowFace = nowAcross.cross(nowAlong).multiplyScalar(-a.side)
      const now = this.basis(this.m[1], nowAlong, nowFace)
      // (the wrist lies a palm behind the grip, and on its back's side)
      target.copy(at).addScaledVector(this.v[2].setFromMatrixColumn(want, 0), -palm * 0.92).addScaledVector(this.v[3].setFromMatrixColumn(want, 2), -0.034)
      this.swing(a.hand, this.q[0].setFromRotationMatrix(want.multiply(now.transpose())))
    }
    this.close(a)
  }

  /** The fingers round the haft, the thumb over them. */
  private close(a: Arm): void {
    const m = this.m[0]
    const wrist = this.v[1].setFromMatrixPosition(a.hand.matrixWorld)
    const along = this.v[2].setFromMatrixPosition(a.middle.matrixWorld).sub(wrist).normalize()
    const across = this.v[3].setFromMatrixPosition(a.index.matrixWorld).sub(this.v[4].setFromMatrixPosition(a.little.matrixWorld))
    this.basis(m, along, this.v[0].crossVectors(across, along).multiplyScalar(-a.side))
    const x = this.v[1].setFromMatrixColumn(m, 0)
    const z = this.v[3].setFromMatrixColumn(m, 2)
    const thumb = this.v[4].crossVectors(x, z).multiplyScalar(-a.side)
    for (const f of a.fingers) for (let i = 0; i + 1 < f.length; i++) this.point(f[i], this.v[5].copy(x).multiplyScalar(Math.cos(CURL[i])).addScaledVector(z, Math.sin(CURL[i])), f[i + 1])
    for (let i = 0; i + 1 < a.thumb.length; i++) {
      const [u, v, w] = THUMB[i]
      this.point(a.thumb[i], this.v[5].copy(x).multiplyScalar(u).addScaledVector(z, v).addScaledVector(thumb, w).normalize(), a.thumb[i + 1])
    }
  }

  private basis(m: THREE.Matrix4, along: THREE.Vector3, face: THREE.Vector3): THREE.Matrix4 {
    const z = this.v[6].copy(face).addScaledVector(along, -face.dot(along)).normalize()
    return m.makeBasis(along, this.v[7].crossVectors(z, along), z)
  }
}

const SKINS = ['own', 'fair', 'warm', 'golden', 'bronze', 'umber', 'deep']
const HAIRS = ['own', 'black', 'brown', 'chestnut', 'auburn', 'ash']

/** The faction's fighter at the anvil, or null when their files cannot be had (then nobody stands there). */
export async function hireSmith(faction: FactionId, seed: number): Promise<SmithFigure | null> {
  const { createBaseHero } = await import('../../hero/index.ts')
  const rng = makeRng(seed + 31)
  const pick = (list: readonly string[]): string => list[Math.floor(rng() * list.length)]
  const look: HeroCustomization = { skin: pick(SKINS), hair: pick(HAIRS), accent: 'slate' }
  const hero: BaseHero | null = await createBaseHero(faction, look)
  if (!hero) return null
  const pose = new SmithPose(hero.root)
  if (!pose.able) {
    hero.dispose()
    return null
  }
  hero.root.scale.setScalar(pose.size)
  const place = new THREE.Matrix4()
  const one = new THREE.Vector3(1, 1, 1)
  let work: WorkPose | null = null
  let hands: [THREE.Matrix4, THREE.Matrix4] | null = null
  // (put in between the body's clips and its loose cloth, so that hood and sash hang from the body as it stands)
  const { animator } = hero.captain
  const move = animator.update.bind(animator)
  animator.update = (dt, state) => {
    move(dt, state)
    if (work && hands) pose.apply(dt, work, ...hands)
  }
  return {
    root: hero.root,
    update(dt, w, level, hammer, tongs) {
      work = w
      hands = [hammer, tongs]
      hero.update(Math.max(dt, 1e-4), level)
      place.compose(hero.root.position, hero.root.quaternion, one)
      hammer.premultiply(place)
      tongs.premultiply(place)
    },
    elbows: () => pose.elbows(),
    dispose: () => hero.dispose(),
  }
}
