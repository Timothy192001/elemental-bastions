// Draws the squads' giant shields (Squad Shield March): Flame's wall of fire, Stone's marching rock slabs, Tide's
// barrier of water and ice, Gale's dome of wind. Everything is instanced: at most two draw calls a faction, plus one
// for the light on the ground, however many squads march. Buffers are made once and tracks are reused.
import * as THREE from 'three'
import { creaseNormals, faceUvs, spikeSoil } from '../../../game/rock-look.ts'
import { waterMaterial } from '../../../game/water-visuals.ts'
import type { FactionId } from '../../core/index.ts'
import { MARCH, SHIELD_TIERS, beginTrack, blowGlow, farFade, isDown, makeTrack, mostSlabs, shieldArc, shieldHeight, shieldReach, slabAt, slabCount, stepTrack, strike } from './look.ts'
import type { ShieldTier, ShieldView, Slab, Track } from './look.ts'
import { SHARED, slabMaterial, surfaceMaterial } from './shaders.ts'
import type { Surface } from './shaders.ts'

/** The game's particle pools (`FxBus`: `fx` glows, `smoke` covers). Only what the shields use of them. */
export interface ShieldFx {
  fx: {
    flame(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void
    spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number): void
    droplet(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number): void
    leaf(x: number, y: number, z: number, vx: number, vy: number, vz: number): void
    grit(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number): void
  }
  smoke: {
    mist(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void
    dust(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void
  }
}

export interface ShieldMarchOptions {
  tier?: ShieldTier
  /** height of the ground (terrain.ts `surfaceAt`), so slabs and ice stand on slopes; without it, on the squad's */
  groundAt?: (x: number, z: number) => number
  /** embers, spray, dust and leaves; without it the shields have none */
  fx?: ShieldFx
}

const MOST = SHIELD_TIERS.high.most
const SURFACES: readonly Surface[] = ['GROUND', 'FLAME', 'TIDE', 'GALE']
/** Which number a faction has in the ground's shader. */
const GROUND_ID: Record<FactionId, number> = { flame: 0, tide: 1, stone: 2, gale: 3 }
/** Particles a second for a shield 6 m from its squad's middle, on High. */
const MOTES: Record<FactionId, number> = { flame: 34, tide: 26, stone: 16, gale: 16 }
const UP = new THREE.Vector3(0, 1, 0)

/** One instanced surface: all shields of a faction in one draw call. */
interface Shell {
  mesh: THREE.Mesh
  geo: THREE.InstancedBufferGeometry
  bufs: THREE.InstancedBufferAttribute[]
  n: number
}

export class ShieldMarchVisuals {
  private readonly group = new THREE.Group()
  private readonly shells = {} as Record<Surface, Shell>
  private readonly slabs: THREE.InstancedMesh
  private readonly crack: THREE.InstancedBufferAttribute
  private readonly ice: THREE.InstancedMesh
  private readonly iceTime: { value: number }
  private readonly live: Track[] = []
  private readonly spare: Track[] = []
  private tier: ShieldTier
  private readonly groundAt?: (x: number, z: number) => number
  private readonly fx?: ShieldFx
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly tip = new THREE.Quaternion()
  private readonly at = new THREE.Vector3()
  private readonly size = new THREE.Vector3()
  private readonly axis = new THREE.Vector3()
  private readonly slab: Slab = { a: 0, h: 0, w: 1, lean: 0, crack: 0 }
  private nSlabs = 0
  private nIce = 0

  constructor(private readonly scene: THREE.Scene, opts: ShieldMarchOptions = {}) {
    this.tier = opts.tier ?? 'high'
    this.groundAt = opts.groundAt
    this.fx = opts.fx
    this.group.name = 'squad-shields'
    SURFACES.forEach((s, i) => {
      const shell = makeShell(s, i)
      this.shells[s] = shell
      this.group.add(shell.mesh)
    })
    const most = MOST * mostSlabs('high')
    const geo = slabGeometry()
    this.crack = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aCrack', this.crack)
    this.slabs = this.instanced(geo, slabMaterial(), most)
    this.slabs.castShadow = true
    this.slabs.receiveShadow = true
    const iceMat = waterMaterial('ice', false, false, 0.72)
    this.iceTime = iceMat.uniforms.uTime as { value: number }
    this.ice = this.instanced(shardGeometry(), iceMat, MOST * SHIELD_TIERS.high.shards)
    this.ice.renderOrder = 5
    this.setTier(this.tier)
    scene.add(this.group)
  }

  /** Picture quality. Safe in the middle of a fight: it changes counts, never a shader. */
  setTier(tier: ShieldTier): void {
    this.tier = tier
    SHARED.uRich.value = SHIELD_TIERS[tier].rich
  }

  /** A blow the shield took, at a world point; `power` 0..1 (an arrow about 0.2, a turret's shot about 0.8). */
  hit(id: number, x: number, y: number, z: number, power = 0.5): void {
    for (const t of this.live) {
      if (t.id !== id || t.level <= 0 || t.broken) continue
      strike(t, x, y, z, power)
      this.burst(t, Math.round(3 + power * 9), t.hits[0].age === 0 ? t.hits[0].a : t.hits[1].a, 0.25, y - t.y)
      return
    }
  }

  /** Every frame, with every squad that has a shield (up or not). One left out has its shield lowered. */
  update(dt: number, squads: readonly ShieldView[], camera: { position: THREE.Vector3 }): void {
    const T = SHIELD_TIERS[this.tier]
    SHARED.uTime.value += dt
    this.iceTime.value = SHARED.uTime.value
    for (const t of this.live) t.seen = false
    for (const v of squads) {
      let t = this.find(v.id)
      if (!t) {
        if (!v.up || v.strength <= 0) continue
        t = this.spare.pop() ?? makeTrack()
        beginTrack(t, v)
        this.live.push(t)
      }
      t.seen = true
      const was = t.broken
      stepTrack(t, v, dt)
      if (t.broken && !was) this.burst(t, 46, 0, 1, -1)
    }
    const cam = camera.position
    let kept = 0
    for (const t of this.live) {
      if (!t.seen) stepTrack(t, null, dt)
      if (isDown(t)) {
        this.spare.push(t)
        continue
      }
      t.d = Math.hypot(t.x - cam.x, t.y - cam.y, t.z - cam.z)
      // kept in order of distance, nearest first
      let i = kept++
      while (i > 0 && this.live[i - 1].d > t.d) {
        this.live[i] = this.live[i - 1]
        i--
      }
      this.live[i] = t
    }
    this.live.length = kept

    for (const s of SURFACES) this.shells[s].n = 0
    this.nSlabs = this.nIce = 0
    // far to near, so near ones cover far ones
    for (let i = Math.min(kept, T.most) - 1; i >= 0; i--) {
      const t = this.live[i]
      const cover = farFade(t.d)
      if (cover <= 0) continue
      this.draw(t, cover)
      if (t.d < 70 && !t.broken) this.motes(t, dt)
    }
    this.finish()
  }

  /** Compile everything while nobody is looking (menu warm-up), so the first shield does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    for (const s of SURFACES) this.shells[s].mesh.visible = true
    this.slabs.visible = this.ice.visible = true
    const compiled = renderer.compileAsync(scene, camera)
    this.finish()
    await compiled
  }

  /** A new match: every shield is gone at once. */
  clear(): void {
    for (const t of this.live) this.spare.push(t)
    this.live.length = 0
    for (const s of SURFACES) this.shells[s].n = 0
    this.nSlabs = this.nIce = 0
    this.finish()
  }

  dispose(): void {
    this.scene.remove(this.group)
    for (const s of SURFACES) {
      this.shells[s].geo.dispose()
      ;(this.shells[s].mesh.material as THREE.Material).dispose()
    }
    for (const m of [this.slabs, this.ice]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
  }

  /** Test hook. */
  info(): { shields: number; calls: number; slabs: number; ice: number } {
    let calls = 0
    for (const o of this.group.children) if (o.visible) calls++
    return { shields: this.live.length, calls, slabs: this.nSlabs, ice: this.nIce }
  }

  private find(id: number): Track | null {
    for (const t of this.live) if (t.id === id) return t
    return null
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, most: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, most)
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.count = 0
    m.visible = false
    m.frustumCulled = false
    this.group.add(m)
    return m
  }

  private draw(t: Track, cover: number): void {
    const T = SHIELD_TIERS[this.tier]
    const see = t.mine ? cover * 0.72 : cover
    if (T.glow) this.put('GROUND', t, cover, GROUND_ID[t.faction])
    if (t.faction === 'stone') this.putSlabs(t)
    else if (t.faction === 'tide') {
      this.putIce(t)
      this.put('TIDE', t, see, 0)
    } else {
      const s = t.faction === 'flame' ? 'FLAME' : 'GALE'
      for (let l = T.layers - 1; l >= 0; l--) this.put(s, t, see, l)
    }
  }

  private put(kind: Surface, t: Track, cover: number, layer: number): void {
    const s = this.shells[kind]
    const i = s.n++
    const [place, size, state, a, b] = s.bufs
    // risen fast, then settling
    const up = 1 - (1 - t.level) * (1 - t.level)
    place.setXYZW(i, t.x, t.y, t.z, t.yaw)
    size.setXYZW(i, shieldReach(t.troops), shieldHeight(t.faction, t.troops), up, layer)
    state.setXYZW(i, t.strength, t.seed, t.breakT, cover)
    a.setXYZW(i, t.hits[0].a, t.hits[0].v, t.hits[0].age, t.hits[0].power)
    b.setXYZW(i, t.hits[1].a, t.hits[1].v, t.hits[1].age, t.hits[1].power)
  }

  private putSlabs(t: Track): void {
    const R = shieldReach(t.troops), H = shieldHeight('stone', t.troops)
    const n = slabCount(t.troops, SHIELD_TIERS[this.tier].slab)
    const wide = (MARCH.arc * R) / n
    for (let i = 0; i < n; i++) {
      const s = slabAt(this.slab, t, i, n)
      if (s.h <= 0.01) continue
      const yaw = t.yaw + s.a
      // every other slab half a step back: they overlap like shields in a line
      const r = R + (i % 2 ? -0.16 : 0.16)
      const x = t.x + Math.sin(yaw) * r, z = t.z + Math.cos(yaw) * r
      const g = this.groundAt ? this.groundAt(x, z) : t.y
      const tall = H * 1.12
      this.q.setFromAxisAngle(UP, yaw + (i % 2 ? Math.PI : 0) + (s.w - 1.06) * 0.7)
      this.axis.set(Math.cos(yaw), 0, -Math.sin(yaw))
      this.tip.setFromAxisAngle(this.axis, s.lean)
      this.q.premultiply(this.tip)
      // it stands with its foot in the ground: rising is sliding up out of it
      this.at.set(x, g - tall + H * s.h, z)
      this.m4.compose(this.at, this.q, this.size.set(wide * s.w * 1.08, tall, 0.75 + H * 0.06))
      let lit = 0
      for (const h of t.hits) {
        const near = 1 - Math.abs(h.a - s.a) * R * 0.38
        if (near > 0) lit = Math.max(lit, blowGlow(h) * near)
      }
      this.slabs.setMatrixAt(this.nSlabs, this.m4)
      this.crack.setXYZ(this.nSlabs++, s.crack, lit, (t.seed * 7 + i * 0.37) % 1)
    }
  }

  /** Tide: ice grown up through the wall's foot. It breaks off as the wall weakens. */
  private putIce(t: Track): void {
    const n = SHIELD_TIERS[this.tier].shards
    const R = shieldReach(t.troops), H = shieldHeight('tide', t.troops)
    for (let i = 0; i < n; i++) {
      const r1 = ((i * 0.61803 + t.seed) % 1), r2 = ((i * 0.7548 + t.seed * 3) % 1)
      const stands = t.strength > r1 * 0.75 ? 1 : 0.35
      const h = H * (0.3 + 0.4 * r2) * stands * t.level * (1 - t.breakT)
      if (h < 0.05) continue
      const yaw = t.yaw + ((i + 0.5) / n - 0.5 + (r1 - 0.5) * 0.05) * MARCH.arc * 0.95
      const r = R + 0.3 + r1 * 0.35
      const x = t.x + Math.sin(yaw) * r, z = t.z + Math.cos(yaw) * r
      this.at.set(x, (this.groundAt ? this.groundAt(x, z) : t.y) - 0.15, z)
      this.q.setFromAxisAngle(UP, r2 * 6.28)
      this.axis.set(Math.cos(yaw), 0, -Math.sin(yaw))
      this.tip.setFromAxisAngle(this.axis, 0.16 + r2 * 0.3)
      this.q.premultiply(this.tip)
      const w = 0.24 + 0.2 * r1 + H * 0.03
      this.ice.setMatrixAt(this.nIce++, this.m4.compose(this.at, this.q, this.size.set(w, h, w)))
    }
  }

  private finish(): void {
    for (const k of SURFACES) {
      const s = this.shells[k]
      s.geo.instanceCount = s.n
      s.mesh.visible = s.n > 0
      if (s.n) for (const b of s.bufs) b.needsUpdate = true
    }
    this.slabs.count = this.nSlabs
    this.slabs.visible = this.nSlabs > 0
    if (this.nSlabs) this.slabs.instanceMatrix.needsUpdate = this.crack.needsUpdate = true
    this.ice.count = this.nIce
    this.ice.visible = this.nIce > 0
    if (this.nIce) this.ice.instanceMatrix.needsUpdate = true
  }

  /** The small life along a standing shield. */
  private motes(t: Track, dt: number): void {
    if (!this.fx) return
    t.owed += dt * MOTES[t.faction] * SHIELD_TIERS[this.tier].motes * (shieldReach(t.troops) / 6) * t.level
    if (t.owed > 6) t.owed = 6
    for (; t.owed >= 1; t.owed--) this.mote(t, (Math.random() - 0.5) * shieldArc(t.faction), -1, 0.4)
  }

  /** A blow's or a break's burst: `n` particles round angle `a`, `spread` 0..1 of the arc; `y` < 0 anywhere up it. */
  private burst(t: Track, n: number, a: number, spread: number, y: number): void {
    if (!this.fx) return
    n = Math.ceil(n * SHIELD_TIERS[this.tier].motes)
    for (let i = 0; i < n; i++) this.mote(t, a + (Math.random() - 0.5) * shieldArc(t.faction) * spread, y, 1.6)
  }

  private mote(t: Track, a: number, y: number, force: number): void {
    const { fx, smoke } = this.fx as ShieldFx
    const s = Math.sin(t.yaw + a), c = Math.cos(t.yaw + a)
    const R = shieldReach(t.troops), H = shieldHeight(t.faction, t.troops)
    const x = t.x + s * R, z = t.z + c * R
    const r = Math.random(), r2 = Math.random() - 0.5
    const out = force * (0.6 + r * 2)
    const h = t.y + (y < 0 ? r * H * 0.75 : y)
    if (t.faction === 'flame') {
      if (r < 0.45) fx.spark(x, h, z, s * out + r2 * 2, 2 + r * 4, c * out + r2 * 2, t.y)
      else fx.flame(x, h, z, s * out * 0.5, 2.4 + r * 1.6, c * out * 0.5, 0.5, 24 + r * 18)
    } else if (t.faction === 'tide') {
      // spray off the crest, mist at the foot
      if (r < 0.6) fx.droplet(x + s * 0.5, y < 0 ? t.y + H * (0.75 + r * 0.3) : h, z + c * 0.5, s * (1 + out) + r2 * 2, 1 + r * 2.5, c * (1 + out) + r2 * 2, t.y)
      else smoke.mist(x, t.y + 0.3, z, s * out * 0.6, 0.3, c * out * 0.6, 1, 18)
    } else if (t.faction === 'stone') {
      if (r < 0.5) smoke.dust(x + s * 0.5, t.y + 0.25, z + c * 0.5, s * out * 0.7, 0.5 + r, c * out * 0.7, 1.1, 20 + r * 14)
      else fx.grit(x + s * 0.4, y < 0 ? t.y + r2 + 0.7 : h, z + c * 0.4, s * out + r2 * 2, 1.5 + r * 2.5, c * out + r2 * 2, t.y)
    } else {
      // leaves and dust carried round with it
      if (r < 0.55) fx.leaf(x, h, z, c * 6 + s * out, 0.8 + r * 1.5, -s * 6 + c * out)
      else smoke.dust(x, t.y + 0.2, z, c * 3.5 + s * out, 0.4, -s * 3.5 + c * out, 0.9, 16)
    }
  }
}

function makeShell(kind: Surface, order: number): Shell {
  const geo = new THREE.InstancedBufferGeometry()
  // a flat grid, u 0..1 along and v up; the walls start a little below 0, to stay in the ground on a slope
  const [cols, rows] = kind === 'GALE' ? [48, 16] : kind === 'GROUND' ? [48, 3] : [40, 12]
  const pos = new Float32Array((cols + 1) * (rows + 1) * 3)
  const index: number[] = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const at = (j * (cols + 1) + i) * 3
      pos[at] = i / cols
      pos[at + 1] = kind === 'GROUND' ? j / rows : j === 0 ? -0.25 : (j - 1) / (rows - 1)
      if (i < cols && j < rows) {
        const a = j * (cols + 1) + i, b = a + cols + 1
        index.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(index)
  const most = MOST * (kind === 'FLAME' || kind === 'GALE' ? SHIELD_TIERS.high.layers : 1)
  const bufs = ['aPlace', 'aSize', 'aState', 'aHitA', 'aHitB'].map((name) => {
    const b = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute(name, b)
    return b
  })
  geo.instanceCount = 0
  const mesh = new THREE.Mesh(geo, surfaceMaterial(kind))
  mesh.name = `shield-${kind.toLowerCase()}`
  mesh.frustumCulled = false
  mesh.visible = false
  // the ground's light first, then the walls (ice at 5 stands in the water)
  mesh.renderOrder = kind === 'GROUND' ? 2 : 5 + order
  return { mesh, geo, bufs, n: 0 }
}

/** A hewn slab, 1 x 1 x 1 with its foot at y = 0: broad, narrowing upward to a broken top, its faces pushed about. */
function slabGeometry(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1, 5, 9, 2)
  const geo = box.toNonIndexed()
  box.dispose()
  const p = geo.attributes.position as THREE.BufferAttribute
  const shade = new Float32Array(p.count * 3)
  // (worked out at about its real proportions, so its edges and textures are not stretched)
  const real = new Float32Array(p.count * 3)
  const hash = (x: number, y: number, z: number): number => {
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    return h - Math.floor(h) - 0.5
  }
  for (let i = 0; i < p.count; i++) {
    const x0 = p.getX(i), y0 = p.getY(i) + 0.5, z0 = p.getZ(i)
    const j = hash(Math.round(x0 * 100), Math.round(y0 * 100), Math.round(z0 * 100))
    const j2 = hash(Math.round(z0 * 100) + 7, Math.round(x0 * 100), Math.round(y0 * 100))
    const taper = 1 - 0.13 * y0 * y0
    // corners knocked off
    const round = 1 - 0.16 * Math.max(0, Math.abs(x0) + Math.abs(z0) - 0.7)
    const x = x0 * taper * round + j2 * 0.05
    const z = z0 * (1 - 0.42 * y0) * round + j * 0.17 * (1 - Math.abs(z0) * 0.4)
    const y = y0 + (y0 > 0.95 ? -0.1 * Math.abs(x0 - 0.12) + j2 * 0.05 : j * 0.03)
    p.setXYZ(i, x, y, z)
    real[i * 3] = x * 1.5
    real[i * 3 + 1] = y * 4
    real[i * 3 + 2] = z
    shade[i * 3] = Math.max(0, -j) * 0.8
    // (a quarter of it or so stays in the ground; the soil it came up through clings above that)
    shade[i * 3 + 2] = spikeSoil(Math.max(0, y - 0.1))
  }
  const n = creaseNormals(real)
  // back from the real proportions to the unit slab's: normals stretch the other way
  for (let i = 0; i < p.count; i++) {
    const x = n[i * 3] * 1.5, y = n[i * 3 + 1] * 4, z = n[i * 3 + 2]
    const l = Math.hypot(x, y, z) || 1
    n[i * 3] = x / l
    n[i * 3 + 1] = y / l
    n[i * 3 + 2] = z / l
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(faceUvs(real), 2))
  geo.setAttribute('aRock', new THREE.BufferAttribute(shade, 3))
  return geo
}

/** A crystal of ice, foot at y = 0, 1 tall and about 1 in radius: six sides and an off-centre point. */
function shardGeometry(): THREE.BufferGeometry {
  const c = new THREE.CylinderGeometry(0.72, 1, 0.74, 6, 1, true)
  c.translate(0, 0.37, 0)
  const top = new THREE.ConeGeometry(0.72, 0.26, 6, 1, true)
  top.translate(0, 0.87, 0)
  const a = c.toNonIndexed().attributes.position.array, b = top.toNonIndexed().attributes.position.array
  const pos = new Float32Array(a.length + b.length)
  pos.set(a)
  pos.set(b, a.length)
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > 0.9) pos[i] += 0.25
  c.dispose()
  top.dispose()
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  return geo
}
