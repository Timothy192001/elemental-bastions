// The shader pack at work in one scene: discs with the pack's materials on them, all stepped by the pack's own pool.
// Everything is made when a stage begins (or a raid does); after that a frame writes numbers and allocates nothing.
import * as THREE from 'three'
import {
  createEarthShockwave, createElementalShaderPack, createEmberVortex, createFrostRefraction, createGoldenLeafTrail,
  createLavaImpact, createMonolithDustRing, createWaterCaustics, createWindRibbon,
  type EffectSlot, type ElementalMaterial, type ElementalShaderPack, type ShaderQuality,
} from '../../vfx/astra-shaders/index.ts'
import { GROWS, WAVES, WAVE_LEVEL, type Look } from './looks.ts'

const MAKE: Readonly<Record<Look, (o: { quality: ShaderQuality }) => ElementalMaterial>> = {
  emberVortex: createEmberVortex, lavaImpact: createLavaImpact,
  waterCaustics: createWaterCaustics, frostRefraction: createFrostRefraction,
  earthShockwave: createEarthShockwave, monolithDustRing: createMonolithDustRing,
  windRibbon: createWindRibbon, goldenLeafTrail: createGoldenLeafTrail,
}

/** Over the ground it lies on (m). */
const LIFT = 0.05
const FACE = new THREE.Vector3(0, 0, 1)
const UP = new THREE.Vector3(0, 1, 0)
const N = new THREE.Vector3()

/** A disc that stays: bright as `level` says, moved by whoever has it. */
export class Glow {
  level = 0
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, ElementalMaterial>
  private readonly waves: { lasts: number; every: number } | undefined
  private readonly pack: ElementalShaderPack
  private wait = 0

  constructor(pack: ElementalShaderPack, mesh: Glow['mesh'], look: Look) {
    this.pack = pack
    this.mesh = mesh
    this.waves = WAVES[look]
    if (!this.waves) pack.pool.acquire(mesh.material, Infinity, 0)
  }

  /** The next wave starts now. */
  now(): void {
    this.wait = 0
  }

  update(dt: number): void {
    const { mesh, waves, level } = this
    const on = level > 0.01
    if (!waves) {
      mesh.visible = on
      mesh.material.uniforms.uIntensity.value = level
      return
    }
    // (shown again: the first wave comes at once)
    this.wait = on ? this.wait - dt : 0
    if (on && this.wait <= 0) {
      this.wait = waves.every
      this.pack.pool.acquire(mesh.material, waves.lasts, level * WAVE_LEVEL)
    }
    mesh.visible = mesh.material.visible
  }
}

/** A few discs of one look that come and go; the oldest gives way. */
export class Bursts {
  /** as many as may be seen at once */
  most: number
  private readonly list: { mesh: Glow['mesh']; slot: EffectSlot | null; r: number }[]
  private readonly pack: ElementalShaderPack
  private readonly grows: boolean
  private next = 0

  constructor(pack: ElementalShaderPack, meshes: Glow['mesh'][], look: Look) {
    this.pack = pack
    this.list = meshes.map((mesh) => ({ mesh, slot: null, r: 1 }))
    this.most = meshes.length
    this.grows = GROWS.has(look)
    for (const m of meshes) m.visible = false
  }

  /** (nx, ny, nz): the way it faces, a unit vector. */
  at(x: number, y: number, z: number, r: number, lasts: number, level: number, nx = 0, ny = 1, nz = 0): void {
    const b = this.list[this.next]
    this.next = (this.next + 1) % Math.min(this.most, this.list.length)
    b.slot = this.pack.pool.acquire(b.mesh.material, lasts, level)
    b.r = r
    b.mesh.position.set(x + nx * LIFT, y + ny * LIFT, z + nz * LIFT)
    b.mesh.quaternion.setFromUnitVectors(FACE, N.set(nx, ny, nz))
    this.shape(b)
    b.mesh.visible = !!b.slot
  }

  /** After the pool's tick. */
  update(): void {
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i]
      if (!b.mesh.visible) continue
      if (b.mesh.material.visible) this.shape(b)
      else b.mesh.visible = false
    }
  }

  private shape(b: Bursts['list'][number]): void {
    const p = Math.max(0, b.mesh.material.uniforms.uProgress.value)
    b.mesh.scale.setScalar(b.r * (this.grows ? 0.45 + 0.55 * p * (2 - p) : 1))
  }

  get showing(): number {
    let n = 0
    for (const b of this.list) if (b.mesh.visible) n++
    return n
  }
}

export class ShaderStage {
  readonly group = new THREE.Group()
  readonly pack: ElementalShaderPack
  quality: ShaderQuality
  readonly glows: Glow[] = []
  readonly bursts: Bursts[] = []
  private readonly disc = new THREE.CircleGeometry(1, 40)
  private readonly meshes: Glow['mesh'][] = []
  /** made beside the pack's eight, where a look is seen more than once */
  private readonly more: ElementalMaterial[] = []
  private readonly used = new Set<Look>()
  private readonly looks = new Map<Look, Glow['mesh']>()
  private gone = false

  constructor(parent: THREE.Object3D, quality: ShaderQuality) {
    this.quality = quality
    this.pack = createElementalShaderPack({ quality })
    // all eight begin looping: their places in the pool are for what is really shown
    const { pool } = this.pack
    for (const look of Object.keys(MAKE) as Look[]) pool.release(pool.acquire(this.own(look))!)
    this.group.name = 'elemental-shaders'
    parent.add(this.group)
  }

  private own(look: Look): ElementalMaterial {
    const { flame, tide, stone, gale } = this.pack
    return { ...flame, ...tide, ...stone, ...gale }[look]
  }

  private mesh(look: Look, parent: THREE.Object3D): Glow['mesh'] {
    let material = this.own(look)
    if (this.used.has(look)) this.more.push((material = MAKE[look]({ quality: this.quality })))
    this.used.add(look)
    // (what lies on the ground must win over it at a flat angle)
    material.polygonOffset = true
    material.polygonOffsetFactor = material.polygonOffsetUnits = -2
    const mesh = new THREE.Mesh(this.disc, material)
    mesh.name = `astra-${look}`
    mesh.visible = false
    parent.add(mesh)
    this.meshes.push(mesh)
    if (!this.looks.has(look)) this.looks.set(look, mesh)
    return mesh
  }

  /** `parent`: a part of the scene it is shown and hidden with. */
  glow(look: Look, r: number, parent: THREE.Object3D = this.group): Glow {
    const mesh = this.mesh(look, parent)
    mesh.scale.setScalar(r)
    mesh.quaternion.setFromUnitVectors(FACE, UP)
    const g = new Glow(this.pack, mesh, look)
    this.glows.push(g)
    return g
  }

  /** Puts a disc flat on the ground there. */
  lay(g: Glow, x: number, y: number, z: number, nx = 0, ny = 1, nz = 0): void {
    g.mesh.position.set(x, y + LIFT, z)
    g.mesh.quaternion.setFromUnitVectors(FACE, N.set(nx, ny, nz))
  }

  burst(look: Look, count: number): Bursts {
    const meshes: Glow['mesh'][] = []
    for (let i = 0; i < count; i++) meshes.push(this.mesh(look, this.group))
    const b = new Bursts(this.pack, meshes, look)
    this.bursts.push(b)
    return b
  }

  setQuality(quality: ShaderQuality): void {
    if (this.gone || quality === this.quality) return
    this.quality = quality
    this.pack.setQuality(quality)
    const high = quality === 'high' ? 1 : 0
    for (const m of this.more) {
      m.defines.ASTRA_HIGH = high
      m.needsUpdate = true
    }
  }

  /** Compiles what may be shown before it is; `both`: the other quality too, so that a change costs no frame. three.js
   *  keeps every program a material has had until it is disposed of. */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, target: THREE.WebGLRenderTarget | null, both: boolean): void {
    if (this.gone) return
    const was = renderer.getRenderTarget()
    const { quality } = this
    renderer.setRenderTarget(target)
    try {
      if (both) {
        this.setQuality(quality === 'high' ? 'low' : 'high')
        for (const m of this.looks.values()) renderer.compile(m, camera, scene)
        this.setQuality(quality)
      }
      for (const m of this.looks.values()) renderer.compile(m, camera, scene)
    } finally {
      renderer.setRenderTarget(was)
    }
  }

  /** One frame: the glows' levels, the pool, the bursts. */
  update(dt: number): void {
    if (this.gone) return
    for (let i = 0; i < this.glows.length; i++) this.glows[i].update(dt)
    this.pack.tick(dt)
    for (let i = 0; i < this.bursts.length; i++) this.bursts[i].update()
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const m of this.meshes) m.removeFromParent()
    this.group.removeFromParent()
    this.pack.dispose()
    for (const m of this.more) m.dispose()
    this.disc.dispose()
    this.meshes.length = this.more.length = this.glows.length = this.bursts.length = 0
    this.looks.clear()
  }
}
