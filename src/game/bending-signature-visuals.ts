// How the twelve signature moves look (their rules: bending-signature-world.ts; numbers: bending-signature-moves.ts).
// Everything is laid out again each tick from the thing itself, out of real stuff: split bedrock (the stone moves' own
// rock), running water and ice (the water moves' own shaders), and skins of fire, wind, dust, lightning and molten ground
// (bending-signature-skins.ts). Each move has its stages: something gathers, it strikes, and it leaves something behind.
//
// Eight meshes for all of it, made once in the constructor and compiled in `warm`; loose bits (sparks, drops, dust,
// scorch, cracks, light) come from the pools the rest of the game draws with.

import * as THREE from 'three'
import { chipShape, columnShape, lumpShape, stoneLook, triangles } from './bending-earth-geo.ts'
import type { BendBodies, BendKit, BendLook } from './bending-look.ts'
import { SIGN } from './bending-signature-moves.ts'
import { SKIN, WET, flowSkins, waterSkins, type Skins, type Zoom } from './bending-signature-skins.ts'
import { BEAT, clapSize, dragonAt, dragonFly, lanceSpots, mountainAt, serpentAt, serpentFly } from './bending-signature-world.ts'
import { SPECK, Specks, iceMesh, patchMesh, waterShared, type IceMesh, type WaterShared } from './bending-water-geo.ts'
import { endShare, endTime, mulberry, type BendFx, type BendThing } from './bending-world.ts'
import { BOLTLIGHT } from './fire-visuals.ts'
import { blast } from './impact-visuals.ts'
import { SHOCK_AIR, SHOCK_FIRE, SHOCK_SPARK } from './shock-rings.ts'
import { surfaceAt } from './terrain.ts'

const TAU = Math.PI * 2
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v)
const smooth = (a: number, b: number, v: number): number => {
  const u = clamp((v - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u
const rand = (r: number): number => (Math.random() * 2 - 1) * r
/** Broken out of the ground: up in a blink, a little too far, and back. */
const heave = (age: number, time: number): number => {
  if (age <= 0) return 0
  const u = age / time
  return u < 1 ? 1.08 * (1 - (1 - u) ** 3) : 1 + 0.08 * Math.exp(-(age - time) * 9)
}

const SHARE = { low: 0.4, medium: 0.7, high: 1 } as const
const MAX = { lumps: 150, columns: 40, chips: 90, ice: 24, patches: 16, flow: 18, water: 8 } as const
/** Metres of river that show behind its head. */
const RIVER = 13

/** One kind of stone, many times. */
class Stones {
  readonly mesh: THREE.InstancedMesh
  readonly tris: number
  private readonly look: THREE.InstancedBufferAttribute
  n = 0
  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, private readonly most: number) {
    this.tris = triangles(geo)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iStone', this.look)
    this.mesh = new THREE.InstancedMesh(geo, mat, most)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.visible = false
    scene.add(this.mesh)
  }
  /** `hurt` how cracked, `shift` its own grain, `soil` earth on it (below 0: black basalt). */
  put(m: THREE.Matrix4, hurt: number, shift: number, soil: number): void {
    if (this.n >= this.most) return
    m.toArray(this.mesh.instanceMatrix.array as Float32Array, this.n * 16)
    this.look.setXYZW(this.n++, hurt, shift, 0, soil)
  }
  flush(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (this.n) this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true
  }
}

/** A stone of a move's layout: its place, size and turn, made once from the thing's seed. */
interface Rock {
  x: number; y: number; z: number
  sx: number; sy: number; sz: number
  rx: number; ry: number; rz: number
  wait: number
}

/** What the picture of one thing remembers. */
interface Memo {
  used: number
  rocks: Rock[]
  /** ice, or whatever else it laid out once */
  spots: ReturnType<typeof lanceSpots>
  light: { light?: number }
  /** how much of its loose stuff is owed (parts of a particle carry over) */
  owed: number
  /** where it last was */
  x: number
  y: number
  z: number
}

export class BendSignatureVisuals implements BendLook {
  private readonly lumps: Stones
  private readonly columns: Stones
  private readonly chips: Stones
  private readonly shared: WaterShared = waterShared()
  private readonly ice: IceMesh
  private readonly patches: IceMesh
  private readonly specks: Specks
  private readonly flow: Skins
  private readonly flowTime: { value: number }
  private readonly wet: Skins
  private readonly memos = new Map<number, Memo>()
  private iceN = 0
  private patchN = 0
  private share: number = SHARE.high
  private tick = 0
  private clears = 0
  private clock = 0
  private dt = 0
  private drawn = 0
  private readonly made: Record<string, number> = {}
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly a = new THREE.Vector3()
  private readonly b = new THREE.Vector3()

  constructor(private readonly kit: BendKit) {
    const stone = stoneLook().mat
    this.lumps = new Stones(kit.scene, lumpShape(), stone, MAX.lumps)
    this.columns = new Stones(kit.scene, columnShape(), stone, MAX.columns)
    this.chips = new Stones(kit.scene, chipShape(), stone, MAX.chips)
    this.ice = iceMesh(kit.scene, this.shared, MAX.ice)
    this.patches = patchMesh(kit.scene, this.shared, MAX.patches)
    this.specks = new Specks(kit.scene, this.shared, 700)
    const f = flowSkins(kit.scene, MAX.flow)
    this.flow = f.skins
    this.flowTime = f.time
    this.wet = waterSkins(kit.scene, this.shared, MAX.water)
    this.flush()
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.share = SHARE[tier]
    this.ice.mesh.castShadow = tier !== 'low'
  }

  clear(): void {
    this.clears++
    this.memos.clear()
    this.empty()
    this.flush()
    this.specks.clear()
  }

  info(): Record<string, number> {
    return {
      signs: this.drawn, stones: this.lumps.n + this.columns.n + this.chips.n, signIce: this.iceN, skins: this.flow.n, signWater: this.wet.n,
      signTris: this.lumps.n * this.lumps.tris + this.columns.n * this.columns.tris + this.chips.n * this.chips.tris, ...this.made,
    }
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    if (this.memos.size) return
    const mine = this.clears
    this.empty()
    this.m.makeTranslation(0, -400, 0)
    for (const r of [this.lumps, this.columns, this.chips]) r.put(this.m, 0, 0, 0)
    this.crystal(0, -400, 0, 0, 0, 0, 1, 1, 0, 0)
    this.patch(0, 0, 1, 0, 0, 0, -400)
    for (const [skins, kind] of [[this.flow, 0], [this.wet, 0]] as const) {
      skins.open(kind, 0)
      for (let i = 0; i < skins.rows; i++) skins.ring(0, -400 - i, 0, 0, 1, 0, 1, 1)
    }
    this.flush()
    this.specks.mesh.visible = true
    try {
      await renderer.compileAsync(scene, camera)
    } finally {
      if (mine === this.clears) this.clear()
    }
  }

  // ---- small helpers -----------------------------------------------------------------------------------------------

  private empty(): void {
    this.lumps.n = this.columns.n = this.chips.n = 0
    this.iceN = this.patchN = 0
    this.flow.begin()
    this.wet.begin()
  }

  private flush(): void {
    for (const r of [this.lumps, this.columns, this.chips]) r.flush()
    for (const [o, n] of [[this.ice, this.iceN], [this.patches, this.patchN]] as const) {
      o.mesh.count = n
      o.mesh.visible = n > 0
      if (n) o.mesh.instanceMatrix.needsUpdate = o.look.needsUpdate = true
    }
    this.flow.end()
    this.wet.end()
  }

  private many(n: number): number {
    const k = n * this.share
    return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0)
  }

  private memo(t: BendThing): Memo {
    let o = this.memos.get(t.id)
    if (!o) {
      o = { used: 0, rocks: [], spots: [], light: {}, owed: 0, x: t.x, y: t.y, z: t.z }
      this.memos.set(t.id, o)
      this.made[t.move] = (this.made[t.move] ?? 0) + 1
    }
    o.used = this.tick
    return o
  }

  /** The thing being drawn comes from a charged move: everything it is made of is that much bigger. */
  private zoom: Zoom | null = null
  private readonly bigger: Zoom = { k: 1, x: 0, y: 0, z: 0, lift: 0, fat: false }
  private zoomed(x: number, y: number, z: number): THREE.Vector3 {
    const o = this.zoom
    if (!o || o.fat) return this.p.set(x, y, z)
    return this.p.set(o.x + (x - o.x) * o.k, o.y + (y - o.y) * o.k + o.lift, o.z + (z - o.z) * o.k)
  }
  private setZoom(t: BendThing | null): void {
    this.zoom = this.flow.zoom = this.wet.zoom = null
    const k = t?.boost?.size
    if (!t || !k) return
    const o = Object.assign(this.bigger, { k, x: t.x, y: surfaceAt(t.x, t.z), z: t.z, lift: 0, fat: false })
    if (t.move === 'serpent-tide') o.fat = true
    else if (t.move === 'twin-dragons') o.fat = t.n === 0 && t.phase !== 'end'
    else if (t.move === 'ball-lightning') o.y += SIGN.orb.y
    else if (t.move === 'thunderclap') o.k = clapSize(t)
    else if (t.move === 'falling-mountain' && t.n === 1 && t.phase !== 'end') {
      // it grows round itself, not away from where it will land; and it comes down from as high as it was held
      const p = mountainAt(t, t.t)
      o.y = o.y * (1 - p.u) + surfaceAt(t.tx ?? p.x, t.tz ?? p.z) * p.u + p.y
      o.x = p.x
      o.z = p.z
      o.lift = SIGN.mountain.lift * (k - 1) * (1 - p.u)
    }
    this.zoom = this.flow.zoom = this.wet.zoom = o
  }

  private stone(set: Stones, x: number, y: number, z: number, sx: number, sy: number, sz: number, q: THREE.Quaternion, hurt: number, shift: number, soil: number): void {
    set.put(this.m.compose(this.zoomed(x, y, z), q, this.s.set(sx, sy, sz).multiplyScalar(this.zoom?.k ?? 1)), hurt, shift, soil)
  }

  /** A crystal of ice from its foot (x, y, z) along `tip` (radians off straight up, toward `turn`). */
  private crystal(x: number, y: number, z: number, lean: number, turn: number, spin: number, wide: number, long: number, frost: number, seed: number, crack = 0): void {
    if (this.iceN >= MAX.ice) return
    this.q.setFromEuler(this.e.set(lean, turn, 0, 'YXZ')).multiply(this.q2.setFromAxisAngle(UP, spin))
    this.m.compose(this.zoomed(x, y, z), this.q, this.s.set(wide, long, wide * 0.8).multiplyScalar(this.zoom?.k ?? 1))
    this.m.toArray(this.ice.mesh.instanceMatrix.array, this.iceN * 16)
    this.ice.look.setXYZW(this.iceN++, frost, crack, 0, (seed % 8) + 16)
  }

  /** Frost (0), foam (1) or shade (2) on the grass. */
  private patch(x: number, z: number, r: number, alpha: number, kind: number, seed: number, y = surfaceAt(x, z)): void {
    if (this.patchN >= MAX.patches) return
    r *= this.zoom?.k ?? 1
    const d = 0.6
    this.a.set(surfaceAt(x - d, z) - surfaceAt(x + d, z), 2 * d, surfaceAt(x, z - d) - surfaceAt(x, z + d)).normalize()
    this.m.compose(this.p.set(x, y + 0.05, z), this.q.setFromUnitVectors(UP, this.a), this.s.set(r * 2, 1, r * 2))
    this.m.toArray(this.patches.mesh.instanceMatrix.array, this.patchN * 16)
    this.patches.look.setXYZW(this.patchN++, alpha, kind, seed % 1, 1 - alpha)
  }

  /** An upright skin round (x, z): `rows` gives its radius, height and strength at share `u` of the way up. */
  private column(skins: Skins, kind: number, seed: number, heat: number, x: number, z: number, g: number, shape: (u: number) => { r: number; y: number; show: number; dx?: number; dz?: number }, rough = 0): void {
    if (!skins.open(kind, seed, heat)) return
    skins.rough = rough
    skins.turns = Math.max(1, Math.round(shape(0.5).r * (skins === this.wet ? 2 : 0.9)))
    let was = shape(0)
    for (let i = 0; i < skins.rows; i++) {
      const c = shape(i / (skins.rows - 1))
      const next = i ? was : shape(1 / (skins.rows - 1))
      const rise = Math.abs(c.y - next.y) || 0.05
      const open = clamp(((c.r - next.r) * (i ? 1 : -1)) / rise, -3, 3)
      skins.ring(x + (c.dx ?? 0), g + c.y, z + (c.dz ?? 0), 0, 1, 0, c.r, c.show, open)
      was = c
    }
  }

  /** A ball. */
  private ball(kind: number, seed: number, heat: number, x: number, y: number, z: number, r: number, show: number, flat = 1): void {
    this.column(this.flow, kind, seed, heat, x, z, y, (u) => ({ r: Math.sin(Math.PI * u) * r + 0.01, y: -Math.cos(Math.PI * u) * r * flat, show }))
  }

  /** A stream along `at` (0 its tail .. 1 its head). */
  private stream(skins: Skins, kind: number, seed: number, heat: number, at: (u: number, out: THREE.Vector3) => void, width: (u: number) => number, show: (u: number) => number, rough = 0): void {
    if (!skins.open(kind, seed, heat)) return
    skins.rough = rough
    const n = skins.rows - 1
    const { a, b } = this
    for (let i = 0; i <= n; i++) {
      const u = i / n
      at(Math.min(1, u + 0.5 / n), a)
      at(Math.max(0, u - 0.5 / n), b)
      a.sub(b)
      if (a.lengthSq() < 1e-9) a.set(0, 1, 0)
      a.normalize()
      at(u, b)
      const r = Math.max(0.004, width(u))
      skins.ring(b.x, b.y, b.z, a.x, a.y, a.z, r, show(u))
    }
  }

  /** Water flung about. */
  private drops(x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number, n: number, floor: number, big = 1): void {
    for (let i = this.many(n); i > 0; i--) {
      const r = Math.random()
      this.specks.add(SPECK.drop, this.clock, x + rand(0.15), y + rand(0.15), z + rand(0.15), vx + rand(wide), vy + rand(wide * 0.6), vz + rand(wide), big * (0.014 + r * r * r * 0.05), 1.6, floor)
    }
  }
  private spray(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number, n: number, size: number, life: number): void {
    for (let i = this.many(n); i > 0; i--) this.specks.add(kind, this.clock, x + rand(0.2), y + rand(0.2), z + rand(0.2), vx + rand(wide), vy + rand(wide * 0.5), vz + rand(wide), size * (0.7 + Math.random() * 0.6), life * (0.7 + Math.random() * 0.6), surfaceAt(x, z))
  }

  // ---- what happened -----------------------------------------------------------------------------------------------

  event(e: BendFx, bodies: BendBodies): void {
    if (e.kind !== 'sign') return
    const { fx, smoke, earth, fire, air, water } = this.kit
    const g = surfaceAt(e.x, e.z)
    const beat = e.type === 'hit' || e.type === 'block' ? -1 : e.n
    if (e.big && beat === BEAT.main) blast(e.el, e.x, g + 0.05, e.z, Math.min(2.6, e.big))
    switch (e.move) {
      case 'stone-jaws':
        if (beat === BEAT.begin) {
          for (const s of [-1, 1]) {
            const x = e.x + Math.cos(e.yaw) * s * SIGN.jaws.apart * 0.62
            const z = e.z - Math.sin(e.yaw) * s * SIGN.jaws.apart * 0.62
            earth.crack(x, z, 2.6, e.yaw)
            earth.grit(x, g + 0.1, z, 10, 1.6, 3.4)
          }
        } else if (beat === BEAT.open) {
          for (const s of [-1, 1]) {
            const x = e.x + Math.cos(e.yaw) * s * SIGN.jaws.apart
            const z = e.z - Math.sin(e.yaw) * s * SIGN.jaws.apart
            earth.dustBurst(x, z, this.many(5), 1.9, 1)
            earth.chunksAt(x, g + 0.4, z, this.many(8), 0.2, 2.6, 6)
          }
        } else if (beat === BEAT.main) {
          // (dust squeezed out both ways along the seam, not a cloud over it)
          for (const s of [-1, 1]) for (let i = this.many(6); i > 0; i--) {
            earth.puff(e.x + Math.sin(e.yaw) * s, g + 0.3 + Math.random() * 2.2, e.z + Math.cos(e.yaw) * s, Math.sin(e.yaw) * s * (3 + Math.random() * 3), rand(0.5), Math.cos(e.yaw) * s * (3 + Math.random() * 3), 0.9)
          }
          earth.chunksAt(e.x, g + 2.6, e.z, this.many(14), 0.2, 3.6, 4)
          earth.grit(e.x, g + 2, e.z, 30, 4.4, 4)
          for (let i = this.many(18); i > 0; i--) fx.spark(e.x + rand(0.3), g + 0.8 + Math.random() * 2, e.z + rand(0.3), rand(4), rand(3) + 1.5, rand(4), g)
          earth.crater(e.x, e.z, 2.3)
        } else if (beat === BEAT.last) {
          earth.chunksAt(e.x, g + 1.4, e.z, this.many(20), 0.32, 2.6, 2.4)
          earth.dustBurst(e.x, e.z, this.many(9), 2.4, 1.2)
        }
        return
      case 'falling-mountain':
        if (beat === BEAT.begin) {
          earth.crater(e.x, e.z, 2.7)
          earth.chunksAt(e.x, g + 0.2, e.z, this.many(12), 0.24, 2.6, 5.2)
          earth.dustBurst(e.x, e.z, this.many(7), 2.1, 1)
        } else if (beat === BEAT.open) {
          air.ripple(e.x, g + e.y, e.z, 'gust', 0.5)
        } else if (beat === BEAT.main) {
          earth.crater(e.x, e.z, 4.6)
          for (let i = 0; i < 5; i++) earth.crack(e.x + Math.sin(i * 1.26) * 2.6, e.z + Math.cos(i * 1.26) * 2.6, 3.6, i * 1.26)
          earth.dustBurst(e.x, e.z, this.many(18), 4.6, 1.7)
          earth.chunksAt(e.x, g + 0.6, e.z, this.many(30), 0.36, 6.4, 7)
          earth.grit(e.x, g + 0.3, e.z, 40, 8, 6)
          air.wave(e.x, e.z, 1)
        } else if (beat === BEAT.last) {
          earth.dustBurst(e.x, e.z, this.many(6), 1.8, 1)
          earth.chunksAt(e.x, g + 0.6, e.z, this.many(9), 0.3, 1.8, 2)
        }
        return
      case 'magma-rift':
        if (beat === BEAT.begin) {
          for (let i = 0; i < 4; i++) earth.crack(e.x + rand(0.7), e.z + rand(0.7), 2.8, e.yaw + i * 0.8)
          earth.grit(e.x, g + 0.1, e.z, 14, 2, 3.4)
        } else if (beat === BEAT.main) {
          earth.chunksAt(e.x, g + 0.3, e.z, this.many(20), 0.26, 4.4, 6.6)
          earth.dustBurst(e.x, e.z, this.many(5), 2.8, 1)
          for (let i = this.many(46); i > 0; i--) {
            const a = Math.random() * TAU
            const v = 1 + Math.random() * 3.4
            fx.emberFall(e.x + Math.sin(a) * 0.9, g + 0.2, e.z + Math.cos(a) * 0.9, Math.sin(a) * v, 4 + Math.random() * 6, Math.cos(a) * v, g)
          }
          for (let i = this.many(9); i > 0; i--) smoke.smoke(e.x + rand(1.4), g + 0.4, e.z + rand(1.4), rand(1), 1.6 + Math.random(), rand(1), 1.7, 26, 0.06)
          fire.flash(e.x, g + 1, e.z)
          this.kit.air.shocks.ground(SHOCK_FIRE, e.x, e.z, 4.2, 0.8)
        } else if (beat === BEAT.small) {
          this.spit(e.x + rand(1.3), g, e.z + rand(1.3), 9)
        }
        return
      case 'serpent-tide':
        if (beat === BEAT.begin) this.crown(e.x, g, e.z, 1.5, 4, 26)
        else if (beat === BEAT.main) {
          this.crown(e.x, g, e.z, 0.8, 7.5, 90)
          water.splash(e.x, g + 0.4, e.z, 2, g, false)
          for (let i = 0; i < 5; i++) water.wetAt(e.x + rand(1.8), e.z + rand(1.8), 1.7)
          this.spray(SPECK.mist, e.x, g + 0.5, e.z, 0, 1.4, 0, 2.2, 16, 1.7, 1.5)
          air.wave(e.x, e.z, 1)
        }
        return
      case 'hail-lances': {
        const last = beat === BEAT.main
        if (beat === BEAT.small || last) {
          water.shatter(e.x, g + 0.25, e.z, last ? 1.3 : 0.6, g)
          this.spray(SPECK.vapour, e.x, g + 0.3, e.z, 0, 0.3, 0, last ? 2.6 : 1.4, last ? 12 : 4, 1, 1.4)
          earth.grit(e.x, g + 0.1, e.z, last ? 18 : 7, last ? 4 : 2.4, 3.4)
          earth.crack(e.x, e.z, last ? 3.4 : 1.7, Math.random() * TAU)
          if (last) this.kit.air.shocks.ground(SHOCK_AIR, e.x, e.z, 3, 0.8, 0.4)
        } else if (beat === BEAT.last) {
          water.shatter(e.x, g + 0.9, e.z, 1.6, g)
          this.spray(SPECK.vapour, e.x, g + 0.4, e.z, 0, 0.3, 0, 1.4, 8, 1.2, 1.6)
        }
        return
      }
      case 'maelstrom':
        if (beat === BEAT.begin) this.crown(e.x, g, e.z, SIGN.maelstrom.r * 0.8, 2.6, 24)
        else if (beat === BEAT.main) {
          this.crown(e.x, g, e.z, 0.9, 5.5, 70)
          this.drops(e.x, g + 0.5, e.z, 0, 11, 0, 2.6, 60, g, 1.5)
          this.spray(SPECK.mist, e.x, g + 1, e.z, 0, 2.6, 0, 2, 14, 1.7, 1.5)
          for (let i = 0; i < 6; i++) water.wetAt(e.x + rand(2.4), e.z + rand(2.4), 1.8)
          this.kit.air.shocks.ground(SHOCK_AIR, e.x, e.z, 4.4, 0.7)
        } else if (beat === BEAT.last) {
          // what went up comes down
          for (let i = 0; i < 5; i++) this.drops(e.x + rand(1.6), g + 3.6 + Math.random() * 2, e.z + rand(1.6), 0, -2, 0, 1.4, 11, g, 1.5)
        }
        return
      case 'twin-dragons':
        if (beat === BEAT.begin) {
          fire.flash(e.x, g + e.y, e.z)
          this.kit.air.shocks.facing(SHOCK_FIRE, e.x, g + e.y, e.z, e.yaw, 1.5, 0.8)
        } else if (beat === BEAT.main) {
          fire.scorchAt(e.x, e.z, 2.6)
          this.kit.air.shocks.ground(SHOCK_FIRE, e.x, e.z, 5, 1, 0.5)
          fire.crater(e.x, e.z, 1.7)
          fire.flash(e.x, g + 1.6, e.z)
          for (let i = this.many(50); i > 0; i--) {
            const a = Math.random() * TAU
            fx.swirl('ember', e.x + Math.sin(a) * 0.8, g + 0.5 + Math.random() * 1.6, e.z + Math.cos(a) * 0.8, e.x, e.z, 3 + Math.random() * 4, 1.4 + Math.random() * 1.8, 1.6 + Math.random() * 3, 0.8 + Math.random() * 0.9, 5 + Math.random() * 3)
          }
          for (let i = this.many(8); i > 0; i--) smoke.smoke(e.x + rand(1), g + 1.6 + Math.random(), e.z + rand(1), rand(1), 2 + Math.random(), rand(1), 1.8, 30, 0.08)
        }
        return
      case 'ball-lightning':
        if (beat === BEAT.begin) {
          fire.flash(e.x, g + e.y, e.z, undefined, undefined, BOLTLIGHT)
          for (const part of ['handL', 'handR'] as const) if (bodies.part(e.by, part, this.a)) fire.arcs.strike(this.a.x, this.a.y, this.a.z, e.x, g + e.y, e.z, { thick: 0.03, branches: 2, life: 0.35 })
          fire.arcs.corona(e.x, g + e.y, e.z, 1.2)
        } else if (beat === BEAT.small) {
          // (x, z) is whom it struck, `size` how far off it is, `yaw` the way there
          const ox = e.x - Math.sin(e.yaw) * e.size
          const oz = e.z - Math.cos(e.yaw) * e.size
          fire.arcs.strike(ox, surfaceAt(ox, oz) + SIGN.orb.y, oz, e.x, g + e.y, e.z, { thick: 0.035, branches: 4, life: 0.26 })
          fire.arcs.corona(e.x, g + e.y, e.z, 0.7)
          for (let i = this.many(9); i > 0; i--) fx.spark(e.x, g + e.y, e.z, rand(3.4), 1 + Math.random() * 3, rand(3.4), g, 0x9fe4ff)
          fire.flash(e.x, g + e.y, e.z, undefined, undefined, BOLTLIGHT)
        } else if (beat === BEAT.main) {
          const y = g + e.y
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * TAU + Math.random() * 0.6
            const r = 1.6 + Math.random() * 1.1
            const x = e.x + Math.sin(a) * r
            const z = e.z + Math.cos(a) * r
            fire.arcs.strike(e.x, y, e.z, x, i % 3 ? surfaceAt(x, z) : y + 1 + Math.random(), z, { thick: 0.036, branches: 3, life: 0.4 })
          }
          fire.arcs.corona(e.x, y, e.z, 2.4, 0.3)
          fire.arcs.crackle(e.x, e.z, 3.2, 9)
          this.kit.air.shocks.ground(SHOCK_SPARK, e.x, e.z, 3.8, 1)
          this.kit.air.shocks.light(SHOCK_SPARK, e.x, e.z, 4.4, 1, 0.5)
          fire.flash(e.x, y, e.z, undefined, undefined, BOLTLIGHT)
          fire.scorchAt(e.x, e.z, 1.5)
          for (let i = this.many(34); i > 0; i--) fx.spark(e.x, y, e.z, rand(7), rand(4) + 2.5, rand(7), g, i % 2 ? 0xffffff : 0x9fe4ff)
          for (let i = this.many(4); i > 0; i--) smoke.smoke(e.x + rand(0.5), y, e.z + rand(0.5), rand(0.7), 1.1, rand(0.7), 1.2, 18, 0.35)
        }
        return
      case 'fire-whirl':
        if (beat === BEAT.open) {
          fire.flash(e.x, g + 1.4, e.z)
          fire.scorchAt(e.x, e.z, 2.3, true)
          this.kit.air.shocks.ground(SHOCK_FIRE, e.x, e.z, 3.4, 0.8)
        } else if (beat === BEAT.main) {
          fire.crater(e.x, e.z, 1.9)
          this.kit.air.shocks.ground(SHOCK_FIRE, e.x, e.z, 5.4, 1, 0.5)
          fire.flash(e.x, g + 2, e.z)
          for (let i = this.many(60); i > 0; i--) {
            const a = Math.random() * TAU
            const y = Math.random() * 5
            fx.swirl('ember', e.x + Math.sin(a), g + 0.4 + y, e.z + Math.cos(a), e.x, e.z, 4 + Math.random() * 3, 3 + Math.random() * 3, 0.4 + Math.random() * 2, 0.8 + Math.random() * 0.9, 5 + Math.random() * 3)
          }
          for (let i = this.many(10); i > 0; i--) smoke.smoke(e.x + rand(1.4), g + 2.5 + Math.random() * 3.4, e.z + rand(1.4), rand(2), 1.8, rand(2), 2, 34, 0.08)
        }
        return
      case 'downburst':
        if (beat === BEAT.main) {
          earth.crater(e.x, e.z, 3.4)
          air.ripple(e.x, g + 0.6, e.z, 'slam', 1.2)
          air.wave(e.x, e.z, 1.2)
          this.kit.air.shocks.ground(SHOCK_AIR, e.x, e.z, SIGN.downburst.out.to + 1, 1, 0.55)
          earth.grit(e.x, g + 0.2, e.z, 34, 9, 3.4)
          earth.chunksAt(e.x, g + 0.2, e.z, this.many(10), 0.16, 6, 3)
        }
        return
      case 'sky-prison':
        if (beat === BEAT.begin) air.spiral(e.x, e.z)
        else if (beat === BEAT.open) {
          this.kit.air.shocks.ground(SHOCK_AIR, e.x, e.z, 2.8, 0.9)
          for (let i = this.many(14); i > 0; i--) air.leaf(e.x + rand(1.3), g + Math.random(), e.z + rand(1.3), rand(2), 3 + Math.random() * 3, rand(2))
        } else if (beat === BEAT.last) {
          const y = g + e.y
          this.kit.air.shocks.facing(SHOCK_AIR, e.x, y, e.z, e.yaw, 2.6, 1, 0.4)
          air.ripple(e.x, y, e.z, 'blast', 1.1)
          for (let i = this.many(16); i > 0; i--) air.leaf(e.x + rand(1), y + rand(1), e.z + rand(1), Math.sin(e.yaw) * (6 + Math.random() * 6) + rand(2), 1.5 + rand(2), Math.cos(e.yaw) * (6 + Math.random() * 6) + rand(2))
        }
        return
      case 'thunderclap':
        if (beat === BEAT.small) {
          // everything loose comes to the palms
          const f = { x: Math.sin(e.yaw), z: Math.cos(e.yaw) }
          for (let i = this.many(26); i > 0; i--) {
            const a = e.yaw + rand(0.9)
            const d = 1.6 + Math.random() * 4
            const x = e.x + Math.sin(a) * d
            const z = e.z + Math.cos(a) * d
            const y = Math.random() * 1.7
            const k = 2.6
            if (i % 3) smoke.mist(x, surfaceAt(x, z) + y, z, (e.x + f.x * 0.3 - x) * k, (1.3 - y) * k, (e.z + f.z * 0.3 - z) * k, 0.36, 8)
            else air.leaf(x, surfaceAt(x, z) + 0.2, z, (e.x - x) * 1.8, 1.6, (e.z - z) * 1.8)
          }
        } else if (beat === BEAT.main) {
          const y = g + e.y
          air.ripple(e.x, y, e.z, 'blast', 1.5)
          this.kit.air.shocks.facing(SHOCK_AIR, e.x, y, e.z, e.yaw, 1.6, 0.7, 0.2)
          air.wave(e.x + Math.sin(e.yaw) * 3, e.z + Math.cos(e.yaw) * 3, 1.2)
        }
        return
      default:
    }
  }

  /** A ring of water thrown up and out. */
  private crown(x: number, g: number, z: number, r: number, up: number, n: number): void {
    for (let i = this.many(n); i > 0; i--) {
      const a = Math.random() * TAU
      const sx = Math.sin(a)
      const cz = Math.cos(a)
      const v = up * (0.45 + Math.random() * 0.6)
      this.drops(x + sx * r, g + 0.15, z + cz * r, sx * v * 0.75, v, cz * v * 0.75, 0.6, 1.5, g, 1.4)
      if (i % 4 === 0) this.spray(SPECK.spray, x + sx * r, g + 0.2, z + cz * r, sx * v * 0.6, v * 0.8, cz * v * 0.6, 0.8, 1.4, 0.75, 0.5)
    }
  }

  /** A bubble of the melt bursts. */
  private spit(x: number, g: number, z: number, n: number): void {
    for (let i = this.many(n); i > 0; i--) this.kit.fx.emberFall(x, g + 0.1, z, rand(1.4), 1.8 + Math.random() * 3, rand(1.4), g)
    this.kit.fx.flame(x, g + 0.15, z, rand(0.3), 1.2, rand(0.3), 0.5, 8, 0.25)
  }

  // ---- each tick ---------------------------------------------------------------------------------------------------

  sync(things: readonly BendThing[], bodies: BendBodies, dt: number, time: number): void {
    this.tick++
    this.dt = dt
    this.clock = time % 600
    this.shared.uTime.value = this.clock
    this.flowTime.value = this.flow.time = this.wet.time = this.clock
    this.empty()
    this.drawn = 0
    for (const t of things) {
      if (t.kind !== 'sign' || t.pt < 0) continue
      const m = this.memo(t)
      this.drawn++
      this.setZoom(t)
      switch (t.move) {
        case 'stone-jaws': this.jaws(t, m); break
        case 'falling-mountain': this.mountain(t, m); break
        case 'magma-rift': this.magma(t, m); break
        case 'serpent-tide': this.serpent(t); break
        case 'hail-lances': this.lances(t, m); break
        case 'maelstrom': this.maelstrom(t); break
        case 'twin-dragons': this.dragons(t, m); break
        case 'ball-lightning': this.orb(t, m); break
        case 'fire-whirl': this.whirl(t, m); break
        case 'downburst': this.downburst(t); break
        case 'sky-prison': this.prison(t, bodies); break
        case 'thunderclap': this.clap(t); break
        default:
      }
      m.x = t.x
      m.y = t.y
      m.z = t.z
    }
    this.setZoom(null)
    for (const [id, m] of this.memos) if (m.used !== this.tick) this.memos.delete(id)
    this.flush()
    this.specks.flush(this.clock)
  }

  // ---- earth -------------------------------------------------------------------------------------------------------

  /** Two jaws of split bedrock: they rise leaning back, hang there, and slam shut over the seam between them. */
  private jaws(t: BendThing, m: Memo): void {
    const J = SIGN.jaws
    if (!m.rocks.length) {
      const r = mulberry(t.seed)
      for (const side of [-1, 1]) {
        // slabs side by side along the seam, the middle ones the tallest: a jaw, not a wall
        for (let i = 0; i < 5; i++) {
          const mid = 1 - Math.abs(i - 2) / 2.6
          m.rocks.push({ x: (r() - 0.5) * 0.24, y: 0, z: (i - 2) * 0.64 + (r() - 0.5) * 0.16, sx: J.thick * (0.85 + r() * 0.5), sy: J.high * (0.5 + 0.46 * mid + r() * 0.12), sz: 0.86 + r() * 0.24, rx: (r() - 0.5) * 0.18, ry: (r() - 0.5) * 0.5, rz: side, wait: r() * 0.05 })
        }
        // splintered teeth along the inner face, and the torn soil round its foot
        for (let i = 0; i < 6; i++) m.rocks.push({ x: 0.3, y: J.high * (0.3 + 0.13 * i), z: (r() - 0.5) * 2.1, sx: 0.32 + r() * 0.16, sy: 0.65 + r() * 0.4, sz: 0.32 + r() * 0.12, rx: (r() - 0.5) * 0.6, ry: r() * TAU, rz: side * 2, wait: 0 })
        for (let i = 0; i < 7; i++) m.rocks.push({ x: -0.5 - r() * 0.5, y: 0.02, z: (i - 3) * 0.55 + (r() - 0.5) * 0.3, sx: 0.4 + r() * 0.4, sy: 0.3 + r() * 0.3, sz: 0.4 + r() * 0.4, rx: r() * TAU, ry: r() * TAU, rz: side * 3, wait: 0.04 + r() * 0.08 })
      }
    }
    const gone = endShare(t)
    const shut = clamp((t.t - (J.shut - 0.12)) / 0.12) ** 2.2
    const jolt = t.t > J.shut ? Math.exp(-(t.t - J.shut) * 16) * Math.sin((t.t - J.shut) * 60) * 0.03 : 0
    const cos = Math.cos(t.yaw)
    const sin = Math.sin(t.yaw)
    for (let i = 0; i < m.rocks.length; i++) {
      const k = m.rocks[i]
      const kind = Math.abs(k.rz)
      const side = Math.sign(k.rz)
      const up = heave(t.t - (J.up - 0.1) - k.wait, 0.13)
      // before it: the turf over them bulges and shakes
      const swell = t.t < J.up ? smooth(0, J.up, t.t) * 0.09 + rand(0.012) : 0
      const sink = gone ** 1.7 * (k.sy + 0.6)
      // the foot slides in as the head comes over
      const foot = lerp(J.apart, 0.86, shut)
      const lean = lerp(-0.42, 0.2, shut) + jolt
      const s = Math.sin(lean)
      const c = Math.cos(lean)
      // in the jaw's own frame: x toward the seam, y up
      let lx: number
      let ly: number
      if (kind === 1) {
        const mid = k.sy * 0.36 * up - k.sy * 0.5 * (1 - Math.min(1, up)) + swell * k.sy
        lx = k.x + s * mid
        ly = c * mid
      } else if (kind === 2) {
        if (up <= 0.6) continue
        lx = k.x * c + s * k.y * 0.8
        ly = c * k.y * 0.8 - k.x * s
      } else {
        lx = k.x - lerp(0, 0.4, shut)
        ly = k.y + (up - 1) * 0.4
      }
      const across = side * (foot - lx)
      const crumble = gone * (kind === 1 ? 0.25 : 0.7)
      const x = t.x + cos * (across + side * crumble) + sin * k.z
      const z = t.z - sin * (across + side * crumble) + cos * k.z
      const y = surfaceAt(x, z) + ly - sink
      // the stone leans the way the jaw does (about the seam's own line)
      this.q.setFromEuler(this.e.set(kind === 3 ? k.rx : k.rx * 0.6 + gone * k.rx * 3, t.yaw, side * lean + gone * side * -0.5, 'YXZ'))
      if (kind === 2) {
        // teeth point across the seam
        this.q.multiply(this.q2.setFromEuler(this.e.set(k.rx, 0, side * 1.25, 'YXZ')))
        this.stone(this.columns, x, y, z, k.sx, k.sy * clamp((up - 0.6) * 2.6), k.sz, this.q, 0.25 + gone * 0.7, i * 1.7, 0.05)
      } else {
        this.q.multiply(this.q2.setFromAxisAngle(UP, k.ry))
        this.stone(this.lumps, x, y, z, k.sx, k.sy, k.sz, this.q, (kind === 1 ? 0.2 + shut * 0.3 : 0.1) + gone * 0.5, i * 2.3, kind === 3 ? 0.75 : 0.08)
      }
    }
    if (t.t < J.up && Math.random() < 0.8 * this.share) this.kit.earth.grit(t.x + rand(2.4), surfaceAt(t.x, t.z) + 0.05, t.z + rand(2), 2, 0.8, 2.4)
    // soil runs off the slabs as they go up
    if (t.t > J.up && t.t < J.shut) for (let i = this.many(3); i > 0; i--) {
      const side = i % 2 ? 1 : -1
      const x = t.x + cos * side * J.apart * 1.1 + sin * rand(1.4)
      const z = t.z - sin * side * J.apart * 1.1 + cos * rand(1.4)
      this.kit.earth.grit(x, surfaceAt(x, z) + 1 + Math.random() * 2, z, 2, 1, 1)
    }
  }

  /** The boulder: a mass of fused blocks torn up in front of the bender, borne over their head, thrown, and broken. */
  private mountain(t: BendThing, m: Memo): void {
    const M = SIGN.mountain
    if (!m.rocks.length) {
      const r = mulberry(t.seed)
      m.rocks.push({ x: 0, y: 0, z: 0, sx: M.r * 2.05, sy: M.r * 1.8, sz: M.r * 1.95, rx: 0.3, ry: r() * TAU, rz: 0.2, wait: 0 })
      for (let i = 0; i < 13; i++) {
        // blocks grown into its sides, so it is no ball
        const a = i * 2.4 + r() * 0.5
        const y = 1 - (2 * (i + 0.5)) / 13
        const k = Math.sqrt(1 - y * y)
        const big = 0.75 + r() * 0.65
        m.rocks.push({ x: Math.sin(a) * k * M.r * 0.72, y: y * M.r * 0.66, z: Math.cos(a) * k * M.r * 0.7, sx: big, sy: big * (0.7 + r() * 0.5), sz: big, rx: r() * TAU, ry: r() * TAU, rz: r() * TAU, wait: r() })
      }
      // the ground it lands on: slabs thrown up all round
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU + r() * 0.24
        const d = i % 2 ? 1.75 + r() * 0.45 : 2.5 + r() * 0.75
        m.rocks.push({ x: Math.sin(a) * d, y: 0, z: Math.cos(a) * d, sx: 0.62 + r() * 0.5, sy: (i % 2 ? 1.5 : 0.95) + r() * 0.55, sz: 0.36 + r() * 0.24, rx: 0.62 + r() * 0.4, ry: a, rz: (r() - 0.5) * 0.6, wait: (d - 1.7) * 0.05 })
      }
    }
    const g = surfaceAt(t.x, t.z)
    let x = t.x
    let y = 0
    let z = t.z
    let tumble = 0
    const down = t.n >= 2 || t.phase === 'end'
    if (t.n === 0 && !down) {
      // up out of the turf in front, over the head, heavy at first
      const u = smooth(0, 0.62, t.t)
      const f = 1.55 * (1 - smooth(0.25, 1, u))
      x += Math.sin(t.yaw) * f
      z += Math.cos(t.yaw) * f
      y = g + lerp(-M.r * 1.15, M.lift, u) + Math.sin(t.t * 7) * 0.05 * u
      tumble = u * 0.5
      // soil and stones pour off it
      for (let i = this.many(4 * (1 - u * 0.6)); i > 0; i--) this.kit.earth.grit(x + rand(M.r), y - M.r * 0.7, z + rand(M.r), 1, 0.5, 0.2)
      if (Math.random() < 0.35 * this.share) this.kit.earth.chunksAt(x + rand(1), y - M.r, z + rand(1), 1, 0.16, 0.5, 0.2)
      if (Math.random() < 0.4 * this.share) this.kit.earth.puff(x + rand(1), y - M.r * 0.8, z + rand(1), rand(0.4), -0.8, rand(0.4), 0.7)
    } else if (!down) {
      const p = mountainAt(t, t.t)
      x = p.x
      z = p.z
      y = surfaceAt(t.x, t.z) * (1 - p.u) + surfaceAt(t.tx ?? x, t.tz ?? z) * p.u + p.y
      tumble = 0.5 + t.t * 4.6
      for (let i = this.many(2); i > 0; i--) this.kit.earth.puff(x + rand(0.8), y + rand(0.8), z + rand(0.8), rand(0.5), rand(0.4), rand(0.5), 1)
      if (Math.random() < 0.5 * this.share) this.kit.earth.chunksAt(x + rand(0.8), y, z + rand(0.8), 1, 0.17, 1, 0.5)
      this.patch(t.tx ?? x, t.tz ?? z, lerp(1.2, 2.3, p.u), 0.5 * p.u, 2, t.seed)
    }
    const gone = endShare(t)
    const since = down ? (t.phase === 'end' ? M.lie + t.pt : t.pt) : 0
    if (!down) {
      const all = this.q2.setFromEuler(this.e.set(tumble, t.yaw, tumble * 0.18, 'YXZ')).clone()
      for (let i = 0; i < 14; i++) {
        const k = m.rocks[i]
        this.a.set(k.x, k.y, k.z).applyQuaternion(all)
        this.q.setFromEuler(this.e.set(k.rx, k.ry, k.rz)).premultiply(all)
        this.stone(this.lumps, x + this.a.x, y + this.a.y, z + this.a.z, k.sx, k.sy, k.sz, this.q, 0.3, i * 3.1, i % 3 === 0 ? 0.55 : 0.12)
      }
      return
    }
    // broken where it fell: the core half in the crater, its blocks burst off round it
    const sink = gone ** 1.6
    for (let i = 0; i < 14; i++) {
      const k = m.rocks[i]
      const l = Math.hypot(k.x, k.z) || 1
      const out = i ? (1 - Math.exp(-since * 9)) * (0.5 + k.wait * 1.5) : 0
      const px = t.x + k.x + (k.x / l) * out
      const pz = t.z + k.z + (k.z / l) * out
      const hop = i ? Math.max(0, Math.sin(Math.min(1, since / (0.3 + k.wait * 0.2)) * Math.PI)) * (0.5 + k.wait) : 0
      this.q.setFromEuler(this.e.set(k.rx + out * 1.6, k.ry, k.rz + out))
      const rest = i ? k.sy * 0.22 : M.r * 0.32
      this.stone(this.lumps, px, surfaceAt(px, pz) + rest + hop - sink * (k.sy + 0.4), pz, k.sx, k.sy, k.sz, this.q, 0.55 + 0.4 * gone, i * 3.1, i % 3 === 0 ? 0.5 : 0.1)
    }
    for (let i = 14; i < m.rocks.length; i++) {
      const k = m.rocks[i]
      const up = heave(since - k.wait, 0.1)
      if (up <= 0) continue
      const px = t.x + k.x
      const pz = t.z + k.z
      this.q.setFromEuler(this.e.set(k.rx * Math.min(1, up), k.ry, k.rz, 'YXZ'))
      this.stone(this.lumps, px, surfaceAt(px, pz) + (up - 0.8) * k.sy * 0.8 - sink * k.sy * 1.2, pz, k.sx, k.sy, k.sz, this.q, 0.3, i * 1.9, 0.35)
    }
  }

  /** The melt: cracks light up, the turf sinks into it, and a pool of slag lies there glowing until it crusts over. */
  private magma(t: BendThing, m: Memo): void {
    const M = SIGN.magma
    if (!m.rocks.length) {
      const r = mulberry(t.seed)
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * TAU + (r() - 0.5) * 0.2
        const d = M.r * (0.98 + r() * 0.2)
        m.rocks.push({ x: Math.sin(a) * d, y: 0, z: Math.cos(a) * d, sx: 0.42 + r() * 0.42, sy: 0.36 + r() * 0.5, sz: 0.3 + r() * 0.3, rx: 0.4 + r() * 0.5, ry: a, rz: (r() - 0.5) * 0.7, wait: r() * 0.1 })
      }
      // plates that float on it
      for (let i = 0; i < 9; i++) {
        const a = r() * TAU
        const d = M.r * Math.sqrt(r()) * 0.78
        m.rocks.push({ x: Math.sin(a) * d, y: 1, z: Math.cos(a) * d, sx: 0.35 + r() * 0.45, sy: 0.16 + r() * 0.12, sz: 0.3 + r() * 0.4, rx: (r() - 0.5) * 0.3, ry: r() * TAU, rz: (r() - 0.5) * 0.3, wait: r() })
      }
    }
    const gone = endShare(t)
    const g = surfaceAt(t.x, t.z)
    const melt = smooth(0.1, M.melt + 0.12, t.t)
    const heat = clamp(1.05 - Math.max(0, t.t - M.melt) * 0.16) * (1 - gone)
    const wide = M.r * (0.35 + 0.65 * melt)
    // the pool swells as it breaks open, then heaves slowly
    const dome = Math.exp(-Math.abs(t.t - M.melt) * 9) * 0.55
    const show = clamp(t.t * 5) * (1 - gone ** 2)
    if (this.flow.open(SKIN.magma, t.seed, heat)) {
      const n = this.flow.rows
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1)
        const h = 0.07 + dome * (1 - u * u) + Math.sin(t.t * 2.6 + u * 9) * 0.02 * heat
        this.flow.ring(t.x, h, t.z, 0, 1, 0, Math.max(0.01, u * wide), show, 3, 1, surfaceAt)
      }
    }
    for (let i = 0; i < m.rocks.length; i++) {
      const k = m.rocks[i]
      const float = k.y === 1
      const up = heave(t.t - (M.melt - 0.1) - k.wait, 0.13)
      if (up <= 0) continue
      const x = t.x + k.x
      const z = t.z + k.z
      if (float) {
        const s = clamp((t.t - M.melt) * 3) * (1 - smooth(M.cool - 1, M.cool + 0.4, t.t))
        if (s < 0.05) continue
        this.q.setFromEuler(this.e.set(k.rx + Math.sin(t.t * 1.3 + i) * 0.1, k.ry + t.t * 0.12, k.rz + Math.cos(t.t * 1.1 + i) * 0.1, 'YXZ'))
        this.stone(this.lumps, x, surfaceAt(x, z) + 0.08 + Math.sin(t.t * 1.7 + i * 2) * 0.03, z, k.sx * s, k.sy, k.sz * s, this.q, 0.8, i, -1)
      } else {
        this.q.setFromEuler(this.e.set(k.rx * Math.min(1, up), k.ry, k.rz, 'YXZ'))
        this.stone(this.lumps, x, surfaceAt(x, z) + (up - 0.86) * k.sy - gone ** 1.6 * k.sy, z, k.sx, k.sy, k.sz, this.q, 0.4, i * 2.1, i % 2 ? -0.75 : 0.4)
      }
    }
    if (heat > 0.05) {
      this.kit.fire.carry(m.light, t.x, g + 0.9, t.z, heat * melt)
      this.kit.fire.heat(t.x, g + 0.3, t.z, wide, 2)
      this.kit.air.shocks.hold(SHOCK_FIRE, t.x, t.z, wide * 1.7, 0.4 * heat * melt)
    }
    m.owed += this.dt * this.share * heat * melt
    for (; m.owed > 0.05; m.owed -= 0.05) {
      const a = Math.random() * TAU
      const d = wide * Math.sqrt(Math.random()) * 0.9
      const x = t.x + Math.sin(a) * d
      const z = t.z + Math.cos(a) * d
      const y = surfaceAt(x, z) + 0.1
      const what = Math.random()
      if (what < 0.36) this.kit.fx.flame(x, y, z, rand(0.2), 0.8 + Math.random() * 0.9, rand(0.2), 0.5, 6, 0.3)
      else if (what < 0.7) this.kit.fx.emberFall(x, y, z, rand(0.6), 1.4 + Math.random() * 2, rand(0.6), y)
      else if (what < 0.9) this.kit.smoke.smoke(x, y + 0.2, z, rand(0.3), 0.9 + Math.random() * 0.5, rand(0.3), 1.5, 15, 0.12)
      else this.spit(x, y - 0.1, z, 5)
    }
  }

  // ---- water -------------------------------------------------------------------------------------------------------

  /** Where the river lies: `d` metres from where it leaves the ground. Coiled round the bender, reared up, then down. */
  private river(t: BendThing, d: number, out: THREE.Vector3): void {
    const S = SIGN.serpent
    const from = this.home.get(t.id) ?? t
    const g = surfaceAt(from.x, from.z)
    if (d <= COIL.long) {
      const u = Math.max(0, d) / COIL.long
      // wide round the feet, narrower as it climbs, over the head at last
      const a = t.yaw + 2.4 + u * COIL.turns * TAU
      const r = S.coil * (1 - 0.22 * u) * (1 - smooth(0.78, 1, u) * 0.94)
      out.set(from.x + Math.sin(a) * r, g + 0.25 + (S.top - 0.25) * (u * 0.62 + 0.38 * smooth(0.6, 1, u)), from.z + Math.cos(a) * r)
      return
    }
    const long = Math.hypot(t.len, S.top) * 1.08
    const fly = serpentFly(from)
    const s = clamp((d - COIL.long) / long) * fly
    const p = serpentAt(from, s)
    out.set(p.x, lerp(g, surfaceAt(p.x, p.z), s / fly) + p.y, p.z)
  }
  /** each river as it was while its coil stood (the thing itself moves on to where it lands) */
  private readonly home = new Map<number, BendThing>()

  private serpent(t: BendThing): void {
    const S = SIGN.serpent
    if (t.n < 2) this.home.set(t.id, Object.assign(this.home.get(t.id) ?? {}, t) as BendThing)
    if (this.home.size > 12) for (const id of this.home.keys()) if (!this.memos.has(id)) this.home.delete(id)
    const long = Math.hypot(t.len, S.top) * 1.08
    const gone = endShare(t)
    let head: number
    let tail = 0
    if (t.n === 0) head = COIL.long * smooth(0, 0.72, t.t)
    else if (t.n === 1) {
      head = COIL.long + long * clamp(t.t / serpentFly(t))
      tail = Math.max(0, head - RIVER)
    } else {
      head = COIL.long + long
      const past = t.phase === 'end' ? S.wash + t.pt : t.pt
      tail = Math.min(head - 0.4, head - RIVER + past * 22)
    }
    const swell = 1 + Math.sin(t.t * 5) * 0.05
    const body = (u: number): number => {
      const d = lerp(tail, head, u)
      const thin = smooth(0, t.n ? 0.4 : 0.12, u)
      const face = smooth(0.6, 0.93, u) * (1 - smooth(0.95, 1, u)) * 0.36
      return S.r * swell * (0.3 + 0.7 * thin) * (1 + face) * Math.sqrt(clamp((1 - u) * 16)) * (d < 0.6 ? 0.7 : 1)
    }
    const fade = 1 - gone
    if (t.phase !== 'end' || tail < head - 0.5) {
      const at = (off: number, turn: number) => (u: number, out: THREE.Vector3): void => {
        const d = lerp(tail, head, u)
        this.river(t, d, out)
        if (!off) return
        // the lesser streams wind round the great one
        const a = d * 1.5 + turn - t.t * 4
        out.x += Math.sin(a) * off
        out.y += Math.cos(a) * off * 0.8
        out.z += Math.sin(a + 1.4) * off * 0.6
      }
      this.stream(this.wet, WET.river, t.seed, 0.12, at(0, 0), (u) => body(u) * 0.86, (u) => fade * (0.55 + 0.45 * smooth(0, 0.2, u)) * (1 - 0.4 * smooth(0.86, 1, u)), 0.2)
      this.stream(this.wet, WET.river, t.seed + 31, 0.26, at(S.r * 0.95, 0), (u) => body(u) * 0.44, (u) => fade * 0.9 * smooth(0, 0.3, u), 0.3)
      if (this.share > 0.5) this.stream(this.wet, WET.river, t.seed + 57, 0.36, at(S.r * 1.15, 2.7), (u) => body(u) * 0.3, (u) => fade * 0.82 * smooth(0.05, 0.4, u), 0.36)
    }
    // it sheds water all along, most off its head
    const n = t.n === 2 ? 4 : 9
    for (let i = this.many(n); i > 0; i--) {
      const u = i % 2 ? 1 - Math.random() * 0.12 : Math.random()
      const d = lerp(tail, head, u)
      this.river(t, d, this.a)
      this.river(t, d + 0.3, this.b)
      const v = t.n ? 7 : 3.4
      const k = v / 0.3
      const [dx, dy, dz] = [(this.b.x - this.a.x) * k, (this.b.y - this.a.y) * k, (this.b.z - this.a.z) * k]
      const { x, y, z } = this.a
      this.drops(x, y, z, dx * 0.6, dy * 0.4 + 0.6, dz * 0.6, 1.6, 1.4, surfaceAt(x, z), 1.3)
      if (u > 0.85) this.spray(SPECK.spray, x, y, z, dx * 0.55, dy * 0.45, dz * 0.55, 1.4, 1, 0.8, 0.42)
    }
    const h = this.home.get(t.id)
    if (h && t.n < 2) this.patch(h.x, h.z, S.coil * 1.35, 0.8 * clamp(t.t * 3), 1, t.seed)
    if (t.n === 2) {
      // it goes on pouring in, and runs off over the grass
      const past = t.phase === 'end' ? S.wash + t.pt : t.pt
      this.patch(t.x, t.z, 1.4 + 2 * smooth(0, 0.6, past), 0.95 * fade, 1, t.seed)
      if (past < 0.5) this.crown(t.x, surfaceAt(t.x, t.z), t.z, 0.9, 5 * (1 - past), 7)
    }
  }

  /** A shelf of freezing cloud, blades of ice growing down out of it, and then they let go. */
  private lances(t: BendThing, m: Memo): void {
    const L = SIGN.lances
    if (!m.spots.length) m.spots = lanceSpots(t.seed)
    const g = surfaceAt(t.x, t.z)
    const gone = endShare(t)
    const last = m.spots[L.count - 1].at
    const cloud = smooth(0, 0.35, t.t) * (1 - smooth(last + 0.05, last + 0.9, t.t))
    if (cloud > 0.02) {
      for (let i = 0; i < 3; i++) {
        const a = t.seed + i * 2.1 + t.t * 0.6
        this.ball(SKIN.cloud, t.seed + i * 13, 0, t.x + Math.sin(a) * 0.95, g + L.up + 0.3 + i * 0.14, t.z + Math.cos(a) * 0.95, 1.9 - i * 0.2, cloud * 0.92, 0.36)
      }
      for (let i = this.many(2.2); i > 0; i--) this.spray(SPECK.vapour, t.x + rand(1.8), g + L.up - 0.2, t.z + rand(1.8), 0, -0.9, 0, 0.5, 1, 1, 1.3)
      this.patch(t.x, t.z, 2.2, 0.55 * cloud, 2, t.seed)
    }
    m.spots.forEach((s, i) => {
      const big = i === L.count - 1
      const grow = smooth(0.1 + i * 0.03, L.grow, t.t)
      const long = s.long * (0.12 + 0.88 * grow)
      const wide = (big ? 0.52 : 0.34) * (0.35 + 0.65 * grow)
      const x = t.x + s.across
      const z = t.z + s.along
      const f = surfaceAt(x, z)
      const fall = clamp((t.t - s.at) / L.fall)
      // hanging: its foot up in the cloud, its point down (it shivers just before it goes)
      const hang = g + L.up + 0.25 + (t.t > s.at - 0.12 && fall <= 0 ? rand(0.02) : 0)
      const y = lerp(hang, f + s.long * 0.74, fall * fall)
      if (grow <= 0.02) return
      const lean = Math.PI + s.lean * (0.4 + 0.6 * fall)
      const melt = 1 - gone ** 1.4
      if (gone > 0) {
        if (i % 2 === 0) this.crystal(x, y - s.long * 0.3 * gone, z, lean, s.turn, s.turn, wide * melt, long * melt, 0.8, i * 1.3, 1)
      } else {
        this.crystal(x, y, z, lean, s.turn, s.turn, wide, long, fall >= 1 ? 0.55 : 0.3 + 0.4 * (1 - grow), i * 1.3, fall >= 1 ? 0.7 : 0)
      }
      if (fall > 0 && fall < 1) this.spray(SPECK.vapour, x, y - long * 0.4, z, 0, -3, 0, 0.3, 3, 0.7, 0.6)
      if (fall >= 1) this.patch(x, z, big ? 1.7 : 0.95, 0.95 * (1 - gone), 0, i * 0.37 + t.seed)
    })
  }

  /** A pool that turns ever faster, lips up at its rim, hollow in the middle; then its middle goes up. */
  private maelstrom(t: BendThing): void {
    const M = SIGN.maelstrom
    const g = surfaceAt(t.x, t.z)
    const gone = endShare(t)
    const up = M.open + M.spin
    const open = smooth(0, M.open + 0.1, t.t)
    const past = t.t - up
    const wide = M.r * (0.3 + 0.7 * open) * (past > 0 ? 1 + 0.12 * smooth(0, 0.4, past) : 1)
    const lip = 0.62 * open * (past > 0 ? Math.exp(-past * 4) : 1)
    if (this.wet.open(WET.pool, t.seed, 0.06 + 0.12 * clamp(t.t / up) + gone * 0.3)) {
      this.wet.rough = 0.05
      const n = this.wet.rows
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1)
        // hollow in the middle, high toward the rim, rolling over at its edge
        const h = 0.07 + lip * smooth(0.08, 0.7, u) ** 1.4 * (1 - smooth(0.66, 1, u)) * (1 + 0.16 * Math.sin(u * 11 - t.t * 6)) + (past > 0 ? 0.5 * Math.exp(-u * 5 - past * 3) : 0)
        this.wet.ring(t.x, h, t.z, 0, 1, 0, Math.max(0.01, u * wide), (1 - gone) * clamp(t.t * 6), 2.4, 1, surfaceAt)
      }
    }
    // spray off the rim, thrown the way it turns; streaks of it dragged toward the middle
    if (past < 0) {
      for (let i = this.many(9); i > 0; i--) {
        const a = Math.random() * TAU
        const d = wide * (0.72 + Math.random() * 0.26)
        const x = t.x + Math.sin(a) * d
        const z = t.z + Math.cos(a) * d
        const v = 3.4 + 3 * clamp(t.t / up)
        const [dx, dz] = [-Math.cos(a) * v, Math.sin(a) * v]
        this.drops(x, g + lip + 0.1, z, dx - Math.sin(a), 1.6 + Math.random() * 1.6, dz - Math.cos(a), 0.7, 1.6, g, 1.2)
        if (i % 3 === 0) this.spray(SPECK.spray, x, g + lip + 0.1, z, dx * 0.7, 1, dz * 0.7, 0.7, 1, 0.7, 0.4)
      }
      this.kit.air.pocket(t.x, g + 0.5, t.z, 1.2, 0.3)
    }
    this.patch(t.x, t.z, wide * 1.12, 0.75 * open * (1 - gone), 1, t.seed)
    // the geyser
    if (past > -0.03 && gone < 0.8) {
      const rise = 1 - (1 - clamp((past + 0.03) / 0.2)) ** 2.4
      const fall = smooth(0.25, M.stand + 0.4, past)
      const high = M.high * rise * (1 - 0.5 * fall)
      const show = 1 - smooth(0.22, M.stand + 0.35, past) * 0.98
      const shape = (k: number) => (u: number) => ({
        // thick at its foot, drawn in as it climbs, opening where it has no push left
        r: k * (1 - 0.52 * smooth(0, 0.3, u) + 0.42 * smooth(0.55, 1, u) * rise) * (1 + 0.12 * Math.sin(u * 13 - t.t * 19)),
        y: u * high, show: show * (1 - 0.95 * smooth(0.45, 0.98, u)),
        dx: Math.sin(u * 5 - t.t * 8) * 0.12 * u, dz: Math.cos(u * 4.4 - t.t * 7) * 0.12 * u,
      })
      if (show > 0.03) {
        this.column(this.wet, WET.column, t.seed, 0.5, t.x, t.z, g, shape(1.15), 0.24)
        this.column(this.wet, WET.column, t.seed + 5, 0.8, t.x, t.z, g, (u) => ({ ...shape(0.6)(u), y: u * high * 1.12 }), 0.3)
      }
      for (let i = this.many(16 * show); i > 0; i--) {
        const a = Math.random() * TAU
        this.drops(t.x + Math.sin(a) * 0.8, g + high * (0.7 + Math.random() * 0.35), t.z + Math.cos(a) * 0.8, Math.sin(a) * 3, 1.5 + Math.random() * 3, Math.cos(a) * 3, 1, 1.6, g, 1.6)
        if (i % 2) this.spray(SPECK.spray, t.x + Math.sin(a) * 0.7, g + high * 0.9, t.z + Math.cos(a) * 0.7, Math.sin(a) * 2.4, 1.4, Math.cos(a) * 2.4, 1, 1, 1, 0.55)
      }
    }
  }

  // ---- fire --------------------------------------------------------------------------------------------------------

  /** Two rivers of fire that swing out round either side and close on the foe, then a pillar where they met. */
  private dragons(t: BendThing, m: Memo): void {
    const D = SIGN.dragons
    const g = surfaceAt(t.x, t.z)
    if (t.n === 0 && t.phase !== 'end') {
      const long = dragonFly(t)
      const head = clamp(t.t / long)
      const tail = Math.max(0, head - 0.9)
      for (const side of [1, -1]) {
        const at = (u: number, out: THREE.Vector3): void => {
          const s = lerp(tail, head, u)
          const p = dragonAt(t, side, s)
          out.set(p.x, surfaceAt(p.x, p.z) + p.y + Math.sin(s * 15 - t.t * 9 + side) * 0.11 * (1 - u), p.z)
        }
        const width = (k: number) => (u: number): number => D.r * k * (0.42 + 0.64 * smooth(0, 0.85, u)) * Math.sqrt(clamp((1 - u) * 9)) * (1 + 0.1 * Math.sin(u * 17 - t.t * 30))
        const show = (u: number): number => 0.5 + 0.5 * smooth(0, 0.6, u)
        this.stream(this.flow, SKIN.fire, t.seed + side * 7, -0.6, at, width(1.35), (u) => show(u) * 0.9)
        this.stream(this.flow, SKIN.fire, t.seed + side * 11, 0.1, at, width(0.92), show)
        if (this.share > 0.5) this.stream(this.flow, SKIN.fire, t.seed + side * 17, 1, at, width(0.48), show)
        const p = dragonAt(t, side, head)
        const q = dragonAt(t, side, Math.max(0, head - 0.05))
        const y = surfaceAt(p.x, p.z) + p.y
        const k = 1 / (0.05 * long)
        const [vx, vz] = [(p.x - q.x) * k * 0.35, (p.z - q.z) * k * 0.35]
        for (let i = this.many(5); i > 0; i--) {
          const o = dragonAt(t, side, lerp(tail, head, Math.random()))
          const oy = surfaceAt(o.x, o.z) + o.y
          this.kit.fx.flame(o.x + rand(0.4), oy + rand(0.4), o.z + rand(0.4), vx * 0.5 + rand(0.6), 1.2 + Math.random(), vz * 0.5 + rand(0.6), 0.45, 8, 0.12)
          this.kit.fx.swirl('ember', o.x + rand(0.4), oy + rand(0.4), o.z + rand(0.4), o.x, o.z, rand(6), 1, 1 + Math.random(), 0.6 + Math.random() * 0.5, 4.5 + Math.random() * 3)
        }
        for (let i = this.many(2); i > 0; i--) this.kit.fx.jet(p.x, y, p.z, vx * 1.5 + rand(1.4), rand(1.2), vz * 1.5 + rand(1.4), 0.26, 9)
        if (Math.random() < 0.5 * this.share) this.kit.smoke.smoke(q.x, y + 0.5, q.z, rand(0.5), 1.3, rand(0.5), 1.1, 17, 0.1)
        this.kit.air.shocks.hold(SHOCK_FIRE, p.x, p.z, 2.6, 0.5)
        this.kit.fire.heat(p.x, y, p.z, 0.8, 1.2)
        // the grass it passes over is singed
        const l = dragonAt(t, side, Math.max(0, head - 0.12))
        if (Math.random() < 9 * this.dt) this.kit.fire.scorchAt(l.x, l.z, 0.6)
      }
      const mid = dragonAt(t, 1, head)
      this.kit.fire.carry(m.light, lerp(t.x, mid.x, 0.7), g + 1.8, lerp(t.z, mid.z, 0.7), 1)
      return
    }
    // a pillar goes up where they ran into each other
    const past = t.phase === 'end' ? D.burn + t.pt : t.pt
    const long = D.burn + endTime(t) * 0.7
    const u = clamp(past / long)
    const rise = 1 - (1 - clamp(past / 0.2)) ** 2
    const show = 1 - u ** 1.5
    for (const [heat, k, h] of [[-0.6, 1.5, 5.2], [0.15, 1.05, 4.5], [1, 0.55, 3]] as const) {
      if (heat === 1 && u > 0.5) continue
      this.column(this.flow, SKIN.whirl, t.seed + heat * 9, heat, t.x, t.z, g, (v) => ({
        r: k * (1.15 - 0.62 * smooth(0, 0.4, v) + 0.4 * smooth(0.5, 1, v)) * (0.8 + 0.4 * u) * (v > 0.98 ? 0.3 : 1), y: v * h * rise,
        show: show * (1 - 0.4 * v ** 1.4) * (1 - 0.85 * smooth(0.7, 1, v)), dx: Math.sin(v * 4 - t.t * 6) * 0.2 * v, dz: Math.cos(v * 3.6 - t.t * 5) * 0.2 * v,
      }))
    }
    for (let i = this.many(4 * show); i > 0; i--) this.kit.fx.flame(t.x + rand(1.3), g + 0.2 + Math.random(), t.z + rand(1.3), rand(0.7), 2 + Math.random() * 2, rand(0.7), 0.5, 10, 0.1)
    this.kit.fire.carry(m.light, t.x, g + 1.8, t.z, show)
    this.kit.air.shocks.hold(SHOCK_FIRE, t.x, t.z, 4, 0.8 * show)
  }

  /** A ball of trapped lightning: a white heart, a skin of veins, and arcs that feel for the ground. */
  private orb(t: BendThing, m: Memo): void {
    const O = SIGN.orb
    if (t.phase === 'end') return
    const g = surfaceAt(t.x, t.z)
    const born = smooth(0, 0.25, t.t)
    // it is not steady: it swims, and swells before it strikes
    const y = g + O.y + Math.sin(t.t * 3.1) * 0.09
    const x = t.x + Math.sin(t.t * 4.3) * 0.05
    const z = t.z + Math.cos(t.t * 3.7) * 0.05
    const r = O.r * (0.35 + 0.65 * born) * (1 + 0.07 * Math.sin(t.t * 23) * Math.sin(t.t * 9))
    this.ball(SKIN.spark, t.seed, 0, x, y, z, r * 1.6, 0.42 * born)
    this.ball(SKIN.spark, t.seed + 9, 0.35, x, y, z, r, born)
    this.ball(SKIN.spark, t.seed + 21, 1, x, y, z, r * 0.5, born)
    const arcs = this.kit.fire.arcs
    const n = this.share < 0.5 ? 1 : 3
    for (let i = 0; i < n; i++) {
      // each jumps to a new spot a few times a second
      const step = Math.floor(t.t * 7 + i * 0.37)
      const h = mulberry(t.seed + step * 31 + i * 7)
      const a = h() * TAU
      const d = 0.5 + h() * 1.3
      const ex = x + Math.sin(a) * d
      const ez = z + Math.cos(a) * d
      arcs.hold(900000 + (t.id % 1000) * 8 + i, x, y, z, ex, i ? surfaceAt(ex, ez) + 0.03 : y + 0.4 + h() * 0.8, ez, { thick: 0.016, branches: 2, micro: 1 }, born * (0.55 + 0.45 * h()))
    }
    if (Math.random() < 0.7 * this.share) this.kit.fx.spark(x + rand(r), y + rand(r), z + rand(r), rand(1.8), rand(1.6), rand(1.8), g, 0x9fe4ff)
    this.kit.fire.carry(m.light, x, y, z, born * (0.85 + 0.3 * Math.random()), BOLTLIGHT)
    this.kit.air.shocks.hold(SHOCK_SPARK, t.x, t.z, 2.4, 0.55 * born)
  }

  /** A ring of fire that closes in, stands up into a turning column, and bursts. */
  private whirl(t: BendThing, m: Memo): void {
    const F = SIGN.whirl
    const g = surfaceAt(t.x, t.z)
    const gone = endShare(t)
    const close = clamp(t.t / F.close)
    const tall = smooth(F.close - 0.12, F.close + 0.4, t.t)
    const burst = clamp((t.t - F.until) / (F.after + 0.2))
    const flare = 1 - (1 - burst) ** 2.4
    const show = (1 - gone) * (1 - burst ** 1.6 * 0.92) * smooth(0, 0.12, t.t)
    if (show > 0.02) {
      const ring = lerp(F.r * 1.7, F.r * 0.62, close ** 1.3)
      const high = lerp(1.5 + Math.sin(t.t * 13) * 0.12, F.high, tall)
      const breathe = 1 + 0.06 * Math.sin(t.t * 9)
      const shape = (k: number, h: number) => (u: number): { r: number; y: number; show: number; dx: number; dz: number } => {
        // the column: wide at its foot, drawn in, wide again at the top; the ring before it leans inward
        const col = 1.25 - 0.62 * smooth(0, 0.3, u) + 0.95 * smooth(0.35, 1, u)
        const r = lerp(ring * (1 - 0.12 * u), col * breathe, tall) * k + flare * 1.9 * (0.6 + u)
        // (it sways and bends as it stands: no cylinder)
        const sway = tall * u * 0.42
        return { r, y: u * high * h, show: show * (1 - 0.4 * u ** 2.2) * (1 - 0.85 * smooth(0.72, 1, u)) * (u < 0.03 ? 0.75 : 1), dx: Math.sin(t.t * 3.4 - u * 3.6) * sway, dz: Math.cos(t.t * 2.9 - u * 3.1) * sway }
      }
      this.column(this.flow, SKIN.whirl, t.seed, -0.6, t.x, t.z, g, shape(1.22, 1.06))
      this.column(this.flow, SKIN.whirl, t.seed + 7, 0.1, t.x, t.z, g, shape(0.95, 0.96))
      if (this.share > 0.5 && tall > 0.1) this.column(this.flow, SKIN.whirl, t.seed + 15, 0.9, t.x, t.z, g, shape(0.55, 0.72))
      for (let i = this.many(9); i > 0; i--) {
        const u = Math.random()
        const s = shape(1.05, 1)(u)
        const a = Math.random() * TAU
        const px = t.x + s.dx + Math.sin(a) * s.r
        const pz = t.z + s.dz + Math.cos(a) * s.r
        if (i % 3) this.kit.fx.swirl('ember', px, g + s.y + 0.1, pz, t.x + s.dx, t.z + s.dz, 5 + Math.random() * 2, 0.3, 1.6 + Math.random() * 2, 0.7 + Math.random() * 0.5, 4.5 + Math.random() * 3)
        else this.kit.fx.flame(px, g + s.y + 0.1, pz, Math.cos(a) * 4, 1.6, -Math.sin(a) * 4, 0.42, 8, 0.14)
      }
      if (tall > 0.3 && Math.random() < 0.6 * this.share) this.kit.smoke.smoke(t.x + rand(1), g + high * 0.9, t.z + rand(1), rand(0.8), 2.2, rand(0.8), 1.5, 26, 0.08)
      if (tall > 0.2 && Math.random() < 0.6 * this.share) {
        // what lies about is drawn in at its foot
        const a = Math.random() * TAU
        this.kit.smoke.swirl('grit', t.x + Math.sin(a) * 2.6, g + 0.15, t.z + Math.cos(a) * 2.6, t.x, t.z, 4, -1.5, 0.9, 0.8, 5, 0x3a2e22)
      }
      this.kit.fire.heat(t.x, g + 1, t.z, ring, 4)
    }
    this.kit.fire.carry(m.light, t.x, g + 1.6 + tall, t.z, show)
    this.kit.air.shocks.hold(SHOCK_FIRE, t.x, t.z, 4.4, 0.7 * show)
  }

  // ---- air ---------------------------------------------------------------------------------------------------------

  /** Cloud drawn together overhead, a column of cold air that drops, and the wall of dust it drives before it. */
  private downburst(t: BendThing): void {
    const D = SIGN.downburst
    const g = surfaceAt(t.x, t.z)
    const gone = endShare(t)
    const past = t.t - D.gather
    const pull = smooth(0, D.gather, t.t)
    const cloud = smooth(0, 0.3, t.t) * (1 - smooth(0.05, 0.9, past))
    const top = g + 5.9
    if (cloud > 0.02) {
      // a shelf that turns and draws in, its belly sagging as it is about to give
      this.column(this.flow, SKIN.cloud, t.seed, 0, t.x, t.z, top, (u) => ({
        r: lerp(4.6, 3, pull) * Math.sin(Math.PI * u) ** 0.8 + 0.01, y: -Math.cos(Math.PI * u) * 0.75 - (1 - u) ** 3 * 1.7 * pull, show: cloud * 0.95,
      }))
      this.column(this.flow, SKIN.wind, t.seed + 4, 1.6, t.x, t.z, top - 2.4, (u) => ({ r: lerp(0.8, lerp(4.2, 2.8, pull), u ** 1.6), y: u * 2.3, show: cloud * 0.55 * smooth(0, 0.3, u) }))
    }
    if (past < 0) {
      // the grass below already lies flat, and what is loose creeps outward
      if (Math.random() < 14 * this.dt) this.kit.air.wave(t.x, t.z, 0.35)
      if (Math.random() < 0.4 * this.share) this.kit.air.leaf(t.x + rand(1.8), g + 0.1, t.z + rand(1.8), rand(3), 0.7, rand(3))
      this.patch(t.x, t.z, 2.4, 0.6 * pull, 2, t.seed)
    }
    // the drop: it reaches the ground on the beat
    const drop = clamp((past + 0.1) / 0.1)
    const live = drop > 0 ? 1 - smooth(0.12, D.out.time + D.after * 0.6, past) : 0
    if (live > 0.02) {
      const low = lerp(7, 0, drop)
      for (const [seed, k, heat] of [[0, 1.25, 0.3], [9, 0.85, -0.3]] as const) {
        this.column(this.flow, SKIN.wind, t.seed + seed, heat, t.x, t.z, g, (u) => ({
          r: D.crash.r * k * (0.8 + 0.28 * u + (past > 0 ? 0.9 * (1 - u) ** 6 : 0)), y: lerp(low, 7.2, u), show: live * (0.95 - 0.35 * u),
        }))
      }
      this.column(this.flow, SKIN.cloud, t.seed + 3, 0, t.x, t.z, g, (u) => ({ r: D.crash.r * (0.62 + 0.2 * u), y: lerp(low, 7, u), show: live * 0.6 * (1 - 0.3 * u) }))
    }
    if (past > 0) {
      // the front: a roll of dust, turning over itself as it runs, higher as it goes and then thin
      const u = clamp(past / D.out.time)
      const r = Math.max(D.crash.r * 0.5, past < D.out.time ? D.crash.r * 0.5 + (t.len || D.crash.r) - D.crash.r * 0.5 : t.len + (past - D.out.time) * 1.5)
      const thin = (1 - smooth(0.6, 1.9, past / D.out.time)) * (1 - gone)
      if (thin > 0.02) {
        const high = lerp(0.7, 1.7, u) + Math.max(0, past - D.out.time) * 0.9
        for (const [seed, k, back] of [[0, 1, 0], [11, 0.72, 0.8]] as const) {
          if (!this.flow.open(SKIN.dust, t.seed + seed, 0)) break
          const n = this.flow.rows
          this.flow.turns = Math.round(D.out.to)
          for (let i = 0; i < n; i++) {
            // half a turn of a roll, from its foot in front over its back
            const a = lerp(-0.25, Math.PI * 1.05, i / (n - 1))
            const w = 0.95 * k
            this.flow.ring(t.x, g + Math.max(0.02, Math.sin(a) * high * k), t.z, 0, 1, 0, Math.max(0.05, r - back + Math.cos(a) * w), thin * (0.72 + 0.28 * Math.sin(a)) * smooth(-0.25, 0.35, a) * (1 - smooth(2.7, 3.3, a)), -Math.sin(a) * 2)
          }
        }
        for (let i = this.many(past < D.out.time ? 9 : 2); i > 0; i--) {
          const a = Math.random() * TAU
          const [sx, cz] = [Math.sin(a), Math.cos(a)]
          const x = t.x + sx * r
          const z = t.z + cz * r
          const y = surfaceAt(x, z)
          if (i % 3 === 0) this.kit.air.leaf(x, y + 0.3, z, sx * 8, 1.6 + Math.random() * 2, cz * 8)
          else if (i % 3 === 1) this.kit.earth.puff(x, y + 0.3, z, sx * 4, 0.5, cz * 4, 1.1)
          else this.kit.earth.grit(x, y + 0.1, z, 2, 4, 2.4)
        }
      }
    }
  }

  /** A sphere of wind round whoever is in it, two shells turning against each other. */
  private prison(t: BendThing, bodies: BendBodies): void {
    const P = SIGN.prison
    const g = surfaceAt(t.x, t.z)
    const gone = endShare(t)
    const born = smooth(0, P.catch, t.t)
    let x = t.x
    let y = g + t.y
    let z = t.z
    if (t.on >= 0 && t.phase !== 'end' && bodies.part(t.on, 'chest', this.a)) {
      // it stays round them as they are drawn, not where the rules had them a tick ago
      const k = smooth(P.catch, P.catch + 0.25, t.t)
      x = lerp(x, this.a.x, k)
      y = lerp(y, this.a.y, k)
      z = lerp(z, this.a.z, k)
    }
    const tight = t.phase === 'end' ? 1 + gone * 1.1 : lerp(1.7, 1, born) * (1 + 0.04 * Math.sin(t.t * 11))
    const show = born * (1 - gone)
    const r = P.r * tight
    if (show > 0.02) {
      this.ball(SKIN.wind, t.seed, 1, x, y, z, r, show * 0.85)
      this.ball(SKIN.wind, t.seed + 5, -1.2, x, y, z, r * 0.82, show * 0.5)
      if (this.share > 0.5) this.ball(SKIN.wind, t.seed + 12, 1.4, x, y, z, r * 1.16, show * 0.4, 0.86)
      // it stands on a stalk of wind out of the ground
      const foot = y - r * 0.92 - g
      if (foot > 0.1) this.column(this.flow, SKIN.wind, t.seed + 3, 2, x, z, g, (u) => ({ r: 0.85 - 0.45 * smooth(0, 0.5, u) + 0.35 * smooth(0.6, 1, u), y: u * (foot + 0.3), show: show * 0.8, dx: Math.sin(u * 4 - t.t * 9) * 0.1, dz: Math.cos(u * 4 - t.t * 8) * 0.1 }))
    }
    for (let i = this.many(4 * show); i > 0; i--) {
      const a = Math.random() * TAU
      const what = i % 2 ? 'leaf' : 'dust'
      const h = rand(r * 0.8)
      const d = Math.sqrt(Math.max(0.1, r * r - h * h))
      this.kit.smoke.swirl(what, x + Math.sin(a) * d, y + h, z + Math.cos(a) * d, x, z, 7 + Math.random() * 3, 0.2, 0.5, 0.6, what === 'leaf' ? 7 : 12, what === 'leaf' ? [0x7a8a3a, 0xa8702a, 0x8a5a2a][i % 3] : 0xb8ab94)
    }
    if (t.phase !== 'end') {
      this.kit.air.pocket(x, y, z, r, 0.8)
      if (Math.random() < 8 * this.dt) this.kit.air.wave(t.x, t.z, 0.6)
    }
  }

  /** The front of the clap: a dome of pressed air racing out in its cone, tearing up the ground under it. */
  private clap(t: BendThing): void {
    const C = SIGN.clap
    const gone = endShare(t)
    const f = { x: Math.sin(t.yaw), z: Math.cos(t.yaw) }
    const g = surfaceAt(t.x, t.z)
    const show = (1 - (t.len / C.range) ** 2 * 0.5) * (1 - gone) ** 1.4
    if (show < 0.02) return
    // (the hard front, and the air wrung out white behind it)
    for (const [seed, back, k, kind] of [[0, 0, 0.9, SKIN.shock], [6, 0.7, 0.62, SKIN.cloud], [13, 1.9, 0.5, SKIN.cloud]] as const) {
      const d = t.len - back + gone * 2
      if (d < 0.35 || !this.flow.open(kind, t.seed + seed, 0)) continue
      const n = this.flow.rows
      this.flow.turns = 4
      for (let i = 0; i < n; i++) {
        // a cap of the sphere round the hands, as wide as the cone, its edge trailing
        const a = (i / (n - 1)) * C.cone * 1.2
        const out = Math.cos(a) * d - (i / (n - 1)) ** 3 * 0.5
        const r = Math.sin(a) * d
        this.flow.ring(t.x + f.x * out, g + t.y + 0.1 * d * 0.3, t.z + f.z * out, f.x, 0, f.z, Math.max(0.01, r), show * k * (0.3 + 0.7 * smooth(0, 0.7, i / (n - 1))) * (1 - smooth(0.94, 1, i / (n - 1))), 2 * Math.cos(a), 0.62)
      }
    }
    if (t.phase === 'end') return
    for (let i = this.many(12); i > 0; i--) {
      const a = t.yaw + rand(C.cone)
      const d = t.len * (0.85 + Math.random() * 0.2)
      const x = t.x + Math.sin(a) * d
      const z = t.z + Math.cos(a) * d
      const y = surfaceAt(x, z)
      const v = 5 + Math.random() * 6
      const [vx, vz] = [Math.sin(a) * v, Math.cos(a) * v]
      if (i % 4 === 0) this.kit.air.leaf(x, y + 0.2, z, vx, 1.4 + Math.random() * 2, vz)
      else if (i % 4 === 1) this.kit.earth.grit(x, y + 0.1, z, 2, 4.4, 2.6)
      else if (i % 4 === 2) this.kit.earth.puff(x, y + 0.25, z, vx * 0.7, 0.6, vz * 0.7, 1)
      else this.kit.smoke.mist(x, y + 0.4 + Math.random() * 1.6, z, vx, 0.3, vz, 0.4, 12)
    }
    this.kit.air.pocket(t.x + f.x * t.len, g + t.y, t.z + f.z * t.len, 1.4, 1)
    if (Math.random() < 0.5) this.kit.air.wave(t.x + f.x * t.len, t.z + f.z * t.len, 1)
  }
}

const UP = new THREE.Vector3(0, 1, 0)
/** The coil round the bender: how often it goes round, and how long that is (m). */
const COIL = { turns: 1.7, long: 14.5 } as const
