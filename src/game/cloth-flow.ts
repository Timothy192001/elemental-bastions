// The small life of loose cloth, over what clips and cloth-swing.ts do: a hood, sleeves and cuffs that come after the
// head and the arms they hang on, and fine folds that travel through every hem, sash and cape, slowly in still air,
// quickly in a run or in wind. The folds are moved on the graphics card (fighter-surface.ts); the springs turn bones the
// body has anyway (character-forge's `hood`, `sleeve_*`, `cuff_*`). A body without them, or without cloth, costs nothing.
//
// `Trail` and `flowStep` are pure; the rest needs three.js only for its vectors.
import * as THREE from 'three'

export const FLOW = {
  /** a bone that follows: how quickly (rad/s), how soon it is still (share of critical), the furthest it turns (rad),
   *  and how far the air past the body leans it (rad per m/s) */
  hood: { speed: 15, damp: 0.42, most: 0.075, air: 0.006 },
  sleeve: { speed: 17, damp: 0.4, most: 0.17, air: 0.012 },
  cuff: { speed: 14, damp: 0.34, most: 0.24, air: 0.018 },
  /** the folds: how strong they are in still air, per m/s of air and per m/s of the hips; how fast they travel (rad/s,
   *  and more by strength) and how quickly they rise and settle (1/s) */
  still: 0.12,
  air: 0.05,
  run: 0.11,
  pace: 1.6,
  paceMore: 7,
  rise: 5,
  settle: 1.4,
  /** a fold's height (m) at full strength, a quarter of the most it can be */
  height: 0.0032,
  /** a body that jumps further than this between two frames (m) was put there */
  leap: 1.2,
} as const

type V3 = { x: number; y: number; z: number }
const v3 = (): V3 => ({ x: 0, y: 0, z: 0 })
const H = 1 / 120
const PACE = v3()

/** A point that comes after another one on a damped spring. `off`: how far it is behind (m). */
export class Trail {
  readonly off = v3()
  private readonly at = v3()
  private readonly vel = v3()
  private readonly was = v3()
  private began = false

  reset(): void {
    this.began = false
    this.off.x = this.off.y = this.off.z = 0
  }

  /** `to`: where it hangs from now; `lean`: where the air holds it, seen from there; `most`: its leash (m). */
  update(dt: number, to: V3, lean: V3, speed: number, damp: number, most: number): void {
    const { at, vel, was, off } = this
    const far = Math.hypot(to.x - was.x, to.y - was.y, to.z - was.z)
    if (!this.began || far > FLOW.leap || dt > 0.25) {
      this.began = true
      Object.assign(at, { x: to.x, y: to.y, z: to.z })
      Object.assign(was, at)
      vel.x = vel.y = vel.z = 0
      off.x = off.y = off.z = 0
      return
    }
    if (dt <= 0) return
    const n = Math.ceil(dt / H)
    const h = dt / n
    for (const k of ['x', 'y', 'z'] as const) {
      const pace = (PACE[k] = (to[k] - was[k]) / dt) // (the point it hangs from goes on evenly between two frames)
      for (let i = 0; i < n; i++) {
        const goal = was[k] + pace * h * i + lean[k]
        vel[k] += (speed * speed * (goal - at[k]) + 2 * damp * speed * (pace - vel[k])) * h
        at[k] += vel[k] * h
      }
      off[k] = at[k] - to[k]
      was[k] = to[k]
    }
    const d = Math.hypot(off.x, off.y, off.z)
    if (d > most) {
      const s = most / d
      for (const k of ['x', 'y', 'z'] as const) {
        off[k] *= s
        at[k] = to[k] + off[k]
        // (at the end of its leash it goes with what holds it)
        vel[k] += (PACE[k] - vel[k]) * 0.2
      }
    }
  }
}

/** One step of the folds: [how far they have travelled (rad), how strong they are (0..1)]. */
export function flowStep(phase: number, amount: number, dt: number, air: number, hips: number): [number, number] {
  const to = Math.min(1, FLOW.still + FLOW.air * air + FLOW.run * hips)
  const now = amount + (to - amount) * (1 - Math.exp(-dt * (to > amount ? FLOW.rise : FLOW.settle)))
  return [(phase + dt * (FLOW.pace + FLOW.paceMore * now)) % (Math.PI * 200), now]
}

/** The bones loose cloth is tied to, the game's own twins (cloth-bones.ts) among them. */
export const LOOSE_BONE = /^(skirt|hem|sleeve|cuff|hood|sash)(_|$)/
const FOLLOWS = /^(hood|sleeve|cuff)(_[lr])?$/

/** Marks how loose each vertex hangs (`aLoose`, 0..1). False: nothing on it does, and it gets no mark. */
export function markLoose(g: THREE.BufferGeometry, bones: readonly string[], always = false): boolean {
  const si = g.getAttribute('skinIndex')
  const sw = g.getAttribute('skinWeight')
  if (!si || !sw) return false
  // (a hood lies on the head: half of it)
  const loose = bones.map((n) => (LOOSE_BONE.test(n) ? (n === 'hood' ? 0.5 : 1) : 0))
  const out = new Uint8Array(si.count)
  let any = false
  for (let i = 0; i < si.count; i++) {
    let k = 0
    for (let c = 0; c < 4; c++) k += (loose[si.getComponent(i, c)] ?? 0) * sw.getComponent(i, c)
    out[i] = Math.round(255 * Math.min(1, k))
    any ||= out[i] > 0
  }
  if (any || always) g.setAttribute('aLoose', new THREE.BufferAttribute(out, 1, true))
  return any
}

/** Once a file, its bones named and its meshes not yet joined: marks its cloth, and where on each bone that follows the cloth hangs. */
export function looseCloth(skeleton: THREE.Skeleton, meshes: readonly THREE.SkinnedMesh[]): void {
  const names = skeleton.bones.map((b) => b.name)
  const mats = new Set<THREE.Material | THREE.Material[]>()
  const mid = new Map<number, { p: THREE.Vector3; w: number }>()
  const v = new THREE.Vector3()
  skeleton.bones.forEach((b, i) => FOLLOWS.test(b.name) && mid.set(i, { p: new THREE.Vector3(), w: 0 }))
  for (const m of meshes) {
    // (the twins are in the whole body's skeleton; a mesh on another one is left as it is)
    if (m.skeleton.bones.length !== names.length || !markLoose(m.geometry, names)) continue
    mats.add(m.material)
    const pos = m.geometry.getAttribute('position')
    const si = m.geometry.getAttribute('skinIndex')
    const sw = m.geometry.getAttribute('skinWeight')
    for (let i = 0; i < pos.count; i++)
      for (let c = 0; c < 4; c++) {
        const w = sw.getComponent(i, c)
        const at = w > 0 && mid.get(si.getComponent(i, c))
        if (!at) continue
        at.p.addScaledVector(v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix), w)
        at.w += w
      }
  }
  // (parts of one material are joined later: what is marked in one has to be there in all)
  for (const m of meshes) if (mats.has(m.material) && !m.geometry.getAttribute('aLoose')) markLoose(m.geometry, [], true)
  for (const [i, { p, w }] of mid) if (w > 0) skeleton.bones[i].userData.flowTip = p.divideScalar(w).applyMatrix4(skeleton.boneInverses[i]).toArray()
}

interface Follower {
  bone: THREE.Object3D
  tip: THREE.Vector3
  k: { speed: number; damp: number; most: number; air: number }
  trail: Trail
}

const TO = new THREE.Vector3()
const FROM = new THREE.Vector3()
const DIR = new THREE.Vector3()
const NOW = new THREE.Vector3()
const P = new THREE.Vector3()
const S = new THREE.Vector3()
const W = new THREE.Quaternion()
const R = new THREE.Quaternion()
const LEAN = v3()

/** The following bones and the folds of one body. */
export class ClothFlow {
  private readonly follow: Follower[]
  private readonly flow: { value: THREE.Vector2 } | undefined
  private readonly hips: THREE.Object3D | null
  private readonly was = new THREE.Vector3()
  private phase = Math.random() * 60
  private amount: number = FLOW.still

  private constructor(follow: Follower[], root: THREE.Object3D) {
    this.follow = follow
    this.flow = root.userData.flowU as { value: THREE.Vector2 } | undefined
    this.hips = root.getObjectByName('pelvis') ?? null
  }

  static find(root: THREE.Object3D): ClothFlow | null {
    const follow: Follower[] = []
    // (from the body outwards: a cuff follows the sleeve that has already swung)
    root.traverse((o) => {
      const t = o.userData.flowTip as number[] | undefined
      const kind = FOLLOWS.exec(o.name)?.[1] as 'hood' | 'sleeve' | 'cuff' | undefined
      if (t && kind) follow.push({ bone: o, tip: new THREE.Vector3().fromArray(t), k: FLOW[kind], trail: new Trail() })
    })
    return follow.length ? new ClothFlow(follow, root) : null
  }

  /** After the body is posed (its clip has just written these bones); its world matrices must be current. */
  update(dt: number, air: THREE.Vector3): void {
    for (const f of this.follow) {
      f.bone.matrixWorld.decompose(FROM, W, S)
      TO.copy(f.tip).applyMatrix4(f.bone.matrixWorld)
      const long = DIR.subVectors(TO, FROM).length()
      if (long < 0.01) continue
      const a = f.k.air * long
      LEAN.x = air.x * a
      LEAN.y = air.y * a
      LEAN.z = air.z * a
      f.trail.update(dt, TO, LEAN, f.k.speed, f.k.damp, f.k.most * long)
      // only what goes round the joint counts
      NOW.copy(DIR).add(f.trail.off as THREE.Vector3)
      R.setFromUnitVectors(DIR.normalize(), NOW.normalize())
      f.bone.quaternion.multiply(P2.copy(W).invert().multiply(R).multiply(W))
      f.bone.updateMatrix()
      f.bone.updateWorldMatrix(false, true)
    }
    if (!this.flow || !this.hips) return
    P.setFromMatrixPosition(this.hips.matrixWorld)
    const pace = dt > 0 ? P.distanceTo(this.was) / dt : 0
    this.was.copy(P)
    ;[this.phase, this.amount] = flowStep(this.phase, this.amount, dt, air.length(), pace > 30 ? 0 : pace)
    this.flow.value.set(this.phase, this.amount)
  }
}
const P2 = new THREE.Quaternion()

// ---- the folds, on the graphics card ----

export const FLOW_VERTEX_HEAD = /* glsl */ `
attribute float aLoose;
uniform vec2 uClothFlow; // how far the folds have travelled, how strong they are
`
/** Before skinning: outwards only (never into the leg under it), and the light follows the slope of the folds. */
export const FLOW_NORMAL = /* glsl */ `
vec3 flowMoved = vec3( 0.0 );
if ( aLoose > 0.0 ) {
	const vec3 flowA = vec3( 17.0, 9.0, 13.0 ), flowB = vec3( -11.0, 15.0, 19.0 );
	float flowH = ${FLOW.height.toFixed(4)} * aLoose * uClothFlow.y;
	float flowPa = dot( position, flowA ) + uClothFlow.x, flowPb = dot( position, flowB ) + uClothFlow.x * 1.37;
	flowMoved = objectNormal * flowH * ( 2.0 + sin( flowPa ) + sin( flowPb ) );
	vec3 flowSlope = ( flowA * cos( flowPa ) + flowB * cos( flowPb ) ) * flowH;
	objectNormal = normalize( objectNormal - ( flowSlope - objectNormal * dot( flowSlope, objectNormal ) ) );
}
`
