// One hero's hands on the real body: the skin's layer, the wraps, and the fingers laid over the pose the game has just
// written. Nothing of the body itself is changed for good: what is put on is taken off again by `dispose`.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { dressGear, type CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import type { P3 } from '../../game/gear-shape.ts'
import type { HandCurls } from '../../game/hand-pose.ts'
import { FIST, HandMind, type HandMoment } from './poses.ts'
import { HandSkin, mapHand } from './skin.ts'
import { covered, wrapGeometry, wristPoints, type SkinPoint } from './wraps.ts'

export const WRAP_NAME = 'hero_wrist_wraps'
const GEAR = /^(gear_|wardrobe_)/

const Q = Array.from({ length: 15 }, () => new THREE.Quaternion())
const M = new THREE.Matrix4()
const V = new THREE.Vector3()

const skinned = (root: THREE.Object3D): THREE.SkinnedMesh[] => {
  const out: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) out.push(o as THREE.SkinnedMesh)
  })
  return out
}

/** Where the joints were when the shapes were bound to them, in the shapes' own space. */
export function boundJoints(mesh: THREE.SkinnedMesh): Map<string, P3> {
  const back = mesh.bindMatrix.clone().invert()
  const out = new Map<string, P3>()
  mesh.skeleton.bones.forEach((b, i) => {
    V.setFromMatrixPosition(M.copy(mesh.skeleton.boneInverses[i]).invert().premultiply(back))
    out.set(b.name, V.toArray())
  })
  return out
}

/** The points of a body near its left wrist. */
function pointsOf(meshes: readonly THREE.SkinnedMesh[]): SkinPoint[] {
  const out: SkinPoint[] = []
  for (const m of meshes) {
    const g = m.geometry
    const [pos, si, sw] = ['position', 'skinIndex', 'skinWeight'].map((n) => g.getAttribute(n))
    if (!pos || !si || !sw) continue
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      if (x < 0.6 || x > 0.76) continue
      const bones: [string, number][] = []
      for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0.004) bones.push([m.skeleton.bones[si.getComponent(i, k)].name, sw.getComponent(i, k)])
      out.push({ p: [x, pos.getY(i), pos.getZ(i)], material: (m.material as THREE.Material).name, bones })
    }
  }
  return out
}

export class HeroHands {
  readonly mind = new HandMind()
  readonly moment: HandMoment = { alive: true, speed: 0, blocking: false, striking: false, charging: false, move: '', carried: false, foe: Infinity }
  private readonly skins: HandSkin[] = []
  private readonly fists: readonly [HandCurls, HandCurls]
  private wraps: THREE.SkinnedMesh | null = null
  private readonly mat: THREE.MeshStandardMaterial
  /** what the character designer had put on when the wrists were last looked at */
  private gear: unknown = null
  private castLeft = 0
  private cast = ''

  constructor(readonly root: THREE.Object3D, readonly animator: CaptainAnimator, readonly faction: FactionId) {
    const { hands } = animator
    const fist = (side: 'l' | 'r'): HandCurls => hands.find((h) => h.side === side)?.fist ?? FIST
    this.fists = [fist('l'), fist('r')]
    this.mat = new THREE.MeshStandardMaterial({ name: 'wrap_hero', vertexColors: true, roughness: 0.82, metalness: 0 })
    dressGear(root, [this.mat]) // (lit, rimmed and faded with the body)
    const mine = new Set<THREE.Material>()
    for (const m of skinned(root)) {
      const mat = m.material as THREE.Material
      if (Array.isArray(mat) || mat.name !== 'skin' || mine.has(mat)) continue
      const map = mapHand(boundJoints(m))
      if (!map) continue
      mine.add(mat)
      this.skins.push(new HandSkin(mat, map))
    }
    this.wrap()
  }

  /** The wraps, unless armour is on these wrists; looked at again when the character designer has changed something. */
  private wrap(): void {
    this.unwrap()
    this.gear = this.root.userData.gear
    const all = skinned(this.root)
    if (covered(all.filter((m) => GEAR.test(m.name)).map((m) => m.geometry))) return
    const body = all.filter((m) => !Array.isArray(m.material) && !GEAR.test(m.name))
    const first = body.find((m) => (m.material as THREE.Material).name === 'skin')
    // (only the fighters in cloth: an older captain's gauntlets reach to the hand)
    const geo = first && wrapGeometry(wristPoints(pointsOf(body)), first.skeleton.bones.map((b) => b.name), this.faction)
    if (!first || !geo) return
    const mesh = (this.wraps = new THREE.SkinnedMesh(geo, this.mat))
    mesh.name = WRAP_NAME
    mesh.receiveShadow = true
    mesh.frustumCulled = false // (skinned bounds do not follow the animation)
    mesh.position.copy(first.position)
    mesh.quaternion.copy(first.quaternion)
    mesh.scale.copy(first.scale)
    first.parent!.add(mesh)
    mesh.bind(first.skeleton, first.bindMatrix)
  }

  private unwrap(): void {
    // (the skeleton is the body's: only the shape is ours)
    this.wraps?.removeFromParent()
    this.wraps?.geometry.dispose()
    this.wraps = null
  }

  /** After the body is posed, each frame. */
  update(dt: number, s: CaptainState): void {
    if (!(dt > 0)) return
    if (this.root.userData.gear !== this.gear) this.wrap()
    const { mind, moment: m } = this
    this.read(dt, s)
    mind.step(dt, m, this.faction, this.fists)
    for (const skin of this.skins) skin.k.y = mind.clench
    if (mind.weight < 0.002) return
    for (const h of this.animator.hands) {
      const part = mind.weight < 0.998
      let i = 0
      if (part) for (const chain of h.fingers.values()) for (const j of chain) Q[i++].copy(j.bone.quaternion)
      h.apply(mind.cur[h.side === 'l' ? 0 : 1])
      i = 0
      if (part) for (const chain of h.fingers.values()) for (const j of chain) j.bone.quaternion.slerpQuaternions(Q[i++], j.bone.quaternion, mind.weight)
    }
  }

  private read(dt: number, s: CaptainState): void {
    const m = this.moment
    // a throw is told of for one frame only: it is held until its clip has gone off
    this.castLeft -= dt
    if (s.cast) {
      this.cast = s.cast
      this.castLeft = Math.max(0.45, s.castLead + 0.3)
    }
    m.alive = s.alive
    m.speed = s.speed
    m.blocking = s.blocking
    m.striking = s.comboStep >= 0
    m.charging = s.charging
    m.move = s.bend ? s.bend.clip : this.castLeft > 0 ? this.cast : ''
    m.carried = !!s.flying || s.dodging || s.stunned || s.staggered || s.downT >= 0 || s.flipped || s.pounding || s.sliding
    m.foe = s.calm ? Infinity : s.foeDist
  }

  info(): object {
    const { state, weight, clench } = this.mind
    return { state, weight: +weight.toFixed(3), clench: +clench.toFixed(3), move: this.moment.move, wraps: !!this.wraps, skins: this.skins.length, faction: this.faction }
  }

  dispose(): void {
    this.unwrap()
    this.mat.dispose()
    for (const s of this.skins) s.dispose()
    this.skins.length = 0
  }
}
