// Everything the plugin adds to one city. Made once; after that a frame writes one number, and what moves, moves on the
// graphics card. The birds are drawn first and hand over the renderer; the rest is shown when its shaders are ready.
import * as THREE from 'three'
import { planFlora } from '../../bases/city-details/flora-foliage/index.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { CityAir } from './air.ts'
import { makeBirds, type Birds } from './birds.ts'
import { makeBanners, paintCloth, type Banners, type ClothShape } from './cloth.ts'
import { makeDrift, type Drift } from './drift.ts'
import { BUDGET, CALM, driftCount, type LifeQuality } from './looks.ts'
import { plazaBanners, POLE_CLOTH, VIEWS, WALL_CLOTH, wallBanners, type ViewId } from './places.ts'
import type { CityParts } from './seek.ts'

export interface LifeOptions {
  faction: FactionId
  seed: number
  quality: LifeQuality
  /** the drawer's share of the particles, 0..1 */
  particles: number
  /** Reduce motion */
  calm: boolean
}

export class CityLife {
  readonly banners: Banners[] = []
  readonly drift: Drift
  readonly birds: Birds
  ready = false
  private readonly parts: CityParts
  private readonly o: LifeOptions
  private readonly time = { value: 0 }
  private readonly cloth: THREE.Texture
  private seen: { renderer: THREE.WebGLRenderer; camera: THREE.Camera } | null = null
  private asked = false
  private gone = false

  constructor(parts: CityParts, o: LifeOptions) {
    this.parts = parts
    this.o = { ...o }
    const { faction, seed, quality } = o
    const budget = BUDGET[quality]
    const { time } = this
    const air = new CityAir(parts.scene)
    const { layout, site } = planCityDetails(faction, seed)
    const { ivy } = planFlora({ faction, seed }, site, quality)
    const map = (this.cloth = paintCloth(faction))
    const fine = quality !== 'low'
    for (const view of Object.keys(VIEWS) as ViewId[]) {
      const shape: ClothShape = { width: WALL_CLOTH.width, length: VIEWS[view].height * WALL_CLOTH.drop, reach: 0.42, lean: 0.5, pole: false }
      this.hang(parts[view], makeBanners(`banners-${view}`, faction, map, time, shape, wallBanners(layout, view, budget.wall, view === 'city' ? ivy : []), fine))
    }
    // (the Giant City's plaza has standards of its own)
    this.hang(parts.outpost, makeBanners('banners-plaza', faction, map, time, { ...POLE_CLOTH, reach: 0.75, lean: 0.55, pole: true }, plazaBanners(), fine))

    this.drift = makeDrift(faction, seed, budget.drift, time, air)
    this.drift.visible = false
    this.setParticles(o.particles)
    this.birds = makeBirds(faction, seed, budget.birds, time, air)
    this.birds.onBeforeRender = (renderer, _scene, camera) => {
      air.read()
      this.seen ??= { renderer: renderer as THREE.WebGLRenderer, camera }
    }
    parts.scene.add(this.drift, this.birds)
  }

  private hang(parent: THREE.Object3D, mesh: Banners): void {
    mesh.visible = false
    parent.add(mesh)
    this.banners.push(mesh)
  }

  /** The drawer's Particles: fewer are drawn, and no shader is made. */
  setParticles(share: number): void {
    const { quality, calm } = this.o
    this.drift.geometry.instanceCount = driftCount(quality, share, calm)
  }

  /** False: that city is no more. */
  update(dt: number): boolean {
    const { parts, birds, seen } = this
    if (this.gone || parts.outpost.parent !== parts.scene || birds.parent !== parts.scene) return false
    this.time.value += dt * (this.o.calm ? CALM.pace : 1)
    if (seen && !this.asked) {
      this.asked = true
      void this.compile(seen.renderer, seen.camera)
    }
    return true
  }

  private async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera): Promise<void> {
    const rest = [...this.banners, this.drift]
    try {
      await Promise.all(rest.map((m) => renderer.compileAsync(m, camera, this.parts.scene)))
    } catch (e) {
      // (then they are compiled as they are drawn)
      console.warn('city wildlife and banners: not compiled ahead', e)
    }
    if (this.gone) return
    for (const m of rest) m.visible = true
    this.ready = true
  }

  /** For checks. */
  info() {
    const { banners, drift, birds } = this
    const tris = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3
    const all = [...banners, birds]
    return {
      ready: this.ready, faction: this.o.faction, quality: this.o.quality,
      banners: Object.fromEntries(banners.map((b) => [b.name, b.count])),
      particles: drift.geometry.instanceCount, birds: birds.count,
      triangles: all.reduce((n, m) => n + tris(m.geometry) * m.count, drift.geometry.instanceCount * 2),
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const m of [...this.banners, this.birds]) m.dispose()
    for (const m of [...this.banners, this.birds, this.drift]) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
    this.cloth.dispose()
  }
}
