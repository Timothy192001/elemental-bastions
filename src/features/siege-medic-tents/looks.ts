// The medic tents as they are seen: canvas over poles with cots in it, a soft ring on the ground as far as they reach, and
// a few pale glints that rise off whoever recovers. A mesh a side for the tents, one a tent for its ring, one for the
// glints; three materials, no light; made once a fight, nothing in a frame.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { hewn } from '../siege-hewn-works/seam.ts'
import { TENT, type Camp, type Tent } from './rules.ts'

type Ground = (x: number, z: number) => number

const CANVAS = 0xe2d8bd
const WOOD = 0x5f4529
const LINEN = 0xf1ecdd
const LEAF = 0x3f8f5a
const MINT = 0x6ff0a6

export const GLINTS = {
  most: 48,
  /** a second for each who recovers; seconds one lives, how fast it rises (m/s), and how large it is (m) */
  each: 5,
  life: 1.3,
  rise: 0.95,
  size: 0.085,
} as const
/** The ring: how strong it is with nobody there, what the wounded add, and how fast it comes and goes (share a second). */
const RING = { still: 0.5, busy: 0.4, ease: 2.5, beat: 2.1 } as const

// ---- shapes ----

class Shape {
  private readonly parts: THREE.BufferGeometry[] = []

  put(g: THREE.BufferGeometry, hex: number, shade = 1): this {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.deleteAttribute('uv')
    const c = new THREE.Color(hex).multiplyScalar(shade)
    const n = flat.getAttribute('position').count
    const rgb = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3)
    flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    this.parts.push(flat)
    return this
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, shade = 1, rz = 0): this {
    return this.put(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), hex, shade)
  }

  done(): THREE.BufferGeometry {
    const all = mergeGeometries(this.parts)!
    for (const g of this.parts) g.dispose()
    return all
  }
}

/** A gable with its point at `top`, `wide` m to each side at `eave`, straight down to the ground: cloth 5 cm thick. */
function gable(wide: number, eave: number, top: number, z: number): THREE.BufferGeometry {
  const s = new THREE.Shape([new THREE.Vector2(-wide, 0), new THREE.Vector2(wide, 0), new THREE.Vector2(wide, eave), new THREE.Vector2(0, top), new THREE.Vector2(-wide, eave)])
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }).translate(0, 0, z)
}

/** Two leaves on a stem: the sign of the game's own medics (the red cross belongs to somebody else). */
function sprig(t: Shape, x: number, y: number, z: number, k: number): void {
  const leaf = new THREE.Shape()
  leaf.moveTo(0, 0)
  leaf.quadraticCurveTo(0.3 * k, 0.02 * k, 0.36 * k, 0.34 * k)
  leaf.quadraticCurveTo(0.04 * k, 0.3 * k, 0, 0)
  for (const s of [1, -1]) {
    const g = new THREE.ExtrudeGeometry(leaf, { depth: 0.03, bevelEnabled: false, curveSegments: 5 })
    if (s < 0) g.rotateY(Math.PI).translate(0, 0, 0.03)
    t.put(g.translate(x, y, z), LEAF)
  }
  t.box(0.05 * k, 0.34 * k, 0.03, x, y - 0.12 * k, z + 0.015, LEAF, 0.8)
}

/** 3.2 m wide, 3.4 deep, 2.5 to its ridge; open towards +z. */
export function tentShape(faction: FactionId): THREE.BufferGeometry {
  const t = new Shape()
  const { main } = FACTION_COLORS[faction]
  const slope = Math.atan2(0.95, 1.65)
  const long = Math.hypot(0.95, 1.65) + 0.12
  for (const s of [-1, 1]) {
    // the roof in five breadths of cloth, a band of the side's colour along its edge, walls that end short of the front
    for (let i = 0; i < 5; i++) t.box(long, 0.05, 0.7, s * 0.82, 2.05 - (i % 2) * 0.012, -1.4 + i * 0.7, CANVAS, 1 - (i % 2) * 0.07, -s * slope)
    t.box(0.06, 0.24, 3.5, s * 1.68, 1.46, 0, main, 0.9)
    t.box(0.05, 1.5, 2.3, s * 1.62, 0.75, -0.55, CANVAS, 0.86)
    for (const z of [-1.7, 1.7]) t.box(0.1, 1.55, 0.1, s * 1.62, 0.78, z, WOOD)
    // a cot to each side, one of them with its blanket thrown back
    t.box(0.72, 0.08, 1.9, s * 0.95, 0.4, -0.45, WOOD, 1.1)
    t.box(0.66, 0.12, 1.84, s * 0.95, 0.49, -0.45, LINEN)
    t.box(0.7, 0.08, s > 0 ? 1.1 : 0.7, s * 0.95, 0.57, s > 0 ? -0.05 : 0.1, main, 0.7)
    t.box(0.44, 0.12, 0.3, s * 0.95, 0.6, -1.18, LINEN, 1.05)
    for (const z of [-1.25, 0.35]) t.box(0.6, 0.38, 0.07, s * 0.95, 0.19, z, WOOD, 0.8)
    // the front flaps, tied back
    t.box(0.42, 1.5, 0.05, s * 1.42, 0.78, 1.66, CANVAS, 0.94, s * 0.1)
  }
  t.put(gable(1.6, 1.5, 2.42, -1.72), CANVAS, 0.8)
  for (const z of [-1.7, 1.7]) t.box(0.1, 2.5, 0.1, 0, z < 0 ? 1.25 : 1.95, z, WOOD, 1, 0).box(3.24, 0.09, 0.09, 0, 1.5, z, WOOD, 0.95)
  // the sign over the way in, a chest of bandages and a water jar beside it
  t.box(0.92, 0.66, 0.05, 0, 1.82, 1.79, LINEN)
  sprig(t, 0, 1.8, 1.82, 0.85)
  t.box(0.62, 0.4, 0.42, 1.3, 0.2, 2.05, WOOD, 1.15).box(0.66, 0.07, 0.46, 1.3, 0.42, 2.05, LINEN, 0.95)
  t.put(new THREE.CylinderGeometry(0.15, 0.2, 0.46, 8).translate(-1.3, 0.23, 2.02), 0x8a5a3c)
  // a staff with the side's long flag, seen over the walls of a yard and the ranks of an army
  t.box(0.08, 4.1, 0.08, -1.72, 2.05, 1.75, WOOD)
  t.box(0.04, 1.35, 0.5, -1.72, 3.3, 2.04, main).box(0.05, 0.36, 0.5, -1.72, 3.3, 2.04, LINEN)
  return t.done()
}

/** Flat on the ground as it lies: a faint floor, and a brighter band that fades to both sides at `TENT.radius`. */
export function ringShape(t: Tent, ground: Ground): THREE.BufferGeometry {
  const steps = [[0.24, 0.05], [0.5, 0.07], [0.76, 0.1], [0.9, 0.2], [0.955, 0.85], [1, 0]] as const
  const around = 72
  const pos: number[] = []
  const rgba: number[] = []
  const index: number[] = []
  for (const [k, a] of steps) for (let i = 0; i < around; i++) {
    const w = (i / around) * Math.PI * 2
    const x = t.x + Math.sin(w) * TENT.radius * k
    const z = t.z + Math.cos(w) * TENT.radius * k
    pos.push(x, ground(x, z) + 0.07, z)
    rgba.push(1, 1, 1, a)
  }
  for (let r = 0; r + 1 < steps.length; r++) for (let i = 0; i < around; i++) {
    const a = r * around + i
    const b = r * around + ((i + 1) % around)
    index.push(a, a + around, b, b, a + around, b + around)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4))
  g.setIndex(index)
  return g
}

// ---- the lot ----

export class TentLooks {
  readonly group = new THREE.Group()
  private readonly camp: Camp
  private readonly ground: Ground
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []
  private readonly glow: Float32Array
  private readonly glints: THREE.InstancedMesh
  private readonly mats: THREE.Material[] = []
  /** each glint: where it is, how long it has been, and how far off its mark it was let go; age past its life: none */
  private readonly px = new Float32Array(GLINTS.most)
  private readonly py = new Float32Array(GLINTS.most)
  private readonly pz = new Float32Array(GLINTS.most)
  private readonly age = new Float32Array(GLINTS.most).fill(9)
  private readonly rng = makeRng(417)
  private readonly m = new THREE.Matrix4()
  private next = 0
  private owed = 0
  private turn = 0
  private time = 0

  /** `of`: whose each side is, for its cloth. */
  constructor(camp: Camp, of: Readonly<Record<Tent['side'], FactionId>>, ground: Ground, shadows = true) {
    this.camp = camp
    this.ground = ground
    this.group.name = 'medic-tents'
    const cloth = new THREE.MeshStandardMaterial({ name: 'medic-cloth', vertexColors: true, roughness: 0.92, flatShading: true })
    this.mats.push(cloth)
    for (const side of ['attacker', 'defender'] as const) {
      const mine = camp.tents.filter((t) => t.side === side)
      if (!mine.length) continue
      const one = tentShape(of[side])
      const all = mergeGeometries(mine.map((t) => one.clone().rotateY(t.yaw).translate(t.x, ground(t.x, t.z) - 0.02, t.z)))!
      one.dispose()
      const o = new THREE.Mesh(all, cloth)
      o.name = `medic-tents-${side}`
      o.castShadow = o.receiveShadow = shadows
      this.group.add(o)
    }
    this.glow = new Float32Array(camp.tents.length)
    for (const t of camp.tents) {
      const mat = new THREE.MeshBasicMaterial({ name: 'medic-ring', color: MINT, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
      const o = new THREE.Mesh(ringShape(t, ground), mat)
      o.name = 'medic-ring'
      o.renderOrder = 2
      this.rings.push(o)
      this.mats.push(mat)
      this.group.add(o)
    }
    const bright = new THREE.MeshBasicMaterial({ name: 'medic-glint', color: 0xd9ffe6, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending })
    this.mats.push(bright)
    this.glints = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0).scale(0.55, 1.5, 0.55), bright, GLINTS.most)
    this.glints.name = 'medic-glints'
    // (never left out, so that its shader is ready before anybody is wounded; with nobody there it draws nothing)
    this.glints.count = 0
    this.glints.frustumCulled = false
    this.glints.renderOrder = 3
    this.glints.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.group.add(this.glints)
    hewn.dress?.(this.group)
  }

  update(dt: number): void {
    if (!(dt > 0)) return
    const { camp } = this
    this.time += dt
    for (let i = 0; i < this.rings.length; i++) {
      const want = !camp.open ? 0 : camp.tents[i].busy ? 1 : RING.still
      this.glow[i] += (want - this.glow[i]) * Math.min(1, RING.ease * dt)
      const o = this.rings[i]
      // (it breathes only while somebody recovers)
      o.material.opacity = this.glow[i] * 0.8 * (1 - RING.busy * Math.max(0, this.glow[i] - RING.still) * (0.5 + 0.5 * Math.sin(this.time * RING.beat)))
      o.visible = this.glow[i] > 0.01
    }
    this.release(dt)
    this.fly(dt)
  }

  private release(dt: number): void {
    const { patients: p } = this.camp
    if (!p.n) {
      this.owed = 0
      return
    }
    this.owed += Math.min(p.n * GLINTS.each, (GLINTS.most / GLINTS.life) * 0.9) * dt
    while (this.owed >= 1) {
      this.owed--
      // one after another, so that a full tent leaves nobody out
      const who = this.turn++ % p.n
      const i = this.next
      this.next = (i + 1) % GLINTS.most
      const a = this.rng() * Math.PI * 2
      const r = 0.28 + this.rng() * 0.3
      this.px[i] = p.x[who] + Math.sin(a) * r
      this.pz[i] = p.z[who] + Math.cos(a) * r
      this.py[i] = p.y[who] + this.ground(p.x[who], p.z[who]) + 0.25 + this.rng() * 0.7
      this.age[i] = 0
    }
  }

  private fly(dt: number): void {
    const { glints, m, age } = this
    let n = 0
    for (let i = 0; i < GLINTS.most; i++) {
      if (age[i] >= GLINTS.life) continue
      age[i] += dt
      this.py[i] += GLINTS.rise * dt
      const k = age[i] / GLINTS.life
      if (k >= 1) continue
      const s = GLINTS.size * Math.sin(k * Math.PI)
      glints.setMatrixAt(n++, m.makeScale(s, s, s).setPosition(this.px[i], this.py[i], this.pz[i]))
    }
    if (n) glints.instanceMatrix.needsUpdate = true
    glints.count = n
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.group.children) (o as THREE.Mesh).geometry.dispose()
    this.glints.dispose()
    for (const m of this.mats) m.dispose()
  }
}
