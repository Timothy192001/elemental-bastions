// The engines as they are seen: timber rams and trebuchets, their glowing shots and the rings on the ground they will strike.
// Eight instanced meshes for however many there are, one timber material, no light; made once a fight, nothing in a frame.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RAM_SWING, joltAt } from '../../bases/city-expansion/siege-engines-props/rules.ts'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { plumes } from '../../game/plumes.ts'
import { hewn } from '../siege-hewn-works/seam.ts'
import { TREBUCHET, WRECK, armAngle, nearness, shotAt, tip, type Engine, type Shot, type ShotField } from './rules.ts'

/** Most drawn of each. */
export const MOST = { ram: 4, trebuchet: 8 } as const
const GLOW: Readonly<Record<FactionId, number>> = { stone: 0x9dff6a, flame: 0xff7a24, tide: 0x5fd0ff, gale: 0xffe9a0 }
const WOOD = 0x5b4128
const DARK = 0x33261b
const IRON = 0x4b4f55
const ROPE = 0x9a835a

type Ground = (x: number, z: number) => number

// ---- shapes ----

class Timber {
  private readonly parts: THREE.BufferGeometry[] = []

  put(g: THREE.BufferGeometry, hex: number, shade = 1): this {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.deleteAttribute('uv')
    const c = new THREE.Color(hex).multiplyScalar(shade)
    const n = flat.getAttribute('position').count
    const rgb = new Float32Array(n * 3)
    // (each face its own tone: planks, not plastic)
    for (let i = 0; i < n; i++) {
      const k = 0.9 + 0.2 * ((Math.floor(i / 6) * 0.618) % 1)
      rgb.set([c.r * k, c.g * k, c.b * k], i * 3)
    }
    flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    this.parts.push(flat)
    return this
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex = WOOD, shade = 1, rx = 0, rz = 0): this {
    return this.put(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateZ(rz).translate(x, y, z), hex, shade)
  }

  /** A beam between two points. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, hex = WOOD, shade = 1): this {
    const a = new THREE.Vector3(ax, ay, az)
    const b = new THREE.Vector3(bx, by, bz)
    const way = b.clone().sub(a)
    const g = new THREE.BoxGeometry(thick, way.length(), thick)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()))
    return this.put(g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), hex, shade)
  }

  wheel(x: number, y: number, z: number, r: number): this {
    this.put(new THREE.CylinderGeometry(r, r, 0.18, 12).rotateZ(Math.PI / 2).translate(x, y, z), DARK, 1.15)
    this.put(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 0.3, 8).rotateZ(Math.PI / 2).translate(x, y, z), IRON)
    return this
  }

  done(): THREE.BufferGeometry {
    const all = mergeGeometries(this.parts)!
    for (const g of this.parts) g.dispose()
    return all
  }
}

/** A roofed carriage 4.8 m long that looks along +z, hides in the attackers' colours over its boards. */
function carriage(cloth: number): THREE.BufferGeometry {
  const t = new Timber()
  for (const s of [-1, 1]) {
    t.box(0.22, 0.24, 4.7, s * 1.05, 0.78, 0)
    for (const z of [-2.1, -0.7, 0.7, 2.1]) t.box(0.18, 1.9, 0.18, s * 1.05, 1.75, z, WOOD, 0.85)
    t.box(0.18, 0.18, 4.7, s * 1.05, 2.7, 0, WOOD, 0.8)
    t.beam(s * 1.05, 0.9, -2.1, s * 1.05, 2.6, -0.7, 0.12).beam(s * 1.05, 0.9, 2.1, s * 1.05, 2.6, 0.7, 0.12)
    for (const z of [-1.55, 0, 1.55]) t.wheel(s * 1.28, 0.5, z, 0.5)
    for (let i = 0; i < 4; i++) t.box(0.5, 0.1, 5 - (i % 2) * 0.16, s * (0.24 + i * 0.36), 3.42 - i * 0.27, 0, i === 1 ? cloth : i === 3 ? DARK : WOOD, i === 1 ? 0.6 : 1, 0, -s * 0.64)
  }
  t.box(0.2, 0.2, 5.1, 0, 3.52, 0, DARK)
  for (const z of [-2.1, 0, 2.1]) t.box(2.3, 0.18, 0.18, 0, 2.72, z, WOOD, 0.8)
  for (const z of [-1.55, 1.55]) t.box(2.4, 0.16, 0.16, 0, 0.5, z, DARK)
  return t.done()
}

/** The trunk on its ropes, hanging still: its head's point is 3.7 m ahead of the carriage's middle. */
function log(): THREE.BufferGeometry {
  const t = new Timber()
  t.put(new THREE.CylinderGeometry(0.3, 0.35, 5.4, 10).rotateX(Math.PI / 2).translate(0, 1.4, 0.1), WOOD, 0.8)
  t.put(new THREE.CylinderGeometry(0.42, 0.38, 0.5, 8).rotateX(Math.PI / 2).translate(0, 1.4, 2.85), IRON, 0.85)
  t.put(new THREE.ConeGeometry(0.42, 0.62, 6).rotateX(Math.PI / 2).translate(0, 1.4, 3.4), IRON, 1.2)
  for (const z of [-1.8, -0.4, 1.4]) t.put(new THREE.CylinderGeometry(0.37, 0.37, 0.14, 10).rotateX(Math.PI / 2).translate(0, 1.4, z), IRON, 0.8)
  for (const z of [-1.5, 1.5]) for (const s of [-1, 1]) t.beam(s * 0.3, 1.4, z, s * 0.75, 2.7, z, 0.05, ROPE)
  return t.done()
}

function trestle(cloth: number): THREE.BufferGeometry {
  const t = new Timber()
  const { axle } = TREBUCHET
  for (const s of [-1, 1]) {
    t.box(0.26, 0.28, 5, s * 1.15, 0.62, 0)
    t.beam(s * 1.15, 0.7, -1.9, s * 0.95, axle + 0.15, 0, 0.24).beam(s * 1.15, 0.7, 1.9, s * 0.95, axle + 0.15, 0, 0.24)
    t.beam(s * 1.15, 0.7, 0, s * 0.95, axle, 0, 0.18, WOOD, 0.8)
    t.beam(s * 1.1, 2, -0.95, s * 1.1, 2, 0.95, 0.16, WOOD, 0.85)
    t.put(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 8).rotateZ(Math.PI / 2).translate(s * 1.05, axle, 0), IRON)
    for (const z of [-1.9, 1.9]) t.wheel(s * 1.42, 0.46, z, 0.46)
  }
  for (const z of [-2.3, -1, 1, 2.3]) t.box(2.4, 0.2, 0.2, 0, 0.62, z, WOOD, 0.8)
  t.put(new THREE.CylinderGeometry(0.1, 0.1, 2.3, 8).rotateZ(Math.PI / 2).translate(0, axle, 0), IRON)
  // the winch, and a cloth on the side it looks to
  t.put(new THREE.CylinderGeometry(0.2, 0.2, 2, 8).rotateZ(Math.PI / 2).translate(0, 1.05, -1.7), ROPE)
  t.box(1.5, 0.85, 0.05, 0, 1.35, 1.72, cloth, 0.75, -0.3)
  return t.done()
}

/** Its axle at the origin, the long end along -z. */
function arm(): THREE.BufferGeometry {
  const t = new Timber()
  const { arm: long, short } = TREBUCHET
  t.box(0.34, 0.34, 2.6, 0, 0, 0).box(0.24, 0.24, long - 1.2, 0, 0, -(long + 1.2) / 2, WOOD, 0.9)
  for (const z of [-2.6, -1.2, 0.6]) t.box(0.42, 0.42, 0.14, 0, 0, z, IRON, 0.8)
  t.box(0.5, 0.14, 0.14, 0, 0, short, IRON).box(0.7, 0.12, 0.5, 0, 0.02, -long + 0.15, DARK)
  return t.done()
}

/** The box of stones under the short end. */
function weight(): THREE.BufferGeometry {
  const t = new Timber()
  for (const s of [-1, 1]) t.beam(s * 0.3, 0, 0, s * 0.45, -0.75, 0, 0.09, IRON)
  t.box(1.15, 0.85, 1.05, 0, -1.1, 0, WOOD, 0.75).box(1.25, 0.12, 1.15, 0, -0.75, 0, IRON).box(1.25, 0.12, 1.15, 0, -1.45, 0, IRON)
  for (let i = 0; i < 4; i++) t.put(new THREE.DodecahedronGeometry(0.27).translate((i % 2) * 0.5 - 0.25, -0.62, Math.floor(i / 2) * 0.46 - 0.23), 0x8b8a82, 0.9)
  return t.done()
}

/** A bright band with a dark edge to each side, so that it shows on pale stone as on dark grass. */
function band(): THREE.BufferGeometry {
  const rings = [[0.84, 0.88, 0.05], [0.88, 0.98, 1], [0.98, 1.03, 0.05]].map(([a, b, k]) => {
    const g = new THREE.RingGeometry(a, b, 44).rotateX(-Math.PI / 2)
    const n = g.getAttribute('position').count
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(k), 3))
    return g
  })
  const all = mergeGeometries(rings)!
  for (const g of rings) g.dispose()
  return all
}

// ---- the lot ----

export class EngineLooks {
  readonly group = new THREE.Group()
  private readonly meshes: THREE.InstancedMesh[] = []
  private readonly mats: THREE.Material[]
  private readonly rams: readonly [THREE.InstancedMesh, THREE.InstancedMesh]
  private readonly trebs: readonly [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh]
  private readonly shot: THREE.InstancedMesh
  private readonly ring: THREE.InstancedMesh
  private readonly fill: THREE.InstancedMesh
  private readonly ground: Ground
  private readonly glow: number
  private readonly faction: FactionId
  private readonly m = new THREE.Matrix4()
  private readonly body = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)
  private readonly at = { x: 0, y: 0, z: 0 }
  private owed = 0
  private time = 0

  /** `faction`: whose trebuchets; `rams`: whose rams. */
  constructor(faction: FactionId, rams: FactionId, ground: Ground) {
    this.faction = faction
    this.ground = ground
    this.glow = GLOW[faction]
    this.group.name = 'siege-engines'
    const wood = new THREE.MeshStandardMaterial({ name: 'siege-timber', vertexColors: true, roughness: 0.86, flatShading: true })
    const lit = new THREE.MeshBasicMaterial({ name: 'siege-shot', color: this.glow })
    const flat = { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, color: this.glow }
    const mark = new THREE.MeshBasicMaterial({ name: 'siege-mark', vertexColors: true, opacity: 0.92, ...flat })
    const soft = new THREE.MeshBasicMaterial({ name: 'siege-mark-fill', opacity: 0.34, ...flat })
    this.mats = [wood, lit, mark, soft]
    const make = (name: string, g: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, mat, n)
      o.name = name
      // (never left out, so that its shader is ready before the first engine comes; with none of them it draws nothing)
      o.count = 0
      o.frustumCulled = false
      o.castShadow = o.receiveShadow = mat === wood
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(o)
      this.meshes.push(o)
      return o
    }
    this.rams = [make('ram-carriage', carriage(FACTION_COLORS[rams].main), wood, MOST.ram), make('ram-log', log(), wood, MOST.ram)]
    this.trebs = [
      make('trebuchet-frame', trestle(FACTION_COLORS[faction].main), wood, MOST.trebuchet), make('trebuchet-arm', arm(), wood, MOST.trebuchet),
      make('trebuchet-weight', weight(), wood, MOST.trebuchet),
    ]
    this.shot = make('siege-shots', new THREE.IcosahedronGeometry(0.62, 1), lit, MOST.trebuchet * 2)
    this.fill = make('siege-fills', new THREE.CircleGeometry(0.86, 40).rotateX(-Math.PI / 2), soft, MOST.trebuchet)
    this.ring = make('siege-rings', band(), mark, MOST.trebuchet)
    this.fill.renderOrder = 2
    this.ring.renderOrder = 3
    hewn.dress?.(this.group)
  }

  update(dt: number, engines: readonly Engine[], shots: ShotField): void {
    this.time += dt
    this.owed = Math.min(3, this.owed + dt * 24)
    const puffs = Math.floor(this.owed)
    this.owed -= puffs
    for (const o of this.meshes) o.count = 0
    for (const e of engines) if (e.state !== 'gone') this.engine(e, puffs)
    for (const s of shots.list) if (s.state !== 'idle') this.mark(s, puffs)
    for (const o of this.meshes) if (o.count) o.instanceMatrix.needsUpdate = true
  }

  private put(o: THREE.InstancedMesh, m: THREE.Matrix4): void {
    if (o.count >= o.instanceMatrix.count) return
    // (not `setMatrixAt(o.count++)`: it reads nothing back)
    o.setMatrixAt(o.count, m)
    o.count++
  }

  private engine(e: Engine, puffs: number): void {
    const down = e.state === 'down' ? Math.min(1, e.t / WRECK.fall) : 0
    const sink = e.state === 'down' ? Math.max(0, e.t - WRECK.lie) * 1.9 : 0
    const sin = Math.sin(e.yaw)
    const cos = Math.cos(e.yaw)
    const y = this.ground(e.x, e.z)
    const slope = Math.atan2(this.ground(e.x - sin * 2, e.z - cos * 2) - this.ground(e.x + sin * 2, e.z + cos * 2), 4)
    // (the wheels rattle over the road, and the carriage is knocked back by its own blow)
    const shake = e.state === 'rolling' ? Math.sin(e.rolled * 5.1) * 0.012 : 0
    const back = e.kind === 'ram' && e.log.phase === 'rebound' ? joltAt(e.log.t) * RAM_SWING.jolt : 0
    this.e.set(slope + down * 0.12, e.yaw, shake + down * (e.index % 2 ? 0.24 : -0.24))
    this.body.compose(this.p.set(e.x - sin * back, y - down * 0.4 - sink, e.z - cos * back), this.q.setFromEuler(this.e), this.s.setScalar(1))
    if (e.kind === 'ram') {
      this.put(this.rams[0], this.body)
      const a = e.log.angle
      this.put(this.rams[1], this.m.makeTranslation(0, RAM_SWING.rope * (1 - Math.cos(a)) - down * 0.55, RAM_SWING.rope * Math.sin(a)).premultiply(this.body))
    } else {
      const a = armAngle(e.state === 'down' ? Math.max(e.arm, down * 0.55) : e.arm)
      this.put(this.trebs[0], this.body)
      this.put(this.trebs[1], this.m.makeRotationX(a).setPosition(0, TREBUCHET.axle, 0).premultiply(this.body))
      this.put(this.trebs[2], this.m.makeTranslation(0, TREBUCHET.axle - Math.sin(a) * TREBUCHET.short, Math.cos(a) * TREBUCHET.short).premultiply(this.body))
      if (e.shot) {
        // the shot glows in its cradle while the ground is marked
        tip(e, this.at)
        this.ball(this.at.x, this.at.y + y + 0.5, this.at.z, 0.9)
        if (puffs) plumes()?.glow(this.at.x, this.at.y + y + 0.5, this.at.z, 0.25, 2.4, this.glow, 0.5)
      }
    }
    if (!puffs) return
    const cards = plumes()
    if (!cards) return
    if (e.state === 'down' && e.t < 0.5) for (let i = 0; i < 3; i++) cards.smoke(e.x + (Math.random() - 0.5) * 3, y + 0.5 + Math.random() * 1.5, e.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, 1.4, 1.8, y, 0x9c8a72, 0.5)
    // (half broken it smokes: how it fares is seen on itself, there is no bar)
    else if (e.state !== 'down' && e.hp < e.maxHp * 0.5 && Math.random() < 0.3) cards.smoke(e.x, y + 2.6, e.z, 0.3, 1.3, 0, 1.6, 1.1, y, 0x4a423c, 0.5)
  }

  private ball(x: number, y: number, z: number, size: number): void {
    this.e.set(this.time * 5, this.time * 3, 0)
    this.put(this.shot, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e), this.s.setScalar(size)))
  }

  private mark(s: Shot, puffs: number): void {
    // on the wall the walk is flat; on the field it is laid along the slope
    const d = s.r * 0.6
    const g = this.ground
    const y = s.y + g(s.x, s.z)
    const nx = s.y > 1 ? 0 : Math.atan2(g(s.x, s.z - d) - g(s.x, s.z + d), 2 * d)
    const nz = s.y > 1 ? 0 : Math.atan2(g(s.x + d, s.z) - g(s.x - d, s.z), 2 * d)
    this.q.setFromEuler(this.e.set(nx, 0, nz))
    this.p.set(s.x, y + 0.12, s.z)
    const k = nearness(s)
    if (s.state === 'burning') {
      const cards = plumes()
      for (let i = 0; cards && i < puffs; i++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * s.r * 0.85
        cards.flame(s.x + Math.sin(a) * r, y + 0.2, s.z + Math.cos(a) * r, 0, 0.8, 0, 0.5, 0.9, y)
      }
    }
    this.put(this.ring, this.m.compose(this.p, this.q, this.s.setScalar(s.r)))
    // it fills from the middle: full, the blow lands
    this.put(this.fill, this.m.compose(this.p, this.q, this.s.setScalar(Math.max(0.05, k) * s.r)))
    if (s.state !== 'air') return
    shotAt(s, this.at)
    const { x, z } = this.at
    this.ball(x, this.at.y, z, 1.15)
    const cards = puffs ? plumes() : null
    if (!cards) return
    cards.glow(x, this.at.y, z, 0.3, 3.4, this.glow, 0.6)
    if (this.faction === 'flame') cards.flame(x, this.at.y, z, 0, 0.5, 0, 0.45, 1.1, y)
    else if (this.faction === 'gale') cards.wisp(x, this.at.y, z, (s.x - s.fromX) * 0.12, 0.2, (s.z - s.fromZ) * 0.12, 0.5, 0.7, y)
    else cards.smoke(x, this.at.y, z, 0, 0, 0, 0.7, 0.9, y, this.faction === 'tide' ? 0xd8f0f8 : 0xa99a80, 0.5, 0)
  }

  /** Where the siege's own bursts are not at hand: the raid. */
  land(s: Shot): void {
    const cards = plumes()
    const y = s.y + this.ground(s.x, s.z)
    if (!cards) return
    if (this.faction === 'flame') cards.fireball(s.x, y + 0.6, s.z, y, 1.2)
    else if (this.faction === 'tide') cards.burst(s.x, y + 0.4, s.z, y, 1.4)
    else if (this.faction === 'gale') cards.gust(s.x, s.z, y, 1.3)
    else for (let i = cards.count(16); i > 0; i--) {
      const a = Math.random() * Math.PI * 2
      const v = 2 + Math.random() * 3
      cards.smoke(s.x, y + 0.4, s.z, Math.sin(a) * v, 1 + Math.random() * 2.5, Math.cos(a) * v, 1.3, 1.7, y, 0xb0a084, 0.6)
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.meshes) {
      o.geometry.dispose()
      o.dispose()
    }
    for (const m of this.mats) m.dispose()
  }
}
