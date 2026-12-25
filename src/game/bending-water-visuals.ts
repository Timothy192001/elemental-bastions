// Trial 2's water and ice: draws every water thing in the bending rules' list (`bending-world.ts`) and what splashes
// and splinters off them. The shapes and shaders are in `bending-water-geo.ts`.
//
// Each tick every picture is laid out again from the list: a thing that is not in it is simply not drawn. Only what
// has come loose lives on by itself for a moment: drops, spray, splinters, frost and foam on the grass.
// Nothing here is made during a match: every mesh, buffer and slot is built in the constructor.

import * as THREE from 'three'
import { plumes } from './plumes.ts'
import type { BendBodies, BendKit, BendLook, BendPart } from './bending-look.ts'
import { Batch, SPECK, Specks, iceMesh, orbBatch, patchMesh, send, sheetBatch, strandBatch, waterShared, type IceMesh, type WaterShared } from './bending-water-geo.ts'
import { SHAPE, endShare, lineSpikes, meets, mulberry, riseShare, tideSwell, type BendFx, type BendThing } from './bending-world.ts'
import { surfaceAt } from './terrain.ts'
import { WATER_LIGHT } from './water-visuals.ts'

const TAU = Math.PI * 2
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a: number, b: number, v: number): number => {
  const u = clamp01((v - a) / (b - a))
  return u * u * (3 - 2 * u)
}
/** out past its place and back: how a crystal shoots up */
const spring = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2)
const rand = (r: number): number => (Math.random() * 2 - 1) * r

export const WATER_TIER = {
  low: { share: 0.45, shards: 34, patches: 34, sheath: 2, streams: 5 },
  medium: { share: 0.75, shards: 96, patches: 56, sheath: 3, streams: 8 },
  high: { share: 1, shards: 170, patches: 84, sheath: 3, streams: 10 },
} as const

/** a spout under a bender's second jump: seconds it shoots up, carries the feet and falls back; its radius (m) */
const SPOUT = { shoot: 0.08, carry: 0.42, fall: 0.42, r: 0.27 }

/** the running spikes against the rules' own sizes: keener, and tall enough to read across the field (what they hit is unchanged) */
const LINE = { high: 1.32, r: 1.06 }

const MAX = { spouts: 2, strands: 64, sheets: 6, orbs: 8, ice: 520, patches: 84, shades: 10, shards: 170, feeds: 8, throws: 4, slots: 24, pieces: 64, specks: 1200 }

/** numbers per piece of ice: offset (3), axes (9), radius across, height, radius deep, wait, breaks at, seed */
const P = 18

/** the sides a pull's ribbons come in from (radians round from where the caster looks) */
const PULL_FROM = [1.35, -1.2, 2.7] as const

/** what a wave can run into (broken by it or not) */
const STANDS = new Set(['wedge', 'wall', 'face', 'spikes', 'icewall'])

/** What we remember of a thing between ticks. */
interface Slot {
  id: number
  used: number
  phase: string
  n: number
  pieces: Float32Array
  lost: Uint8Array
  ice: boolean
  /** seconds since it froze */
  iceT: number
  crack: number
  burst: boolean
  hand: BendPart
  /** a jet's last length, how far a line's frost is laid, how far a wave has run since its last foam */
  mark: number
  /** drops owed */
  owed: number
  /** the ground across a wall, at four places */
  g: Float32Array
  /** where a wall came up */
  atX: number
  atZ: number
  /** seconds since it was last struck */
  hurt: number
  /** a wave: how far in front of its middle the cover stands that has stopped it (99 = none) */
  stop: number
}

interface Flyer {
  on: boolean
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  ax: number; ay: number; az: number
  turn: number
  spin: number
  sx: number; sy: number; sz: number
  t: number
  life: number
  floor: number
  seed: number
}

interface Feed {
  on: boolean
  by: number
  part: BendPart
  x: number; y: number; z: number
  side: number
  t: number
  life: number
  seed: number
}

/** Running water from the ground at (x, z) up to a fighter's feet, which were last at (tx, ty, tz). */
interface Spout {
  on: boolean
  by: number
  x: number; z: number
  tx: number; ty: number; tz: number
  t: number
  seed: number
}

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _d = new THREE.Vector3()
const _e = new THREE.Vector3()
const _h = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _eu = new THREE.Euler()
const _s = new THREE.Vector3()

export class BendWaterVisuals implements BendLook {
  private readonly shared: WaterShared
  private readonly strands: Batch
  private readonly sheets: Batch
  private readonly orbs: Batch
  private readonly ice: IceMesh
  private readonly patches: IceMesh
  private readonly specks: Specks
  /** never drawn: the ice as the shadow pass draws it, to have that shader ready too (see `warm`) */
  private readonly iceShade: THREE.InstancedMesh
  private readonly dot = new THREE.WebGLRenderTarget(1, 1)
  private readonly slots: Slot[] = []
  private readonly shards: Flyer[] = []
  private readonly throws: Flyer[] = []
  private readonly feeds: Feed[] = []
  private readonly spouts: Spout[] = []
  private readonly patch: { on: boolean; from: number; life: number; alpha: number; kind: number }[] = []
  private nextShard = 0
  private shades = 0
  private nextFeed = 0
  private nextSpout = 0
  private nextThrow = 0
  private nextPatch = 0
  private iceN = 0
  private readonly rangeM = { start: 0, count: 0 }
  private readonly rangeL = { start: 0, count: 0 }
  private tick = 0
  private dt = 0
  private now = 0
  /** the shaders' clock (it wraps round, so it stays exact) */
  private clock = 0
  private tier: (typeof WATER_TIER)[keyof typeof WATER_TIER] = WATER_TIER.high
  private last: readonly BendThing[] = []
  private drawn = 0
  private cleared = 0

  constructor(private readonly kit: BendKit) {
    this.shared = waterShared()
    const scene = kit.scene
    this.strands = strandBatch(scene, this.shared, MAX.strands)
    this.sheets = sheetBatch(scene, this.shared, MAX.sheets)
    this.orbs = orbBatch(scene, this.shared, MAX.orbs)
    this.ice = iceMesh(scene, this.shared, MAX.ice)
    this.patches = patchMesh(scene, this.shared, MAX.shades + MAX.patches)
    this.specks = new Specks(scene, this.shared, MAX.specks)
    this.iceShade = new THREE.InstancedMesh(this.ice.mesh.geometry, new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.BackSide }), 1)
    for (let i = 0; i < MAX.slots; i++) {
      this.slots.push({ id: -1, used: -1, phase: '', n: 0, pieces: new Float32Array(MAX.pieces * P), lost: new Uint8Array(MAX.pieces), ice: false, iceT: 0, crack: 0, burst: false, hand: 'handL', mark: 0, owed: 0, g: new Float32Array(4), atX: 0, atZ: 0, hurt: 9, stop: 99 })
    }
    const flyer = (): Flyer => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 1, ay: 0, az: 0, turn: 0, spin: 0, sx: 1, sy: 1, sz: 1, t: 0, life: 1, floor: 0, seed: 0 })
    for (let i = 0; i < MAX.shards; i++) this.shards.push(flyer())
    for (let i = 0; i < MAX.throws; i++) this.throws.push(flyer())
    for (let i = 0; i < MAX.feeds; i++) this.feeds.push({ on: false, by: 0, part: 'handR', x: 0, y: 0, z: 0, side: 1, t: 0, life: 1, seed: 0 })
    for (let i = 0; i < MAX.spouts; i++) this.spouts.push({ on: false, by: 0, x: 0, z: 0, tx: 0, ty: 0, tz: 0, t: 0, seed: 0 })
    for (let i = 0; i < MAX.patches; i++) this.patch.push({ on: false, from: 0, life: 1, alpha: 1, kind: 0 })
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.tier = WATER_TIER[tier]
    // (the low tier has no real shadows; its shadow pass would still draw every crystal)
    this.ice.mesh.castShadow = tier !== 'low'
  }

  // ---- loose water and ice -------------------------------------------------------------------------------------

  /** How many of `n` specks this tier draws (rounded up or down by chance, so small numbers still average out). */
  private some(n: number): number {
    const v = n * this.tier.share
    const f = Math.floor(v)
    return f + (Math.random() < v - f ? 1 : 0)
  }

  /** Drops thrown along (vx, vy, vz), scattered by `wide` m/s; `size` in cm. */
  private drops(x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number, n: number, floor: number, size = 5): void {
    for (let i = this.some(n * 1.6); i > 0; i--) {
      const k = 0.55 + Math.random() * 0.75
      const r = Math.random()
      this.specks.add(SPECK.drop, this.clock, x + rand(0.16), y + rand(0.16), z + rand(0.16), vx * k + rand(wide), vy * k + rand(wide * 0.7), vz * k + rand(wide), size * 0.01 * (0.22 + r * r * r * 0.68), 1.6, floor)
    }
  }

  /** Clusters of fine spray, `size` m across. */
  private spray(x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number, n: number, size: number, life = 0.45): void {
    for (let i = this.some(n); i > 0; i--) {
      this.specks.add(SPECK.spray, this.clock, x + rand(0.12), y + rand(0.12), z + rand(0.12), vx + rand(wide), vy + rand(wide * 0.6), vz + rand(wide), size * (0.7 + Math.random() * 0.6), life * (0.7 + Math.random() * 0.6), surfaceAt(x, z))
    }
  }

  /** A crown of spray: tongues flying out flat round the way (dx, dz) something struck, and a little back along it. */
  private crown(x: number, y: number, z: number, dx: number, dz: number, speed: number, n: number, size: number, life: number): void {
    const floor = surfaceAt(x, z)
    for (let i = this.some(n); i > 0; i--) {
      const a = Math.random() * TAU
      const v = speed * (0.55 + Math.random() * 0.75)
      const u = Math.cos(a) * v, up = Math.sin(a) * v * 0.9 + speed * 0.12, back = -speed * (0.15 + Math.random() * 0.35)
      const vx = dz * u + dx * back, vz = -dx * u + dz * back
      this.specks.add(SPECK.spray, this.clock, x + vx * 0.02, y + up * 0.02, z + vz * 0.02, vx, up, vz, size * (0.65 + Math.random() * 0.7), life * (0.7 + Math.random() * 0.6), floor)
    }
  }

  /** Mist drifting up, `size` m across. */
  private mist(x: number, y: number, z: number, wide: number, up: number, n: number, size: number, life: number): void {
    // (torn, sunlit billows where the plume cards are there; else the plain soft clouds)
    const p = plumes()
    if (p) {
      for (let i = this.some(n * 0.7); i > 0; i--) p.smoke(x + rand(wide), y + Math.random() * 0.25, z + rand(wide), rand(0.9), up * (0.5 + Math.random()), rand(0.9), life * (1 + Math.random() * 0.8), size * (1.1 + Math.random() * 0.9), surfaceAt(x, z), 0xeaf3f6, 0.24, 0.1)
      return
    }
    for (let i = this.some(n); i > 0; i--) this.specks.add(SPECK.mist, this.clock, x + rand(wide), y + Math.random() * 0.25, z + rand(wide), rand(0.9), up * (0.5 + Math.random()), rand(0.9), size * (0.7 + Math.random() * 0.6), life * (0.7 + Math.random() * 0.6), surfaceAt(x, z))
  }

  /** A string of thrown water as it breaks: big drops and small ones strung out along one throw, a tongue among them. */
  private gout(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, floor: number): void {
    const n = this.some(9)
    for (let i = 0; i < n; i++) {
      const q = i / n
      const k = 1.06 - 0.5 * q
      this.specks.add(SPECK.drop, this.clock, x, y, z, vx * k + rand(0.3), vy * k + rand(0.3), vz * k + rand(0.3), r * (1 - 0.65 * q) * (0.45 + Math.random() * 0.75), 1.6, floor)
    }
    if (n > 0) this.specks.add(SPECK.spray, this.clock, x, y, z, vx * 0.95, vy * 0.95, vz * 0.95, 0.6 + r * 5, 0.45, floor)
  }

  /** Cold vapour pouring off ice at (x, y, z): it sinks and creeps away over the grass. */
  private vapour(x: number, y: number, z: number, vx: number, vz: number, size: number, life = 1.6): void {
    this.specks.add(SPECK.vapour, this.clock, x, y, z, vx + rand(0.45), rand(0.15), vz + rand(0.45), size * (0.7 + Math.random() * 0.6), life * (0.7 + Math.random() * 0.6), surfaceAt(x, z))
  }

  /** A splinter of ice, `long` m, flying and tumbling. */
  private shard(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, long: number, floor: number): void {
    // (each one that breaks off takes a few small slivers with it)
    if (long > 0.12) for (let i = this.some(2); i > 0; i--) this.shard(x, y, z, vx * 1.2 + rand(1.6), vy * (0.8 + Math.random() * 0.5), vz * 1.2 + rand(1.6), r * 0.5, Math.min(0.11, long * (0.25 + Math.random() * 0.2)), floor)
    const s = this.shards[this.nextShard++ % this.tier.shards]
    const a = Math.random() * TAU
    Object.assign(s, {
      on: true, x, y, z, vx, vy, vz, ax: Math.cos(a), ay: rand(0.5), az: Math.sin(a), turn: Math.random() * TAU, spin: rand(14),
      sx: r * (0.7 + Math.random() * 0.7), sy: long, sz: r * (0.35 + Math.random() * 0.4), t: 0, life: 0.9 + Math.random() * 0.7, floor, seed: Math.random(),
    })
  }

  /** Frost (kind 0) or foam (kind 1) on the grass, `size` m across, `wait` s from now. */
  private lay(x: number, z: number, size: number, kind: 0 | 1, alpha: number, life: number, wait = 0): void {
    const i = this.nextPatch++ % this.tier.patches
    this.ground(MAX.shades + i, x, z, Math.random() * TAU, size, size)
    const p = this.patch[i]
    p.on = true
    p.from = this.now + wait
    p.life = life
    p.alpha = alpha
    p.kind = kind
    this.patches.look.setXYZW(MAX.shades + i, 0, kind, Math.random() * 8, 0)
  }

  /** Lay picture `i` along the slope at (x, z), `wide` across and `long` along `yaw`. */
  private ground(i: number, x: number, z: number, yaw: number, wide: number, long: number): void {
    const h = Math.min(wide, long) * 0.35
    _a.set(2 * h, surfaceAt(x + h, z) - surfaceAt(x - h, z), 0).normalize()
    _b.set(0, surfaceAt(x, z + h) - surfaceAt(x, z - h), 2 * h).normalize()
    _c.crossVectors(_b, _a).normalize()
    _m.makeBasis(_a, _c, _b)
    _m2.makeRotationY(yaw)
    _m.multiply(_m2).scale(_s.set(wide, 1, long)).setPosition(x, surfaceAt(x, z) + 0.035, z)
    _m.toArray(this.patches.mesh.instanceMatrix.array, i * 16)
    this.patches.mesh.instanceMatrix.needsUpdate = true
  }

  /** This tick's shade on the grass of something `up` m above (x, z); water casts no shadow of its own here. */
  private shade(x: number, z: number, up: number, yaw: number, wide: number, long: number, dark: number): void {
    if (this.shades >= MAX.shades || dark <= 0.01) return
    const sun = WATER_LIGHT.uSunW.value
    const k = up / Math.max(0.3, sun.y)
    this.patches.look.setXYZW(this.shades, dark, 2, x * 0.1, 0)
    this.ground(this.shades++, x - sun.x * k, z - sun.z * k, yaw, wide, long)
  }

  /** Between a fighter's feet, into `_h`. */
  private feet(by: number, bodies: BendBodies): boolean {
    if (!bodies.part(by, 'footL', _h) || !bodies.part(by, 'footR', _e)) return false
    _h.add(_e).multiplyScalar(0.5)
    return true
  }

  /** A water bender jumps again in the air: a spout shoots up from the ground under the feet and carries them. */
  spout(by: number, bodies: BendBodies): void {
    if (!this.feet(by, bodies)) return
    const { x, y, z } = _h
    const g = surfaceAt(x, z)
    Object.assign(this.spouts[this.nextSpout++ % MAX.spouts], { on: true, by, x, z, tx: x, ty: y, tz: z, t: 0, seed: Math.random() * 10 })
    for (let i = 0; i < 10; i++) {
      const a = (i + Math.random()) * (TAU / 10)
      this.spray(x + Math.sin(a) * 0.25, g + 0.12, z + Math.cos(a) * 0.25, Math.sin(a) * 2.6, 1.9, Math.cos(a) * 2.6, 0.7, 1, 0.5, 0.36)
    }
    this.drops(x, g + 0.1, z, 0, 3.4, 0, 2.4, 10, g, 5)
    this.lay(x, z, 1.5, 1, 0.8, 1.6)
    this.kit.water.wetAt(x, z, 1.6)
  }

  // ---- things ---------------------------------------------------------------------------------------------------

  private slot(t: BendThing): Slot {
    let old = this.slots[0]
    for (const s of this.slots) {
      if (s.id === t.id) return s
      if (s.used < old.used) old = s
    }
    old.id = t.id
    old.phase = ''
    old.n = 0
    old.lost.fill(0)
    old.ice = t.kind === 'icewall' && t.move !== 'water-wall' && t.phase !== 'rise'
    old.atX = t.x
    old.atZ = t.z
    old.iceT = old.ice ? 9 : 0
    old.crack = 0
    old.burst = false
    old.mark = 0
    old.owed = 0
    old.hurt = 9
    old.stop = 99
    if (t.kind === 'iceline') this.layLine(old, t)
    else if (t.kind === 'icewall') this.layWall(old, t)
    else if (t.kind === 'prison') this.layPrison(old, t)
    return old
  }

  /** One crystal of a thing at (x, y, z); `seed` 0..8, plus 8 for each step sharper (up to 4). */
  private piece(s: Slot, x: number, y: number, z: number, yaw: number, high: number, rx: number, rz: number, leanF: number, leanL: number, turn: number, wait: number, weak: number, seed: number): void {
    if (s.n >= MAX.pieces) return
    const k = s.n++ * P
    const p = s.pieces
    _q.setFromEuler(_eu.set(0, yaw, 0))
    _q.multiply(_q2.setFromEuler(_eu.set(leanF, 0, -leanL)))
    _q.multiply(_q2.setFromEuler(_eu.set(0, turn, 0)))
    _m.makeRotationFromQuaternion(_q)
    const e = _m.elements
    p[k] = x
    p[k + 1] = y
    p[k + 2] = z
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) p[k + 3 + c * 3 + r] = e[c * 4 + r]
    p[k + 12] = rx
    p[k + 13] = high
    p[k + 14] = rz
    p[k + 15] = wait
    p[k + 16] = weak
    p[k + 17] = seed
  }

  private layLine(s: Slot, t: BendThing): void {
    const sn = Math.sin(t.yaw), cs = Math.cos(t.yaw)
    for (const o of lineSpikes(t)) {
      const x = t.x + o.across * cs + o.along * sn
      const z = t.z - o.across * sn + o.along * cs
      this.piece(s, x, surfaceAt(x, z), z, t.yaw, o.high * LINE.high, o.r * LINE.r, o.r * LINE.r * 0.85, o.leanF * 1.15, o.leanL, o.turn, o.along / SHAPE.iceline.speed + o.wait, 9, (o.turn % 1) * 8 + 24)
    }
  }

  private layWall(s: Slot, t: BendThing): void {
    const rnd = mulberry(t.seed)
    const sn = Math.sin(t.yaw), cs = Math.cos(t.yaw)
    const put = (u: number, along: number, high: number, rx: number, rz: number, leanF: number, leanL: number, turn: number, weak: number, sharp: number): void => {
      const across = u * t.half
      const x = t.x + across * cs + along * sn
      const z = t.z - across * sn + along * cs
      this.piece(s, x, surfaceAt(x, z), z, t.yaw, high, rx, rz, leanF, leanL, turn, Math.abs(u), weak, rnd() * 8 + sharp * 8)
    }
    // the body: broad blocks shoulder to shoulder
    const n = 13
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * 2 - 1
      const end = 1 - 0.3 * Math.abs(u) ** 4
      put(u * 0.94, (rnd() - 0.5) * 0.16, t.high * end * (0.7 + rnd() * 0.36), 0.36 + rnd() * 0.18, 0.32 + rnd() * 0.12, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.3 + u * 0.16, (rnd() - 0.5) * 0.9, 0.55 + rnd() * 0.4, 0)
    }
    // the crest: thin leaning shards between them, the first to go
    for (let i = 0; i < 9; i++) {
      const u = ((i + 0.5) / 9) * 2 - 1 + (rnd() - 0.5) * 0.1
      put(u * 0.95, (rnd() - 0.5) * 0.3, t.high * (0.95 + rnd() * 0.36) * (1 - 0.2 * Math.abs(u) ** 4), 0.17 + rnd() * 0.12, 0.15 + rnd() * 0.08, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.4 + u * 0.22, rnd() * TAU, 0.05 + rnd() * 0.5, 3)
    }
    // the foot: low shards leaning out on both faces
    for (let i = 0; i < 14; i++) {
      const front = i % 5 < 3 ? 1 : -1
      const u = ((i + rnd()) / 14) * 2 - 1
      put(u, front * (0.24 + rnd() * 0.14), 0.6 + rnd() ** 2 * 1.25, 0.15 + rnd() * 0.14, 0.15 + rnd() * 0.08, front * (0.3 + rnd() * 0.35), (rnd() - 0.5) * 0.7, rnd() * TAU, 0.2 + rnd() * 0.7, 1)
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 3) * 2 - 1
      s.g[i] = surfaceAt(t.x + a * t.half * cs, t.z - a * t.half * sn)
    }
  }

  private layPrison(s: Slot, t: BendThing): void {
    const rnd = mulberry(t.seed)
    const n = 8
    for (let i = 0; i < n; i++) {
      const a = ((i + (rnd() - 0.5) * 0.5) / n) * TAU
      const d = 0.4 + rnd() * 0.14
      const high = t.high * (0.66 + rnd() * 0.36)
      this.piece(s, Math.sin(a) * d, 0, Math.cos(a) * d, a, high, 0.24 + rnd() * 0.08, 0.2 + rnd() * 0.06, -0.1 + rnd() * 0.24, (rnd() - 0.5) * 0.4, rnd() * TAU, rnd() * 0.3, 9, rnd() * 8 + 8)
    }
    for (let i = 0; i < 7; i++) {
      const a = ((i + rnd()) / 7) * TAU
      this.piece(s, Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55, a, 0.5 + rnd() * 0.5, 0.15 + rnd() * 0.06, 0.13 + rnd() * 0.05, 0.4 + rnd() * 0.35, (rnd() - 0.5) * 0.5, rnd() * TAU, 0.2 + rnd() * 0.4, 9, rnd() * 8 + 16)
    }
  }

  /** Put crystal `k` of a thing into this tick's picture, its foot at the piece's place over (x, y, z). */
  private crystal(p: Float32Array, k: number, x: number, y: number, z: number, up: number, wide: number, frost: number, crack: number, cover: number): void {
    if (this.iceN >= MAX.ice || up <= 0.01) return
    const i = this.iceN++
    const m = this.ice.mesh.instanceMatrix.array as Float32Array
    const o = i * 16
    const rx = p[k + 12] * wide, h = p[k + 13] * up, rz = p[k + 14] * wide
    m[o] = p[k + 3] * rx
    m[o + 1] = p[k + 4] * rx
    m[o + 2] = p[k + 5] * rx
    m[o + 3] = 0
    m[o + 4] = p[k + 6] * h
    m[o + 5] = p[k + 7] * h
    m[o + 6] = p[k + 8] * h
    m[o + 7] = 0
    m[o + 8] = p[k + 9] * rz
    m[o + 9] = p[k + 10] * rz
    m[o + 10] = p[k + 11] * rz
    m[o + 11] = 0
    m[o + 12] = x + p[k]
    m[o + 13] = y + p[k + 1]
    m[o + 14] = z + p[k + 2]
    m[o + 15] = 1
    this.ice.look.setXYZW(i, frost, crack, cover, p[k + 17])
    // the cold pours off its flanks, most while it is young
    if (Math.random() < this.dt * (0.8 + 2.4 * frost) * this.tier.share) this.vapour(m[o + 12] + rand(rx), m[o + 13] + h * Math.random() * 0.6, m[o + 14] + rand(rz), 0, 0, 0.55 + 0.5 * h, 1.9)
  }

  /** A crystal that has come loose: `t` seconds of falling away along (dx, dz), turning over. */
  private falling(p: Float32Array, k: number, x: number, y: number, z: number, t: number, dx: number, dz: number, speed: number, shrink: number, frost: number, crack: number, cover: number): void {
    if (this.iceN >= MAX.ice || shrink <= 0.01) return
    const i = this.iceN++
    const seed = p[k + 17]
    _m.makeBasis(_a.fromArray(p, k + 3), _b.fromArray(p, k + 6), _c.fromArray(p, k + 9))
    _m2.makeRotationAxis(_d.set(dz + 0.001, 0, -dx).normalize(), t * (1.2 + (seed % 1) * 2.2))
    _m.premultiply(_m2)
    _m.scale(_s.set(p[k + 12] * shrink, p[k + 13] * shrink, p[k + 14] * shrink))
    const drop = 5.5 * t * t
    _m.setPosition(x + p[k] + dx * speed * t, y + p[k + 1] - Math.min(drop, p[k + 13] * 0.55), z + p[k + 2] + dz * speed * t)
    _m.toArray(this.ice.mesh.instanceMatrix.array, i * 16)
    this.ice.look.setXYZW(i, frost, crack, cover, seed)
  }

  /** One strand of running water along the curve `_a`, `_b`, `_c`, `_d`. */
  private strand(seed: number, r0: number, r1: number, from: number, to: number, foam: number, alpha: number, speed: number, broken: number, wind = 0, turns = 0): void {
    if (to - from < 0.01 || alpha <= 0.01) return
    const b = this.strands
    const i = b.take()
    if (i < 0) return
    const long = (_a.distanceTo(_b) + _b.distanceTo(_c) + _c.distanceTo(_d) + _a.distanceTo(_d)) * 0.5
    b.set('iP0', i, _a.x, _a.y, _a.z, seed)
    b.set('iP1', i, _b.x, _b.y, _b.z, r0)
    b.set('iP2', i, _c.x, _c.y, _c.z, r1)
    b.set('iP3', i, _d.x, _d.y, _d.z, long)
    b.set('iF', i, from, to, foam, alpha)
    b.set('iS', i, speed, broken, wind, turns)
  }

  private ball(x: number, y: number, z: number, r: number, seed: number, wobble: number, foam: number, alpha: number, sx = 0, sy = 0, sz = 0): void {
    const i = this.orbs.take()
    if (i < 0) return
    this.orbs.set('iA', i, x, y, z, r)
    this.orbs.set('iB', i, seed, wobble, foam, alpha)
    this.orbs.set('iC', i, sx, sy, sz, 0)
  }

  // ---- happenings -----------------------------------------------------------------------------------------------

  /** Where something struck an ice wall: the nearest thing that was coming at it, else its middle. */
  private struckAt(w: BendThing, out: THREE.Vector3): THREE.Vector3 {
    const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw)
    let best = 9
    out.set(w.x, 1.2, w.z)
    for (const t of this.last) {
      if (t.side === w.side || t.phase === 'end') continue
      let x = t.x, z = t.z
      if (t.kind === 'jet' || t.kind === 'iceline') {
        x += Math.sin(t.yaw) * t.len
        z += Math.cos(t.yaw) * t.len
      }
      const dx = x - w.x, dz = z - w.z
      const along = dx * fx + dz * fz
      const across = dx * fz - dz * fx
      if (Math.abs(across) > w.half + 0.6 || Math.abs(along) > best) continue
      best = Math.abs(along)
      const side = along >= 0 ? 0.4 : -0.4
      const a = Math.max(-w.half, Math.min(w.half, across))
      out.set(w.x + a * fz + side * fx, t.kind === 'iceline' ? 0.6 : Math.max(0.4, t.y || 1), w.z - a * fx + side * fz)
    }
    return out
  }

  /** A wave ran into the cover whose middle is (x, z): that cover and how far ahead of the wave its face is, or null. */
  private barred(t: BendThing, x: number, z: number): { cover: BendThing; ahead: number } | null {
    const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw)
    const wide = t.half * 0.35 // (its side may have caught the end of a wall that its middle would pass)
    for (const c of this.last) {
      if (!STANDS.has(c.kind) || Math.abs(c.x - x) > 0.01 || Math.abs(c.z - z) > 0.01) continue
      const u = meets(c, t.x - fx, t.z - fz, t.x + fx * 4, t.z + fz * 4, wide)
      if (u >= 0) return { cover: c, ahead: Math.max(0.3, u * 5 - 1 + wide) }
    }
    return null
  }

  private find(kind: string, x: number, z: number): BendThing | null {
    let best: BendThing | null = null
    let d = 1.2
    for (const t of this.last) {
      if (t.kind !== kind) continue
      const e = Math.hypot(t.x - x, t.z - z)
      if (e < d) {
        d = e
        best = t
      }
    }
    return best
  }

  event(e: BendFx, bodies: BendBodies): void {
    if (e.el !== 'water') return
    if (e.kind === 'sign' && e.type !== 'hit' && e.type !== 'block') return // (bending-signature-visuals.ts)
    const g = surfaceAt(e.x, e.z)
    const y = g + e.y
    const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw)
    const lx = fz, lz = -fx
    switch (e.type) {
      case 'gather': {
        // drops start up off the grass all round; the ice moves also draw ribbons into the hands
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * TAU, d = 0.9 + Math.random() * 1.1
          const x = e.x + Math.sin(a) * d, z = e.z + Math.cos(a) * d
          this.drops(x, g + 0.1, z, -Math.sin(a) * 1.4, 3.6, -Math.cos(a) * 1.4, 0.4, 1, g, 5)
        }
        if (e.move === 'ice-wall' || e.move === 'ice-spikes' || e.move === 'frost-nova' || e.move === 'ice-prison') {
          for (let i = 0; i < 4; i++) {
            const a = e.yaw + (i % 2 ? 1 : -1) * (0.9 + (i >> 1) * 1.1)
            const f = this.feeds[this.nextFeed++ % MAX.feeds]
            const x = e.x + Math.sin(a) * 1.6, z = e.z + Math.cos(a) * 1.6
            Object.assign(f, { on: true, by: e.by, part: i % 2 ? 'handL' : 'handR', x, y: surfaceAt(x, z), z, side: i % 2 ? 1 : -1, t: -i * 0.04, life: 0.42, seed: Math.random() * 10 })
          }
        }
        return
      }
      case 'plant':
        this.drops(e.x, g + 0.08, e.z, 0, 2.2, 0, 1.6, 6, g, 4)
        this.spray(e.x, g + 0.1, e.z, 0, 0.8, 0, 1.8, 4, 0.36, 0.35)
        if (e.move === 'ice-spikes') this.lay(e.x + fx * 0.5, e.z + fz * 0.5, 1.4, 0, 0.8, 3)
        return
      case 'rise':
        for (let i = -3; i <= 3; i++) {
          const x = e.x + lx * i, z = e.z + lz * i
          const h = surfaceAt(x, z)
          this.drops(x, h + 0.1, z, fx * 0.6, 4.4, fz * 0.6, 1.6, 4, h)
          this.spray(x, h + 0.2, z, 0, 1.6, 0, 1.2, 2, 0.6, 0.45)
          this.kit.water.wetAt(x, z, 1.7)
        }
        return
      case 'freeze': {
        if (e.kind === 'icewall') {
          for (let i = 0; i < 9; i++) {
            const u = (i / 8) * 2 - 1
            const x = e.x + lx * u * e.size, z = e.z + lz * u * e.size
            this.lay(x + rand(0.2), z + rand(0.2), 1.7 + Math.random() * 0.5, 0, 0.95, 7.5, Math.abs(u) * 0.2)
          }
          for (let i = this.some(16); i > 0; i--) {
            const u = rand(e.size)
            this.kit.fx.glint(e.x + lx * u, g + 0.4 + Math.random() * 2.2, e.z + lz * u, rand(0.4), 0.3, rand(0.4), 0.3 + Math.random() * 0.5, 9 + Math.random() * 6)
          }
          for (let i = -2; i <= 2; i++) this.mist(e.x + lx * i * 1.3, g + 0.15, e.z + lz * i * 1.3, 0.5, 0.4, 2, 1.09, 0.9)
          return
        }
        // the ice closes round a fighter
        this.mist(e.x, g + 0.4, e.z, 0.5, 0.5, 6, 0.96, 0.8)
        this.spray(e.x, y, e.z, 0, 0.6, 0, 2.2, 8, 0.48, 0.35)
        for (let i = this.some(10); i > 0; i--) this.kit.fx.glint(e.x + rand(0.6), g + Math.random() * 1.9, e.z + rand(0.6), 0, 0.3, 0, 0.3 + Math.random() * 0.4, 9)
        this.lay(e.x, e.z, 2.3, 0, 0.95, 3.4)
        return
      }
      case 'launch':
        if (e.kind === 'jet') {
          this.spray(e.x, y, e.z, fx * 5, 0.3, fz * 5, 2.4, 9, 0.39, 0.25)
          this.drops(e.x, y, e.z, fx * 5, 1, fz * 5, 2.6, 8, g)
        } else if (e.kind === 'icewall') {
          // a wall is sent off: it tears loose along its whole foot
          for (let i = -3; i <= 3; i++) {
            const x = e.x + lx * i * 0.8, z = e.z + lz * i * 0.8
            const h = surfaceAt(x, z)
            this.spray(x, h + 0.2, z, fx * 3, 2.4, fz * 3, 1.8, 3, 0.8, 0.45)
            this.drops(x, h + 0.2, z, fx * 4, 3, fz * 4, 2, 4, h, 5)
          }
          this.mist(e.x, g + 0.2, e.z, 1.6, 0.5, 5, 1.1, 0.9)
        } else if (e.kind === 'whip') {
          this.drops(e.x, y, e.z, fx * 3, 1.4, fz * 3, 2.4, 8, g)
        } else if (e.kind === 'iceline') {
          this.spray(e.x, g + 0.2, e.z, fx * 2, 1.2, fz * 2, 1.6, 6, 0.54, 0.4)
          this.lay(e.x, e.z, 1.3, 0, 0.9, 3)
        } else if (e.kind === 'tide') {
          // the sphere comes down in front and becomes the wave
          const t = this.throws[this.nextThrow++ % MAX.throws]
          const x = e.x - fx * (SHAPE.tide.off - SHAPE.orb.off), z = e.z - fz * (SHAPE.tide.off - SHAPE.orb.off)
          Object.assign(t, { on: true, x, y: surfaceAt(x, z) + SHAPE.orb.y, z, vx: fx * 13, vy: -9, vz: fz * 13, sx: SHAPE.orb.r, t: 0, life: 0.2, floor: g, seed: 3 })
          for (let i = 0; i < 6; i++) {
            const a = rand(0.9)
            this.gout(x + rand(0.6), g + 2.4 + Math.random(), z + rand(0.6), Math.sin(e.yaw + a) * (6 + Math.random() * 5), 1 + rand(2), Math.cos(e.yaw + a) * (6 + Math.random() * 5), 0.09 + Math.random() * 0.06, g)
          }
          this.drops(x, g + 3, z, fx * 6, 1.5, fz * 6, 3.4, 26, g, 6)
          // spray torn off its skin all round (all thrown one way it hung in the air as a flock of dashes)
          const r = SHAPE.orb.r
          for (let i = 0; i < 12; i++) {
            const a = (i + Math.random()) * (TAU / 12), up = rand(0.8)
            const ox = Math.sin(a) * (1 - up * up * 0.5), oz = Math.cos(a) * (1 - up * up * 0.5)
            this.spray(x + ox * r * 0.85, g + 2.6 + up * r, z + oz * r * 0.85, fx * 5 + ox * 4, up * 4 - 1.5, fz * 5 + oz * 4, 1, 1, 0.9, 0.36)
          }
        }
        return
      case 'hit': {
        const big = e.kind === 'tide' ? 3 : e.kind === 'iceline' ? 1.6 : 0.7
        this.drops(e.x, y, e.z, fx * 2.5, 2.2, fz * 2.5, 2.6, 7 * big, g, 5)
        if (e.kind === 'jet') this.spray(e.x, y, e.z, fx * 2.5, 0.8, fz * 2.5, 2.8, 2, 0.5, 0.3)
        else this.crown(e.x - fx * 0.35, y, e.z - fz * 0.35, fx, fz, 5 + big, 6 * big, 0.8 + 0.25 * big, 0.36 + 0.05 * big)
        if (e.kind === 'tide') for (let i = 0; i < 9; i++) this.spray(e.x + rand(0.5), g + 0.8 + Math.random() * 1.2, e.z + rand(0.5), fx * 3, 7 + Math.random() * 4, fz * 3, 2, 1, 1.3, 0.6)
        for (let i = 0; i < Math.round(big * 2); i++) this.gout(e.x, y, e.z, fx * 3 + rand(4), 1.6 + Math.random() * 2.4, fz * 3 + rand(4), 0.06 + 0.02 * big, g)
        // ... and runs off the body
        for (let i = 0; i < 5 * big; i++) this.drops(e.x + rand(0.3), g + 0.5 + Math.random() * 1.2, e.z + rand(0.3), 0, -0.2, 0, 0.3, 1, g, 4)
        if (e.kind === 'iceline') {
          for (let i = 0; i < 5; i++) this.shard(e.x + rand(0.3), g + 0.5 + Math.random() * 0.6, e.z + rand(0.3), fx * 3 + rand(3), 2.5 + Math.random() * 2.5, fz * 3 + rand(3), 0.06, 0.24 + Math.random() * 0.2, g)
        }
        if (e.kind === 'tide') this.mist(e.x, g + 0.5, e.z, 0.7, 0.9, 6, 1.15, 0.8)
        if (e.kind !== 'jet' || Math.random() < 0.3) this.kit.water.wetAt(e.x, e.z, 0.9 + big * 0.3)
        return
      }
      case 'block': {
        // our ice took a blow and held: chips and a white bruise where it was struck
        const w = this.find('icewall', e.x, e.z)
        if (!w) return
        this.slot(w).hurt = 0
        const p = this.struckAt(w, _h)
        const py = surfaceAt(p.x, p.z) + p.y
        const dx = p.x - w.x, dz = p.z - w.z
        const out = dx * Math.sin(w.yaw) + dz * Math.cos(w.yaw) >= 0 ? 1 : -1
        const ox = Math.sin(w.yaw) * out, oz = Math.cos(w.yaw) * out
        for (let i = 0; i < Math.round(3 + e.size * 5); i++) this.shard(p.x + rand(0.3), py + rand(0.3), p.z + rand(0.3), ox * 3 + rand(2.4), 1.5 + Math.random() * 3, oz * 3 + rand(2.4), 0.05 + Math.random() * 0.03, 0.16 + Math.random() * 0.2, surfaceAt(p.x, p.z))
        this.mist(p.x, py - 0.2, p.z, 0.25, 0.3, 3, 0.7, 0.5)
        return
      }
      case 'splash': {
        if (e.kind === 'jet') {
          // against cover: the water fans out flat over its face
          this.drops(e.x - fx * 0.1, y, e.z - fz * 0.1, -fx * 2.2, 1.6, -fz * 2.2, 3, 5, g, 5)
          this.spray(e.x - fx * 0.15, y, e.z - fz * 0.15, -fx * 1.4, 0.6, -fz * 1.4, 3.4, 4, 0.45, 0.3)
          // some shoots straight up its face and over the top: whoever stands behind it sees that it is being struck
          this.spray(e.x - fx * 0.2, y + 0.4, e.z - fz * 0.2, fx * 0.4, 7.4, fz * 0.4, 1.3, 3, 0.9, 0.5)
          for (let i = 0; i < 2; i++) this.drops(e.x - fx * 0.2, y + 0.3, e.z - fz * 0.2, fx * 0.9, 7.6, fz * 0.9, 1.5, 4, g, 5)
          return
        }
        if (e.kind === 'tide') {
          const t = this.last.find((o) => o.kind === 'tide' && o.by === e.by && Math.hypot(o.x - e.x, o.z - e.z) > 0.01)
          const at = t ? this.barred(t, e.x, e.z) : null
          if (t && at) {
            // the wave has run into cover: the water climbs its face and comes over the top. Whoever stands behind it
            // gets rain, nothing comes through
            const through = t.phase !== 'end'
            if (!through) this.slot(t).stop = at.ahead
            const cx = t.x + fx * (at.ahead - 0.2), cz = t.z + fz * (at.ahead - 0.2)
            for (let i = 0; i < 12; i++) {
              const u = rand(t.half * 1.1)
              const x = cx + lx * u, z = cz + lz * u
              const h = surfaceAt(x, z)
              const on = through ? 5 : 1.6
              this.spray(x, h + at.cover.high * (0.75 + Math.random() * 0.3), z, fx * on, 6 + Math.random() * 3.5, fz * on, 1.8, 1, 1.25, 0.6)
              this.drops(x, h + at.cover.high, z, fx * (on + 1.2), 5.4, fz * (on + 1.2), 1.8, 4, h, 6)
              if (i % 2) this.spray(x, h + 0.6 + Math.random(), z, -fx * 2.4, 3, -fz * 2.4, 3.4, 1, 1.1, 0.45)
              if (i % 3 === 0) this.gout(x, h + at.cover.high * 0.95, z, fx * on + rand(3), 5 + Math.random() * 3, fz * on + rand(3), 0.07 + Math.random() * 0.05, h)
            }
            return
          }
        }
        const big = e.kind === 'icewall' ? 1.6 : e.kind === 'orb' ? 2 : e.kind === 'tide' ? 2.2 : 0.6
        const wide = e.kind === 'icewall' ? e.size : e.kind === 'tide' ? 1.7 : 0.4
        for (let i = 0; i < Math.round(big * 5); i++) {
          const u = rand(wide)
          const x = e.x + lx * u, z = e.z + lz * u
          const h = surfaceAt(x, z)
          const top = h + Math.max(0.3, e.y) * (0.6 + Math.random() * 0.8)
          this.drops(x, top, z, fx * 1.6, 2.4 + big * 0.7, fz * 1.6, 2.4, 6, h, 6)
          this.spray(x, h + 0.5, z, fx * 1.4, 1.6, fz * 1.4, 2.4, 2, 0.78, 0.5)
          if (i % 2) this.gout(x, top, z, rand(4) + fx * 2, 2 + Math.random() * 2.6, rand(4) + fz * 2, 0.07 + Math.random() * 0.05, h)
          if (i % 3 === 0) {
            this.lay(x, z, 1.4 + Math.random() * 0.9, 1, 0.8, 1.6)
            this.kit.water.wetAt(x, z, 1.8)
          }
        }
        if (e.kind === 'icewall') {
          // it comes down along its whole length
          for (let i = -2; i <= 2; i++) {
            const x = e.x + lx * i * 1.45, z = e.z + lz * i * 1.45
            this.lay(x + rand(0.2), z + rand(0.2), 2 + Math.random() * 0.6, 1, 0.85, 2.2, 0.2 + Math.random() * 0.15)
            this.mist(x, g + 0.2, z, 0.6, 0.6, 1.4, 1.2, 1)
          }
          return
        }
        this.mist(e.x, g + 0.4, e.z, wide * 0.7, 0.9, big * 4, 1.28, 1.1)
        return
      }
      case 'shatter': {
        if (e.kind === 'prison') {
          // it lets go quietly: water runs down and a few splinters drop
          for (let i = 0; i < 18; i++) this.drops(e.x + rand(0.6), g + 0.4 + Math.random() * 1.3, e.z + rand(0.6), 0, 0.3, 0, 0.5, 1, g, 5)
          this.kit.water.wetAt(e.x, e.z, 1.5)
          return
        }
        if (e.kind === 'icewall') {
          for (let i = 0; i < 26; i++) {
            const u = rand(e.size)
            const x = e.x + lx * u, z = e.z + lz * u
            const h = surfaceAt(x, z)
            const out = Math.random() < 0.5 ? 1 : -1
            this.shard(x, h + 0.4 + Math.random() * 1.9, z, fx * out * (1 + Math.random() * 3) + rand(1.2), 0.5 + Math.random() * 3, fz * out * (1 + Math.random() * 3) + rand(1.2), 0.06 + Math.random() * 0.08, 0.25 + Math.random() * 0.5, h)
          }
          for (let i = -2; i <= 2; i++) this.mist(e.x + lx * i * 1.4, g + 0.3, e.z + lz * i * 1.4, 0.7, 0.5, 3, 1.22, 0.9)
          for (let i = this.some(18); i > 0; i--) {
            const u = rand(e.size)
            this.kit.fx.glint(e.x + lx * u, g + Math.random() * 2.6, e.z + lz * u, rand(1), rand(0.5), rand(1), 0.3 + Math.random() * 0.7, 9 + Math.random() * 5)
          }
          return
        }
        // a running line lets go: see `drawLine` for the spikes themselves
        for (let i = this.some(8); i > 0; i--) {
          const u = rand(5)
          this.kit.fx.glint(e.x + fx * u, g + Math.random(), e.z + fz * u, rand(0.6), 0.2, rand(0.6), 0.3 + Math.random() * 0.5, 8)
        }
        return
      }
      case 'crack': {
        for (const t of this.last) if (t.kind === 'prison' && t.on === e.by) this.slot(t).crack = 1
        if (!bodies.part(e.by, 'chest', _h)) _h.set(e.x, y, e.z)
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * TAU
          this.shard(_h.x + Math.sin(a) * 0.5, _h.y + rand(0.4), _h.z + Math.cos(a) * 0.5, Math.sin(a) * 2.4, 1.4 + Math.random() * 1.6, Math.cos(a) * 2.4, 0.04, 0.16 + Math.random() * 0.14, g)
        }
        this.mist(_h.x, _h.y, _h.z, 0.4, 0.2, 3, 0.64, 0.45)
        return
      }
      case 'burst': {
        let ice = false
        for (const t of this.last) {
          if (t.kind !== 'prison' || t.on !== e.by) continue
          this.slot(t).burst = true
          ice = true
        }
        // sent twice when there was ice to burst: the second is the body's own push of water
        const own = e.size > 1.1
        const n = own ? 14 : 40
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rand(0.2)
          const v = 5 + Math.random() * 5
          const s = Math.sin(a), c = Math.cos(a)
          if (!own || ice) this.shard(e.x + s * 0.45, g + 0.3 + Math.random() * 1.3, e.z + c * 0.45, s * v * 1.15, 1.8 + Math.random() * 5.2, c * v * 1.15, 0.05 + Math.random() * 0.11, 0.22 + Math.random() ** 2 * 0.7, g)
          if (own) this.gout(e.x + s * 0.4, g + 0.9, e.z + c * 0.4, s * v * 0.9, 1.4 + Math.random() * 2, c * v * 0.9, 0.06, g)
          this.drops(e.x + s * 0.4, g + 0.9, e.z + c * 0.4, s * v * 0.7, 2.4, c * v * 0.7, 1.4, 2, g, 5)
          this.spray(e.x + s * 0.5, g + 0.7, e.z + c * 0.5, s * v * 0.9, 0.7, c * v * 0.9, 0.8, 1, 0.72, 0.4)
        }
        // the frost it was wrapped in goes up as glittering dust
        for (let i = this.some(ice ? 26 : 8); i > 0; i--) {
          const a = Math.random() * TAU, v = 1 + Math.random() * 3.4
          this.kit.fx.glint(e.x + Math.sin(a) * 0.5, g + 0.3 + Math.random() * 1.6, e.z + Math.cos(a) * 0.5, Math.sin(a) * v, 0.6 + Math.random() * 1.8, Math.cos(a) * v, 0.4 + Math.random() * 0.8, 8 + Math.random() * 7)
        }
        this.mist(e.x, g + 0.4, e.z, 0.8, 0.8, 8, 1.4, 1)
        this.lay(e.x, e.z, 2.8, 0, 0.9, 2.6)
        this.kit.water.wetAt(e.x, e.z, 2.4)
        return
      }
      default:
    }
  }

  // ---- drawing each kind ------------------------------------------------------------------------------------------

  /** A ribbon off the grass at (x, z) into the spot `_h`, `k` of the way through its run. */
  private ribbon(x: number, z: number, side: number, k: number, seed: number, r: number): void {
    const g = surfaceAt(x, z)
    _a.set(x, g + 0.02, z)
    _d.copy(_h)
    const dx = _d.x - x, dz = _d.z - z
    const h = _d.y - g
    // up off the ground first, then round and in
    _b.set(x + dx * 0.05 - dz * 0.45 * side, g + h * 0.55, z + dz * 0.05 + dx * 0.45 * side)
    _c.set(x + dx * 0.72 - dz * 0.4 * side, g + h * 1.2, z + dz * 0.72 + dx * 0.4 * side)
    const from = smooth(0.38, 1, k), to = smooth(0, 0.62, k)
    this.strand(seed, r * 0.5, r * 0.85, from, to, 0.5, 1, 6, 0.2)
    this.strand(seed + 4.7, r * 0.25, r * 0.4, from, to * 0.98, 0.8, 1, 6, 0.3, r * 1.1, 1.7)
    // drops come off it all the way
    if (to - from > 0.05 && Math.random() < 0.5) {
      const u = from + (to - from) * Math.random()
      const q = 1 - u
      const b0 = q * q * q, b1 = 3 * q * q * u, b2 = 3 * q * u * u, b3 = u * u * u
      this.drops(_a.x * b0 + _b.x * b1 + _c.x * b2 + _d.x * b3, _a.y * b0 + _b.y * b1 + _c.y * b2 + _d.y * b3, _a.z * b0 + _b.z * b1 + _c.z * b2 + _d.z * b3, dx * 0.8, 1.2, dz * 0.8, 0.7, 1, g, 4)
    }
  }

  private drawPull(t: BendThing, bodies: BendBodies): void {
    const e = endShare(t)
    // held between the two hands while they are close, else in the hand that is further back
    if (!bodies.part(t.by, 'handR', _h)) _h.set(t.x, surfaceAt(t.x, t.z) + t.y, t.z)
    if (bodies.part(t.by, 'handL', _e) && _e.distanceTo(_h) < 0.55) _h.add(_e).multiplyScalar(0.5)
    const grow = smooth(0.05, 0.36, t.t)
    if (e < 1) {
      for (let i = 0; i < 3; i++) {
        const run = t.t / 0.36 + i * 0.3 - 0.05
        if (run < 0) continue
        const n = Math.floor(run)
        const a = t.yaw + PULL_FROM[i] + n * 0.7
        const d = 1.5 + ((i * 7 + n * 3) % 5) * 0.12
        this.ribbon(t.x + Math.sin(a) * d, t.z + Math.cos(a) * d, i % 2 ? 1 : -1, run - n, (t.seed % 97) + i * 2.3 + n, 0.085 * (1 - e))
      }
    }
    const r = t.r * 0.72 * grow * (1 - e)
    if (r > 0.02) this.ball(_h.x, _h.y, _h.z, r, t.seed % 13, 0.26, 0.68, 1)
  }

  private drawJet(t: BendThing, s: Slot, bodies: BendBodies, dt: number): void {
    const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw)
    if (!s.phase) {
      // the hand that is thrown out in front is the one the water leaves
      const l = bodies.part(t.by, 'handL', _a) ? (_a.x - t.x) * fx + (_a.z - t.z) * fz : -9
      const r = bodies.part(t.by, 'handR', _a) ? (_a.x - t.x) * fx + (_a.z - t.z) * fz : -9
      s.hand = r > l + 0.05 ? 'handR' : 'handL'
    }
    const ex = t.x + fx * t.len, ez = t.z + fz * t.len
    const gy = surfaceAt(ex, ez)
    if (!bodies.part(t.by, s.hand, _h)) _h.set(t.x, surfaceAt(t.x, t.z) + t.y, t.z)
    const sx = _h.x + fx * 0.06, sy = _h.y, sz = _h.z + fz * 0.06
    const ey = gy + t.y
    const e = endShare(t)
    const from = e * 0.9
    const long = Math.hypot(ex - sx, ey - sy, ez - sz)
    straight(sx, sy, sz, ex, ey, ez)
    this.strand(t.seed % 17, 0.11, t.r * 1.18, from, 1, 0.5, 1 - e * 0.4, 34, 0.04 + e * 0.9)
    for (let i = 0; i < this.tier.sheath; i++) {
      straight(sx, sy, sz, ex, ey, ez)
      this.strand((t.seed % 17) + i * 3.1, 0.05, t.r * 0.46, from, 1, 0.72, 1 - e, 34, 0.14 + e * 0.75, t.r * 0.95, long * (i % 2 ? -0.42 : 0.5))
    }
    this.shade((sx + ex) / 2, (sz + ez) / 2, t.y, t.yaw, 0.55, long * (1 - from), 0.32 * (1 - e))
    const running = t.phase !== 'end'
    // struck: it no longer gets longer although it has not reached its full range. (Several ticks may have gone by
    // since the last picture, and the jet may be younger than that: only its own time counts, or it would seem to
    // strike something in the very palm it leaves)
    const held = running && t.len < SHAPE.jet.range - 0.05 && t.len < s.mark + SHAPE.jet.speed * Math.min(dt, t.t) * 0.5
    s.mark = t.len
    if (held && s.n === 0) {
      // the moment it strikes
      s.n = 1
      this.crown(ex - fx * 0.12, ey, ez - fz * 0.12, fx, fz, 8, 9, 1, 0.38)
      this.drops(ex, ey, ez, -fx * 2.5, 1.5, -fz * 2.5, 5, 24, gy, 6)
      this.mist(ex - fx * 0.3, ey - 0.3, ez - fz * 0.3, 0.3, 0.4, 4, 1, 0.7)
    }
    if (!running) return
    // the head: white churning water where it strikes, a ragged nose while it runs
    if (held) this.ball(ex - fx * 0.05, ey, ez - fz * 0.05, 0.27 * (t.boost?.size ?? 1), t.seed % 13, 0.42, 0.9, 1)
    else this.ball(ex - fx * 0.05, ey, ez - fz * 0.05, 0.19 * (t.boost?.size ?? 1), t.seed % 13, 0.42, 0.85, 1, fx * 0.9, 0, fz * 0.9)
    s.owed += dt * 60
    while (s.owed >= 1) {
      s.owed--
      // fine spray peels off the column
      const u = Math.random() * long
      const x = sx + fx * u, y = sy + (ey - sy) * (u / Math.max(0.1, long)), z = sz + fz * u
      const g = surfaceAt(x, z)
      this.spray(x, y, z, fx * 13, 0.4, fz * 13, 2, 1.7, 0.46, 0.26)
      // the fog it leaves hanging along its line
      if (Math.random() < 0.16) this.mist(x, y - 0.35, z, 0.15, 0.1, 1, 0.75, 0.55)
      this.drops(x, y, z, fx * 9, 0.6, fz * 9, 1.5, 0.8, g, 4)
      if (held) {
        this.crown(ex - fx * 0.12, ey, ez - fz * 0.12, fx, fz, 7, 1.1, 0.8, 0.3)
        this.drops(ex, ey, ez, -fx * 2.4, 1.2, -fz * 2.4, 3.6, 1.6, gy, 5)
      } else this.spray(ex, ey, ez, fx * 16, 0.4, fz * 16, 3, 0.8, 0.5, 0.2)
    }
  }

  /** The whip: from the hand out along the way it points, its end trailing behind the swing in a long curve. */
  private drawWhip(t: BendThing, s: Slot, bodies: BendBodies, dt: number): void {
    const back = t.n ? 1 : -1 // the side its end hangs behind on (+ = to the left of the way it points)
    const live = clamp01(t.t / SHAPE.whip.swing)
    const e = endShare(t)
    if (!s.phase) s.hand = t.n ? 'handL' : 'handR'
    if (!bodies.part(t.by, s.hand, _h)) _h.set(t.x, surfaceAt(t.x, t.z) + t.y, t.z)
    const sx = _h.x, sy = _h.y, sz = _h.z
    const reach = t.len * (0.55 + 0.45 * smooth(0, 0.35, live))
    const trail = 1.15 * (1 - live * 0.55)
    const at = (u: number, lag: number, out: THREE.Vector3, up: number): THREE.Vector3 => {
      const a = t.yaw + back * lag
      const x = t.x + Math.sin(a) * reach * u, z = t.z + Math.cos(a) * reach * u
      return out.set(x, surfaceAt(x, z) + up, z)
    }
    const lay = (): void => {
      _a.set(sx, sy, sz)
      at(0.42, trail * 0.12, _b, t.y + 0.5)
      at(0.78, trail * 0.45, _c, t.y + 0.25)
      at(1, trail, _d, t.y - 0.15)
    }
    const big = (t.power > 1 ? 1.35 : 1) * (t.boost?.size ?? 1)
    lay()
    this.strand(t.seed % 17, 0.13 * big, 0.05, e * 0.8, 1, 0.5, 1 - e * 0.5, 22, 0.05 + e * 0.9)
    lay()
    this.strand((t.seed % 17) + 4.2, 0.05, 0.09 * big, e * 0.8, 1, 0.8, 1 - e, 26, 0.3 + e * 0.6, 0.14, 2)
    at(1, trail, _d, t.y - 0.15)
    const x = _d.x, y = _d.y, z = _d.z
    const a = t.yaw + back * trail + (-back * Math.PI) / 2
    s.owed += dt * 110
    while (s.owed >= 1) {
      s.owed--
      const u = 0.45 + Math.random() * 0.55
      const px = sx + (x - sx) * u, py = sy + (y - sy) * u, pz = sz + (z - sz) * u
      const g = surfaceAt(px, pz)
      this.drops(px, py, pz, Math.sin(a) * 6, 1, Math.cos(a) * 6, 1.6, 1, g, 5)
      if (Math.random() < 0.5) this.spray(x, y, z, Math.sin(a) * 7, 0.6, Math.cos(a) * 7, 1.8, 1, 0.55, 0.28)
    }
  }

  private drawWall(t: BendThing, s: Slot, dt: number): void {
    const wet = t.move === 'water-wall'
    const flung = t.vx !== 0 || t.vz !== 0
    // (the crystals are laid where the wall came up; sent off, they all go along with it)
    const ox = t.x - s.atX, oz = t.z - s.atZ
    if (t.phase === 'live' && !s.ice && !wet) {
      s.ice = true
      s.iceT = 0
    }
    if (s.ice) s.iceT += dt
    s.hurt += dt
    const e = endShare(t)
    const front = s.ice ? (s.iceT / 0.2) * 1.12 : 0
    // water: the sheet that sweeps up, until the ice has run out to its ends
    if (flung) {
      // it ploughs a furrow of spray and mist along its foot
      s.owed += dt * 60
      const sn = Math.sin(t.yaw), cs = Math.cos(t.yaw)
      while (s.owed >= 1) {
        s.owed--
        const u = rand(t.half)
        const x = t.x + u * cs, z = t.z - u * sn
        const h = surfaceAt(x, z)
        this.spray(x, h + 0.2, z, t.vx * 0.35, 2.6, t.vz * 0.35, 1.6, 1, 0.8, 0.4)
        this.drops(x, h + (wet ? t.high : 0.4), z, t.vx * 0.5, 2, t.vz * 0.5, 1.4, 1, h, 5)
        if (Math.random() < 0.12) this.lay(x, z, 1.5, wet ? 1 : 0, 0.8, 1.8)
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 3) * 2 - 1
        s.g[i] = surfaceAt(t.x + a * t.half * Math.cos(t.yaw), t.z - a * t.half * Math.sin(t.yaw))
      }
    }
    if (!s.ice || (front < 1.12 && t.phase !== 'end')) {
      const up = t.phase === 'end' ? 1 : riseShare(t)
      const i = this.sheets.take()
      if (i >= 0) {
        this.sheets.set('iA', i, t.x, 0, t.z, t.yaw)
        this.sheets.set('iB', i, t.half * 1.02, t.high * (0.55 + 0.45 * up) * (wet && t.phase === 'live' ? 0.72 + (0.28 * t.hp) / t.maxHp : 1) * (1 - e) ** 2 * 1.04, 1, t.seed % 11)
        this.sheets.set('iC', i, 0, 0, 1 + 0.5 * e, 1 - smooth(0.2, 0.95, e))
        this.sheets.set('iD', i, 0.12 + 1.35 * clamp01(t.t / 0.3), front, 7 + e * 6, 0.8)
        this.sheets.set('iG', i, s.g[0], s.g[1], s.g[2], s.g[3])
        this.shade(t.x, t.z, 0.6, t.yaw, t.half * 2.1 * clamp01(0.3 + t.t / 0.3), 2.2, 0.4 * up * (1 - e) * (1 - clamp01(front)))
      }
      if (t.phase === 'rise') {
        s.owed += dt * 150
        const sn = Math.sin(t.yaw), cs = Math.cos(t.yaw)
        while (s.owed >= 1) {
          s.owed--
          const u = rand(clamp01(0.1 + t.t / 0.3)) // no further out than it has come up
          const x = t.x + u * t.half * cs + sn * 0.4, z = t.z - u * t.half * sn + cs * 0.4
          const h = surfaceAt(x, z)
          this.drops(x, h + t.high * up * 0.95, z, sn * 1.6, 1.2, cs * 1.6, 1.1, 1, h, 5)
          if (Math.random() < 0.5) this.spray(x, h + t.high * up * 0.95, z, sn * 1.2, 1.2, cs * 1.2, 0.9, 1, 0.7, 0.4)
        }
      }
    }
    if (!s.ice) return
    const lost = 1 - t.hp / t.maxHp
    const young = 1 - smooth(0.1, 0.9, s.iceT)
    const bruise = 1 - smooth(0, 0.35, s.hurt)
    for (let i = 0; i < s.n; i++) {
      const k = i * P
      const p = s.pieces
      const since = s.iceT - p[k + 15] * 0.18
      if (since <= 0) continue
      const frost = Math.max(young * 0.55, bruise * 0.45) + 0.05
      const crack = clamp01(lost * 1.05 + (t.phase === 'end' ? 0.5 : 0))
      if (t.phase === 'end') {
        const away = i % 2 ? 1 : -1
        const sn = Math.sin(t.yaw) * away, cs = Math.cos(t.yaw) * away
        this.falling(p, k, ox, 0, oz, Math.max(0, t.pt - (p[k + 17] % 1) * 0.12), sn, cs, 1.1, (s.lost[i] ? 0.5 : 0.92) * (1 - smooth(0.35, 0.95, e)), frost + 0.2, crack, 0.8)
        continue
      }
      const gone = p[k + 16] < lost
      if (gone && !s.lost[i]) {
        // its top half breaks off
        s.lost[i] = 1
        const h = p[k + 13] * 0.7
        const x = p[k] + p[k + 6] * h + ox, y = p[k + 1] + p[k + 7] * h, z = p[k + 2] + p[k + 8] * h + oz
        const g = surfaceAt(x, z)
        for (let q = 0; q < 3; q++) this.shard(x + rand(0.2), y + rand(0.3), z + rand(0.2), rand(2.4), 0.8 + Math.random() * 2, rand(2.4), p[k + 12] * (0.3 + Math.random() * 0.3), p[k + 13] * (0.12 + Math.random() * 0.16), g)
      }
      this.crystal(p, k, ox, 0, oz, spring(clamp01(0.45 + since / 0.16)) * (gone ? 0.56 : 1), 1, frost, crack, 0.66)
    }
  }

  private drawLine(t: BendThing, s: Slot): void {
    const v = SHAPE.iceline.speed
    const run = t.len / v + (t.phase === 'rise' ? 0 : t.phase === 'live' ? t.pt : SHAPE.iceline.hold + t.pt)
    const e = endShare(t)
    const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw)
    const p = s.pieces
    if (t.phase === 'end' && s.phase !== 'end') {
      // each one snaps: half of them send a splinter up
      for (let i = 0; i < s.n; i += 2) {
        const k = i * P
        if (p[k + 15] * v > t.len + 0.4) continue
        const h = p[k + 13] * 0.6
        this.shard(p[k] + p[k + 6] * h, p[k + 1] + p[k + 7] * h, p[k + 2] + p[k + 8] * h, rand(1.8) + fx, 1 + Math.random() * 2, rand(1.8) + fz, p[k + 12] * 0.6, p[k + 13] * 0.36, p[k + 1])
      }
    }
    for (let i = 0; i < s.n; i++) {
      const k = i * P
      if (p[k + 15] * v > t.len + 0.35) continue // the front never got here
      const since = run - p[k + 15]
      if (since <= 0) continue
      const young = 1 - smooth(0.05, 0.6, since)
      if (t.phase === 'end') {
        // (it goes over the way it leans)
        const lean = Math.hypot(p[k + 6], p[k + 8]) || 1
        this.falling(p, k, 0, 0, 0, Math.max(0, t.pt - (p[k + 17] % 1) * 0.1), p[k + 6] / lean, p[k + 8] / lean, 0.3, 0.85 * (1 - smooth(0.3, 0.9, e)), 0.5, 0.8, 0.8)
        continue
      }
      this.crystal(p, k, 0, 0, 0, spring(clamp01(since / 0.1)), 0.6 + 0.4 * clamp01(since / 0.08), 0.04 + 0.5 * young, 0, 0.66)
    }
    if (t.phase === 'rise') {
      // the ground whitens and smokes as the front goes over it
      while (s.mark < t.len) {
        s.mark += 0.85
        const x = t.x + fx * s.mark + rand(0.15), z = t.z + fz * s.mark + rand(0.15)
        const g = surfaceAt(x, z)
        this.lay(x, z, 1.35 + Math.random() * 0.5, 0, 0.9, 2.6)
        this.mist(x, g + 0.1, z, 0.35, 0.25, 1.2, 0.95, 1)
        // each one that breaks through throws chips of ice ahead of it
        if (Math.random() < 0.7) this.shard(x, g + 0.3, z, fx * 3.4 + rand(2), 2.4 + Math.random() * 2.6, fz * 3.4 + rand(2), 0.05 + Math.random() * 0.04, 0.18 + Math.random() * 0.26, g)
        this.drops(x, g + 0.15, z, fx * 2.4, 2.4, fz * 2.4, 1.3, 1.6, g, 4)
      }
    }
  }

  private drawOrb(t: BendThing, dt: number, time: number, s: Slot): void {
    const grow = riseShare(t)
    const e = endShare(t)
    const g = surfaceAt(t.x, t.z)
    const y = g + t.y - e * e * 2.4
    const r = t.r * (0.12 + 0.88 * grow) * (1 - e * 0.7)
    // tons of water held up: it sways and rolls on itself
    const x = t.x + Math.sin(time * 5.1) * 0.05, z = t.z + Math.cos(time * 4.3) * 0.05
    this.ball(x, y, z, r, t.seed % 13, 0.15 + 0.06 * (1 - grow) + e * 0.3, 0.45, 1 - smooth(0.5, 1, e))
    this.shade(x, z, t.y - e * e * 2.4, sunway(), r * 2.5, r * 3, 0.5 * grow * (1 - e))
    if (t.phase === 'end') return
    const n = this.tier.streams
    for (let i = 0; i < n; i++) {
      // slugs of water on their way up, winding round the caster into the sphere from below, each at its own pace
      const run = t.t / (0.36 + (i % 3) * 0.06) + i * 0.37
      const lap = Math.floor(run)
      const k = run - lap
      if (lap < 1 && t.t < k * 0.4) continue
      const a = t.yaw + (i / n) * TAU + lap * 2.1
      const d = 1.15 + ((i * 5 + lap * 3) % 7) * 0.12
      _a.set(t.x + Math.sin(a) * d, 0, t.z + Math.cos(a) * d)
      _a.y = surfaceAt(_a.x, _a.z) + 0.02
      _b.set(t.x + Math.sin(a + 0.7) * d * 1.05, g + 0.8, t.z + Math.cos(a + 0.7) * d * 1.05)
      _c.set(t.x + Math.sin(a + 1.6) * (r * 0.75 + 0.45), y - r * 1.05, t.z + Math.cos(a + 1.6) * (r * 0.75 + 0.45))
      _d.set(x + Math.sin(a + 2.2) * r * 0.6, y - r * 0.55, z + Math.cos(a + 2.2) * r * 0.6)
      // (short ones: a stream that reaches from the grass to the sphere stands under it like a leg)
      const len = 0.44 + ((i * 3 + lap) % 5) * 0.06
      const to = k * (1 + len)
      this.strand(i * 2.7 + lap, 0.03, 0.085, Math.max(0, to - len), Math.min(1, to), 0.6, 1, 5, 0.3)
    }
    s.owed += dt * 160
    while (s.owed >= 1) {
      s.owed--
      const a = Math.random() * TAU
      const sn = Math.sin(a), cs = Math.cos(a)
      if (Math.random() < 0.72) {
        // it rains upward: drops torn out of the grass all round, bending in under the sphere
        const d = 0.9 + Math.random() * 1.3
        const px = t.x + sn * d, pz = t.z + cs * d
        this.specks.add(SPECK.drop, this.clock, px, surfaceAt(px, pz) + 0.05, pz, -sn * d * 1.7 + cs * 1.6, 7.4 + rand(0.7), -cs * d * 1.7 - sn * 1.6, 0.018 + Math.random() ** 3 * 0.05, 0.4 + Math.random() * 0.08, g)
        continue
      }
      // torn off the rolling skin
      const q = rand(1)
      const c = Math.sqrt(1 - q * q)
      const px = x + sn * c * r, pz = z + cs * c * r
      this.drops(px, y + q * r, pz, cs * 2 + sn, 0.8, -sn * 2 + cs, 0.8, 1, g, 5)
      if (Math.random() < 0.35) this.spray(px, y + q * r * 0.8, pz, cs * 3.4 + sn, 0.6, -sn * 3.4 + cs, 0.8, 1, 0.5, 0.4)
    }
  }

  private drawTide(t: BendThing, s: Slot, dt: number): void {
    const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw)
    const swell = tideSwell(t)
    const e = endShare(t)
    const h = t.high * swell
    const i = this.sheets.take()
    if (i >= 0 && h > 0.03) {
      // a hump at first, then its lip is thrown out; it falls in on itself at the end
      const flat = t.phase === 'end' ? smooth(0, 0.5, e) : 1 - smooth(0.02, 0.24, t.t)
      this.sheets.set('iA', i, t.x, 0, t.z, t.yaw)
      this.sheets.set('iB', i, t.half * (1 + e * 0.35), h, t.deep * (1 + e * (s.stop < 9 ? 0.05 : 0.5)), t.seed % 11)
      this.sheets.set('iC', i, 1 - flat, flat, 1 + 0.55 * smooth(0, 0.4, e), 1 - smooth(0.12, 0.92, e))
      this.sheets.set('iD', i, 9, 0, 8, 1)
      for (let q = 0; q < 4; q++) {
        const a = (q / 3) * 2 - 1
        s.g[q] = surfaceAt(t.x + a * t.half * fz, t.z - a * t.half * fx)
      }
      this.sheets.set('iG', i, s.g[0], s.g[1], s.g[2], s.g[3])
      this.shade(t.x, t.z, h * 0.3, t.yaw, t.half * 2.5, 3.6, 0.5 * swell * (1 - e))
    } else if (i >= 0) this.sheets.count--
    if (t.phase === 'end') {
      if (s.phase !== 'end') {
        // it breaks: water thrown up along its whole front, then it falls in on itself. Stopped by cover, it is thrown
        // up its face and back
        const held = s.stop < 9
        const front = held ? Math.min(1.1, s.stop - 0.35) : 1.1
        const on = held ? -1 : 1
        for (let q = 0; q < 26; q++) {
          const u = rand(t.half)
          const x = t.x + fz * u + fx * front, z = t.z - fx * u + fz * front
          const g = surfaceAt(x, z)
          this.spray(x, g + 0.4 + Math.random() * h * 0.6, z, fx * 2.2 * on, 5.5 + Math.random() * 3, fz * 2.2 * on, 2, 1, 1.5, 0.7)
          if (q % 3 === 0) this.gout(x, g + h * 0.7, z, fx * 3 * on + rand(2.4), 3 + Math.random() * 3, fz * 3 * on + rand(2.4), 0.08 + Math.random() * 0.05, g)
          if (q % 5 === 0) this.lay(x + rand(0.5) - (held ? fx : 0), z + rand(0.5) - (held ? fz : 0), 1.8 + Math.random() * 0.8, 1, 0.85, 2)
        }
        for (let q = this.some(34); q > 0; q--) {
          const u = rand(t.half)
          const x = t.x + fz * u + fx * front, z = t.z - fx * u + fz * front
          this.drops(x, surfaceAt(x, z) + h * (0.4 + Math.random() * 0.6), z, fx * 3 * on, 4 + Math.random() * 4, fz * 3 * on, 2.6, 1, surfaceAt(x, z), 7)
        }
        this.mist(t.x + fx * (held ? 0 : 1), surfaceAt(t.x, t.z) + 0.6, t.z + fz * (held ? 0 : 1), t.half * 0.7, 1, 9, 1.7, 1.2)
      }
      return
    }
    // spray streams back off the lip, the foot churns, foam and wet grass stay behind
    s.owed += dt * 170
    while (s.owed >= 1) {
      s.owed--
      const u = rand(t.half * 0.95)
      const x = t.x + fz * u, z = t.z - fx * u
      const g = surfaceAt(x, z)
      const lift = h * (1 - 0.3 * Math.abs(u / t.half) ** 4)
      const pick = Math.random()
      if (pick < 0.16) {
        const out = u < 0 ? -1 : 1
        const ex = t.x + fz * t.half * 0.9 * out, ez = t.z - fx * t.half * 0.9 * out
        this.spray(ex + fx * rand(0.6), g + Math.random() * h * 0.5, ez + fz * rand(0.6), t.vx * 0.7 + fz * out * 3.5, 3, t.vz * 0.7 - fx * out * 3.5, 1.2, 1.6, 1.1, 0.45)
      } else if (pick < 0.38) this.drops(x + fx * 0.8, g + lift, z + fz * 0.8, t.vx * 0.6, 2.4, t.vz * 0.6, 1.8, 1.6, g, 7)
      else if (pick < 0.68) this.spray(x + fx * 0.7, g + lift * (0.92 + Math.random() * 0.12), z + fz * 0.7, t.vx * 0.85, 2.6, t.vz * 0.85, 1.6, 1.4, 1, 0.5)
      else this.spray(x + fx * 1.1, g + 0.2, z + fz * 1.1, t.vx * 1.1, 2.4, t.vz * 1.1, 1.8, 1.2, 0.9, 0.4)
    }
    if (t.len - s.mark > 0.8) {
      s.mark = t.len
      const u = rand(1.1)
      this.lay(t.x - fx * 1.5 + fz * u, t.z - fz * 1.5 - fx * u, 1.9 + Math.random() * 0.8, 1, 0.85, 1.5)
      this.kit.water.wetAt(t.x - fx + fz * u * 0.6, t.z - fz - fx * u * 0.6, 2.6)
    }
  }

  private drawPrison(t: BendThing, s: Slot): void {
    const g = surfaceAt(t.x, t.z) + t.y
    const e = endShare(t)
    const p = s.pieces
    for (let i = 0; i < s.n; i++) {
      const k = i * P
      const young = 1 - smooth(0.1, 0.7, t.t)
      if (t.phase === 'end') {
        const a = Math.atan2(p[k], p[k + 2])
        if (s.burst) this.falling(p, k, t.x, g + 0.2, t.z, t.pt, Math.sin(a), Math.cos(a), 5.5, 0.75 * (1 - smooth(0.4, 1, e)), 0.5, 1, 0.7)
        else this.crystal(p, k, t.x, g, t.z, 1 - smooth(0, 0.95, e), 1 - e * 0.5, 0.2, s.crack, 0.55 * (1 - e * 0.6))
        continue
      }
      const since = t.t - p[k + 15] * 0.14
      if (since <= 0) continue
      this.crystal(p, k, t.x, g, t.z, spring(clamp01(since / 0.12)), 0.7 + 0.3 * clamp01(since / 0.1), 0.06 + 0.7 * young, s.crack, 0.42)
    }
  }

  // ---- each tick --------------------------------------------------------------------------------------------------

  sync(things: readonly BendThing[], bodies: BendBodies, dt: number, time: number): void {
    this.now = time
    this.tick++
    this.last = things
    this.clock = time % 600
    this.dt = dt
    this.shared.uTime.value = this.clock
    this.strands.count = this.sheets.count = this.orbs.count = 0
    this.iceN = this.shades = 0
    this.drawn = 0
    for (const t of things) {
      if (t.el !== 'water' || t.pt < 0) continue
      const s = this.slot(t)
      s.used = this.tick
      this.drawn++
      switch (t.kind) {
        case 'pull': this.drawPull(t, bodies); break
        case 'jet': this.drawJet(t, s, bodies, dt); break
        case 'icewall': this.drawWall(t, s, dt); break
        case 'whip': this.drawWhip(t, s, bodies, dt); break
        case 'iceline': this.drawLine(t, s); break
        case 'orb': this.drawOrb(t, dt, time, s); break
        case 'tide': this.drawTide(t, s, dt); break
        case 'prison': this.drawPrison(t, s); break
        default:
      }
      s.phase = t.phase
    }
    this.stepFeeds(bodies, dt)
    this.stepSpouts(bodies, dt)
    this.stepThrows(dt)
    this.stepShards(dt)
    this.stepPatches(time)
    this.strands.flush()
    this.sheets.flush()
    this.orbs.flush()
    const m = this.ice.mesh
    m.count = this.iceN
    m.visible = this.iceN > 0
    if (this.iceN) {
      send(m.instanceMatrix, this.rangeM, 0, this.iceN * 16)
      send(this.ice.look, this.rangeL, 0, this.iceN * 4)
    }
    this.specks.flush(this.clock)
  }

  private stepSpouts(bodies: BendBodies, dt: number): void {
    for (const p of this.spouts) {
      if (!p.on) continue
      p.t += dt
      const e = clamp01((p.t - SPOUT.carry) / SPOUT.fall)
      if (e >= 1) {
        p.on = false
        continue
      }
      if (e === 0 && this.feet(p.by, bodies)) {
        p.tx = _h.x
        p.ty = _h.y
        p.tz = _h.z
      }
      const g = surfaceAt(p.x, p.z)
      const high = Math.max(0.2, p.ty - g) * smooth(0, SPOUT.shoot, p.t) * (1 - e * e)
      const dx = p.tx - p.x, dz = p.tz - p.z
      // straight up out of the ground, then over after the feet
      _a.set(p.x, g - 0.05, p.z)
      _b.set(p.x + dx * 0.08, g + high * 0.5, p.z + dz * 0.08)
      _c.set(p.x + dx * 0.55, g + high * 0.95, p.z + dz * 0.55)
      _d.set(p.tx, g + high, p.tz)
      this.strand(p.seed, SPOUT.r * 1.3, SPOUT.r, 0, 1, 0.6, 1 - e * 0.5, 14, 0.08 + e * 0.9)
      // ropes of water winding up round it, all the same way: a twist, not a tangle
      const ropes = this.tier.sheath + 1
      for (let i = 0; i < ropes; i++) this.strand(p.seed + (i / ropes), 0.1, 0.07, 0, 1, 0.74, 1 - e, 14, 0.12 + e * 0.8, SPOUT.r * 1.3, 2.4)
      // thrown off its foot in a ring, and off its sides as it turns
      const at = Math.random() * TAU, sn = Math.sin(at), cs = Math.cos(at), up = Math.random()
      this.spray(p.x + sn * 0.4, g + 0.1, p.z + cs * 0.4, sn * 3.2, 2, cs * 3.2, 0.7, 0.8, 0.6, 0.35)
      this.drops(p.x + dx * up + sn * SPOUT.r, g + high * up, p.z + dz * up + cs * SPOUT.r, cs * 3 + sn, 1.6, -sn * 3 + cs, 0.6, 1.4, g, 5)
      if (Math.random() < 0.2) this.mist(p.x, g + 0.15, p.z, 0.6, 0.4, 1, 1.1, 0.8)
      if (e > 0) {
        this.drops(p.tx, g + high, p.tz, 0, 0.6, 0, 1.6, 2, g, 5)
        continue
      }
      // it boils up round the feet and rains off the edge
      this.ball(p.tx, g + high - 0.08, p.tz, 0.36, p.seed, 0.4, 0.8, 1)
      const a = Math.random() * TAU
      this.spray(p.tx, g + high, p.tz, Math.sin(a) * 2.2, 0.7, Math.cos(a) * 2.2, 0.8, 1, 0.42, 0.3)
      this.drops(p.tx, g + high, p.tz, Math.sin(a) * 1.8, 0.9, Math.cos(a) * 1.8, 0.7, 2, g, 5)
    }
  }

  private stepFeeds(bodies: BendBodies, dt: number): void {
    for (const f of this.feeds) {
      if (!f.on) continue
      f.t += dt
      if (f.t >= f.life || !bodies.part(f.by, f.part, _h)) {
        f.on = false
        continue
      }
      if (f.t > 0) this.ribbon(f.x, f.z, f.side, f.t / f.life, f.seed, 0.075)
    }
  }

  /** The sphere on its way down into the wave. */
  private stepThrows(dt: number): void {
    for (const t of this.throws) {
      if (!t.on) continue
      t.t += dt
      const k = t.t / t.life
      if (k >= 1) {
        t.on = false
        continue
      }
      t.x += t.vx * dt
      t.y += t.vy * dt
      t.z += t.vz * dt
      const r = t.sx * (1 - 0.35 * k)
      this.ball(t.x, Math.max(t.floor + r * 0.5, t.y), t.z, r, t.seed, 0.24, 0.55, 1 - smooth(0.35, 0.85, k), t.vx * 0.04, t.vy * 0.04, t.vz * 0.04)
      this.shade(t.x, t.z, Math.max(0, t.y - t.floor), sunway(), r * 2.5, r * 2.8, 0.45 * (1 - k))
    }
  }

  private stepShards(dt: number): void {
    for (const s of this.shards) {
      if (!s.on) continue
      s.t += dt
      if (s.t >= s.life) {
        s.on = false
        continue
      }
      // (it smokes as it flies)
      if (s.vy * s.vy + s.vx * s.vx > 4 && Math.random() < dt * 9 * this.tier.share) this.vapour(s.x, s.y, s.z, s.vx * 0.12, s.vz * 0.12, 0.3, 0.8)
      s.vy -= 15 * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.z += s.vz * dt
      s.turn += s.spin * dt
      if (s.y < s.floor + 0.05 && s.vy < 0) {
        s.y = s.floor + 0.05
        s.vy *= -0.28
        s.vx *= 0.5
        s.vz *= 0.5
        s.spin *= 0.4
      }
      if (this.iceN >= MAX.ice) continue
      const left = 1 - smooth(0.65, 1, s.t / s.life)
      _m.makeRotationAxis(_a.set(s.ax, s.ay, s.az).normalize(), s.turn)
      // it turns about its middle, not its foot
      _b.set(0, -s.sy * 0.5 * left, 0).applyMatrix4(_m)
      _m.scale(_s.set(s.sx * left, s.sy * left, s.sz * left))
      _m.setPosition(s.x + _b.x, s.y + _b.y, s.z + _b.z)
      const i = this.iceN++
      _m.toArray(this.ice.mesh.instanceMatrix.array, i * 16)
      this.ice.look.setXYZW(i, 0.35, 0, 0.8, s.seed * 8 + 8)
    }
  }

  private stepPatches(time: number): void {
    let n = 0
    const look = this.patches.look
    for (let i = 0; i < this.patch.length; i++) {
      const p = this.patch[i]
      if (!p.on) continue
      const t = time - p.from
      if (t >= p.life) {
        p.on = false
        look.setX(MAX.shades + i, 0)
        n = i + 1 // (one last upload hides it)
        continue
      }
      const k = clamp01(t / p.life)
      look.setX(MAX.shades + i, t <= 0 ? 0 : p.alpha * smooth(0, 0.12, t) * (1 - smooth(0.55, 1, k)))
      look.setW(MAX.shades + i, k)
      n = i + 1
    }
    // (the first few are this tick's shades; those not used have no size)
    const m = this.patches.mesh
    if (n || this.shades) {
      for (let i = this.shades; i < MAX.shades; i++) m.instanceMatrix.array.fill(0, i * 16, i * 16 + 15)
      m.instanceMatrix.needsUpdate = true
      look.needsUpdate = true
    }
    m.count = n || this.shades ? MAX.shades + n : 0
    m.visible = m.count > 0
  }

  // ---- housekeeping -------------------------------------------------------------------------------------------------

  clear(): void {
    this.cleared++
    for (const s of this.slots) {
      s.id = -1
      s.used = -1
    }
    for (const list of [this.shards, this.throws, this.feeds, this.spouts, this.patch]) for (const o of list) o.on = false
    this.strands.count = this.sheets.count = this.orbs.count = this.iceN = 0
    this.last = []
    this.drawn = 0
    for (const m of [this.strands.mesh, this.sheets.mesh, this.orbs.mesh, this.ice.mesh, this.patches.mesh]) m.visible = false
    this.specks.clear()
    for (let i = 0; i < MAX.shades + MAX.patches; i++) this.patches.look.setX(i, 0)
    this.patches.look.needsUpdate = true
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const gen = this.cleared
    const batches = [this.strands, this.sheets, this.orbs]
    const meshes = [this.ice.mesh, this.patches.mesh]
    _m.makeTranslation(0, -400, 0)
    this.specks.mesh.visible = true
    for (const m of meshes) {
      m.setMatrixAt(0, _m)
      m.count = Math.max(1, m.count)
      m.visible = true
    }
    for (const b of batches) {
      b.count = Math.max(1, b.count)
      b.flush()
    }
    try {
      // the shadow pass draws the ice with a shader of its own, which `compileAsync` does not make by itself; it is
      // the same one only when made the way that pass makes it: into a target, with this scene's lights, without fog
      const was = renderer.getRenderTarget()
      const fog = scene.fog
      renderer.setRenderTarget(this.dot)
      scene.fog = null
      const shade = renderer.compileAsync(this.iceShade, camera, scene)
      scene.fog = fog
      renderer.setRenderTarget(was)
      await renderer.compileAsync(scene, camera)
      await shade
    } catch {
      // a shader that will not compile early compiles at first use
    }
    if (gen !== this.cleared || this.drawn > 0) return
    for (const m of meshes) m.visible = false
    this.specks.mesh.visible = false
    for (const b of batches) {
      b.count = 0
      b.flush()
    }
  }

  info(): Record<string, number> {
    return {
      things: this.drawn,
      strands: this.strands.count,
      sheets: this.sheets.count,
      orbs: this.orbs.count,
      ice: this.iceN,
      patches: this.patch.reduce((n, p) => n + (p.on ? 1 : 0), 0),
      shards: this.shards.reduce((n, s) => n + (s.on ? 1 : 0), 0),
      specks: this.specks.live(this.clock),
    }
  }
}

/** The way shadows fall. */
function sunway(): number {
  return Math.atan2(WATER_LIGHT.uSunW.value.x, WATER_LIGHT.uSunW.value.z)
}

/** `_a` .. `_d` on the straight line from (x, y, z) to (tx, ty, tz). */
function straight(x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
  _a.set(x, y, z)
  _d.set(tx, ty, tz)
  _b.lerpVectors(_a, _d, 0.33)
  _c.lerpVectors(_a, _d, 0.67)
}
