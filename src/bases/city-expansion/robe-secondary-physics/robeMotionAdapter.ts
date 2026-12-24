// The spring chains on a real body. `RobeMotion.find` looks the hooded warrior's skeleton over once; `update` then turns
// about a dozen bones on top of whatever pose the clip gave them. No geometry, no draw call, no shader, no garbage.
//
//   skirt_* and hem_*      four panels of the coat, two links each (hip, knee, hem), tied to their neighbours
//   sash_* (cloth-bones)   the sash's tail, two links, lying on the panel under it
//   hood, hair_sway        one link each
//
// The game's lighter layers move the same bones, so for this body they are put aside: `cloth-bones.ts`'s skirt twins are
// laid flat, and the hero's own `SecondaryRig` is kept at rest (`instead`). Otherwise everything would swing twice.

import * as THREE from 'three'
import { BREEZE, breezeAt } from '../../../character/secondary-motion/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { BaseHero } from '../../hero/index.ts'
import { ClothChainBuilder, type ClothSpringChains, type LinkPreset } from './clothSpringChain.ts'
import { BODY, HAIR_POINT, HOOD_POINT, PANELS, ROBE_LINKS, SASH_GAIN, SASH_MOST, SASH_POINTS } from './robePresets.ts'
import { WindRampartField } from './windRampartField.ts'

const DEG = Math.PI / 180
/** a fighter's hip to its knee as bound (m), to tell how big a body is */
const THIGH = 0.43

/** A bone whose pose is borrowed: what the clip gave it, and what was made of that. */
interface Lent {
  bone: THREE.Object3D
  parent: THREE.Object3D
  baseQ: THREE.Quaternion
  baseP: THREE.Vector3
  shownQ: THREE.Quaternion
  shownP: THREE.Vector3
  /** its matrix in the world: in the pose, and as it swings */
  posed: THREE.Matrix4
  swung: THREE.Matrix4
}

interface Hung {
  chain: number
  first: number
  place: number
  /** the frame its directions are given in, and they in it */
  frame: THREE.Object3D
  out: THREE.Vector3
  side: THREE.Vector3
  down: THREE.Vector3
}

interface Panel extends Hung {
  bones: Lent[]
  /** the ends of its links, each in the space of its own bone */
  ends: THREE.Vector3[]
}

interface Sash extends Hung {
  under: Lent
  /** its knot, middle and end in the space of the panel's bone under it */
  points: THREE.Vector3[]
  bones: THREE.Object3D[]
}

interface Capsule {
  a: THREE.Object3D
  b: THREE.Object3D
}

const M = new THREE.Matrix4()
const TURN = new THREE.Matrix4()
const P = new THREE.Vector3()
const P2 = new THREE.Vector3()
const HOLD = new THREE.Vector3()
const LINK = new THREE.Vector3()
const S = new THREE.Vector3()
const A = new THREE.Vector3()
const B = new THREE.Vector3()
const Q = new THREE.Quaternion()
const PQ = new THREE.Quaternion()
const SWING = new THREE.Quaternion()
const NONE = new THREE.Quaternion()
const BREATH = new Float32Array(3)

const placed = (n: number): string => (n > 0 ? 'l' : 'r')

export interface RobeMotionOptions {
  /** How heavy its cloth is and how its own air stirs it. */
  faction: FactionId
  /** Shared by everybody in a city. The one who made it calls its `update`; without one the robe makes and runs its own. */
  wind?: WindRampartField
  /** Another layer that moves the same bones on this body: it is put to rest every frame. */
  instead?: { reset(): void } | null
}

export class RobeMotion {
  readonly wind: WindRampartField
  readonly solver: ClothSpringChains
  private readonly ownWind: boolean
  private readonly faction: FactionId
  private readonly root: THREE.Object3D
  private readonly panels: Panel[]
  private readonly sashes: Sash[]
  private readonly single: Panel[]
  private readonly capsules: Capsule[]
  private readonly hung: Hung[]
  private readonly lent: Lent[]
  private readonly flat: THREE.Object3D[]
  private readonly instead: { reset(): void } | null
  private readonly thigh: THREE.Object3D
  private readonly knee: THREE.Object3D
  private time = 0
  private on = true

  /** The robe of a base hero, in place of the lighter layer it came with. Null when nothing hangs loose on it. */
  static forHero(hero: BaseHero, wind?: WindRampartField): RobeMotion | null {
    return RobeMotion.find(hero.captain.root, { faction: hero.look.faction, wind, instead: hero.cloth })
  }

  /** Null when this body has none of the bones a robe hangs on (the samurai, say): it then keeps what it had. */
  static find(root: THREE.Object3D, o: RobeMotionOptions): RobeMotion | null {
    let skin: THREE.Skeleton | null = null
    root.traverse((x) => {
      const m = x as THREE.SkinnedMesh
      if (m.isSkinnedMesh && m.skeleton.bones.length > (skin?.bones.length ?? 0)) skin = m.skeleton
    })
    if (!skin) return null
    const r = new RobeMotion(root, skin, o)
    return r.hung.length ? r : null
  }

  private constructor(root: THREE.Object3D, skin: THREE.Skeleton, o: RobeMotionOptions) {
    this.root = root
    this.faction = o.faction
    this.ownWind = !o.wind
    this.wind = o.wind ?? new WindRampartField({ weather: o.faction })
    this.instead = o.instead ?? null
    this.panels = []
    this.sashes = []
    this.single = []
    this.capsules = []
    this.hung = []
    this.lent = []
    this.flat = []
    this.thigh = this.knee = root

    const build = new ClothChainBuilder()
    const bone = new Map(skin.bones.map((b) => [b.name, b]))
    // everything is measured where the body was bound, not as it happens to stand
    const bind = new Map<THREE.Object3D, THREE.Matrix4>()
    skin.bones.forEach((b, i) => bind.set(b, skin.boneInverses[i].clone().invert()))
    const joint = (n: string): THREE.Vector3 | null => {
      const m = bind.get(bone.get(n)!)
      return m ? new THREE.Vector3().setFromMatrixPosition(m) : null
    }
    const hips = joint('pelvis')
    const head = joint('Head')
    const hipL = joint('thigh_l')
    const hipR = joint('thigh_r')
    const kneeL = joint('calf_l')
    if (hips && head && hipL && hipR && kneeL) {
      this.thigh = bone.get('thigh_l')!
      this.knee = bone.get('calf_l')!
      const metre = hipL.distanceTo(kneeL) / THIGH
      const up = head.clone().sub(hips).normalize()
      const left = hipL.clone().sub(hipR)
      left.addScaledVector(up, -left.dot(up)).normalize()
      const front = new THREE.Vector3().crossVectors(left, up)
      const from = (at: THREE.Vector3, p: readonly number[], s = 1): THREE.Vector3 =>
        at.clone().addScaledVector(left, p[0] * s * metre).addScaledVector(up, p[1] * metre).addScaledVector(front, p[2] * metre)
      const inside = (b: THREE.Object3D, at: THREE.Vector3): THREE.Vector3 => at.clone().applyMatrix4(bind.get(b)!.clone().invert())

      const ends: [THREE.Vector3, THREE.Vector3][] = []
      const cap = (a: string, b: string, radius: number): number => {
        const [p, q] = [joint(a), joint(b)]
        if (!p || !q) return -1
        this.capsules.push({ a: bone.get(a)!, b: bone.get(b)! })
        ends.push([p, q])
        return build.capsule(radius)
      }
      const legs = ['l', 'r'].flatMap((s) => [cap(`thigh_${s}`, `calf_${s}`, BODY.thigh), cap(`calf_${s}`, `foot_${s}`, BODY.calf)])
      const trunk = cap('pelvis', 'spine_03', BODY.trunk)
      const skull = cap('neck_01', 'Head', BODY.head)
      const line = new THREE.Line3()
      const near = new THREE.Vector3()
      const avoid = (node: number, at: THREE.Vector3, caps: readonly number[]): void => {
        for (const c of caps) {
          if (c < 0) continue
          line.set(ends[c][0], ends[c][1]).closestPointToPoint(at, true, near)
          build.avoid(node, c, (near.distanceTo(at) / metre) * BODY.rest)
        }
      }

      const weight = BREEZE[o.faction].weight
      const lend = (b: THREE.Object3D): Lent => {
        const l: Lent = {
          bone: b, parent: b.parent!, baseQ: b.quaternion.clone(), baseP: b.position.clone(),
          shownQ: new THREE.Quaternion(NaN, NaN, NaN, NaN), shownP: new THREE.Vector3(NaN, NaN, NaN), posed: new THREE.Matrix4(), swung: new THREE.Matrix4(),
        }
        this.lent.push(l)
        return l
      }
      const hang = (links: readonly LinkPreset[], frame: THREE.Object3D, place: number): Hung => {
        const { chain, first } = build.chain({ links, weight, phase: this.hung.length * 2.4 })
        const back = bind.get(frame)!.clone().invert()
        const way = (v: THREE.Vector3): THREE.Vector3 => v.transformDirection(back)
        const h: Hung = {
          chain, first, place, frame,
          out: way(left.clone().multiplyScalar(Math.sin(place)).addScaledVector(front, Math.cos(place))),
          side: way(left.clone().multiplyScalar(Math.cos(place)).addScaledVector(front, -Math.sin(place))),
          down: way(up.clone().negate()),
        }
        this.hung.push(h)
        return h
      }

      // the coat's four panels
      for (const s of [1, -1])
        for (const p of PANELS) {
          const skirt = bone.get(`skirt_${p.name}_${placed(s)}`)
          const hem = bone.get(`hem_${p.name}_${placed(s)}`)
          const hip = s > 0 ? hipL : hipR
          if (!skirt?.parent || skirt.userData.cloth) continue
          const two = hem?.parent && !hem.userData.cloth ? hem : null
          const at = p.points.map((x) => from(hip, x, s))
          const h = hang(two ? [ROBE_LINKS.skirt, ROBE_LINKS.hem] : [ROBE_LINKS.skirt], skirt.parent, p.place * DEG * s)
          avoid(h.first + 1, at[0], legs)
          if (two) avoid(h.first + 2, at[1], legs)
          this.panels.push({
            ...h, bones: two ? [lend(skirt), lend(two)] : [lend(skirt)],
            ends: two ? [inside(skirt, at[0]), inside(two, at[1])] : [inside(skirt, at[0])],
          })
        }
      // (front to front, back to back, and front to back at each side)
      const n = this.panels.length
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const [a, b] = [this.panels[i], this.panels[j]]
          if (Math.abs(Math.abs(a.place) + Math.abs(b.place) - Math.PI) < 0.1 && a.place * b.place < 0) continue // across the body
          for (let k = 0; k < Math.min(a.bones.length, b.bones.length); k++) build.tie(a.first + 1 + k, b.first + 1 + k)
        }

      // the sash's tail, wherever cloth-bones.ts found one
      for (const s of [1, -1]) {
        const on = bone.get(`skirt_front_${placed(s)}`)
        const twins = [`sash_skirt_front_${placed(s)}`, `sash_hem_front_${placed(s)}`].flatMap((x) => bone.get(x) ?? [])
        const under = this.lent.find((l) => l.bone === on)
        if (!on || !under || !twins.length) continue
        const at = SASH_POINTS.map((x) => from(s > 0 ? hipL : hipR, x, s))
        const h = hang([ROBE_LINKS.sash, ROBE_LINKS.sashEnd], on.parent!, 12 * DEG * s)
        avoid(h.first + 1, at[1], [...legs, trunk])
        avoid(h.first + 2, at[2], legs)
        this.sashes.push({ ...h, under, points: at.map((x) => inside(on, x)), bones: twins })
      }

      // hood and hair
      const one = (name: string, link: LinkPreset, end: readonly number[], caps: readonly number[]): void => {
        const b = bone.get(name)
        if (!b?.parent || b.userData.hang) return
        const at = from(new THREE.Vector3().setFromMatrixPosition(bind.get(b)!), end)
        const h = hang([link], b.parent, Math.PI)
        avoid(h.first + 1, at, caps)
        this.single.push({ ...h, bones: [lend(b)], ends: [inside(b, at)] })
      }
      one('hood', ROBE_LINKS.hood, HOOD_POINT, [skull])
      one('hair_sway', ROBE_LINKS.hair, HAIR_POINT, [skull])

      // the twins that swung the coat before lie flat now; the sash's others keep it on the belt
      if (this.panels.length)
        for (const b of skin.bones) {
          const kind = (b.userData.cloth as { kind?: string } | undefined)?.kind
          if (kind === 'skirt' || (kind === 'sash' && this.sashes.length && !this.sashes.some((x) => x.bones.includes(b)))) this.flat.push(b)
        }
    }
    this.solver = build.build()
  }

  /** How many bones it moves. */
  get count(): number {
    return this.lent.length + this.sashes.reduce((n, s) => n + s.bones.length, 0)
  }

  /** Off, the body goes back to the layer it had. */
  get enabled(): boolean {
    return this.on
  }
  set enabled(on: boolean) {
    if (on === this.on) return
    this.on = on
    this.reset()
  }

  /** At rest: a cut, another outfit. (Teleports and pauses are noticed without it.) */
  reset(): void {
    this.solver.reset()
    for (let i = 0; i < this.lent.length; i++) this.undo(this.lent[i])
  }

  /**
   * Once a frame, after the hero's own `update` (the body is posed and its matrices are current). `level`: detail as the
   * hero's, 0 = close up; from 2 on it takes half the steps.
   */
  update(dt: number, level = 0): void {
    if (!(dt > 0) || !this.on) return
    if (this.ownWind) this.wind.update(dt)
    this.time += Math.min(dt, 0.1)
    this.instead?.reset()
    const { solver, panels, single, sashes } = this
    for (let i = 0; i < this.lent.length; i++) this.pose(this.lent[i])
    for (let i = 0; i < this.flat.length; i++) this.flat[i].quaternion.copy(NONE)

    // (its bones' matrices are in the world: so are all the points)
    const size = A.setFromMatrixPosition(this.thigh.matrixWorld).distanceTo(B.setFromMatrixPosition(this.knee.matrixWorld)) / THIGH
    const capsule = solver.capsule
    for (let i = 0; i < this.capsules.length; i++) {
      const c = this.capsules[i]
      put(capsule, i * 6, P.setFromMatrixPosition(c.a.matrixWorld))
      put(capsule, i * 6 + 3, P.setFromMatrixPosition(c.b.matrixWorld))
    }
    const feet = this.root.matrixWorld.elements
    for (let i = 0; i < this.hung.length; i++) this.around(this.hung[i], feet[12], feet[13], feet[14])
    for (let i = 0; i < panels.length; i++) this.aim(panels[i])
    for (let i = 0; i < single.length; i++) this.aim(single[i])
    // (the tail lies on its panel where the clip has it; how far the panel swings is added when it is drawn)
    for (let i = 0; i < sashes.length; i++) {
      const s = sashes[i]
      for (let k = 0; k < 3; k++) put(solver.target, (s.first + k) * 3, P.copy(s.points[k]).applyMatrix4(s.under.posed))
    }

    solver.step(dt, size, level >= 2)

    for (let i = 0; i < panels.length; i++) this.turn(panels[i])
    for (let i = 0; i < single.length; i++) this.turn(single[i])
    for (let i = 0; i < sashes.length; i++) this.tail(sashes[i])
  }

  /** Back to the clip's pose. (One that was written since is a new one; the same numbers as we left are ours.) */
  private undo(l: Lent): void {
    if (l.bone.quaternion.equals(l.shownQ)) l.bone.quaternion.copy(l.baseQ)
    else l.baseQ.copy(l.bone.quaternion)
    if (l.bone.position.equals(l.shownP)) l.bone.position.copy(l.baseP)
    else l.baseP.copy(l.bone.position)
  }

  private pose(l: Lent): void {
    this.undo(l)
    l.posed.compose(l.baseP, l.baseQ, l.bone.scale).premultiply(l.parent.matrixWorld)
  }

  /** The ways about one chain, and the air there. */
  private around(h: Hung, x: number, y: number, z: number): void {
    const { solver, wind } = this
    const i = h.chain * 3
    h.frame.matrixWorld.decompose(P, Q, S)
    put(solver.out, i, P.copy(h.out).applyQuaternion(Q))
    put(solver.side, i, P.copy(h.side).applyQuaternion(Q))
    put(solver.down, i, P.copy(h.down).applyQuaternion(Q))
    wind.sample(x, y, z, h.place, solver.air, i)
    breezeAt(this.faction, this.time, h.place, BREATH)
    const k = wind.reduceMotion ? 0.4 : 1
    solver.air[i] += BREATH[0] * k
    solver.air[i + 1] += BREATH[1] * k
    solver.air[i + 2] += BREATH[2] * k
  }

  /** Where the clip has a panel's points. */
  private aim(p: Panel): void {
    const { target } = this.solver
    put(target, p.first * 3, P.setFromMatrixPosition(p.bones[0].posed))
    for (let k = 0; k < p.bones.length; k++) put(target, (p.first + 1 + k) * 3, P.copy(p.ends[k]).applyMatrix4(p.bones[k].posed))
  }

  /** Every link's bone goes along: turned from where the clip has the link to where it swings, and carried by the one above. */
  private turn(p: Panel): void {
    const { target, position } = this.solver
    HOLD.set(position[p.first * 3], position[p.first * 3 + 1], position[p.first * 3 + 2])
    for (let k = 0; k < p.bones.length; k++) {
      const l = p.bones[k]
      const a = (p.first + k) * 3
      const b = a + 3
      LINK.set(target[b] - target[a], target[b + 1] - target[a + 1], target[b + 2] - target[a + 2])
      B.set(position[b], position[b + 1], position[b + 2]).sub(HOLD).normalize()
      SWING.setFromUnitVectors(A.copy(LINK).normalize(), B)
      // about the link's upper end, which hangs where the bone above has really taken it
      TURN.makeRotationFromQuaternion(SWING)
      P.set(-target[a], -target[a + 1], -target[a + 2]).applyQuaternion(SWING).add(HOLD)
      TURN.setPosition(P)
      HOLD.add(LINK.applyQuaternion(SWING))
      l.swung.multiplyMatrices(TURN, l.posed)
      M.copy(l.parent.matrixWorld).invert().multiply(l.swung)
      M.decompose(P, Q, S)
      l.bone.quaternion.copy(Q)
      // (the first link's bone hangs where it always hung)
      if (k > 0) l.bone.position.copy(P)
      l.shownQ.copy(l.bone.quaternion)
      l.shownP.copy(l.bone.position)
    }
  }

  /** The sash's bones: they hold only a share of it, so they go further than it should. */
  private tail(s: Sash): void {
    const { position, out } = this.solver
    for (let k = 0; k < s.bones.length; k++) {
      const bone = s.bones[k]
      const l = k === 0 ? s.under : this.lentOf(bone.parent!)
      // its place on the panel as that hangs now
      M.compose(bone.position, NONE, bone.scale).premultiply(l.swung).decompose(P, PQ, S)
      const n = (s.first + 2) * 3
      A.copy(s.points[2]).applyMatrix4(s.under.swung)
      // what is left of its swing once the panel has carried it; it never goes through the panel
      B.set(position[n], position[n + 1], position[n + 2]).sub(A)
      const c = s.chain * 3
      P2.set(out[c], out[c + 1], out[c + 2])
      B.addScaledVector(P2, Math.max(0, -B.dot(P2))).multiplyScalar(SASH_GAIN)
      B.add(A.sub(P))
      SWING.setFromUnitVectors(A.normalize(), B.normalize())
      const angle = 2 * Math.acos(Math.min(1, Math.abs(SWING.w)))
      if (angle > SASH_MOST) SWING.slerp(NONE, 1 - SASH_MOST / angle)
      // the same turn, seen from the bone it hangs on
      bone.quaternion.copy(PQ).invert().multiply(SWING).multiply(PQ)
    }
  }

  private lentOf(bone: THREE.Object3D): Lent {
    for (let i = 0; i < this.lent.length; i++) if (this.lent[i].bone === bone) return this.lent[i]
    return this.sashes[0].under
  }

  /** For the lab and test hooks: how far every loose end is from the clip's own pose (m). */
  get swings(): { name: string; off: number }[] {
    return [
      ...[...this.panels, ...this.single].map((p) => ({ name: p.bones[p.bones.length - 1].bone.name, off: this.solver.offset(p.first + p.bones.length) })),
      ...this.sashes.map((s) => ({ name: s.bones[0].name, off: this.solver.offset(s.first + 2) })),
    ]
  }
}

function put(to: Float64Array, at: number, v: THREE.Vector3): void {
  to[at] = v.x
  to[at + 1] = v.y
  to[at + 2] = v.z
}
