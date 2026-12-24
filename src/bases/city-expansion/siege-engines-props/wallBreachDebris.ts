// A wall section or the gate coming down: the courses let go from where they were struck, tumble, bounce and lie in
// heaps beside the gap; its broken edge is left toothed; dust bursts out, rolls along the ground and stands over it.
//
// Every shape is one instanced mesh for all breaches, made up front; a piece that lies still costs nothing a frame.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createCityThemeKit, disposeThemeKit, metricUVs, type CityThemeKit } from '../../city-details/theme-kits/index.ts'
import { makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { LOAD_SHED } from '../../../game/frame-budget.ts'
import { plumes } from '../../../game/plumes.ts'
import { costOf } from './parts.ts'
import { BREACH_BUDGET, DUST, HEAP, PLUME_TIME, SMOKE, crumbleDelay, heapHeight, plumeLevel, type SiegeTier } from './rules.ts'

export interface DebrisOptions {
  /** Whose walls they are: their stone, timber and dust. */
  faction: FactionId
  tier?: SiegeTier
  /** The ground's height; flat at 0 without it. */
  ground?: (x: number, z: number) => number
  seed?: number
  textureSize?: number
  /** The walls' own material and colour, where they are not a city theme kit's. It must read vertex colours. */
  stone?: THREE.Material
  wallColor?: number
}

export interface BreachSite {
  /** The gap's middle on the ground, its width, and the way out of the base (one of them 0, or any unit vector). */
  x: number
  z: number
  width: number
  outX: number
  outZ: number
  height?: number
  thickness?: number
  kind?: 'wall' | 'gate'
  /** The attacker's element: what burns, freezes or blows in the dust. None = plain weapons. */
  element?: FactionId | null
  /** Where it was struck last, -1..1 along the gap. */
  struck?: number
}

const FREE = 0, HANG = 1, FLY = 2, LIE = 3, SINK = 4, STAY = 5
const GRAVITY = 14
/** Loose pieces in the way through lie this long, then sink (s). */
const CLEAR = [4, 7] as const
const SITES = 8

const M = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const E = new THREE.Euler(0, 0, 0, 'YXZ')
const P = new THREE.Vector3()
const S = new THREE.Vector3()
const C = new THREE.Color()

/** Pieces of one shape: flat arrays and the instanced mesh they are drawn with. */
class Pieces {
  readonly mesh: THREE.InstancedMesh
  readonly max: number
  /** Long pieces fall over flat; chips are too small to be cleared away. */
  readonly long: boolean
  readonly mode: Uint8Array
  readonly keep: Uint8Array
  readonly at: Float32Array
  readonly v: Float32Array
  readonly turn: Float32Array
  readonly spin: Float32Array
  readonly size: Float32Array
  readonly wait: Float32Array
  readonly rest: Float32Array
  private next = 0
  private used = 0
  moving = 0

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, name: string, long = false) {
    this.max = max
    this.long = long
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.name = name
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    this.mesh.count = 0
    const three = (): Float32Array => new Float32Array(max * 3)
    this.mode = new Uint8Array(max)
    this.keep = new Uint8Array(max)
    this.at = three()
    this.v = three()
    this.turn = three()
    this.spin = three()
    this.size = three()
    this.wait = new Float32Array(max)
    this.rest = new Float32Array(max)
  }

  /** A free place; else the oldest loose piece's; -1 when all are kept. */
  put(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.Color, shade: number): number {
    let i = -1
    for (let n = 0; n < this.max; n++) {
      const j = (this.next + n) % this.max
      if (this.mode[j] === FREE) {
        i = j
        break
      }
      if (i < 0 && !this.keep[j]) i = j
    }
    if (i < 0) return -1
    this.next = (i + 1) % this.max
    this.used = Math.max(this.used, i + 1)
    this.mesh.count = this.used
    const o = i * 3
    this.at[o] = x
    this.at[o + 1] = y
    this.at[o + 2] = z
    this.size[o] = sx
    this.size[o + 1] = sy
    this.size[o + 2] = sz
    for (let c = 0; c < 3; c++) this.v[o + c] = this.turn[o + c] = this.spin[o + c] = 0
    this.keep[i] = 0
    this.wait[i] = this.rest[i] = 0
    this.mode[i] = STAY
    this.mesh.instanceColor!.setXYZ(i, color.r * shade, color.g * shade, color.b * shade)
    this.mesh.instanceColor!.needsUpdate = true
    return i
  }

  draw(i: number, scale = 1): void {
    const o = i * 3
    Q.setFromEuler(E.set(this.turn[o], this.turn[o + 1], this.turn[o + 2]))
    M.compose(P.set(this.at[o], this.at[o + 1], this.at[o + 2]), Q, S.set(this.size[o] * scale, this.size[o + 1] * scale, this.size[o + 2] * scale))
    this.mesh.setMatrixAt(i, M)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  step(dt: number, floor: (x: number, z: number) => number, rnd: Rng): void {
    if (!this.moving) return
    let moving = 0
    for (let i = 0; i < this.used; i++) {
      const m = this.mode[i]
      if (m === FREE || m === STAY) continue
      const o = i * 3
      moving++
      if (m === HANG) {
        this.wait[i] -= dt
        if (this.wait[i] <= 0) this.mode[i] = FLY
        continue
      }
      if (m === FLY) this.fall(i, o, dt, floor, rnd)
      else if (m === LIE) {
        this.wait[i] -= dt
        // it rolls on to a face
        const t = this.turn, k = 1 - Math.exp(-11 * dt)
        const half = Math.PI / 2
        const flat = (this.long ? Math.round(t[o] / Math.PI - 0.5) + 0.5 : Math.round(t[o] / half) * 0.5) * Math.PI
        const roll = this.long ? Math.round(t[o + 2] / Math.PI) * Math.PI : Math.round(t[o + 2] / half) * half
        const lean = this.rest[i]
        t[o] += (flat + lean - t[o]) * k
        t[o + 2] += (roll - lean * 0.7 - t[o + 2]) * k
        if (this.wait[i] > 0) this.draw(i)
        else if (this.keep[i]) {
          this.draw(i)
          this.mode[i] = STAY
        } else if (this.wait[i] < -0.5) {
          this.mode[i] = SINK
          this.wait[i] = 1.4
        }
        continue
      } else {
        this.wait[i] -= dt
        this.at[o + 1] -= dt * 0.4
        if (this.wait[i] <= 0) this.mode[i] = FREE
        this.draw(i, Math.max(0, this.wait[i] / 1.4))
        continue
      }
      this.draw(i)
    }
    this.moving = moving
  }

  private fall(i: number, o: number, dt: number, floor: (x: number, z: number) => number, rnd: Rng): void {
    const { at, v, turn, spin, size } = this
    v[o + 1] -= GRAVITY * dt
    for (let c = 0; c < 3; c++) {
      at[o + c] += v[o + c] * dt
      turn[o + c] += spin[o + c] * dt
    }
    if (v[o + 1] > 0) return
    const low = floor(at[o], at[o + 2]) + Math.min(size[o], size[o + 1], size[o + 2]) * 0.4
    if (at[o + 1] > low) return
    at[o + 1] = low
    if (v[o + 1] < -2.4) {
      v[o + 1] *= -0.22 - rnd() * 0.1
      v[o] *= 0.55
      v[o + 2] *= 0.55
      for (let c = 0; c < 3; c++) spin[o + c] *= 0.55
      return
    }
    this.mode[i] = LIE
    this.rest[i] = (rnd() - 0.5) * (this.long ? 0.1 : 0.5)
    // (a kept piece only needs the time to settle)
    this.wait[i] = this.keep[i] ? 0.6 : CLEAR[0] + rnd() * (CLEAR[1] - CLEAR[0])
  }

  /** Let piece `i` go after `wait` seconds. */
  throw(i: number, vx: number, vy: number, vz: number, spin: number, wait: number, rnd: Rng): void {
    const o = i * 3
    this.v[o] = vx
    this.v[o + 1] = vy
    this.v[o + 2] = vz
    for (let c = 0; c < 3; c++) this.spin[o + c] = (rnd() - 0.5) * 2 * spin
    this.wait[i] = wait
    this.mode[i] = HANG
    this.moving++
    this.draw(i)
  }

  clear(): void {
    this.mode.fill(FREE)
    this.keep.fill(0)
    this.next = this.used = this.moving = this.mesh.count = 0
  }
}

/** Unit block, corners knocked off; `cracked` ones are split through by a jagged gap. UVs show `grain` m of wall. */
function block(seed: number, grain: number, cracked: boolean, rough = 0.34, cuts = 3): THREE.BufferGeometry {
  const part = (side: number): THREE.BufferGeometry => {
    const g = new THREE.BoxGeometry(1, 1, 1, cuts, cuts, cuts).toNonIndexed()
    const p = g.getAttribute('position') as THREE.BufferAttribute
    const col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const id = Math.round((x + 0.5) * cuts) + Math.round((y + 0.5) * cuts) * 4 + Math.round((z + 0.5) * cuts) * 16
      const r = makeRng(id * 31 + seed)
      const edges = +(Math.abs(x) > 0.49) + +(Math.abs(y) > 0.49) + +(Math.abs(z) > 0.49)
      const k = 1 - (edges === 3 ? 0.06 + r() * rough : edges === 2 ? r() * rough * 0.5 : r() * 0.07)
      x = x * k + (r() - 0.5) * 0.07
      y = y * k + (r() - 0.5) * 0.07
      z = z * k + (r() - 0.5) * 0.07
      let dark = edges >= 2 ? 1.1 : 0.94
      if (side) {
        // cut along a jagged plane: what is past it is drawn back on to it, and is dark in the crack
        const cut = 0.05 * Math.sin(y * 9 + seed) + 0.07 * Math.sin(z * 7 - seed) + y * 0.22
        const over = (x - cut) * side
        if (over < 0.035) {
          x = cut + side * 0.035
          dark = 0.3
        }
      }
      p.setXYZ(i, x, y, z)
      col.fill(dark, i * 3, i * 3 + 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.computeVertexNormals()
    return g
  }
  const g = cracked ? mergeGeometries([part(1), part(-1)])! : part(0)
  metricUVs(g, 'masonry')
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  const r = makeRng(seed)
  const du = r(), dv = r()
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * grain + du, uv.getY(i) * grain + dv)
  return g
}

/** A board broken off at both ends, its length along y; an iron strap with its nails still in it. */
function plank(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 5, 4, 1).toNonIndexed()
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i)
    const end = Math.abs(y) > 0.49
    const r = makeRng(Math.round((x + 0.5) * 5) + (y > 0 ? 50 : 9))
    if (end) p.setY(i, y * (0.72 + r() * 0.38))
    col.fill(end ? 1.7 : 0.95, i * 3, i * 3 + 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()
  // the wood's grain runs along V, 1.2 m a repeat on a board about 2.4 m long and 0.3 wide
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 0.25 + p.getZ(i) * 0.06, p.getY(i) * 2)
  return g
}

function strap(): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = []
  for (let i = 0; i < 4; i++) {
    // bent out of true
    list.push(new THREE.BoxGeometry(0.16, 0.52, 0.035).rotateX((i - 1.5) * 0.16).translate(0, (i - 1.5) * 0.5, ((i - 1.5) ** 2) * 0.05))
    list.push(new THREE.CylinderGeometry(0.04, 0.05, 0.07, 6).rotateX(Math.PI / 2).translate(0, (i - 1.5) * 0.5, ((i - 1.5) ** 2) * 0.05 + 0.03))
  }
  const g = mergeGeometries(list)!
  for (const l of list) l.dispose()
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(0.9), 3))
  return metricUVs(g, 'metal')
}

/** The mortar and grit under a heap: a low lumpy mound, 1 m to its rim and 1 m high. */
function mound(): THREE.BufferGeometry {
  const rings = 6, round = 22
  const pos: number[] = [], col: number[] = []
  const at = (i: number, j: number): [number, number, number, number] => {
    const r = i / rings, a = (j / round) * Math.PI * 2
    const n = makeRng(i * 97 + (j % round) * 13)()
    const wide = r * (1 + 0.16 * Math.sin(a * 3) + 0.1 * (n - 0.5) * (i ? 1 : 0))
    return [Math.cos(a) * wide, i === rings ? -0.12 : (1 - r ** 1.6) * (0.85 + n * 0.3), Math.sin(a) * wide, 0.75 + n * 0.4]
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < round; j++) {
    const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1)
    for (const q of i ? [a, b, c, b, d, c] : [a, d, c]) {
      pos.push(q[0], q[1], q[2])
      col.push(q[3], q[3], q[3])
    }
  }
  const m = new THREE.BufferGeometry()
  m.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  m.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3))
  m.computeVertexNormals()
  return m
}

interface Site {
  on: boolean
  t: number
  x: number
  z: number
  /** Along the wall (the way out turned a quarter to the right). */
  ax: number
  az: number
  ox: number
  oz: number
  half: number
  high: number
  thick: number
  wall: boolean
  element: FactionId | null
  owed: number
}

export class WallBreachDebris {
  readonly group = new THREE.Group()
  private readonly kit: CityThemeKit
  private readonly faction: FactionId
  private readonly ground: (x: number, z: number) => number
  private readonly floor: (x: number, z: number) => number
  private readonly chunk: Pieces
  private readonly cracked: Pieces
  private readonly chip: Pieces
  private readonly plank: Pieces
  private readonly strap: Pieces
  private readonly mound: Pieces
  private readonly all: readonly Pieces[]
  private readonly moundMat: THREE.MeshStandardMaterial
  private readonly sites: Site[]
  private nextSite = 0
  private readonly tone: THREE.Color
  private readonly wood = new THREE.Color(1, 1, 1)
  private readonly dirt = new THREE.Color()
  private tier: SiegeTier
  private rnd: Rng

  constructor(parent: THREE.Object3D, o: DebrisOptions) {
    this.faction = o.faction
    this.tier = o.tier ?? 'high'
    this.ground = o.ground ?? (() => 0)
    this.rnd = makeRng((o.seed ?? 1) * 77 + 5)
    this.kit = createCityThemeKit({ faction: o.faction, seed: o.seed, textureSize: o.textureSize })
    const stone = o.stone ?? this.kit.material('masonry', { vertexColors: true })
    this.tone = new THREE.Color(o.wallColor ?? 0xffffff)
    this.dirt.setHex(DUST[o.faction]).lerp(C.setHex(this.kit.preset.palette.mortar), 0.75)
    this.moundMat = new THREE.MeshStandardMaterial({ name: 'breach-grit', roughness: 1, flatShading: true, vertexColors: true })
    this.chunk = new Pieces(block(3, 1, false), stone, 230, 'breach-chunk')
    this.cracked = new Pieces(block(11, 0.8, true), stone, 130, 'breach-cracked')
    this.chip = new Pieces(block(23, 0.16, false, 0.5, 1), stone, 420, 'breach-chip')
    this.plank = new Pieces(plank(), this.kit.material('timber', { vertexColors: true }), 90, 'breach-plank', true)
    this.strap = new Pieces(strap(), this.kit.material('metal', { vertexColors: true }), 24, 'breach-strap', true)
    this.mound = new Pieces(mound(), this.moundMat, SITES * 2, 'breach-mound')
    this.all = [this.chunk, this.cracked, this.chip, this.plank, this.strap, this.mound]
    this.sites = Array.from({ length: SITES }, () => ({ on: false, t: 0, x: 0, z: 0, ax: 1, az: 0, ox: 0, oz: 1, half: 3, high: 7, thick: 3, wall: true, element: null, owed: 0 }))
    this.floor = (x, z) => this.ground(x, z) + this.heap(x, z)
    this.group.name = 'wall-breach-debris'
    for (const p of this.all) this.group.add(p.mesh)
    this.setTier(this.tier)
    parent.add(this.group)
  }

  setTier(tier: SiegeTier): void {
    this.tier = tier
    for (const p of [this.chunk, this.cracked, this.plank]) p.mesh.castShadow = tier !== 'low'
    this.strap.mesh.castShadow = false
  }

  /** How high the heaps lie at a place, over the ground. */
  private heap(x: number, z: number): number {
    let h = 0
    for (const s of this.sites) {
      if (!s.on) continue
      const dx = x - s.x, dz = z - s.z
      const du = s.half - Math.abs(dx * s.ax + dz * s.az), dv = dx * s.ox + dz * s.oz
      if (du > -0.4) h = Math.max(h, heapHeight(du, dv, s.thick) * (s.wall ? 1 : 0.55))
    }
    return h
  }

  /** A part fell: hide its own mesh over this gap on the same call. */
  breach(b: BreachSite): void {
    const s = this.sites[this.nextSite]
    this.nextSite = (this.nextSite + 1) % SITES
    const out = Math.hypot(b.outX, b.outZ) || 1
    s.on = true
    s.t = s.owed = 0
    s.x = b.x
    s.z = b.z
    s.ox = b.outX / out
    s.oz = b.outZ / out
    s.ax = s.oz
    s.az = -s.ox
    s.half = b.width / 2
    s.high = b.height ?? 7
    s.thick = b.thickness ?? 3
    s.wall = b.kind !== 'gate'
    s.element = b.element ?? null
    const struck = Math.max(-1, Math.min(1, b.struck ?? 0))
    const tint = C.copy(this.tone)
    if (s.element === 'flame') tint.multiplyScalar(0.5)
    if (s.wall) {
      this.courses(s, struck, tint)
      this.edges(s, tint)
    } else this.gate(s, struck, tint)
    this.heaps(s, tint)
    this.chips(s, tint)
    this.burst(s)
  }

  private yaw(s: Site): number {
    return Math.atan2(s.ox, s.oz)
  }

  /** Put a stone at (u along, h up, d outward); the turn is the wall's. */
  private stone(s: Site, u: number, y: number, d: number, sx: number, sy: number, sz: number, tint: THREE.Color): [Pieces, number] {
    const p = this.rnd() < 0.3 ? this.cracked : this.chunk
    const i = p.put(s.x + s.ax * u + s.ox * d, y, s.z + s.az * u + s.oz * d, sx, sy, sz, tint, 0.82 + this.rnd() * 0.3)
    if (i >= 0) p.turn[i * 3 + 1] = this.yaw(s)
    return [p, i]
  }

  /** The wall itself, course by course where it stood, each stone let go in its turn. */
  private courses(s: Site, struck: number, tint: THREE.Color): void {
    const { rnd } = this
    const n = BREACH_BUDGET.chunks[this.tier]
    const cell = Math.sqrt((s.half * 2 * s.high) / n)
    const cols = Math.max(2, Math.round((s.half * 2) / (cell * 1.15))), rows = Math.max(2, Math.round(n / cols))
    const w = (s.half * 2) / cols, h = s.high / rows
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const u = -s.half + (c + 0.5 + (r % 2 ? 0.25 : -0.25)) * w
      const y = (r + 0.5) * h
      const near = r % 2 === c % 2 ? 0.22 : -0.22
      const [p, i] = this.stone(s, Math.max(-s.half + w * 0.4, Math.min(s.half - w * 0.4, u)), this.ground(s.x, s.z) + y, s.thick * near, w * (0.9 + rnd() * 0.2), h * 1.04, Math.min(1.9, s.thick * 0.55), tint)
      if (i < 0) continue
      const k = u / s.half - struck, up = y / s.high
      // driven in where it was struck; the rest slides off its own footing, some of it outward
      const push = Math.exp(-3 * (k * k + (up - 0.35) ** 2))
      const into = push * (5 + rnd() * 5) + (rnd() - 0.35) * 2.6
      const along = k * 1.6 + (rnd() - 0.5) * 2
      p.throw(i, s.ax * along - s.ox * into, push * 3 + rnd() * 0.8, s.az * along - s.oz * into, 2 + push * 5, crumbleDelay(k, up) + rnd() * 0.1, rnd)
    }
  }

  /** The torn ends of the wall: every other course still reaches into the gap. */
  private edges(s: Site, tint: THREE.Color): void {
    const { rnd } = this
    const rows = BREACH_BUDGET.courses[this.tier]
    const h = s.high / rows
    for (const side of [-1, 1]) for (let r = 0; r < rows; r++) for (const d of [-0.25, 0.25]) {
      const reach = (r % 2 ? 0.75 : 0.35) * (0.5 + rnd() * 0.8) * (1.15 - (0.6 * r) / rows)
      const w = reach + 0.5
      const [p, i] = this.stone(s, side * (s.half + 0.5 - w / 2), this.ground(s.x, s.z) + (r + 0.5) * h, s.thick * d, w, h * 1.05, s.thick * 0.52, tint)
      if (i < 0) continue
      p.keep[i] = 1
      p.draw(i)
    }
  }

  private gate(s: Site, struck: number, tint: THREE.Color): void {
    const { rnd } = this
    const n = BREACH_BUDGET.planks[this.tier]
    const g = this.ground(s.x, s.z)
    const wood = this.wood.setScalar(s.element === 'flame' ? 0.35 : 1)
    const straps = Math.ceil(n / 4)
    for (let k = 0; k < n + straps; k++) {
      const iron = k >= n
      const u = iron ? (((k - n + 0.5) / straps) * 2 - 1) * s.half * 0.8 : (((k + 0.5) / n) * 2 - 1) * s.half * 0.96
      const long = iron ? 1 : 1.3 + rnd() * 2
      const y = long / 2 + rnd() * Math.max(0.2, s.high * 0.72 - long)
      const p = iron ? this.strap : this.plank
      const i = p.put(s.x + s.ax * u, g + y, s.z + s.az * u, iron ? 1 : 0.24 + rnd() * 0.22, long, iron ? 1 : 0.1 + rnd() * 0.08, wood, 0.8 + rnd() * 0.35)
      if (i < 0) continue
      p.turn[i * 3 + 1] = this.yaw(s)
      const at = u / s.half - struck
      const push = Math.exp(-2.5 * at * at)
      const into = 2 + push * (6 + rnd() * 5)
      const along = at * 3 + (rnd() - 0.5) * 3
      // what still hangs from the hinges at the sides stays there
      const stays = Math.abs(u) > s.half - 1.5
      p.keep[i] = +stays
      p.throw(i, s.ax * along * (stays ? 0.2 : 1) - s.ox * into * (stays ? 0.25 : 1), 1 + push * 3.5 * rnd(), s.az * along * (stays ? 0.2 : 1) - s.oz * into * (stays ? 0.25 : 1), 3 + push * 6, Math.abs(at) * 0.16 + rnd() * 0.05, rnd)
    }
    // the arch over it comes after the doors
    const m = Math.round(BREACH_BUDGET.chunks[this.tier] * 0.3)
    for (let k = 0; k < m; k++) {
      const u = (((k + 0.5) / m) * 2 - 1) * s.half
      const [p, i] = this.stone(s, u, g + s.high * (0.8 + 0.14 * rnd()), (rnd() - 0.5) * s.thick * 0.6, 0.6 + rnd() * 0.5, 0.45 + rnd() * 0.3, 0.7 + rnd() * 0.5, tint)
      if (i >= 0) p.throw(i, s.ax * (rnd() - 0.5) * 1.5 - s.ox * rnd() * 2, 0, s.az * (rnd() - 0.5) * 1.5 - s.oz * rnd() * 2, 2, 0.12 + rnd() * 0.5, rnd)
    }
  }

  /** The heaps on both sides, which stay: grit, and stones that come to lie on it. */
  private heaps(s: Site, tint: THREE.Color): void {
    const { rnd } = this
    const n = Math.round(BREACH_BUDGET.heap[this.tier] * (s.wall ? 1 : 0.5))
    const k = s.wall ? 1 : 0.55
    for (const side of [-1, 1]) {
      const x = s.x + s.ax * side * s.half, z = s.z + s.az * side * s.half
      const i = this.mound.put(x, this.ground(x, z) - 0.05, z, HEAP.wide * 1.05, HEAP.high * k * 0.95, s.thick / 2 + HEAP.spill, this.dirt, s.element === 'flame' ? 0.5 : 1)
      if (i < 0) continue
      this.mound.keep[i] = 1
      this.mound.turn[i * 3 + 1] = this.yaw(s)
      this.mound.draw(i)
    }
    for (let j = 0; j < n; j++) {
      const side = j % 2 ? 1 : -1
      const r = Math.sqrt(rnd()) * 0.95, a = rnd() * Math.PI
      const u = side * (s.half - Math.sin(a) * r * HEAP.wide), d = Math.cos(a) * r * (s.thick / 2 + HEAP.spill) * 1.05
      const size = 0.95 - r * 0.45 + rnd() * 0.25
      const [p, i] = this.stone(s, u, this.ground(s.x, s.z) + s.high * (0.25 + rnd() * 0.6), d, size * (0.9 + rnd() * 0.5), size * (0.6 + rnd() * 0.3), size, tint)
      if (i < 0) continue
      p.keep[i] = 1
      p.turn[i * 3 + 1] = rnd() * 6.3
      p.throw(i, s.ax * -side * rnd() * 0.5, 0, s.az * -side * rnd() * 0.5, 2.5, 0.2 + rnd() * 0.55, rnd)
    }
  }

  private chips(s: Site, tint: THREE.Color): void {
    const { rnd } = this
    const g = this.ground(s.x, s.z)
    for (let n = BREACH_BUDGET.chips[this.tier]; n > 0; n--) {
      const u = (rnd() * 2 - 1) * s.half, y = s.high * (0.1 + rnd() * 0.75), out = rnd() < 0.4 ? 1 : -1
      this.throwChip(s.x + s.ax * u, g + y, s.z + s.az * u, s.ox * out, s.oz * out, 3 + rnd() * 8, 1 + rnd() * 5, tint, rnd() * 0.45)
    }
  }

  private throwChip(x: number, y: number, z: number, dx: number, dz: number, fast: number, up: number, tint: THREE.Color, wait: number): void {
    const { rnd } = this
    const r = 0.08 + rnd() ** 3 * 0.3
    const i = this.chip.put(x, y, z, r * (1 + rnd()), r, r * (0.7 + rnd() * 0.6), tint, 0.8 + rnd() * 0.4)
    if (i < 0) return
    const side = (rnd() - 0.5) * fast * 0.9
    this.chip.throw(i, dx * fast + dz * side, up, dz * fast - dx * side, 14, wait, rnd)
  }

  /** A blow that breaks nothing yet (the ram's head, a shot on the wall): grit and a puff, off a face looking (nx, nz). */
  hit(x: number, y: number, z: number, nx: number, nz: number, element: FactionId | null = null): void {
    const { rnd } = this
    for (let n = Math.ceil(BREACH_BUDGET.chips[this.tier] / 10); n > 0; n--) this.throwChip(x, y + (rnd() - 0.5) * 0.6, z, nx, nz, 1.5 + rnd() * 4, rnd() * 3, this.tone, 0)
    const p = plumes()
    if (!p) return
    const f = this.ground(x, z)
    for (let n = p.count(6); n > 0; n--) p.smoke(x + (rnd() - 0.5) * 0.8, y + (rnd() - 0.5) * 0.8, z + (rnd() - 0.5) * 0.8, nx * (1 + rnd() * 2), 0.3 + rnd(), nz * (1 + rnd() * 2), 0.8 + rnd() * 0.7, 1 + rnd() * 0.7, f, DUST[this.faction], 0.42, 0.1)
    if (element === 'flame') p.fireball(x, y, z, f, 0.7, true)
    else if (element === 'tide') p.burst(x, y, z, f, 0.7, true)
    else if (element === 'gale') for (let n = p.count(6); n > 0; n--) p.coil(x, y - 0.6, z, 0.6 + rnd() * 0.6, 9, 1.5, 0.5, 0.45, f, 2, 0xeaf4f6, 0.5)
  }

  private burst(s: Site): void {
    const p = plumes()
    if (!p) return
    const { rnd } = this
    const g = this.ground(s.x, s.z), dust = DUST[this.faction]
    const n = Math.ceil(BREACH_BUDGET.burst[this.tier] * LOAD_SHED.share)
    for (let i = 0; i < n; i++) {
      const u = (rnd() * 2 - 1) * s.half
      const x = s.x + s.ax * u, z = s.z + s.az * u
      const side = rnd() < 0.45 ? 1 : -1, v = 2.5 + rnd() * 5
      // jets out of the wall, both ways; under them the bank that rolls off along the ground
      if (i % 3) p.smoke(x + s.ox * side, g + s.high * (0.15 + rnd() * 0.6), z + s.oz * side, s.ox * side * v, 0.6 + rnd() * 1.8, s.oz * side * v, 1.5 + rnd() * 1.4, 2 + rnd() * 1.6, g, dust, 0.55, 0.3)
      else p.smoke(x + s.ox * side * 1.5, g + 0.5, z + s.oz * side * 1.5, s.ox * side * v * 1.2 + s.ax * (rnd() - 0.5) * 5, 0.2, s.oz * side * v * 1.2 + s.az * (rnd() - 0.5) * 5, 2 + rnd() * 1.5, 2.3 + rnd() * 1.6, g, dust, 0.45, 0.05)
    }
    if (s.element === 'flame') p.fireball(s.x, g + s.high * 0.35, s.z, g, 3)
    else if (s.element === 'tide') p.burst(s.x, g + s.high * 0.35, s.z, g, 2.4)
    else if (s.element === 'gale') p.gust(s.x, s.z, g, 3)
  }

  /** The column that stands over the gap, and the element at work in the heaps. */
  private plume(s: Site, dt: number): void {
    const p = plumes()
    if (!p) return
    const { rnd } = this
    const level = plumeLevel(s.t)
    s.owed += dt * BREACH_BUDGET.plume[this.tier] * LOAD_SHED.share * (0.15 + level)
    const g = this.ground(s.x, s.z)
    for (; s.owed >= 1; s.owed--) {
      const side = rnd() < 0.5 ? -1 : 1
      const u = rnd() < 0.55 ? side * (s.half - rnd() * 1.6) : (rnd() * 2 - 1) * s.half
      const d = (rnd() - 0.5) * s.thick
      const x = s.x + s.ax * u + s.ox * d, z = s.z + s.az * u + s.oz * d
      const y = g + 0.4 + this.heap(x, z)
      const roll = rnd()
      if (s.element === 'flame' && roll < 0.55) p.burning(x, y - 0.2, z, 0, 0, 0.7 + level * 0.5, 1.1 + level, g)
      else if (s.element === 'gale' && roll < 0.4) p.coil(s.x, g + rnd() * 3, s.z, 1 + rnd() * 1.6, 5, 1.6, 0.9, 0.7, g, 2.2, 0xe4e8e6, 0.4)
      else if (s.element === 'tide' && roll < 0.5) p.smoke(x, y, z, s.ox * (rnd() - 0.5) * 2, 0.1, s.oz * (rnd() - 0.5) * 2, 2, 1.6, g, SMOKE.tide, 0.3 * (0.4 + level), -0.05)
      else if (roll > 0.72) p.smoke(x, y + rnd() * 2, z, (rnd() - 0.5) * 0.8, 0.4, (rnd() - 0.5) * 0.8, 1.8, 1.8, g, DUST[this.faction], 0.34 * (0.3 + level), 0.1)
      else p.smoke(x, y, z, 0.35, 3.4 + rnd() * 2.6 * (0.4 + level), 0.2, 3.2 + rnd() * 1.6, 2.2 + rnd() * 1.6 + level * 1.2, g, SMOKE[s.element ?? this.faction], 0.5 * (0.4 + level), 2.6)
    }
  }

  update(dt: number): void {
    for (const p of this.all) p.step(dt, this.floor, this.rnd)
    for (const s of this.sites) {
      if (!s.on || s.t >= PLUME_TIME) continue
      s.t += dt
      this.plume(s, dt)
    }
  }

  clear(): void {
    for (const p of this.all) p.clear()
    for (const s of this.sites) s.on = false
    this.nextSite = 0
  }

  info(): { triangles: number; calls: number; moving: number; pieces: number } {
    return { ...costOf(this.group), moving: this.all.reduce((n, p) => n + p.moving, 0), pieces: this.all.reduce((n, p) => n + p.mode.reduce((k, m) => k + +(m !== FREE), 0), 0) }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const p of this.all) {
      p.mesh.geometry.dispose()
      p.mesh.dispose()
    }
    this.moundMat.dispose()
    disposeThemeKit(this.kit)
  }
}
