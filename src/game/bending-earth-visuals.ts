// Trial 2: what the Earth and Stone moves look like. The rules (bending-world.ts) say which stones there are, where
// and how big; this draws exactly those, torn out of the meadow, and adds what flies off them: soil, chips, dust.
//
// How it is built:
// - Every shape (bending-earth-geo.ts) is one instanced mesh with one shared material, filled again each tick, so
//   the whole element is about ten draw calls however much stone is up, and none while nothing is.
// - A `View` remembers what the rules do not: how a wall's slabs are laid out, how hurt it looked, how it ended.
// - Loose stones and heaps of soil live on by themselves after their stone has gone; nothing in the rules knows them.
// - Dust and crumbs go to one particle bus of our own (the shared ones are small and belong to everybody).
import * as THREE from 'three'
import { FxBus } from './fx.ts'
import { surfaceAt } from './terrain.ts'
import { SHAPE, endShare, riseShare, riseTime, rowSpikes, mulberry, type BendFx, type BendThing, type ThingKind } from './bending-world.ts'
import type { BendBodies, BendKit, BendLook, BendPart } from './bending-look.ts'
import { blockShape, boardShape, chipShape, columnShape, halfShape, lumpShape, slabShape, soilShape, stoneLook, triangles } from './bending-earth-geo.ts'

type Tier = 'low' | 'medium' | 'high'

/** How much decoration each quality tier shows: loose stones, big slabs' heads, crumbs, heaps of soil, the share of a burst. */
const SHOW: Record<Tier, { chunks: number; heads: number; crumbs: number; heaps: number; soil: number }> = {
  low: { chunks: 26, heads: 3, crumbs: 90, heaps: 36, soil: 0.45 },
  medium: { chunks: 44, heads: 5, crumbs: 160, heaps: 58, soil: 0.75 },
  high: { chunks: 64, heads: 7, crumbs: 240, heaps: 80, soil: 1 },
}

/** How cracked each kind of cover is after 0, 1, 2 and 3 steps of damage. */
const CRACKED = {
  wall: [0, 0.46, 0.76, 1],
  wedge: [0, 0.45, 0.75, 1],
  face: [0.08, 0.45, 0.75, 1],
  spikes: [0, 0.4, 0.7, 1],
} as const

const TAU = Math.PI * 2
const UP = new THREE.Vector3(0, 1, 0)
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v)
const rand = (a: number, b: number): number => a + Math.random() * (b - a)

/** Torn out of the ground: up fast, a hair too far, then dead still. `age` s since it began, `time` s to come up. */
function heave(age: number, time: number): number {
  if (age <= 0) return 0
  const u = age / time
  if (u < 1) return 1 - (1 - u) ** 3
  const v = (age - time) / 0.13
  return v < 1 ? 1 + 0.035 * Math.sin(Math.PI * v) : 1
}

// what a piece of a stone needs remembered (one row of `View.p`)
const ACROSS = 0
const ALONG = 1
const WIDE = 2
const HIGH = 3
const DEEP = 4
const TURN = 5
const LEANF = 6
const LEANL = 7
const WAIT = 8
const SHIFT = 9
const KIND = 10
const ROLL = 11
/** the ground under this piece against the ground under the thing's middle (m): walls and spikes follow the field */
const GROUND = 12
const ROW = 13
const PIECES = 8
const VIEWS = 64

/** What the picture of one thing remembers. */
class View {
  /** the thing's id, 0 = free */
  id = 0
  kind: ThingKind = 'wall'
  seen = 0
  born = 0
  by = 0
  n = 0
  /** where the thing was when last drawn */
  x = 0
  y = 0
  z = 0
  yaw = 0
  g = 0
  high = 0
  /** how badly hurt it looks (0..3) and seconds of shudder left */
  step = 0
  shake = 0
  /** how it ended: 0 it has not, 1 broke, 2 let go quietly */
  over = 0
  /** metres since it last left something on the ground */
  odo = 0
  marks = 0
  /** what a rider's slab does between ticks: speed, bank, pitch */
  va = 0
  vl = 0
  bank = 0
  pitch = 0
  /** seconds left of a swing's arc of dust, and which swing */
  arc = 0
  readonly p = new Float32Array(PIECES * ROW)
  /** the fists' last places (left, right) */
  readonly was = new Float32Array(6)
  hasWas = false
}

/** One shape, drawn as many times as this tick needs. */
class Stones {
  readonly mesh: THREE.InstancedMesh
  private readonly look: THREE.InstancedBufferAttribute
  readonly tris: number
  n = 0
  /** there is grass on this shape, and one of this tick's copies has lost it */
  private readonly grassy: boolean
  private bald = false

  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, readonly most: number, shadow: boolean) {
    this.tris = triangles(geo)
    this.grassy = (geo.attributes.aTurf.array as Float32Array).some((v) => v > 0)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)
    this.look.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iStone', this.look)
    this.mesh = new THREE.InstancedMesh(geo, mat, most)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = shadow
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  begin(): void {
    this.n = 0
    this.bald = false
  }

  put(m: THREE.Matrix4, hurt: number, shift: number, turf: number, soil: number): void {
    if (this.n >= this.most) return
    // (a stone shrunk to nothing has no facing: the contact-shadow pass would make a white-hot square of it, which
    // the bloom then spreads)
    const e = m.elements
    if (Math.abs(m.determinant()) < 1e-7 || !Number.isFinite(e[12] + e[13] + e[14])) return
    if (this.grassy && turf < 0.5) this.bald = true
    m.toArray(this.mesh.instanceMatrix.array as Float32Array, this.n * 16)
    const a = this.look.array as Float32Array
    const o = this.n * 4
    a[o] = hurt
    a[o + 1] = shift
    a[o + 2] = turf
    a[o + 3] = soil
    this.n++
  }

  /** Send what was put down since the last time (only that much of the buffers). */
  flush(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (this.n === 0) return
    // (only our own shader folds lost turf away: the contact-shadow pass of the high tier would still draw its ghost)
    this.mesh.userData.noAO = !this.mesh.castShadow || this.bald
    this.send(this.mesh.instanceMatrix, 16)
    this.send(this.look, 4)
  }

  private send(a: THREE.InstancedBufferAttribute, k: number): void {
    a.clearUpdateRanges()
    a.addUpdateRange(0, this.n * k)
    a.needsUpdate = true
  }
}

/** A loose stone, clod or crumb tumbling on its own. */
interface Bit {
  on: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  ax: number
  ay: number
  az: number
  angle: number
  spin: number
  sx: number
  sy: number
  sz: number
  size: number
  /** the ground under it, last looked up */
  g: number
  /** seconds it hangs before it falls (pebbles drawn up by a stance) */
  hang: number
  /** seconds it has lain still, and how many it may */
  rest: number
  stay: number
  soil: number
  shift: number
  /** 1 = the turf is still on it (a slab's head) */
  turf: number
}

/** Loose stones or crumbs: thrown, they fall, bounce, lie a moment and sink away. The oldest makes room. */
class Loose {
  live = 0
  made = 0
  private next = 0
  private turn = 0
  private readonly bits: Bit[]

  /** `big` ones look for the ground as they roll; crumbs keep the height they were thrown from. */
  constructor(private readonly set: Stones, n: number, private readonly big: boolean) {
    this.bits = Array.from({ length: n }, () => ({
      on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 1, az: 0, angle: 0, spin: 0, sx: 1, sy: 1, sz: 1, size: 1, g: 0, hang: 0, rest: 0, stay: 1, soil: 0, shift: 0, turf: 0,
    }))
  }

  clear(): void {
    for (const c of this.bits) c.on = false
    this.live = 0
  }

  add(most: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, soil: number, hang: number): Bit {
    this.next = (this.next + 1) % most
    const c = this.bits[this.next]
    c.on = true
    c.x = x
    c.y = y
    c.z = z
    c.vx = vx
    c.vy = vy
    c.vz = vz
    const l = Math.sqrt((c.ax = Math.random() - 0.5) ** 2 + (c.ay = Math.random() - 0.5) ** 2 + (c.az = Math.random() - 0.5) ** 2) || 1
    c.ax /= l
    c.ay /= l
    c.az /= l
    c.angle = Math.random() * TAU
    c.spin = rand(3, 9) / Math.max(0.5, size * 1.6)
    c.size = size
    c.sx = size * rand(0.75, 1.25)
    c.sy = size * rand(0.6, 1)
    c.sz = size * rand(0.75, 1.25)
    c.g = surfaceAt(x, z)
    c.hang = hang
    c.rest = 0
    c.stay = this.big ? rand(0.5, 1.2) : rand(0.15, 0.7)
    c.soil = soil
    c.shift = Math.random() * 20
    c.turf = 0
    this.made++
    return c
  }

  step(most: number, dt: number): void {
    this.live = 0
    this.turn = (this.turn + 1) % 3
    for (let i = 0; i < this.bits.length; i++) {
      const c = this.bits[i]
      if (!c.on) continue
      if (i >= most) {
        c.on = false
        continue
      }
      let sink = 0
      if (c.rest > 0) {
        c.rest += dt
        sink = clamp((c.rest - c.stay) / 0.55)
        if (sink >= 1) {
          c.on = false
          continue
        }
      } else {
        if (c.hang > 0) {
          // drawn up out of the grass: it slows, hangs, then drops
          c.hang -= dt
          c.vy *= Math.max(0, 1 - 4 * dt)
        } else c.vy -= 17 * dt
        c.x += c.vx * dt
        c.y += c.vy * dt
        c.z += c.vz * dt
        c.angle += c.spin * dt
        if (this.big && c.y < c.g + 1 && i % 3 === this.turn) c.g = surfaceAt(c.x, c.z)
        const floor = c.g + c.size * 0.26
        if (c.y < floor && c.vy < 0) {
          c.y = floor
          if (c.vy < -2) {
            c.vy *= -0.26
            c.vx *= 0.55
            c.vz *= 0.55
            c.spin *= 0.6
          } else c.rest = dt
        }
      }
      this.live++
      const k = 1 - sink * (this.big ? 0.35 : 1)
      _q.setFromAxisAngle(_v.set(c.ax, c.ay, c.az), c.angle)
      this.set.put(_m.compose(_p.set(c.x, c.y - sink * c.size * 0.8, c.z), _q, _s.set(c.sx * k, c.sy * k, c.sz * k)), 0.05, c.shift, c.turf, c.soil)
    }
  }
}

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _v = new THREE.Vector3()

/** A heap of torn earth. */
interface Heap {
  /** the thing it belongs to, 0 = nobody's any more */
  owner: number
  on: boolean
  x: number
  z: number
  g: number
  yaw: number
  r: number
  h: number
  t: number
  left: number
}

/** The ground's own shock: a ring of torn earth that runs out from a blow, rising and sinking as it goes. */
interface Shock {
  on: boolean
  x: number
  z: number
  /** where it starts and ends (m from the middle), how high it heaves (m) */
  from: number
  to: number
  high: number
  t: number
  life: number
  turn: number
}

const SHOCKS = 6
/** heaps in one ring by tier: enough to close it, few enough for a phone */
const SHOCK_HEAPS: Record<Tier, number> = { low: 7, medium: 11, high: 15 }
/** dust against the numbers in the calls below: each billow covers more than the old round puffs, so it is a little smaller */
const DUST = { size: 0.95, life: 1.2 }
/** The slab in flight: pieces that split off it. Across, up, back from its middle (m), size, when they let go (s). */
const SPLITS: readonly (readonly number[])[] = [
  [0.5, 0.32, -0.25, 0.34, 0.02],
  [-0.52, -0.1, -0.3, 0.4, 0.06],
  [0.2, -0.46, -0.4, 0.3, 0.1],
  [-0.24, 0.5, -0.35, 0.26, 0.15],
  [0.55, -0.34, -0.45, 0.24, 0.2],
]
/** The bow wave of Stone Ride: boulders shouldered up ahead of the board and down both its sides. Across, ahead (m), size. */
const BOW: readonly (readonly number[])[] = [
  [0, 1.28, 0.62], [0.42, 1.12, 0.54], [-0.44, 1.14, 0.56], [0.78, 0.74, 0.5], [-0.8, 0.7, 0.48],
  [0.96, 0.22, 0.42], [-0.97, 0.18, 0.44], [1.02, -0.34, 0.34], [-1.0, -0.4, 0.33],
]

const GRASS = [0x8fae45, 0x76963a, 0xa7bf5c]
/** The Dodge's whirl: seconds, radians a second, pebbles. */
const WHIRL = { time: 0.62, turn: 9.5, pebbles: 6 }
const HANDS: readonly (readonly [BendPart, BendPart])[] = [['handL', 'elbowL'], ['handR', 'elbowR']]

/** The plates of rock on one arm: angle round it, metres along from the wrist, size across / out / along, wait (s). */
const PLATES: readonly (readonly number[])[] = [
  // the fist: one block with a knuckle ridge on it
  [0, 0.09, 0.34, 0.32, 0.32, 0],
  [1.5, 0.13, 0.26, 0.2, 0.2, 0.02],
  // round the forearm
  [0.3, -0.1, 0.24, 0.14, 0.27, 0.03],
  [2.5, -0.13, 0.22, 0.13, 0.3, 0.045],
  [4.4, -0.1, 0.24, 0.13, 0.26, 0.035],
  [1.4, -0.26, 0.2, 0.12, 0.22, 0.06],
  [3.6, -0.27, 0.2, 0.11, 0.2, 0.07],
]

export class BendEarthVisuals implements BendLook {
  private tier: Tier = 'high'
  private share = 1
  private serial = 0
  private time = 0
  /** goes up with each clear: a warm-up that finishes later must not hide a match's stones */
  private clears = 0
  private readonly look = stoneLook()
  private readonly slabs: [Stones, Stones]
  private readonly halves: [Stones, Stones]
  private readonly block: Stones
  private readonly column: Stones
  private readonly board: Stones
  private readonly lump: Stones
  private readonly chip: Stones
  private readonly heapsMesh: Stones
  private readonly all: Stones[]
  /** dust and blades of grass */
  private readonly soil: FxBus
  private readonly views: View[] = Array.from({ length: VIEWS }, () => new View())
  private readonly chunks: Loose
  /** broken-off heads of slabs, the meadow still on them */
  private readonly heads: Loose
  private readonly crumbs: Loose
  private readonly heaps: Heap[]
  private nextHeap = 0
  /** up to two dodges whirling: whose, and how long ago */
  private readonly whirls = [{ id: 0, t: 9 }, { id: 0, t: 9 }]
  private readonly shocks: Shock[] = Array.from({ length: SHOCKS }, () => ({ on: false, x: 0, z: 0, from: 0, to: 1, high: 0, t: 0, life: 1, turn: 0 }))
  private nextShock = 0
  private readonly made = { heaps: 0, dust: 0, shocks: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly a = new THREE.Vector3()
  private readonly b = new THREE.Vector3()
  private readonly u = new THREE.Vector3()
  private readonly v = new THREE.Vector3()
  private readonly w = new THREE.Vector3()

  constructor(private readonly kit: BendKit) {
    const { scene } = kit
    const mat = this.look.mat
    this.slabs = [new Stones(scene, slabShape(0), mat, 30, true), new Stones(scene, slabShape(1), mat, 30, true)]
    this.halves = [new Stones(scene, halfShape(1), mat, 8, true), new Stones(scene, halfShape(-1), mat, 8, true)]
    this.block = new Stones(scene, blockShape(), mat, 14 + SHOW.high.heads, true)
    this.column = new Stones(scene, columnShape(), mat, 90, true)
    this.board = new Stones(scene, boardShape(), mat, 4, true)
    this.lump = new Stones(scene, lumpShape(), mat, 210, true)
    this.chip = new Stones(scene, chipShape(), mat, SHOW.high.crumbs, false)
    this.heapsMesh = new Stones(scene, soilShape(), mat, SHOW.high.heaps + 8 + SHOCKS * SHOCK_HEAPS.high, false)
    this.all = [...this.slabs, ...this.halves, this.block, this.column, this.board, this.lump, this.chip, this.heapsMesh]
    this.soil = new FxBus(scene, { size: 120, blend: 'normal', near: [1.5, 4.4] })
    this.chunks = new Loose(this.lump, SHOW.high.chunks, true)
    this.heads = new Loose(this.block, SHOW.high.heads, true)
    this.crumbs = new Loose(this.chip, SHOW.high.crumbs, false)
    this.heaps = Array.from({ length: SHOW.high.heaps }, () => ({ owner: 0, on: false, x: 0, z: 0, g: 0, yaw: 0, r: 1, h: 1, t: 0, left: 0 }))
  }

  setTier(tier: Tier): void {
    this.tier = tier
    this.share = SHOW[tier].soil
  }

  clear(): void {
    this.clears++
    for (const v of this.views) v.id = 0
    this.chunks.clear()
    this.heads.clear()
    this.crumbs.clear()
    // (the particle bus has no way to empty itself: run it out)
    for (let i = 0; i < 80 && (i === 0 || this.soil.live > 0); i++) this.soil.update(0.05)
    for (const h of this.heaps) h.on = false
    for (const w of this.whirls) w.t = 9
    for (const w of this.shocks) w.on = false
    for (const s of this.all) {
      s.begin()
      s.flush()
    }
  }

  info(): Record<string, number> {
    let things = 0
    let stones = 0
    let tris = 0
    for (const v of this.views) if (v.id) things++
    for (const s of this.all) {
      stones += s.n
      tris += s.n * s.tris
    }
    let heaps = 0
    for (const h of this.heaps) if (h.on) heaps++
    return { things, stones, triangles: tris, chunks: this.chunks.live + this.heads.live, crumbs: this.crumbs.live, heaps, dust: this.soil.live, meshes: this.all.filter((s) => s.n > 0).length, madeChunks: this.chunks.made + this.heads.made, madeCrumbs: this.crumbs.made, madeHeaps: this.made.heaps, madeDust: this.made.dust, shocks: this.made.shocks }
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const mine = this.clears
    const idle = this.all.filter((s) => s.n === 0)
    for (const s of idle) {
      // one of each, far under the field
      this.stone(s, 0, -400, 0, 0, 0, 0, 0, 1, 1, 1, 0.5, 0, 1, 0)
      s.flush()
    }
    try {
      await renderer.compileAsync(scene, camera)
    } finally {
      // (a match that began meanwhile has cleared these and put its own stones down)
      if (mine === this.clears) {
        for (const s of idle) {
          s.begin()
          s.flush()
        }
      }
    }
  }

  // ---- drawing helpers -------------------------------------------------------------------------------------------

  /** Put one stone down: its place, leaning (forward, to its left, after its own turn), size and look. */
  private stone(set: Stones, x: number, y: number, z: number, yaw: number, leanF: number, leanL: number, turn: number, sx: number, sy: number, sz: number, hurt: number, shift: number, turf: number, soil: number): void {
    this.q.setFromEuler(this.e.set(leanF, yaw, -leanL, 'YXZ'))
    if (turn) this.q.multiply(this.q2.setFromAxisAngle(UP, turn))
    set.put(this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sy, sz)), hurt, shift, turf, soil)
  }

  private viewOf(t: BendThing): View {
    let free: View | null = null
    let old = this.views[0]
    for (let i = 0; i < VIEWS; i++) {
      const v = this.views[i]
      if (v.id === t.id) return v
      if (v.id === 0) free ??= v
      else if (v.born < old.born) old = v
    }
    const v = free ?? old
    v.id = t.id
    v.kind = t.kind
    v.by = t.by
    v.born = this.time
    v.n = v.step = v.shake = v.over = v.odo = v.marks = v.va = v.vl = v.bank = v.pitch = v.arc = 0
    v.hasWas = false
    this.place(v, t, true)
    this.lay(v, t)
    return v
  }

  private place(v: View, t: BendThing, fresh = false): void {
    // (most things stand still, and looking up the ground is the dearest thing done here)
    if (fresh || v.x !== t.x || v.z !== t.z) v.g = surfaceAt(t.x, t.z)
    v.x = t.x
    v.y = t.y
    v.z = t.z
    v.yaw = t.yaw
    v.high = t.high
  }

  private near(kind: ThingKind | null, x: number, z: number): View | null {
    let best: View | null = null
    let d = 1.6
    for (const v of this.views) {
      if (!v.id || v.kind !== kind || v.over) continue
      const k = Math.hypot(v.x - x, v.z - z)
      if (k < d) {
        d = k
        best = v
      }
    }
    return best
  }

  // ---- how the pieces of a thing are laid out (once, when it appears) ----------------------------------------------

  private lay(v: View, t: BendThing): void {
    const rnd = mulberry(t.seed)
    const p = v.p
    if (t.kind === 'wall') {
      v.n = 5 + Math.floor(rnd() * 2.99)
      let sum = 0
      for (let i = 0; i < v.n; i++) sum += p[i * ROW + WIDE] = 0.75 + rnd() * 0.5
      let x = -t.half
      const tall = Math.floor(v.n / 2)
      for (let i = 0; i < v.n; i++) {
        const o = i * ROW
        const w = (p[o + WIDE] * t.half * 2) / sum
        const u = (x + w / 2) / t.half
        p[o + ACROSS] = x + w / 2
        p[o + ALONG] = (rnd() - 0.5) * 0.2
        p[o + WIDE] = (w * 1.14) / 1.05
        p[o + HIGH] = (t.high * (i === tall ? 1 : 0.76 + rnd() * 0.2)) / 2.75
        p[o + DEEP] = 0.86 + rnd() * 0.22
        p[o + TURN] = (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.3
        p[o + LEANF] = (rnd() - 0.5) * 0.08
        p[o + LEANL] = u * 0.03 + (rnd() - 0.5) * 0.06
        p[o + WAIT] = Math.abs(u) * 0.075
        p[o + SHIFT] = rnd() * 20
        p[o + KIND] = i % 2
        p[o + ROLL] = rnd()
        p[o + GROUND] = this.under(v, t, p[o + ACROSS], 0)
        x += w
      }
      for (let i = 0; i < 4; i++) this.heapAt(v, t, ((i + 0.5) / 2 - 1) * (t.half + 0.15), (rnd() - 0.5) * 0.15, 0.78 + rnd() * 0.16, 1)
    } else if (t.kind === 'face') {
      // a rough shield of stones, bulging toward the foe: two at the foot, three, two on top
      const at = [[-0.5, 0.46, 1.12, 0.78], [0.52, 0.42, 1.08, 0.72], [-0.76, 1.08, 0.72, 0.8], [0.02, 1.04, 1.02, 0.86], [0.78, 1.12, 0.7, 0.74], [-0.42, 1.68, 0.96, 0.7], [0.46, 1.64, 0.98, 0.78]]
      v.n = at.length
      at.forEach(([a, y, w, h], i) => {
        const o = i * ROW
        p[o + ACROSS] = (a + (rnd() - 0.5) * 0.06) * (t.half / 1.05)
        p[o + ALONG] = 0.05 - 0.16 * a * a + (rnd() - 0.5) * 0.08
        p[o + ROLL] = y
        p[o + WIDE] = w * 1.14
        p[o + HIGH] = h * 1.18
        p[o + DEEP] = 0.5 + rnd() * 0.12
        p[o + TURN] = a * 0.28
        p[o + LEANF] = (y - 1.1) * -0.12
        p[o + LEANL] = (rnd() - 0.5) * 0.24
        p[o + WAIT] = Math.abs(a) * 0.02 + y * 0.012
        p[o + SHIFT] = rnd() * 20
        // three of them are flat blocks, the rest lumps, each the other way up from its neighbour
        p[o + KIND] = i % 3 === 0 ? 4 + (i % 2) : i % 4
      })
    } else if (t.kind === 'spikes') {
      const list = rowSpikes(t)
      v.n = Math.min(PIECES, list.length)
      for (let i = 0; i < v.n; i++) {
        const o = i * ROW
        const k = list[i]
        p[o + ACROSS] = k.across
        p[o + ALONG] = k.along
        p[o + HIGH] = k.high
        p[o + WIDE] = k.r / 0.62
        p[o + DEEP] = k.r / 0.68
        p[o + TURN] = k.turn
        p[o + LEANF] = k.leanF
        p[o + LEANL] = k.leanL
        p[o + WAIT] = k.wait
        p[o + SHIFT] = rnd() * 20
        p[o + GROUND] = this.under(v, t, k.across, k.along)
      }
    } else if (t.kind === 'ride') {
      // pebbles that hang and trail under the board
      v.n = 6
      for (let i = 0; i < v.n; i++) {
        const o = i * ROW
        p[o + ACROSS] = (rnd() - 0.5) * 1.1
        p[o + ALONG] = -0.95 + (i / v.n) * 1.5 + rnd() * 0.2
        p[o + HIGH] = -0.44 - rnd() * 0.16
        p[o + WIDE] = 0.1 + rnd() * 0.12
        p[o + SHIFT] = rnd() * 20
        p[o + ROLL] = rnd() * TAU
      }
    } else {
      p[SHIFT] = rnd() * 20
      p[TURN] = rnd() * TAU
      p[ROLL] = rnd()
      if (t.kind === 'wedge') {
        this.heapAt(v, t, 0.75, 0.1, 0.72, 1)
        this.heapAt(v, t, -0.75, 0.1, 0.72, 1)
        this.heapAt(v, t, 0, 0.55, 0.66, 1)
      } else if (t.kind === 'slab') this.heapAt(v, t, 0, 0, 0.85, 0.9)
      else if (t.kind === 'shard' && t.move === 'slab-shot') this.heapAt(v, t, 0, 0, 0.42, 0.8)
    }
  }

  private under(v: View, t: BendThing, across: number, along: number): number {
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    return surfaceAt(t.x + across * c + along * s, t.z - across * s + along * c) - v.g
  }

  // ---- loose things ----------------------------------------------------------------------------------------------

  /** A heap of torn earth in a thing's own frame. */
  private heapAt(v: View, t: BendThing, across: number, along: number, r: number, h: number): void {
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    this.heap(v.id, t.x + across * c + along * s, t.z - across * s + along * c, r, h)
  }

  private heap(owner: number, x: number, z: number, r: number, h: number): void {
    const most = SHOW[this.tier].heaps
    this.nextHeap = (this.nextHeap + 1) % most
    const o = this.heaps[this.nextHeap]
    o.owner = owner
    o.on = true
    o.x = x
    o.z = z
    o.g = surfaceAt(x, z)
    o.yaw = Math.random() * TAU
    o.r = r
    o.h = h
    o.t = 0
    o.left = 1.3 + Math.random() * 0.8
    this.made.heaps++
  }

  /** A loose stone (`soil` 1 = a clod of earth, -1 = basalt) about `size` m across. */
  private chunk(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, soil = 0, hang = 0): void {
    this.chunks.add(SHOW[this.tier].chunks, x, y, z, vx, vy, vz, size, soil, hang)
  }

  /** A big piece of a slab, `w` x `h` x `d` m; `head` = its top, the turf still on it. */
  private slabPiece(head: boolean, x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number, h: number, d: number): void {
    const size = Math.max(w, h) * 0.9
    const c = head ? this.heads.add(SHOW[this.tier].heads, x, y, z, vx, vy, vz, size, 0, 0) : this.chunks.add(SHOW[this.tier].chunks, x, y, z, vx, vy, vz, size, 0, 0)
    // it starts as it stood, upright, and turns as it goes
    c.angle = rand(-0.15, 0.15)
    c.spin = rand(1.2, 4.5) * (Math.random() < 0.5 ? -1 : 1)
    // big stones lying about would look like cover: they go into the ground at once
    c.stay = rand(0.1, 0.5)
    c.sx = head ? w / 1.24 : w
    c.sy = head ? h / 1.1 : h
    c.sz = head ? d / 0.62 : d
    c.turf = head ? 1 : 0
  }

  private dust(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    const g = surfaceAt(x, z)
    this.kit.earth.cloud(x, y, z, vx, vy, vz, life * DUST.life, size * DUST.size, this.dustColor(), g)
    this.made.dust++
  }

  private dustColor(): number {
    return Math.random() < 0.5 ? 0xbfae8c : 0xa8926c
  }

  /** A crumb of soil, now and then a chip of stone (`stone` of them) or a blade of grass. */
  private crumb(x: number, y: number, z: number, vx: number, vy: number, vz: number, stone = 0.2): void {
    const r = Math.random()
    if (r < 0.1) this.soil.leafFall(x, y, z, vx * 0.6, vy, vz * 0.6, surfaceAt(x, z), GRASS[Math.floor(Math.random() * 3)])
    else this.crumbs.add(SHOW[this.tier].crumbs, x, y, z, vx, vy, vz, rand(0.035, 0.1) + (Math.random() < 0.12 ? 0.06 : 0), r < 0.1 + stone ? 0 : rand(0.6, 1), 0)
  }

  /** How many of `rate` a second come off this tick. */
  private many(rate: number, dt: number): number {
    const k = rate * dt * this.share
    return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0)
  }

  private burst(n: number): number {
    return Math.max(1, Math.round(n * this.share))
  }

  /** Dust rolling out low round a spot. */
  private ring(x: number, z: number, n: number, reach: number, size: number): void {
    const g = surfaceAt(x, z)
    // (two puffs are two balls on a boot: it takes a few, from beside the feet outward, to read as a ring)
    const k = Math.max(6, this.burst(n))
    const turn = Math.random() * TAU
    for (let i = 0; i < k; i++) {
      const a = turn + (i / k) * TAU + rand(-0.2, 0.2)
      const sp = reach * rand(1.7, 2.6)
      const r = rand(0.42, 0.62)
      this.dust(x + Math.sin(a) * r, g + rand(0.06, 0.2), z + Math.cos(a) * r, Math.sin(a) * sp, rand(0.1, 0.7), Math.cos(a) * sp, rand(0.7, 1.2), size * rand(0.75, 1.25))
    }
  }

  /** The ground heaves outward from (x, z), from `from` to `to` m, `high` m at its crest. */
  private shock(x: number, z: number, from: number, to: number, high: number): void {
    const w = this.shocks[this.nextShock++ % SHOCKS]
    w.on = true
    w.x = x
    w.z = z
    w.from = from
    w.to = to
    w.high = high
    w.t = 0
    w.life = 0.2 + to * 0.055
    w.turn = Math.random() * TAU
    this.made.shocks++
  }

  private stepShocks(dt: number): void {
    const n = SHOCK_HEAPS[this.tier]
    for (const w of this.shocks) {
      if (!w.on) continue
      w.t += dt
      const u = w.t / w.life
      if (u >= 1) {
        w.on = false
        continue
      }
      // fast off the blow, slowing as it spreads; the crest is highest early and sinks back into the field
      const r = w.from + (w.to - w.from) * (1 - (1 - u) ** 2)
      const h = w.high * Math.sin(Math.PI * Math.sqrt(u))
      const wide = (Math.PI * r) / n
      for (let i = 0; i < n; i++) {
        const a = w.turn + ((i + 0.3 * Math.sin(i * 7.1)) / n) * TAU
        const k = r * (1 + 0.07 * Math.sin(i * 4.3))
        const x = w.x + Math.sin(a) * k
        const z = w.z + Math.cos(a) * k
        const tall = h * (0.7 + 0.5 * Math.abs(Math.sin(i * 2.9 + 1)))
        // (as it sinks it closes up as well: a wide flat heap lies there like a paving stone)
        const k2 = Math.min(0.62, wide) * (0.35 + 0.65 * Math.min(1, h / (w.high * 0.8)))
        const up = Math.min(1.45, tall / 0.2)
        this.stone(this.heapsMesh, x, surfaceAt(x, z) - 0.05 + (tall - 0.2 * up) * 0.5, z, a, 0.4, 0, i, k2 * 1.15, up, k2 * 0.85, 0, i * 1.3, 0, 0)
      }
      for (let i = this.many(150 * w.high + 60, dt); i > 0; i--) {
        const a = Math.random() * TAU
        const sp = ((w.to - w.from) / w.life) * (1 - u) * 0.8
        const x = w.x + Math.sin(a) * r
        const z = w.z + Math.cos(a) * r
        const g = surfaceAt(x, z)
        if (Math.random() < 0.6) this.dust(x, g + 0.15, z, Math.sin(a) * sp, rand(0.3, 1.1), Math.cos(a) * sp, rand(0.5, 0.9), 24)
        else this.crumb(x, g + 0.1, z, Math.sin(a) * sp * 0.8, rand(1.4, 3.6) * (0.5 + w.high), Math.cos(a) * sp * 0.8, 0.35)
      }
    }
  }

  /** Stone struck on stone, or bone: hot chips that fall and bounce. */
  private sparks(x: number, y: number, z: number, vx: number, vz: number, n: number, speed: number): void {
    const g = surfaceAt(x, z)
    for (let i = this.burst(n); i > 0; i--) this.kit.fx.spark(x + rand(-0.12, 0.12), y + rand(-0.12, 0.12), z + rand(-0.12, 0.12), vx + rand(-speed, speed), rand(0.2, 1) * speed, vz + rand(-speed, speed), g)
  }

  /** A foot or a fist that comes down out of the air and lands: a ring of dust bursts off it across the blow. */
  burstAt(x: number, y: number, z: number, yaw: number, size: number): void {
    const s = Math.sin(yaw)
    const c = Math.cos(yaw)
    const n = Math.max(8, this.burst(18 * size))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.15, 0.15)
      const out = rand(3.2, 4.6) * size
      const u = Math.cos(a) * out
      const up = Math.sin(a) * out
      this.dust(x + c * u * 0.05, y + up * 0.05, z - s * u * 0.05, c * u + s * 0.8, up + 0.3, -s * u + c * 0.8, rand(0.3, 0.55), 19 * size)
    }
    this.sparks(x, y, z, s * 2, c * 2, 9 * size, 3.4)
    for (let i = this.burst(8 * size); i > 0; i--) this.crumb(x, y, z, s * rand(1, 4) + rand(-2, 2), rand(0.5, 3), c * rand(1, 4) + rand(-2, 2), 0.7)
    const g = surfaceAt(x, z)
    if (y - g < 1.9) this.ring(x, z, 9 * size, 1.4 * size, 20)
  }

  /** Soil and grass thrown up from a spot on the ground. */
  private spray(x: number, z: number, n: number, out: number, up: number, wide = 0.3, dirX = 0, dirZ = 0): void {
    const g = surfaceAt(x, z)
    const k = this.burst(n)
    for (let i = 0; i < k; i++) {
      const a = Math.random() * TAU
      const sp = out * rand(0.3, 1.1)
      this.crumb(x + Math.sin(a) * wide * Math.random(), g + 0.08, z + Math.cos(a) * wide * Math.random(), Math.sin(a) * sp + dirX, up * rand(0.4, 1.1), Math.cos(a) * sp + dirZ)
    }
  }

  // ---- what happens ------------------------------------------------------------------------------------------------

  event(e: BendFx, _bodies: BendBodies): void {
    if (e.el !== 'earth') return
    const g = surfaceAt(e.x, e.z)
    const s = Math.sin(e.yaw)
    const c = Math.cos(e.yaw)
    switch (e.type) {
      case 'gather':
        for (let i = this.burst(7); i > 0; i--) {
          const a = Math.random() * TAU
          const r = rand(0.55, 1.15)
          this.chunk(e.x + Math.sin(a) * r, g + 0.02, e.z + Math.cos(a) * r, 0, rand(1.4, 2.4), 0, rand(0.08, 0.17), Math.random() < 0.6 ? 0.8 : 0, rand(0.3, 0.5))
        }
        this.spray(e.x, e.z, 8, 0.5, 2.4, 1.1)
        this.ring(e.x, e.z, 5, 0.7, 15)
        return
      case 'plant':
        this.ring(e.x, e.z, 5 * e.size + 2, 0.8, 15)
        this.spray(e.x, e.z, 5, 1.4, 1.8)
        return
      case 'stomp':
        this.kit.earth.crack(e.x, e.z, 1.9 * e.size, e.yaw)
        this.ring(e.x, e.z, 10 * e.size, 1.5 * e.size, 22)
        this.shock(e.x, e.z, 0.5, 1 + 1.7 * e.size, 0.2 + 0.16 * e.size)
        this.spray(e.x, e.z, 12 * e.size, 2, 3)
        for (let i = this.burst(6 * e.size); i > 0; i--) {
          const a = Math.random() * TAU
          const r = rand(0.5, 1.7) * e.size
          this.chunk(e.x + Math.sin(a) * r, g + 0.03, e.z + Math.cos(a) * r, Math.sin(a) * 0.5, rand(2, 3.6), Math.cos(a) * 0.5, rand(0.09, 0.2), Math.random() < 0.5 ? 0.8 : 0)
        }
        return
      case 'rise':
        this.rise(e, g, s, c)
        return
      case 'launch':
        this.launch(e, g, s, c)
        return
      case 'swing': {
        for (const v of this.views) if (v.id && v.kind === 'gauntlets' && v.by === e.by) v.arc = e.n ? 0.26 : 0.2
        return
      }
      case 'slam':
        // (one mark over another goes black: one crater, and one long crack through it)
        this.kit.earth.crater(e.x, e.z, 1.7 * e.size)
        this.kit.earth.crack(e.x, e.z, 2.7 * e.size, e.yaw + 0.5)
        this.ring(e.x, e.z, 16 * e.size, 2.4 * e.size, 28)
        this.shock(e.x, e.z, 0.4, 1.2 + 2.3 * e.size, 0.3 + 0.24 * e.size)
        if (e.kind === 'gauntlets') this.sparks(e.x, g + 0.25, e.z, 0, 0, 22, 4.6)
        // a column of dust straight up out of the middle
        for (let i = this.burst(9 * e.size); i > 0; i--) this.dust(e.x + rand(-0.35, 0.35), g + 0.3, e.z + rand(-0.35, 0.35), rand(-0.8, 0.8), rand(2, 5.4), rand(-0.8, 0.8), rand(0.6, 1), 30)
        this.spray(e.x, e.z, 20 * e.size, 3.2, 4.4, 0.6)
        for (let i = this.burst(11 * e.size); i > 0; i--) {
          const a = Math.random() * TAU
          const r = rand(0.3, 1.7) * e.size
          this.chunk(e.x + Math.sin(a) * r, g + 0.04, e.z + Math.cos(a) * r, Math.sin(a) * rand(0.8, 2.6), rand(2.4, 5.2), Math.cos(a) * rand(0.8, 2.6), rand(0.12, 0.34), Math.random() < 0.4 ? 0.7 : 0)
        }
        return
      case 'hit': {
        // chips and dust off the fighter struck, on along the blow
        const y = g + e.y
        if (e.kind === 'gauntlets') this.sparks(e.x, y, e.z, s * 2.4, c * 2.4, 16 * e.size, 4)
        if (e.kind !== 'shard') this.burstAt(e.x, y, e.z, e.yaw, 0.5 + 0.35 * e.size)
        for (let i = this.burst(12 * e.size); i > 0; i--) this.crumb(e.x + rand(-0.25, 0.25), y + rand(-0.4, 0.4), e.z + rand(-0.25, 0.25), s * rand(1, 5) + rand(-1.6, 1.6), rand(0.5, 3.4), c * rand(1, 5) + rand(-1.6, 1.6), 0.6)
        for (let i = this.burst(4 * e.size); i > 0; i--) this.dust(e.x, y + rand(-0.4, 0.3), e.z, s * rand(0.5, 2.6) + rand(-0.8, 0.8), rand(0, 0.8), c * rand(0.5, 2.6) + rand(-0.8, 0.8), rand(0.45, 0.8), 20)
        for (let i = this.burst(3 * e.size); i > 0; i--) this.chunk(e.x, y + rand(-0.3, 0.3), e.z, s * rand(1, 3.5) + rand(-1.4, 1.4), rand(1, 3), c * rand(1, 3.5) + rand(-1.4, 1.4), rand(0.09, 0.2))
        return
      }
      case 'block':
        this.struck(e, g, s, c)
        return
      case 'break':
        this.shatter(e, g, s, c)
        return
      case 'crumble': {
        const v = this.near(e.kind, e.x, e.z)
        if (v) v.over = 2
        if (e.kind !== 'gauntlets') {
          this.ring(e.x, e.z, 7 * e.size + 2, 0.8, 22)
          this.spray(e.x, e.z, 7 * e.size, 1, 1.4, e.size)
        }
        return
      }
      case 'spin': {
        const w = this.whirls[0].t > this.whirls[1].t ? this.whirls[0] : this.whirls[1]
        w.id = e.by
        w.t = 0
        return
      }
    }
  }

  /** Something breaks out of the ground. */
  private rise(e: BendFx, g: number, s: number, c: number): void {
    const earth = this.kit.earth
    if (e.kind === 'wall') {
      for (let i = 0; i < 5; i++) {
        const a = ((i + 0.5) / 5) * 2 * e.size - e.size
        const x = e.x + a * c
        const z = e.z - a * s
        this.spray(x, z, 9, 2.2, 5, 0.5)
        for (const k of [-1, 1]) this.dust(x + s * 0.5 * k, g + 0.2, z + c * 0.5 * k, s * k * rand(1.4, 2.6), rand(0.3, 1.1), c * k * rand(1.4, 2.6), rand(0.7, 1.1), 26)
        if (i % 2 === 0) earth.crack(x + s * 0.5, z + c * 0.5, 2.1, e.yaw + rand(-0.5, 0.5))
        this.chunk(x, g + 0.3, z, rand(-1.4, 1.4) + s * 1.2, rand(3, 5.5), rand(-1.4, 1.4) + c * 1.2, rand(0.16, 0.34), 0.6)
        // the slabs drag a curtain of dust up with them
        for (let k = this.burst(3); k > 0; k--) this.dust(x + s * rand(0.3, 0.7), g + rand(0.2, 0.8), z + c * rand(0.3, 0.7), s * rand(0.2, 1), rand(2, 5), c * rand(0.2, 1), rand(0.7, 1.2), 30)
      }
      this.shock(e.x, e.z, 1.1, e.size + 1, 0.34)
    } else if (e.kind === 'spikes') {
      earth.crack(e.x, e.z, 1.6 + e.size * 0.6, e.yaw + rand(-0.4, 0.4))
      this.ring(e.x, e.z, 4 + e.size * 2, 1.2, 24)
      // each row sends its own shock on ahead of it: the ground is already moving when the next row tears through
      this.shock(e.x + s * 0.5, e.z + c * 0.5, e.size * 0.55, e.size * 1.15 + 1.3, 0.3 + e.size * 0.07)
      for (let i = this.burst(4 + e.size * 2); i > 0; i--) {
        const a = rand(-1, 1) * e.size
        this.dust(e.x + a * c, g + rand(0.1, 0.6), e.z - a * s, rand(-0.7, 0.7) + s, rand(2.4, 6), rand(-0.7, 0.7) + c, rand(0.6, 1.1), 30)
      }
      if (e.move === 'earth-block') {
        // the pillar that throws them: it comes out of the ground like a shot
        this.shock(e.x, e.z, 0.4, 3.4, 0.5)
        for (let i = this.burst(12); i > 0; i--) this.dust(e.x + rand(-0.6, 0.6), g + rand(0.1, 0.8), e.z + rand(-0.6, 0.6), rand(-1.4, 1.4), rand(4, 9), rand(-1.4, 1.4), rand(0.7, 1.2), 34)
      }
      this.spray(e.x, e.z, 12 + e.size * 5, 2, 5 + e.size, e.size * 0.9, s * 1.5, c * 1.5)
      for (let i = this.burst(5); i > 0; i--) this.chunk(e.x + rand(-1, 1) * c * e.size, g + 0.2, e.z - rand(-1, 1) * s * e.size, rand(-1.5, 1.5) + s * 1.5, rand(3.5, 6), rand(-1.5, 1.5) + c * 1.5, rand(0.14, 0.3), Math.random() < 0.5 ? 0.8 : -1)
    } else if (e.kind === 'gauntlets') {
      this.spray(e.x, e.z, 8, 0.8, 4.5, 0.8)
    } else {
      earth.crater(e.x, e.z, 1.5 * e.size + 0.6)
      earth.crack(e.x, e.z, 2.1 * e.size, e.yaw)
      this.ring(e.x, e.z, 7 * e.size + 3, 1.1, 24)
      this.shock(e.x, e.z, 0.5, 1.5 + 1.1 * e.size, 0.3)
      this.spray(e.x, e.z, 18 * e.size + 4, 1.8, 4.4, e.size * 0.8)
      for (let i = this.burst(4); i > 0; i--) this.chunk(e.x + rand(-0.6, 0.6) * e.size, g + 0.1, e.z + rand(-0.6, 0.6) * e.size, rand(-1.6, 1.6), rand(2.4, 4.4), rand(-1.6, 1.6), rand(0.12, 0.26), 0.7)
    }
  }

  /** Something is sent off: the ground behind it takes the kick. */
  private launch(e: BendFx, g: number, s: number, c: number): void {
    this.ring(e.x, e.z, 8 * e.size + 2, 1.3, 24)
    this.spray(e.x - s * 0.4, e.z - c * 0.4, 12 * e.size, 1.8, 2.6, 0.5)
    const y = g + Math.max(0.3, e.y)
    for (let i = this.burst(5 * e.size); i > 0; i--) this.dust(e.x + rand(-0.4, 0.4), y + rand(-0.3, 0.3), e.z + rand(-0.4, 0.4), -s * rand(0.5, 2.5) + rand(-1, 1), rand(0, 0.8), -c * rand(0.5, 2.5) + rand(-1, 1), rand(0.4, 0.8), 22)
    if (e.kind === 'half') this.kit.earth.crack(e.x, e.z, 2.6, e.yaw)
    if (e.kind !== 'shard') this.shock(e.x, e.z, 0.4, 1.4 + e.size, 0.24)
  }

  /** Cover took a blow and held: it shudders, and chips fly off it. */
  private struck(e: BendFx, g: number, s: number, c: number): void {
    const v = this.near(e.kind, e.x, e.z)
    const k = v && v.shake > 0.1 ? 0.35 : 1 // a jet strikes many times a second: only a trickle then
    if (v) v.shake = Math.max(v.shake, 0.12 + e.size * 0.14)
    const wide = v && v.kind === 'wall' ? 1.6 : 0.6
    for (let i = Math.round(9 * e.size * k * this.share); i > 0; i--) {
      const a = rand(-wide, wide)
      this.crumb(e.x + a * c + s * 0.45, g + e.y + rand(-0.5, 0.6), e.z - a * s + c * 0.45, s * rand(0.5, 2.8) + rand(-1, 1), rand(0.4, 2.8), c * rand(0.5, 2.8) + rand(-1, 1), 0.7)
    }
    if (Math.random() < k) this.dust(e.x + s * 0.5, g + e.y, e.z + c * 0.5, s * 1.2, 0.2, c * 1.2, 0.7, 24)
  }

  /** Something broke: its picture comes apart into stones that fly the way it was going. */
  private shatter(e: BendFx, g: number, s: number, c: number): void {
    const v = this.near(e.kind, e.x, e.z)
    if (v) v.over = 1
    if (e.kind === 'wall') {
      // its own maker drove it at the foe: everything goes that way. Else the foe's blow topples it toward its maker
      const own = e.shake > 0.6
      const n = v ? v.n : 6
      const heads = own ? 2 : SHOW[this.tier].heads
      for (let i = 0; i < n; i++) {
        const o = i * ROW
        const a = v ? v.p[o + ACROSS] : ((i + 0.5) / n) * 2 * e.size - e.size
        const w = v ? v.p[o + WIDE] * 1.05 : 0.9
        const top = v ? v.p[o + HIGH] * 2.7 : 2.3
        const go = own ? rand(4, 8) : rand(-3.4, -0.2)
        const side = (a / e.size) * rand(0.4, 2) + rand(-0.6, 0.6)
        // three pieces that together are the slab: the foot, the middle, and the head with its grass
        for (let k = this.tier === 'low' ? 1 : 0; k < 3; k++) {
          const y = g + (v ? v.p[o + GROUND] : 0) + top * (0.36 + k * 0.24)
          const f = go * (0.6 + k * 0.35)
          this.slabPiece(k === 2 && i % 2 === 0 && i / 2 < heads, e.x + a * c, y + rand(-0.12, 0.12), e.z - a * s, s * f + c * side, rand(0.2, 1.8) + k * 0.7 + (own ? 1.2 : 0), c * f - s * side, w * rand(0.95, 1.25), top * rand(0.3, 0.44), rand(0.65, 0.95))
        }
        for (let k = 0; k < 2; k++) this.dust(e.x + a * c + rand(-0.3, 0.3), g + rand(0.3, 1.9), e.z - a * s + rand(-0.3, 0.3), s * go * 0.5 + rand(-1.2, 1.2), rand(0, 0.8), c * go * 0.5 + rand(-1.2, 1.2), rand(0.6, 1.1), 34)
        for (let k = this.burst(6); k > 0; k--) this.crumb(e.x + a * c + rand(-0.4, 0.4), g + rand(0.4, 2.4), e.z - a * s + rand(-0.4, 0.4), s * go * rand(0.4, 1.2) + rand(-2.4, 2.4), rand(0.5, 4), c * go * rand(0.4, 1.2) + rand(-2.4, 2.4), 0.6)
      }
      return
    }
    if (e.kind === 'spikes' && v) {
      for (let i = 0; i < v.n; i++) {
        const o = i * ROW
        const a = v.p[o + ACROSS]
        const b = v.p[o + ALONG]
        for (let k = 0; k < 2; k++) this.chunk(e.x + a * c + b * s, g + v.p[o + HIGH] * (0.4 + k * 0.35), e.z - a * s + b * c, rand(-2, 2), rand(0.5, 3), rand(-2, 2), v.p[o + WIDE] * rand(0.5, 0.8), -1)
      }
      this.ring(e.x, e.z, 8, 1.2, 28)
      return
    }
    const big = e.kind === 'face' ? 1.25 : e.kind === 'half' || e.kind === 'wedge' ? 1.1 : e.size
    const y = g + e.y
    const go = e.kind === 'shard' || e.kind === 'slab' ? 2.4 : e.kind === 'face' ? 3.4 : 1.4
    const n = e.kind === 'shard' ? 3 : e.kind === 'slab' ? 9 : 10
    for (let i = this.burst(n); i > 0; i--) {
      this.chunk(e.x + rand(-0.5, 0.5) * big, y + rand(-0.5, 0.6) * big, e.z + rand(-0.5, 0.5) * big, s * go * rand(-0.4, 1.1) + rand(-2.4, 2.4), rand(0.8, 4), c * go * rand(-0.4, 1.1) + rand(-2.4, 2.4), e.kind === 'shard' ? rand(0.12, 0.26) : rand(0.2, 0.52) * Math.max(0.8, big))
    }
    for (let i = this.burst(16 * big); i > 0; i--) this.crumb(e.x, y + rand(-0.4, 0.4) * big, e.z, s * go * rand(-0.2, 1) + rand(-3.4, 3.4), rand(0.5, 4), c * go * rand(-0.2, 1) + rand(-3.4, 3.4), 0.55)
    for (let i = this.burst(7 * big); i > 0; i--) this.dust(e.x + rand(-0.3, 0.3), y + rand(-0.4, 0.3), e.z + rand(-0.3, 0.3), s * go * 0.4 + rand(-1.8, 1.8), rand(0, 1), c * go * 0.4 + rand(-1.8, 1.8), rand(0.6, 1.1), 26 * Math.max(0.7, big))
  }

  // ---- every tick --------------------------------------------------------------------------------------------------

  sync(things: readonly BendThing[], bodies: BendBodies, dt: number, time: number): void {
    this.time = time
    this.serial++
    for (let i = 0; i < this.all.length; i++) this.all[i].begin()
    for (let i = 0; i < things.length; i++) {
      const t = things[i]
      if (t.el !== 'earth') continue
      const v = this.viewOf(t)
      v.seen = this.serial
      if (v.shake > 0) v.shake = Math.max(0, v.shake - dt)
      if (t.phase === 'end' && v.over === 0) v.over = t.hp <= 0 ? 1 : 2
      switch (t.kind) {
        case 'wall': this.wall(v, t); break
        case 'wedge': this.wedge(v, t); break
        case 'half': this.half(v, t, dt); break
        case 'slab': this.slab(v, t, dt); break
        case 'shard': this.shard(v, t, dt); break
        case 'gauntlets': this.gauntlets(v, t, bodies, dt); break
        case 'face': this.face(v, t, dt); break
        case 'spikes': this.spikes(v, t); break
        case 'ride': this.ride(v, t, dt); break
      }
      this.place(v, t)
    }
    for (let i = 0; i < VIEWS; i++) {
      const v = this.views[i]
      if (v.id && v.seen !== this.serial) v.id = 0
    }
    this.stepWhirls(bodies, dt)
    this.stepHeaps(dt)
    this.stepShocks(dt)
    this.chunks.step(SHOW[this.tier].chunks, dt)
    this.heads.step(SHOW[this.tier].heads, dt)
    this.crumbs.step(SHOW[this.tier].crumbs, dt)
    for (let i = 0; i < this.all.length; i++) this.all[i].flush()
    this.soil.copyScale(this.kit.smoke)
    this.soil.update(dt)
  }

  /** How cracked cover looks, in steps, so each blow that matters shows. */
  private hurt(v: View, t: BendThing): number {
    const k = t.maxHp > 0 ? t.hp / t.maxHp : 1
    const step = k > 0.85 ? 0 : k > 0.55 ? 1 : k > 0.28 ? 2 : 3
    if (step > v.step) v.step = step
    return v.step
  }

  private wall(v: View, t: BendThing): void {
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    const was = v.step
    const step = this.hurt(v, t)
    const gone = endShare(t)
    const jolt = v.shake > 0 ? Math.sin(this.time * 95) * 0.1 * v.shake : 0
    const mid = Math.floor(v.n / 2)
    if (step > was && t.phase !== 'end') this.comesOff(v, t, step, was, mid, s, c)
    for (let i = 0; i < v.n; i++) {
      const o = i * ROW
      const p = v.p
      let k = heave(t.t - p[o + WAIT], SHAPE.wall.rise - 0.075)
      let high = p[o + HIGH]
      let turf = 1
      let leanF = p[o + LEANF]
      let leanL = p[o + LEANL]
      let cracked = CRACKED.wall[step] * (0.75 + 0.25 * p[o + ROLL])
      // the second step knocks the top off one slab, the third leaves another leaning
      if (step >= 2 && i === mid) {
        high *= 0.8
        turf = 0
      }
      if (step >= 3 && i === mid + 1) {
        leanF -= 0.17
        leanL += 0.13
        k -= 0.07
      }
      if (t.phase === 'end') {
        if (v.over === 1) {
          // broken: only the stumps are left, and they sink
          high *= 0.3 + 0.12 * p[o + ROLL]
          turf = 0
          cracked = 1
          k -= gone * gone * 1.5
        } else {
          k -= gone ** 1.6 * 1.12
          leanF += (p[o + ROLL] - 0.5) * gone * 0.3
          leanL += (p[o + ROLL] - 0.5) * gone * 0.2
        }
      }
      const along = p[o + ALONG] + jolt
      const a = p[o + ACROSS]
      const y = v.g + p[o + GROUND] - (1 - k) * high * 2.85
      this.stone(this.slabs[p[o + KIND]], t.x + a * c + along * s, y, t.z - a * s + along * c, t.yaw, leanF, leanL, p[o + TURN], p[o + WIDE], high, p[o + DEEP], cracked, p[o + SHIFT], turf, 0)
    }
    if (t.phase === 'end' || t.t > 1.1) return
    // earth still running off the slabs for a moment
    for (let i = Math.random() < 1.1 - t.t ? this.burst(2) : 0; i > 0; i--) {
      const a = rand(-t.half, t.half)
      const f = Math.random() < 0.7 ? 0.5 : -0.5
      this.crumb(t.x + a * c + f * s, v.g + rand(0.8, 2.5) * riseShare(t), t.z - a * s + f * c, s * f * 1.6, 0, c * f * 1.6, 0.1)
    }
  }

  /** A blow too many: a corner drops off a slab, and at the second step the tallest one loses its head. */
  private comesOff(v: View, t: BendThing, step: number, was: number, mid: number, s: number, c: number): void {
    for (let k = 0; k < 2 + step; k++) {
      const f = Math.random() < 0.6 ? 1 : -1
      const a = rand(-t.half, t.half) * 0.9
      this.chunk(t.x + a * c + s * f * 0.45, v.g + rand(1.2, 2.4), t.z - a * s + c * f * 0.45, s * f * rand(0.6, 2) + rand(-0.5, 0.5), rand(0.2, 1.6), c * f * rand(0.6, 2) + rand(-0.5, 0.5), rand(0.2, 0.42))
    }
    if (step < 2 || was >= 2) return
    const o = mid * ROW
    const f = Math.random() < 0.5 ? 1 : -1
    const a = v.p[o + ACROSS]
    this.slabPiece(true, t.x + a * c, v.g + v.p[o + HIGH] * 2.45, t.z - a * s, s * f * 2.2, 1.6, c * f * 2.2, v.p[o + WIDE] * 0.95, 0.6, 0.7)
  }

  private wedge(v: View, t: BendThing): void {
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    const step = this.hurt(v, t)
    const gone = endShare(t)
    const jolt = v.shake > 0 ? Math.sin(this.time * 95) * 0.1 * v.shake : 0
    const k = heave(t.t, SHAPE.wedge.rise) - (t.phase === 'end' ? gone ** 1.5 * 1.1 : 0)
    const size = t.phase === 'end' && v.over === 1 ? 0.35 : 1
    const y = v.g - (1 - k) * t.high * 1.1
    for (let i = 0; i < 2; i++) {
      const a = i ? -0.6 : 0.6
      this.stone(this.halves[i], t.x + a * c + jolt * s, y, t.z - a * s + jolt * c, t.yaw, -gone * 0.1, 0, 0, 1, (t.high / 2.2) * size, 1, CRACKED.wedge[step], v.p[SHIFT], size, 0)
    }
  }

  private half(v: View, t: BendThing, dt: number): void {
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    if (t.phase === 'end') {
      if (v.over === 1) return
    }
    const gone = endShare(t)
    const run = clamp(t.len / SHAPE.half.stop)
    // torn from standing together with the other half: it swings out as it starts, then heels over as it ploughs
    const open = clamp(t.t / 0.12)
    const yaw = t.yaw - t.n * SHAPE.half.spread * (1 - open * (2 - open))
    const heel = t.n * (0.08 + 0.3 * run + gone * 0.25)
    const nose = 0.05 + run * 0.1 + gone * 0.16
    const y = v.g - 0.06 - run * 0.24 - gone ** 1.4 * t.high * 0.95
    const jolt = t.phase === 'live' ? Math.sin(t.t * 80) * 0.02 : 0
    this.stone(this.halves[t.n > 0 ? 0 : 1], t.x, y + jolt, t.z, yaw, nose, heel, 0, 1, t.high / 2.05, 1, 0.3 + run * 0.3, v.p[SHIFT], 1, 0)
    // the earth it pushes along in front of it
    const bow = clamp(t.len / 0.5) * (1 - gone)
    if (bow > 0) this.stone(this.heapsMesh, t.x + s * 0.5, v.g - 0.02, t.z + c * 0.5, t.yaw + v.p[TURN], 0, 0, 0, 0.92, (1.3 + run * 0.8) * bow, 0.92, 0, v.p[SHIFT], 1, 0)
    if (t.phase !== 'live') return
    // the furrow: earth thrown up to both sides, most of it outward, and a line of torn ground behind
    v.odo += Math.hypot(t.x - v.x, t.z - v.z)
    if (v.odo > 0.62) {
      v.odo = 0
      this.heap(v.id, t.x - s * 0.5, t.z - c * 0.5, 0.62, 0.95)
      if (v.marks++ % 2 === 0) this.kit.earth.crack(t.x, t.z, 1.7, t.yaw)
    }
    for (let i = this.many(150, dt); i > 0; i--) {
      const k = Math.random() < 0.75 ? t.n : -t.n
      const x = t.x + s * 0.7 + c * k * 0.5
      const z = t.z + c * 0.7 - s * k * 0.5
      this.crumb(x, v.g + 0.12, z, t.vx * 0.3 + c * k * rand(1, 4), rand(1.5, 4.6), t.vz * 0.3 - s * k * rand(1, 4))
    }
    for (let i = this.many(42, dt); i > 0; i--) this.dust(t.x - s * 0.3 + c * t.n * 0.5, v.g + 0.2, t.z - c * 0.3 - s * t.n * 0.5, c * t.n * rand(0.5, 2), rand(0.2, 0.9), -s * t.n * rand(0.5, 2), rand(0.6, 1), 26)
    if (Math.random() < 14 * dt * this.share) this.chunk(t.x + s * 0.6, v.g + 0.2, t.z + c * 0.6, t.vx * 0.35 + c * t.n * rand(1, 3), rand(2.5, 4.5), t.vz * 0.35 - s * t.n * rand(1, 3), rand(0.12, 0.28), 0.8)
  }

  private slab(v: View, t: BendThing, dt: number): void {
    if (t.phase === 'end') return this.letGo(v, t, 0.5)
    const p = v.p
    const flying = t.phase === 'live'
    const age = t.t
    // it hangs with a slow roll, never quite still; in the air it turns a little
    const sway = Math.sin(age * 3.1 + p[TURN]) * 0.03
    const roll = flying ? sway + (p[ROLL] < 0.5 ? -1 : 1) * t.pt * 1.5 : (1 - riseShare(t)) * 0.35 + sway
    const pitch = flying ? -0.12 - t.pt * 0.5 : -0.05 + Math.sin(age * 2.3) * 0.02
    if (t.n === 1) {
      // the follow-up's boulder: one great lump, tumbling end over end
      const d = t.r * 2.15
      this.stone(this.lump, t.x, v.g + t.y, t.z, t.yaw, flying ? t.pt * 4.2 : sway, roll * 0.4, p[TURN], d * 1.05, d * 0.95, d, 0.16, p[SHIFT], 0.5, 0.1)
      this.rain(v, t, dt, flying, t.r, t.r)
      return
    }
    // it is coming apart from the moment it is struck: the cracks run through it and pieces fall behind
    this.stone(this.block, t.x, v.g + t.y, t.z, t.yaw, pitch, roll, 0, 1, 1, 1, flying ? clamp(0.4 + t.pt * 1.6, 0, 0.95) : 0.12, p[SHIFT], 1, 0)
    if (flying) {
      const s = Math.sin(t.yaw)
      const c = Math.cos(t.yaw)
      for (let i = 0; i < SPLITS.length; i++) {
        const o = SPLITS[i]
        const u = t.pt - o[4]
        if (u <= 0) continue
        const far = 1 + u * 2.6
        const back = o[2] - u * 3.4
        const a = o[0] * far
        this.stone(this.lump, t.x + a * c + back * s, v.g + t.y + o[1] * far - u * u * 2.4, t.z - a * s + back * c, t.yaw + i, u * (5 + i), u * (i % 2 ? -4 : 4), i, o[3], o[3] * 0.8, o[3], 0.1, p[SHIFT] + i * 3, 0, 0.1)
      }
      for (let i = this.many(26, dt); i > 0; i--) this.chunk(v.x + rand(-0.4, 0.4), v.g + t.y + rand(-0.4, 0.3), v.z + rand(-0.4, 0.4), t.vx * rand(0.2, 0.5) + rand(-1, 1), rand(-0.4, 1.6), t.vz * rand(0.2, 0.5) + rand(-1, 1), rand(0.07, 0.17), Math.random() < 0.4 ? 0.7 : 0)
      // the wind of its passing drags the dust up off the grass under it
      for (let i = this.many(46, dt); i > 0; i--) {
        const u = Math.random()
        const k2 = Math.random() < 0.5 ? -1 : 1
        this.dust(v.x + (t.x - v.x) * u, v.g + 0.12, v.z + (t.z - v.z) * u, t.vx * 0.1 + c * k2 * rand(0.6, 2), rand(0.2, 0.9), t.vz * 0.1 - s * k2 * rand(0.6, 2), rand(0.5, 0.8), 22)
      }
    }
    this.rain(v, t, dt, flying, 0.5, 0.55)
  }

  private shard(v: View, t: BendThing, dt: number): void {
    if (t.phase === 'end') return this.letGo(v, t, 0.24)
    const p = v.p
    const flying = t.phase === 'live'
    const d = t.r * 2.1
    const spin = p[TURN] + (flying ? t.pt * 7 : t.t * 0.5)
    this.stone(this.lump, t.x, v.g + t.y, t.z, t.yaw, flying ? t.pt * 5 : 0.2, p[ROLL] - 0.5, spin, d * 1.05, d * (0.85 + 0.2 * p[ROLL]), d, 0.1, p[SHIFT], 0, 0.15)
    this.rain(v, t, dt, flying, t.r * 0.7, t.r * 0.8)
  }

  /** Soil raining off a stone that hangs; dust and grit left behind one that flies. */
  private rain(v: View, t: BendThing, dt: number, flying: boolean, wide: number, low: number): void {
    const big = t.kind === 'slab' ? 1 : 0.35
    if (!flying) {
      for (let i = this.many((t.t < 0.35 ? 110 : 26) * big, dt); i > 0; i--) this.crumb(t.x + rand(-wide, wide), v.g + Math.max(0.05, t.y - low), t.z + rand(-0.3, 0.3), rand(-0.4, 0.4), rand(-0.6, 0.4), rand(-0.4, 0.4), 0.08)
      return
    }
    for (let i = this.many(75 * big, dt); i > 0; i--) this.crumb(v.x + rand(-wide, wide) * 0.8, v.g + t.y + rand(-low, low), v.z + rand(-wide, wide) * 0.8, t.vx * 0.22 + rand(-0.7, 0.7), rand(-0.5, 0.9), t.vz * 0.22 + rand(-0.7, 0.7), 0.35)
    for (let i = this.many(70 * big, dt); i > 0; i--) {
      const u = Math.random()
      this.dust(v.x + (t.x - v.x) * u, v.g + t.y + rand(-0.2, 0.2), v.z + (t.z - v.z) * u, t.vx * 0.08, rand(-0.1, 0.4), t.vz * 0.08, rand(0.35, 0.65), 22 * (0.5 + big * 0.6))
    }
  }

  /** A hanging stone whose move was broken off: it drops and rolls. */
  private letGo(v: View, t: BendThing, size: number): void {
    if (v.over !== 2 || v.marks) return
    v.marks = 1
    for (let i = 0; i < 3; i++) this.chunk(t.x + rand(-0.3, 0.3), v.g + v.y + rand(-0.2, 0.3), t.z + rand(-0.3, 0.3), rand(-0.8, 0.8), rand(0, 1), rand(-0.8, 0.8), size * rand(0.7, 1.2))
  }

  private gauntlets(v: View, t: BendThing, bodies: BendBodies, dt: number): void {
    if (v.arc > 0) v.arc = Math.max(0, v.arc - dt)
    for (let h = 0; h < 2; h++) {
      if (!bodies.part(t.by, HANDS[h][0], this.a) || !bodies.part(t.by, HANDS[h][1], this.b)) continue
      // the arm's own frame: z from the elbow to the fist
      const z = this.w.subVectors(this.a, this.b).normalize()
      const x = this.u.set(z.z, 0, -z.x)
      if (x.lengthSq() < 1e-4) x.set(1, 0, 0)
      x.normalize()
      const y = this.v.crossVectors(z, x)
      const o = h * 3
      if (t.phase === 'end') {
        if (!v.marks) {
          for (let i = 0; i < PLATES.length; i++) {
            const d = PLATES[i]
            this.chunk(this.a.x + z.x * d[1] + rand(-0.1, 0.1), this.a.y + z.y * d[1], this.a.z + z.z * d[1] + rand(-0.1, 0.1), rand(-1.2, 1.2), rand(0, 1.4), rand(-1.2, 1.2), (d[2] + d[4]) * 0.5)
          }
          for (let i = this.burst(8); i > 0; i--) this.crumb(this.a.x, this.a.y, this.a.z, rand(-1.5, 1.5), rand(-0.5, 1.5), rand(-1.5, 1.5), 0.5)
          if (h === 1) v.marks = 1
        }
        continue
      }
      for (let i = 0; i < PLATES.length; i++) {
        const d = PLATES[i]
        // each plate snaps in from the side, the fist's block first
        const u = clamp((t.t - d[5]) / 0.1)
        const shut = u * u
        const r = (i === 0 ? 0 : i === 1 ? 0.1 : 0.115) + (1 - shut) * 0.45
        const a = d[0] + (h ? 0.5 : 0) + (1 - shut) * 1.2
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const l = d[1] - (1 - shut) * 0.1
        const big = t.boost?.size ?? 1
        this.m.makeBasis(x, y, z)
        this.q.setFromRotationMatrix(this.m)
        this.q.multiply(this.q2.setFromAxisAngle(this.s.set(0, 0, 1), a - Math.PI / 2))
        this.p.set(
          this.a.x + ((x.x * ca + y.x * sa) * r + z.x * l) * big,
          this.a.y + ((x.y * ca + y.y * sa) * r + z.y * l) * big,
          this.a.z + ((x.z * ca + y.z * sa) * r + z.z * l) * big,
        )
        const k = u <= 0 ? 0 : (0.6 + 0.4 * shut) * big
        this.lump.put(this.m.compose(this.p, this.q, this.s.set(d[2] * k * 1.1, d[3] * k * 1.1, d[4] * k * 1.1)), 0.15, i * 2.7 + h * 5, 0, 0.12)
      }
      // a heavy arc of grit and dust along the fist's way through the air
      if (v.hasWas) {
        const dx = this.a.x - v.was[o]
        const dy = this.a.y - v.was[o + 1]
        const dz = this.a.z - v.was[o + 2]
        const sp = Math.hypot(dx, dy, dz) / Math.max(dt, 1e-4)
        if (sp > 2.5) {
          const k = clamp((sp - 2.5) / 6) * (v.arc > 0 ? 1.6 : 0.6)
          for (let i = this.many(110 * k, dt); i > 0; i--) {
            const u = Math.random()
            this.crumb(v.was[o] + dx * u, v.was[o + 1] + dy * u, v.was[o + 2] + dz * u, (dx / dt) * 0.12 + rand(-0.6, 0.6), (dy / dt) * 0.12 + rand(-0.4, 0.6), (dz / dt) * 0.12 + rand(-0.6, 0.6), 0.4)
          }
          if (v.arc > 0) for (let i = this.many(70 * k, dt); i > 0; i--) this.kit.fx.spark(this.a.x + rand(-0.1, 0.1), this.a.y + rand(-0.1, 0.1), this.a.z + rand(-0.1, 0.1), (dx / dt) * 0.25 + rand(-1, 1), (dy / dt) * 0.25 + rand(-0.6, 1.2), (dz / dt) * 0.25 + rand(-1, 1), v.g)
          // (dust only on the strike itself: on the way back past the hip it would hang between him and the camera)
          for (let i = v.arc > 0 ? this.many(80 * k, dt) : 0; i > 0; i--) {
            const u = Math.random()
            this.dust(v.was[o] + dx * u, v.was[o + 1] + dy * u, v.was[o + 2] + dz * u, (dx / dt) * 0.05, (dy / dt) * 0.05, (dz / dt) * 0.05, rand(0.3, 0.5), 17)
          }
        }
      }
      v.was[o] = this.a.x
      v.was[o + 1] = this.a.y
      v.was[o + 2] = this.a.z
    }
    v.hasWas = true
  }

  private face(v: View, t: BendThing, dt: number): void {
    if (t.phase === 'end') {
      if (v.over === 2) this.fallApart(v, t)
      return
    }
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    const p = v.p
    const step = this.hurt(v, t)
    const going = t.vx !== 0 || t.vz !== 0
    const jolt = v.shake > 0 ? Math.sin(this.time * 100) * 0.14 * v.shake : 0
    for (let i = 0; i < v.n; i++) {
      const o = i * ROW
      const k = heave(t.t - p[o + WAIT], 0.1)
      const spread = 1 + step * 0.012 + (going ? 0.03 : 0)
      const a = p[o + ACROSS] * spread
      const tremble = going ? 0 : Math.sin(t.t * 17 + i * 2.1) * 0.006
      const b = p[o + ALONG] + jolt - (1 - k) * 0.3 + (going ? (p[o + ROLL] - 1) * 0.12 : 0)
      const y = v.g + p[o + ROLL] * spread * k - (1 - k) * 0.4 + tremble
      const kind = p[o + KIND]
      const flat = kind > 3
      const turn = kind === 1 || kind === 3 || kind === 5 ? Math.PI : 0
      const over = kind === 2 || kind === 3 ? Math.PI : 0
      this.stone(flat ? this.block : this.lump, t.x + a * c + b * s, y, t.z - a * s + b * c, t.yaw + p[o + TURN], p[o + LEANF] + (going ? 0.14 : 0), p[o + LEANL] + over, turn, p[o + WIDE] / (flat ? 1.2 : 1), p[o + HIGH] / (flat ? 1.1 : 1), p[o + DEEP] / (flat ? 0.6 : 1), CRACKED.face[step], p[o + SHIFT], 0, flat ? 0 : 0.1)
    }
    const rate = going ? 90 : t.t < 0.4 ? 70 : 10
    for (let i = this.many(rate, dt); i > 0; i--) {
      const a = rand(-t.half, t.half)
      this.crumb(t.x + a * c, v.g + rand(0.1, 0.5), t.z - a * s, t.vx * 0.3 + rand(-0.5, 0.5), rand(-0.2, going ? 2 : 0.3), t.vz * 0.3 + rand(-0.5, 0.5), 0.3)
    }
    if (going) for (let i = this.many(50, dt); i > 0; i--) this.dust(t.x + rand(-1, 1) * c, v.g + 0.2, t.z - rand(-1, 1) * s, t.vx * 0.15 + rand(-0.6, 0.6), rand(0.1, 0.7), t.vz * 0.15 + rand(-0.6, 0.6), rand(0.5, 0.9), 26)
  }

  /** Let go of: the shield's stones drop where they hang. */
  private fallApart(v: View, t: BendThing): void {
    if (v.marks) return
    v.marks = 1
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    for (let i = 0; i < v.n; i++) {
      const o = i * ROW
      const a = v.p[o + ACROSS]
      this.chunk(t.x + a * c, v.g + v.p[o + ROLL], t.z - a * s, rand(-0.5, 0.5) + s * 0.6, rand(-0.5, 0.6), rand(-0.5, 0.5) + c * 0.6, (v.p[o + WIDE] + v.p[o + HIGH]) * 0.32)
    }
  }

  private spikes(v: View, t: BendThing): void {
    if (t.pt < 0 || t.len === 0) return
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    const step = this.hurt(v, t)
    const gone = endShare(t)
    const age = t.phase === 'rise' ? t.pt : riseTime(t) + t.pt
    const jolt = v.shake > 0 ? Math.sin(this.time * 95) * 0.09 * v.shake : 0
    if (!v.marks) {
      v.marks = 1
      // earth heaped round their feet, in front and behind
      const n = this.tier === 'low' ? 2 : 4
      for (let i = 0; i < n; i++) this.heapAt(v, t, (((i + 0.5) / n) * 2 - 1) * (t.half + 0.1), i % 2 ? 0.34 : -0.3, 0.45 + (t.half / n) * 0.7, 1.15)
    }
    for (let i = 0; i < v.n; i++) {
      const o = i * ROW
      const p = v.p
      let high = p[o + HIGH]
      let k = t.phase === 'end' ? 1 - gone ** 1.5 * 1.15 : heave(age - p[o + WAIT], 0.09)
      if (t.phase === 'end' && v.over === 1) high *= 0.3
      if (k <= 0) continue
      const a = p[o + ACROSS]
      const b = p[o + ALONG] + jolt
      this.stone(this.column, t.x + a * c + b * s, v.g + p[o + GROUND] - (1 - k) * high * 1.06, t.z - a * s + b * c, t.yaw, p[o + LEANF], p[o + LEANL], p[o + TURN], p[o + WIDE], high, p[o + DEEP], CRACKED.spikes[step], p[o + SHIFT], 0, -1)
    }
  }

  private ride(v: View, t: BendThing, dt: number): void {
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    const p = v.p
    const gone = endShare(t)
    if (t.phase === 'end') {
      if (!v.marks) {
        v.marks = 1
        for (let i = 0; i < 6; i++) this.chunk(t.x + rand(-0.6, 0.6), v.g + 0.2, t.z + rand(-0.8, 0.8), rand(-1.4, 1.4) + v.va * s * 0.25, rand(0.8, 2.6), rand(-1.4, 1.4) + v.va * c * 0.25, rand(0.2, 0.42))
      }
      this.stone(this.board, t.x, v.g + v.y * (1 - clamp(t.pt / 0.08)) - gone ** 1.3 * 0.5, t.z, t.yaw, 0, 0, 0, 1, 1, 1, 0.8, p[SHIFT], 1, 0)
      return
    }
    // it leans into a turn and noses up when it is driven on: both follow the speed's changes, eased
    const va = t.vx * s + t.vz * c
    const vl = t.vx * c - t.vz * s
    const k = Math.min(1, dt * 7)
    const vy = (t.y - v.y) / Math.max(dt, 1e-4)
    if (v.hasWas && dt > 0) {
      v.bank += (clamp(((vl - v.vl) / dt) * 0.035, -0.42, 0.42) - v.bank) * k
      v.pitch += (clamp(((va - v.va) / dt) * -0.016 - vy * 0.05, -0.32, 0.32) - v.pitch) * k
    }
    v.hasWas = true
    v.va = va
    v.vl = vl
    const up = heave(t.t, riseTime(t))
    const bob = Math.sin(t.t * 5.3) * 0.012 * clamp(t.y * 3)
    const y = v.g + t.y - (1 - up) * 0.4 + bob
    this.stone(this.board, t.x, y, t.z, t.yaw, v.pitch, v.bank, 0, 1, 1, 1, 0.12, p[SHIFT], 1, 0)
    const speed = Math.hypot(t.vx, t.vz)
    const lift = clamp((t.y - 0.05) / 0.25)
    if (lift > 0) {
      for (let i = 0; i < v.n; i++) {
        const o = i * ROW
        const a = p[o + ACROSS]
        const b = p[o + ALONG] - clamp(speed * 0.035, 0, 0.4)
        const d = p[o + WIDE] * lift
        const h = y + p[o + HIGH] * (0.6 + 0.4 * lift) + Math.sin(t.t * 4 + p[o + ROLL]) * 0.03
        this.stone(this.lump, t.x + a * c + b * s, Math.max(v.g + 0.05, h), t.z - a * s + b * c, t.yaw, t.t * 1.2 + i, i, 0, d, d, d, 0, p[o + SHIFT], 0, 0.5)
      }
      for (let i = this.many(16 + speed * 5, dt); i > 0; i--) this.crumb(t.x + rand(-0.6, 0.6), y - 0.35, t.z + rand(-0.8, 0.8), t.vx * 0.3 + rand(-0.4, 0.4), rand(-0.6, 0.2), t.vz * 0.3 + rand(-0.4, 0.4), 0.1)
    }
    // the bow wave: boulders shouldered up out of the field, rolling over as the board drives them along
    const wake = clamp((speed - 1.5) / 5) * (1 - clamp((t.y - 0.9) / 0.8))
    if (wake > 0) {
      const few = this.tier === 'low' ? 5 : BOW.length
      for (let i = 0; i < few; i++) {
        const o = BOW[i]
        const churn = Math.sin(t.t * (7 + (i % 3)) + i * 2.3)
        const a = o[0] * (1 + 0.05 * churn)
        const b = o[1] + 0.09 * Math.sin(t.t * 9 + i)
        const x = t.x + a * c + b * s
        const z = t.z - a * s + b * c
        const d = o[2] * (0.55 + 0.45 * wake) * (0.9 + 0.1 * churn)
        this.stone(this.lump, x, surfaceAt(x, z) + d * (0.14 + 0.2 * wake * (0.5 + 0.5 * churn)), z, t.yaw, t.t * -5.5 + i * 1.9, i * 1.3, i, d * 1.1, d * 0.85, d, 0.1, p[SHIFT] + i * 2.1, 0, 0.35)
      }
      // gravel: up off the bow to both sides, and a tail thrown high behind
      for (let i = this.many(speed * 13 * wake, dt); i > 0; i--) {
        const k2 = Math.random() < 0.5 ? -1 : 1
        const tail = Math.random() < 0.45
        const a = tail ? rand(-0.5, 0.5) : k2 * rand(0.7, 1)
        const b = tail ? rand(-1.2, -0.9) : rand(0, 1)
        const x = t.x + a * c + b * s
        const z = t.z - a * s + b * c
        const out = tail ? rand(-1, 1) : k2 * rand(1.6, 4)
        const on = tail ? rand(-0.05, 0.2) : rand(0.35, 0.7)
        this.crumb(x, v.g + 0.15, z, t.vx * on + c * out, rand(2.4, tail ? 5.6 : 4.2), t.vz * on - s * out, 0.6)
      }
      for (let i = this.many(speed * 2.2 * wake, dt); i > 0; i--) this.chunk(t.x - s + rand(-0.5, 0.5) * c, v.g + 0.2, t.z - c - rand(-0.5, 0.5) * s, t.vx * 0.2 + rand(-1.6, 1.6), rand(2.4, 4.8), t.vz * 0.2 + rand(-1.6, 1.6), rand(0.08, 0.2), 0.4)
      v.odo += speed * dt
      if (v.odo > 0.7) {
        v.odo = 0
        this.heap(v.id, t.x - s * 0.9, t.z - c * 0.9, 0.7, 0.9)
        if (v.step++ % 3 === 0) this.kit.earth.crack(t.x, t.z, 1.8, t.yaw)
      }
    }
    // the ground feels it pass
    if (speed > 1.5) {
      for (let i = this.many(speed * 8, dt); i > 0; i--) {
        const k2 = Math.random() < 0.5 ? -1 : 1
        this.dust(t.x - s * rand(0, 0.9) + c * k2 * 0.45, v.g + 0.12, t.z - c * rand(0, 0.9) - s * k2 * 0.45, t.vx * 0.12 + c * k2 * rand(0.6, 1.8), rand(0.1, 0.5), t.vz * 0.12 - s * k2 * rand(0.6, 1.8), rand(0.6, 1), 23)
      }
    }
  }

  /** The low whirl of dust and pebbles round a spinning fighter's feet; it stands above the tall grass. */
  private stepWhirls(bodies: BendBodies, dt: number): void {
    for (let n = 0; n < this.whirls.length; n++) {
      const w = this.whirls[n]
      if (w.t > WHIRL.time) continue
      // the foot pushes off: a whole ring of dust at once (once, also when the clock stands still on this very tick)
      const kick = w.t === 0 && dt > 0 ? this.burst(14) : 0
      w.t += dt
      if (!bodies.part(w.id, 'hips', this.a)) continue
      const g = surfaceAt(this.a.x, this.a.z)
      const k = Math.sin(Math.PI * clamp(w.t / WHIRL.time))
      const over = w.t > WHIRL.time
      for (let i = this.many(80 * k, dt) + kick; i > 0; i--) {
        const a = Math.random() * TAU
        const r = rand(0.5, 0.95)
        const sp = rand(2.8, 4.6)
        // round the feet, the way the fighter turns, drifting out
        this.dust(this.a.x + Math.sin(a) * r, g + rand(0.1, 0.5), this.a.z + Math.cos(a) * r, Math.cos(a) * sp + Math.sin(a) * 0.9, rand(0.2, 1.1), -Math.sin(a) * sp + Math.cos(a) * 0.9, rand(0.4, 0.75), 23)
      }
      for (let i = this.many(60 * k, dt) + (kick >> 1); i > 0; i--) {
        const a = Math.random() * TAU
        this.crumb(this.a.x + Math.sin(a) * 0.6, g + 0.1, this.a.z + Math.cos(a) * 0.6, Math.cos(a) * 3 + Math.sin(a), rand(1, 2.8), -Math.sin(a) * 3 + Math.cos(a), 0.05)
      }
      // pebbles circle him, and are flung off as he comes back on guard
      for (let i = 0; i < WHIRL.pebbles; i++) {
        const a = (i / WHIRL.pebbles) * TAU + w.t * WHIRL.turn
        const r = 0.72 + 0.14 * (i % 3)
        const d = 0.09 + 0.035 * (i % 3)
        const x = this.a.x + Math.sin(a) * r
        const y = g + 0.06 + k * (0.22 + 0.13 * ((i * 2) % 5))
        const z = this.a.z + Math.cos(a) * r
        if (over) this.chunk(x, y, z, Math.cos(a) * 3.4, 1.2, -Math.sin(a) * 3.4, d, i % 2 ? 0.7 : 0)
        else this.stone(this.lump, x, y, z, a, w.t * 9 + i, i, 0, d, d * 0.8, d, 0, i * 3.7, 0, i % 2 ? 0.7 : 0)
      }
    }
  }

  private stepHeaps(dt: number): void {
    const most = SHOW[this.tier].heaps
    for (let i = 0; i < this.heaps.length; i++) {
      const h = this.heaps[i]
      if (!h.on) continue
      if (i >= most) {
        h.on = false
        continue
      }
      h.t += dt
      if (h.owner) {
        let up = false
        for (let k = 0; k < VIEWS && !up; k++) up = this.views[k].id === h.owner && !this.views[k].over
        if (!up) h.owner = 0
      } else h.left -= dt
      if (h.left <= 0) {
        h.on = false
        continue
      }
      const k = heave(h.t, 0.1) * clamp(h.left / 0.7)
      this.stone(this.heapsMesh, h.x, h.g - 0.01, h.z, h.yaw, 0, 0, 0, h.r * (0.55 + 0.45 * k), h.h * k, h.r * (0.55 + 0.45 * k), 0, i * 1.7, k > 0.3 ? 1 : 0, 0)
    }
  }
}
