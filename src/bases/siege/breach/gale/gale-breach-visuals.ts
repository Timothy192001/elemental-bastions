// The great tornado in the world. The funnel is the game's own Tornado (signature-visuals.ts), grown to siege size;
// dust, leaves, grass and the bent air are the game's `AirVisuals`. New here: the blocks it rips out of the wall,
// one pooled instanced mesh in the game's own rock. Decides nothing: gale-breach.ts does.
import * as THREE from 'three'
import type { AirVisuals } from '../../../../game/air-visuals.ts'
import { rockGeometry, rockMaterial } from '../../../../game/earth-visuals.ts'
import { SignatureVisuals, type Twister } from '../../../../game/signature-visuals.ts'
import { surfaceAt } from '../../../../game/terrain.ts'
import type { GaleBreach, GaleBreachEvent } from './gale-breach.ts'

export const GALE_LOOK = {
  /** Times the size of the game's Tornado: about 14 m tall. */
  size: 1.9,
  /** Blocks in the air at once, and how many leave the wall with each tear and when a part falls. */
  blocks: 48,
  perRip: 2,
  perBreach: 18,
  /** A block is sucked in and up for `lift` seconds, then flung and falls; it is gone after `life`. */
  lift: 1.1,
  life: 3.2,
  gravity: 14,
  /** Seconds between two puffs of dust at its foot. */
  dustEvery: 0.08,
} as const

/** What it borrows from the game. `AirVisuals` fits as it is. */
export type GaleAir = Pick<AirVisuals, 'burst' | 'dust' | 'pocket' | 'ripple' | 'wave'>

interface Block {
  /** Seconds since it left the wall; below 0 = free. */
  t: number
  /** Where it is, round and above the foot of the tornado while it is lifted, else in the world. */
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  size: number
  spin: number
  ax: number
  az: number
}

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _a = new THREE.Vector3()

export class GaleBreachVisuals {
  private readonly scene: THREE.Scene
  private readonly air: GaleAir
  private readonly groundAt: (x: number, z: number) => number
  /** The funnel is drawn at the game's own size inside this, which makes it larger. */
  private readonly grown = new THREE.Scene()
  private readonly sig: SignatureVisuals
  private readonly blocks: Block[] = []
  private readonly mesh: THREE.InstancedMesh
  private tw: Twister | null = null
  private clock = 0
  private dustT = 0

  /** Build it with the siege, before the scene's shaders are compiled, so its first use does not stall a phone. */
  constructor(scene: THREE.Scene, air: GaleAir, groundAt: (x: number, z: number) => number = surfaceAt) {
    this.scene = scene
    this.air = air
    this.groundAt = groundAt
    this.sig = new SignatureVisuals(this.grown)
    this.grown.visible = false
    scene.add(this.grown)
    this.mesh = new THREE.InstancedMesh(rockGeometry(0.5, 11), rockMaterial(), GALE_LOOK.blocks)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    scene.add(this.mesh)
    for (let i = 0; i < GALE_LOOK.blocks; i++) {
      this.blocks.push({ t: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, spin: 0, ax: 1, az: 0 })
    }
  }

  /** What just happened, from `stepGaleBreach`. */
  event(e: GaleBreachEvent): void {
    switch (e.type) {
      case 'gather':
        this.air.wave(e.x, e.z, 0.6)
        return
      case 'spin':
        this.air.wave(e.x, e.z, 1)
        this.air.burst(e.x, e.z, 5, 14, 10, 8)
        return
      case 'broken':
        this.air.burst(e.x, e.z, 6, 10, 6, 4)
        return
      case 'release':
        this.air.ripple(e.x, this.groundAt(e.x, e.z) + 1.5, e.z, 'gust', 1)
        this.air.burst(e.x, e.z, 8, 18, 8, 10)
        return
      case 'rip':
        this.tearOff(e.x, e.z, GALE_LOOK.perRip)
        return
      case 'breach':
        this.tearOff(e.x, e.z, GALE_LOOK.perBreach)
        this.air.ripple(e.x, this.groundAt(e.x, e.z) + 2, e.z, 'blast', 1.4)
        this.air.burst(e.x, e.z, 10, 34, 6, 6)
        return
      case 'deflect':
        this.air.ripple(e.x, e.y, e.z, 'gust', 0.5)
        return
      case 'fade':
        this.air.burst(e.x, e.z, 7, 20, 14, 8)
        return
      case 'ready':
        return
    }
  }

  private tearOff(x: number, z: number, n: number): void {
    const g = this.groundAt(x, z)
    for (const b of this.blocks) {
      if (n <= 0) return
      if (b.t >= 0) continue
      n--
      b.t = 0
      b.x = x + (Math.random() - 0.5) * 5
      b.z = z + (Math.random() - 0.5) * 5
      b.y = g + 0.5 + Math.random() * 4
      b.vx = b.vy = b.vz = 0
      b.size = 0.6 + Math.random() * 0.9
      b.spin = 3 + Math.random() * 5
      const a = Math.random() * Math.PI * 2
      b.ax = Math.sin(a)
      b.az = Math.cos(a)
    }
  }

  /** Every frame, after `stepGaleBreach` and before the game's `AirVisuals.update`. `time` is the game's clock. */
  update(b: Readonly<GaleBreach>, dt: number, time: number): void {
    this.stepFunnel(b, dt, time)
    this.stepBlocks(b, dt)
  }

  private stepFunnel(b: Readonly<GaleBreach>, dt: number, time: number): void {
    if (!(b.strength > 0)) {
      if (this.tw) this.sig.clear()
      this.tw = null
      this.grown.visible = false
      return
    }
    if (!this.tw) {
      this.tw = this.sig.tornado(b.x, b.z, 0)
      this.clock = 0
    }
    // The game's own Tornado lives 4.5 s. Ours goes to and fro in the full-strength middle of that life, so nothing
    // jumps however long it blows; growing and dying down are done by size.
    this.clock += dt
    const span = 3
    const u = this.clock % (span * 2)
    this.tw.age = 0.5 + (u < span ? u : span * 2 - u)
    this.tw.x = b.x
    this.tw.z = b.z
    const k = b.strength * (2 - b.strength)
    const s = GALE_LOOK.size * Math.max(0.05, k)
    const g = this.groundAt(b.x, b.z)
    // Scaled about its own foot, which `SignatureVisuals` puts on the map's ground.
    this.grown.scale.setScalar(s)
    this.grown.position.set(b.x * (1 - s), g - s * surfaceAt(b.x, b.z), b.z * (1 - s))
    this.grown.visible = true
    this.sig.update(dt, time)

    this.air.pocket(b.x, g + 3, b.z, 3.5 * k, 0.8 * k)
    this.dustT += dt
    while (this.dustT >= GALE_LOOK.dustEvery) {
      this.dustT = Math.min(this.dustT - GALE_LOOK.dustEvery, GALE_LOOK.dustEvery * 3)
      const a = Math.random() * Math.PI * 2
      const r = 1.5 + Math.random() * 3 * k
      const nx = Math.sin(a)
      const nz = Math.cos(a)
      this.air.dust(b.x + nx * r, b.z + nz * r, (nz * 7 - nx * 2) * k, (-nx * 7 - nz * 2) * k, 1.3)
    }
  }

  private stepBlocks(b: Readonly<GaleBreach>, dt: number): void {
    const { lift, life, gravity } = GALE_LOOK
    let shown = 0
    for (const c of this.blocks) {
      if (c.t < 0) continue
      c.t += dt
      const g = this.groundAt(c.x, c.z)
      if (c.t >= life) {
        c.t = -1
        continue
      }
      if (c.t < lift && b.strength > 0) {
        // Round the funnel and up, drawn toward a ring that widens with height; the last speed carries it on.
        const ox = c.x - b.x
        const oz = c.z - b.z
        const d = Math.max(0.3, Math.hypot(ox, oz))
        const want = 2 + (c.y - g) * 0.35
        const pull = (want - d) * 3
        const round = 11
        const ease = Math.min(1, dt * 7)
        c.vx += ((ox / d) * pull + (oz / d) * round - c.vx) * ease
        c.vz += ((oz / d) * pull - (ox / d) * round - c.vz) * ease
        c.vy += (8 - c.vy) * ease
      } else {
        c.vy -= gravity * dt
      }
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.z += c.vz * dt
      const rest = g + c.size * 0.2
      if (c.y < rest) {
        c.y = rest
        c.vy = Math.abs(c.vy) * 0.25
        c.vx *= 0.5
        c.vz *= 0.5
        c.spin *= 0.4
      }
      const shrink = Math.min(1, (life - c.t) / 0.4)
      _p.set(c.x, c.y, c.z)
      _q.setFromAxisAngle(_a.set(c.ax, 0.4, c.az).normalize(), c.t * c.spin)
      // Longer than tall, as masonry is.
      _s.set(1.3, 0.75, 0.9).multiplyScalar(c.size * shrink)
      this.mesh.setMatrixAt(shown++, _m.compose(_p, _q, _s))
    }
    if (shown > 0) this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.count = shown
  }

  clear(): void {
    this.sig.clear()
    this.tw = null
    this.grown.visible = false
    for (const c of this.blocks) c.t = -1
    this.mesh.count = 0
  }

  /** Takes it out of the scene. The rock's material and pictures are the game's and stay. */
  dispose(): void {
    this.clear()
    this.scene.remove(this.grown, this.mesh)
    const shared = this.mesh.material
    this.grown.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.geometry.dispose()
      if (o.material !== shared) (o.material as THREE.Material).dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }

  /** For checks. */
  info(): { funnel: boolean; blocks: number; height: number } {
    return { funnel: this.grown.visible, blocks: this.mesh.count, height: 7.5 * this.grown.scale.y }
  }
}
