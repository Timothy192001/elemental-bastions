// What is drawn: the cloud banks round the sky (one mesh at the far plane), the static set of cards (fires, smoke columns,
// haze banks, dust over the files, ash, birds), and a ring of cards for the soldiers' dust and the far impacts. Three draw
// calls, two programs, both made behind the loading screen. A frame writes uniforms and, now and then, a few cards of the ring.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { Figure } from '../../bases/integration/stage3/types.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import { ATMOS, Barrage, DUST, KIND, KINDS, keepFor, kickRate, plan, type Plot, type Tier } from './rules.ts'
import { bandFragment, bandVertex, cardFragment, cardVertex } from './shaders.ts'

const FLOATS = 12
/** How the sun's and the sky's light are taken into the cards' own colours (tuned against the built game's pictures). */
const LIGHT = { sun: 0.34, sky: 1.05, fire: [1, 0.58, 0.3] as const }

const premultiplied = (m: THREE.Material): void => {
  m.blending = THREE.CustomBlending
  m.blendSrc = THREE.OneFactor
  m.blendDst = THREE.OneMinusSrcAlphaFactor
  m.blendSrcAlpha = THREE.OneFactor
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
}

type Vec = { value: THREE.Vector3 }
interface SkyUniforms { uSun: Vec; uHorizon: Vec; uMid: Vec; uGlow: Vec; uCloudLit: Vec; uCloudShade: Vec; uLight: { value: number } }

/** The match's sky dome (src/game/sky-dome.ts) among the scene's children. */
export function findSky(scene: THREE.Object3D): SkyUniforms | null {
  for (let i = 0; i < scene.children.length; i++) {
    const m = (scene.children[i] as THREE.Mesh).material
    if (!(m instanceof THREE.ShaderMaterial)) continue
    const u = m.uniforms
    if (u.uSun && u.uHorizon && u.uMid && u.uGlow && u.uCloudLit && u.uCloudShade && u.uLight) return u as unknown as SkyUniforms
  }
  return null
}

/** The two materials, kept from one siege to the next so a rematch makes no program. */
export class Looks {
  readonly cards: THREE.ShaderMaterial
  readonly band: THREE.ShaderMaterial
  constructor() {
    const fog = THREE.UniformsUtils.clone(THREE.UniformsLib.fog)
    this.cards = new THREE.ShaderMaterial({
      name: 'siege-bf-atmosphere-cards',
      vertexShader: cardVertex,
      fragmentShader: cardFragment,
      uniforms: {
        ...fog,
        uNoise: noiseUniform(),
        uTime: { value: 0 },
        uWind: { value: new THREE.Vector2(ATMOS.wind.x, ATMOS.wind.z) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.4, 0.6).normalize() },
        uSunCol: { value: new THREE.Vector3(1, 0.85, 0.65) },
        uAmbCol: { value: new THREE.Vector3(0.45, 0.48, 0.55) },
        uFire: { value: new THREE.Vector3(LIGHT.fire[0], LIGHT.fire[1], LIGHT.fire[2]) },
        uDust: { value: new THREE.Vector3(0.3, 0.26, 0.18) },
        uFlap: { value: 1 },
        uKeep: { value: new Float32Array(KINDS) },
        uAshBox: { value: new THREE.Vector3(ATMOS.ash.box[0], ATMOS.ash.box[1], ATMOS.ash.box[2]) },
      },
      transparent: true,
      depthWrite: false,
      fog: true,
    })
    premultiplied(this.cards)
    this.band = new THREE.ShaderMaterial({
      name: 'siege-bf-atmosphere-band',
      vertexShader: bandVertex,
      fragmentShader: bandFragment,
      uniforms: {
        uNoise: noiseUniform(),
        uSun: { value: new THREE.Vector3(0.5, 0.3, 0.8).normalize() },
        uHorizon: { value: new THREE.Vector3(1, 0.74, 0.46) },
        uMid: { value: new THREE.Vector3(0.74, 0.77, 0.82) },
        uGlow: { value: new THREE.Vector3(0.9, 0.5, 0.22) },
        uCloudLit: { value: new THREE.Vector3(1, 0.85, 0.64) },
        uCloudShade: { value: new THREE.Vector3(0.66, 0.66, 0.74) },
        uSmoke: { value: new THREE.Vector3(0.42, 0.37, 0.34) },
        uLight: { value: 1 },
        uTime: { value: 0 },
        uDetail: { value: 1 },
        uPall: { value: 1 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    // (in the opaque pass, after the sky dome and before the far hills, which write no depth: see README)
    premultiplied(this.band)
  }

  dispose(): void {
    this.cards.dispose()
    this.band.dispose()
  }
}

/** A set of cards: one quad, drawn once per card. */
export class Cards {
  readonly data: Float32Array
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly buffer: THREE.InstancedInterleavedBuffer
  constructor(n: number, material: THREE.ShaderMaterial, name: string, dynamic: boolean) {
    this.data = new Float32Array(Math.max(1, n) * FLOATS)
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS)
    if (dynamic) this.buffer.setUsage(THREE.DynamicDrawUsage)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('aPos', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0))
    g.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4))
    g.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.buffer, 4, 8))
    g.instanceCount = n
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.name = name
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.raycast = () => {}
    this.mesh.userData.noAO = true
  }

  get count(): number {
    return this.mesh.geometry.instanceCount
  }

  set(i: number, kind: number, x: number, y: number, z: number, seed: number, size: number, life: number, phase: number, b0: number, b1: number, b2: number, b3: number): void {
    const d = this.data, o = i * FLOATS
    d[o] = x
    d[o + 1] = y
    d[o + 2] = z
    d[o + 3] = kind
    d[o + 4] = seed
    d[o + 5] = size
    d[o + 6] = life
    d[o + 7] = phase
    d[o + 8] = b0
    d[o + 9] = b1
    d[o + 10] = b2
    d[o + 11] = b3
  }

  changed(): void {
    this.buffer.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
  }
}

export interface AirHost {
  scene: THREE.Scene
  heightAt(x: number, z: number): number
}

/** One attack's atmosphere, from its walk-up to its end. */
export class Atmosphere {
  readonly group = new THREE.Group()
  readonly field: Cards
  readonly ring: Cards
  readonly band: THREE.Mesh
  readonly plot: Plot
  /** seconds of the atmosphere's own clock (slower with Reduce motion, still while paused) */
  time = 0
  /** dust and impacts let go, for checks */
  kicked = 0
  impacts = 0
  private readonly looks: Looks
  private readonly host: AirHost
  private readonly figures: readonly Figure[]
  private readonly barrage: Barrage
  private readonly hits = new Float32Array(ATMOS.impacts.live * 3)
  private readonly keep: Float32Array
  private readonly rand = new Float64Array(1)
  private readonly sunAt = new THREE.Vector3()
  private readonly sky: SkyUniforms | null
  private readonly sun: THREE.DirectionalLight | null
  private readonly hemi: THREE.HemisphereLight | null
  private budget = 0
  private cursor = 0
  private slot = 0
  private dirty = false
  private tier: Tier | '' = ''
  private calm = false
  private inside = false

  constructor(looks: Looks, host: AirHost, plot: Plot, faction: FactionId, figures: readonly Figure[]) {
    this.looks = looks
    this.host = host
    this.plot = plot
    this.figures = figures
    this.barrage = new Barrage(plot.seed)
    this.rand[0] = (plot.seed % 2147483646) + 1
    this.keep = looks.cards.uniforms.uKeep.value as Float32Array
    this.group.name = 'siege-bf-atmosphere'

    const all = plan(plot)
    this.field = new Cards(all.length, looks.cards, 'siege-bf-atmosphere-field', false)
    for (let i = 0; i < all.length; i++) {
      const c = all[i]
      this.field.set(i, c.kind, c.x, c.y, c.z, c.seed, c.size, c.life, c.phase, c.b0, c.b1, c.b2, c.b3)
    }
    this.field.changed()
    // after the far hills' veils (-5), before the fight's own effects
    this.field.mesh.renderOrder = -4
    const ring = ATMOS.kick.ring + ATMOS.impacts.parts * ATMOS.impacts.live
    this.ring = new Cards(ring, looks.cards, 'siege-bf-atmosphere-ring', true)
    // (empty slots are born long ago and gone)
    for (let i = 0; i < ring; i++) this.ring.set(i, KIND.kick, 0, -50, 0, 0, 0.01, 1, -100, 0, 0, 0, 0)
    this.ring.changed()
    this.ring.mesh.renderOrder = 1

    const g = new THREE.CylinderGeometry(1, 1, 0.62, 128, 1, true)
    g.translate(0, 0.28, 0)
    this.band = new THREE.Mesh(g, looks.band)
    this.band.name = 'siege-bf-atmosphere-band'
    this.band.renderOrder = 0.25
    this.band.frustumCulled = false
    this.band.matrixAutoUpdate = false
    this.band.raycast = () => {}
    this.group.add(this.band, this.field.mesh, this.ring.mesh)

    const u = looks.cards.uniforms
    const dust = DUST[faction]
    ;(u.uDust.value as THREE.Vector3).set(Math.pow(dust[0], 2.2), Math.pow(dust[1], 2.2), Math.pow(dust[2], 2.2))
    u.uTime.value = 0
    looks.band.uniforms.uTime.value = 0
    this.sky = findSky(host.scene)
    let sun: THREE.DirectionalLight | null = null, hemi: THREE.HemisphereLight | null = null
    for (const o of host.scene.children) {
      if (!sun && o instanceof THREE.DirectionalLight) sun = o
      if (!hemi && o instanceof THREE.HemisphereLight) hemi = o
    }
    this.sun = sun
    this.hemi = hemi
    // (the light features lay their golden hour over the scene just before it is drawn: it is read then)
    this.field.mesh.onBeforeRender = this.light
    this.band.onBeforeRender = this.light
  }

  /** The sun's and the sky's light as the scene is drawn now. */
  private readonly light = (): void => {
    const u = this.looks.cards.uniforms, b = this.looks.band.uniforms, sky = this.sky, sun = this.sun, hemi = this.hemi
    if (sun) {
      const at = this.sunAt.copy(sun.position).sub(sun.target.position)
      if (at.lengthSq() > 1e-6) (u.uSunDir.value as THREE.Vector3).copy(at.normalize())
      const k = sun.intensity * LIGHT.sun
      ;(u.uSunCol.value as THREE.Vector3).set(sun.color.r * k, sun.color.g * k, sun.color.b * k)
    }
    if (hemi) {
      const k = hemi.intensity * LIGHT.sky
      ;(u.uAmbCol.value as THREE.Vector3).set((hemi.color.r * 0.7 + hemi.groundColor.r * 0.3) * k, (hemi.color.g * 0.7 + hemi.groundColor.g * 0.3) * k, (hemi.color.b * 0.7 + hemi.groundColor.b * 0.3) * k)
    }
    if (sky) {
      ;(b.uSun.value as THREE.Vector3).copy(sky.uSun.value)
      ;(b.uHorizon.value as THREE.Vector3).copy(sky.uHorizon.value)
      ;(b.uMid.value as THREE.Vector3).copy(sky.uMid.value)
      ;(b.uGlow.value as THREE.Vector3).copy(sky.uGlow.value)
      ;(b.uCloudLit.value as THREE.Vector3).copy(sky.uCloudLit.value)
      ;(b.uCloudShade.value as THREE.Vector3).copy(sky.uCloudShade.value)
      b.uLight.value = sky.uLight.value
      if (!sun) (u.uSunDir.value as THREE.Vector3).copy(sky.uSun.value)
    }
  }

  /** 0-1, its own: no closure and no number put on the heap. */
  private next(): number {
    const r = this.rand
    r[0] = (r[0] * 16807) % 2147483647
    return r[0] / 2147483647
  }

  /** A frame. `inside`: the fight has gone in through the walls. */
  update(dt: number, camera: THREE.Camera, tier: Tier, calm: boolean, inside: boolean, paused: boolean): void {
    const step = paused ? 0 : dt * (calm ? ATMOS.calm.clock : 1)
    this.time += step
    const u = this.looks.cards.uniforms
    u.uTime.value = this.time
    this.looks.band.uniforms.uTime.value = this.time
    if (tier !== this.tier || calm !== this.calm || inside !== this.inside) {
      this.tier = tier
      this.calm = calm
      this.inside = inside
      keepFor(tier, calm, inside, this.keep)
      u.uFlap.value = calm ? 0 : 1
      this.looks.band.uniforms.uDetail.value = tier === 'low' ? 0 : 1
    }
    if (step > 0) {
      this.kick(step, camera, tier, calm)
      const n = this.barrage.step(step, tier, calm, this.plot, this.hits)
      for (let i = 0; i < n; i++) this.impact(this.hits[i * 3], this.hits[i * 3 + 1], this.hits[i * 3 + 2])
    }
    if (this.dirty) {
      this.ring.changed()
      this.dirty = false
    }
  }

  private put(kind: number, x: number, y: number, z: number, size: number, life: number, b0: number, b1: number, b2: number, b3: number): void {
    const n = this.ring.count
    this.ring.set(this.slot, kind, x, y, z, this.next() * 0.999, size, life, this.time, b0, b1, b2, b3)
    this.slot = (this.slot + 1) % n
    this.dirty = true
  }

  /** Dust off the boots of those who march or trade blows near the eye. */
  private kick(dt: number, camera: THREE.Camera, tier: Tier, calm: boolean): void {
    const list = this.figures
    this.budget = Math.min(6, this.budget + kickRate(tier, calm) * dt)
    if (this.budget < 1 || !list.length) return
    const K = ATMOS.kick, ex = camera.position.x, ez = camera.position.z, near = K.near * K.near
    for (let scanned = 0; this.budget >= 1 && scanned < 64; scanned++) {
      if (this.cursor >= list.length) this.cursor = 0
      const f = list[this.cursor++]
      if (!f.alive || f.lift > 0.6) continue
      const moving = f.pace > K.pace
      if (!moving && f.swing < 0) continue
      const dx = f.x - ex, dz = f.z - ez
      if (dx * dx + dz * dz > near) continue
      this.budget -= moving ? 1 : 1.5
      const x = f.x + (this.next() - 0.5) * 0.5, z = f.z + (this.next() - 0.5) * 0.5
      const size = K.size[0] + (K.size[1] - K.size[0]) * this.next() * (moving ? 1 : 0.8)
      const life = K.life[0] + (K.life[1] - K.life[0]) * this.next()
      const a = this.next() * 6.2832
      this.put(KIND.kick, x, this.host.heightAt(x, z), z, size, life, Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0, moving ? 0.3 : 0.22)
      this.kicked++
    }
  }

  /** A far shot lands: a flash, earth thrown up and falling back, and smoke that climbs and spreads. */
  private impact(x: number, z: number, s: number): void {
    const y = this.host.heightAt(x, z)
    this.impacts++
    this.put(KIND.flash, x, y, z, 9 * s, 0.5, 0, 0, 0, 0)
    for (let i = 0; i < 6; i++) {
      const a = this.next() * 6.2832, out = 2.5 + 4 * this.next()
      this.put(KIND.burst, x, y, z, (2.2 + 1.3 * this.next()) * s, 2.2 + 0.8 * this.next(), Math.cos(a) * out, 9 + 5 * this.next(), Math.sin(a) * out, 0)
    }
    for (let i = 0; i < ATMOS.impacts.parts - 7; i++) {
      const a = this.next() * 6.2832, out = 0.8 + 1.4 * this.next()
      this.put(KIND.burst, x + Math.cos(a) * 2, y, z + Math.sin(a) * 2, (4 + 3 * this.next()) * s, 9 + 5 * this.next(), Math.cos(a) * out, 2.4 + 0.9 * this.next(), Math.sin(a) * out, 1)
    }
  }

  /** Programs made while the loading screen is up. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
    if (typeof renderer.compileAsync === 'function') await renderer.compileAsync(this.group, camera, scene)
  }

  info(): Record<string, unknown> {
    let columns = 0
    const d = this.field.data
    for (let i = 0; i < this.field.count; i++) if (d[i * FLOATS + 3] === KIND.fire) columns++
    return { cards: this.field.count, ring: this.ring.count, columns, kicked: this.kicked, impacts: this.impacts, tier: this.tier, shown: this.group.visible }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.field.dispose()
    this.ring.dispose()
    this.band.geometry.dispose()
  }
}
