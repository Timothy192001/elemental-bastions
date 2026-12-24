// The city in three.js: the ten modules built one after the other on the plan (plan.ts), updated and freed together.
import * as THREE from 'three'
import { createCityLandmarksSystem, type CityLandmarks } from '../../city-details/banners-emblems-water/index.ts'
import { composeCityScene, type CityScene } from '../../city-details/district-composer/index.ts'
import { createCityFloraSystem, type CityFloraSystem } from '../../city-details/flora-foliage/index.ts'
import { createCityGroundLayout, type CityGround } from '../../city-details/ground-cobbles-paths/index.ts'
import { createCityAtmosphere, fixtureCircles, type CityAtmosphere, type TimeOfDay } from '../../city-details/lighting-atmosphere/index.ts'
import { createLivingCitizensSystem, type LivingCitizensSystem } from '../../city-details/living-citizens/index.ts'
import { createDistrict, disposeBuildingAssets, type BuildingDistrict } from '../../city-details/modular-buildings/index.ts'
import { StreetPropCluster, StreetPropLibrary, propColliders } from '../../city-details/street-props/index.ts'
import { createCityThemeKit, disposeThemeKit } from '../../city-details/theme-kits/index.ts'
import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout, walkerBoxes, type CityPerimeter } from '../../city-details/walls-gates-towers/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { BaseCollider, PolyCollider } from '../../walker/index.ts'
import { buildYardPieces } from './pieces.ts'
import { CITY_QUALITY, OUTER, outerQuarter, planCityDetails, type CityPlanFull, type CityQuality } from './plan.ts'
import { CitySky } from './sky.ts'

export interface CityWorldOptions {
  faction: FactionId
  seed: number
  quality: CityQuality
  time: TimeOfDay
}

/** How much of the sky's own light falls into the yards: at a low sun the walls keep everything else out of them,
 *  and dark ground gives little of it back. */
const SKYLIGHT: Readonly<Record<FactionId, number>> = { stone: 1.6, flame: 1.8, tide: 0.85, gale: 0.95 }

/** Metres from the gate at which its doors start to open, and seconds they take. */
const GATE = { near: 17, seconds: 2.2 } as const

const circle = (x: number, z: number, r: number, height: number): PolyCollider => ({
  kind: 'poly', height,
  points: Array.from({ length: 8 }, (_, i) => [x + Math.sin((i / 8) * Math.PI * 2) * r, z + Math.cos((i / 8) * Math.PI * 2) * r] as const),
})
const poly = (area: readonly { x: number; z: number }[], height: number): PolyCollider => ({ kind: 'poly', height, points: area.map((p) => [p.x, p.z] as const) })

/** A house's own walls among its solids (steps, crates, shutters): its height there is only its plinth's. */
const wide = (area: readonly { x: number; z: number }[]): boolean => {
  const [a, b, c] = area
  return Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z) > 16
}

export class CityWorld {
  readonly scene = new THREE.Scene()
  readonly plan: CityPlanFull
  readonly quality: CityQuality
  /** Told when the gate has opened or shut: the walls' solids are others then. */
  onColliders: (() => void) | null = null
  private readonly o: CityWorldOptions
  private sky!: CitySky
  private ground!: CityGround
  private walls!: CityPerimeter
  private houses!: BuildingDistrict
  private library!: StreetPropLibrary
  private props!: StreetPropCluster
  private flora!: CityFloraSystem
  private air!: CityAtmosphere
  private landmarks!: CityLandmarks
  private citizens!: LivingCitizensSystem
  private outer!: CityScene
  private readonly undo: (() => void)[] = []
  private still: BaseCollider[] = []
  private time = 0
  private gate = 0
  private night = -1
  private stale = true
  private gone = false

  constructor(o: CityWorldOptions) {
    this.o = o
    this.quality = o.quality
    this.plan = planCityDetails(o.faction, o.seed)
  }

  /** Builds it all, a module at a time: `rest` is awaited between them, so the page can draw how far it is. */
  async build(rest: (done: number, what: string) => Promise<void>): Promise<boolean> {
    const { faction, seed, quality, time } = this.o
    const q = CITY_QUALITY[quality]
    const { layout, heightAt } = this.plan
    const { scene, undo } = this
    const keep = <T>(made: T, object: THREE.Object3D | null, off: () => void): T => {
      if (object) scene.add(object)
      undo.push(off)
      return made
    }
    const steps: [string, () => void | Promise<void>][] = [
      // first, for it settles how many lights there are and which fog
      ['Lighting the braziers', () => {
        const air = (this.air = createCityAtmosphere(scene, { faction, seed, quality, time, shadows: q.shadows, places: this.plan.places }))
        undo.push(() => air.dispose())
        const sky = new CitySky(faction, seed)
        this.sky = keep(sky, sky.group, () => sky.dispose())
      }],
      ['Cutting the stone', async () => {
        const kit = createCityThemeKit({ faction, seed, textureSize: q.kit })
        undo.push(() => disposeThemeKit(kit))
        await kit.warm(['masonry', 'timber', 'paver', 'metal', 'cloth'])
        if (this.gone) return
        const yards = buildYardPieces(layout, kit, q.shadows)
        keep(yards, yards, () => {
          for (const m of yards.children) (m as THREE.Mesh).geometry.dispose()
        })
      }],
      ['Paving the streets', () => {
        const ground = (this.ground = createCityGroundLayout(faction, seed, { layout, quality, shadows: q.shadows }))
        keep(ground, ground.group, () => ground.dispose())
      }],
      ['Raising the walls', () => {
        const walls = (this.walls = buildCityPerimeter(perimeterFromLayout(layout, { detail: quality === 'low' ? 'lite' : 'full', textureSize: q.walls })))
        walls.setPortcullis(0) // (raised)
        walls.setOpen(0)
        keep(walls, walls.group, () => {
          walls.dispose()
          disposeFortressMaterials()
        })
      }],
      ['Building the houses', () => {
        const houses = (this.houses = createDistrict({ faction, seed, lots: this.plan.lots, ranges: q.ranges }))
        keep(houses, houses, () => {
          houses.dispose()
          disposeBuildingAssets()
        })
      }],
      ['Setting out the market', () => {
        const library = (this.library = new StreetPropLibrary({ theme: faction, seed, textureSize: q.props }))
        const props = (this.props = new StreetPropCluster({ library, placements: this.plan.props, shadows: q.shadows }))
        keep(props, props.group, () => {
          props.dispose()
          library.dispose()
        })
      }],
      ['Planting the trees', () => {
        const flora = (this.flora = createCityFloraSystem({ faction, seed, detail: quality, site: this.plan.site, groundAt: heightAt, shadows: q.shadows }))
        keep(flora, flora.group, () => flora.dispose())
      }],
      ['Hanging the banners', () => {
        const landmarks = (this.landmarks = createCityLandmarksSystem({ faction, seed, detail: quality }, { layout, placements: this.plan.landmarks }))
        keep(landmarks, landmarks.object, () => landmarks.dispose())
      }],
      ['Opening the outer quarter', () => {
        const outer = (this.outer = composeCityScene(outerQuarter(faction, seed, quality)))
        keep(outer, outer.group, () => outer.dispose())
      }],
      ['Waking the townsfolk', () => {
        const citizens = (this.citizens = createLivingCitizensSystem({
          faction, seed, maxCount: q.people, waypoints: this.plan.waypoints, quality: quality === 'low' ? 'low' : 'high', groundAt: heightAt, castShadow: q.shadows,
        }))
        keep(citizens, citizens.group, () => citizens.dispose())
      }],
    ]
    for (const [i, [what, make]] of steps.entries()) {
      await rest(i / steps.length, what)
      if (this.gone) return false
      await make()
      if (this.gone) return false
    }
    this.still = [
      ...this.ground.solids.map((s) => poly(s.area, s.height)),
      ...this.houses.buildings.flatMap((b) => b.solids.map((s) => poly(s.area, Math.max(s.height, wide(s.area) ? 8 : 0)))),
      ...propColliders(this.plan.props),
      ...this.landmarks.colliders,
      ...fixtureCircles(this.plan.places).map((c) => circle(c.x, c.z, c.r, 2)),
      ...this.flora.colliders.map((c) => circle(c.x, c.z, c.r, c.kind === 'tree' ? 1.2 : 0.8)),
      ...layout.solids.filter((s) => s.id.startsWith('rail') || s.id.startsWith('dummy')).map((s) => poly(s.area, s.height)),
      ...this.outer.colliders.filter((c) => c.minY < 2.4).map((c): BaseCollider => ({ kind: 'box', minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, height: c.maxY })),
    ]
    await rest(1, 'Opening the gates')
    return !this.gone
  }

  /** What stops a walker now. */
  colliders(): BaseCollider[] {
    return [...this.still, ...walkerBoxes(this.walls.colliders)]
  }

  groundAt = (x: number, z: number): number => (z > OUTER.z - OUTER.halfDepth ? 0 : this.plan.heightAt(x, z))

  setTime(time: TimeOfDay, seconds = 4): void {
    this.air.setTimeOfDay(time, seconds)
    this.stale = true
  }

  /** Once a frame, after the camera has moved. */
  update(dt: number, player: { x: number; z: number }, camera: THREE.Camera, renderer: THREE.WebGLRenderer): void {
    this.time += dt
    const eye = camera.position
    this.air.update(dt, eye)
    const { look } = this.air
    this.sky.update(look, this.time, eye)
    if (this.stale && !this.air.info().blending) {
      this.stale = false
      this.sky.mirror(renderer, this.scene)
    }
    this.scene.environmentIntensity = look.envIntensity * SKYLIGHT[this.o.faction] * (1 + 3 * look.moon)
    renderer.toneMappingExposure = look.exposure * (1 + 0.35 * look.moon)
    // windows and lamps come on with the lanterns
    const night = Math.round(Math.min(1, look.lamps) * 20) / 20
    if (night !== this.night) {
      this.night = night
      this.houses.setNight(night)
      this.library.setGlow(0.5 + night)
    }
    // the War Gate opens for whoever comes near it, from either side
    const want = Math.hypot(player.x, player.z - 41.5) < GATE.near ? 1 : 0
    if (want !== this.gate) {
      const step = dt / GATE.seconds
      this.gate = want > this.gate ? Math.min(1, this.gate + step) : Math.max(0, this.gate - step)
      // (nobody is shut in the arch)
      this.walls.setOpen(this.gate * this.gate * (3 - 2 * this.gate))
      this.onColliders?.()
    }
    this.ground.update(dt)
    this.walls.update(this.time)
    this.houses.update(eye)
    this.props.update(this.time, camera)
    this.flora.update(dt, look.wind * 0.6)
    this.landmarks.update(dt)
    this.citizens.update(dt, player)
    this.outer.update(dt)
  }

  info(): { gate: number; citizens: number; colliders: number } {
    return { gate: this.gate, citizens: this.citizens?.citizens.length ?? 0, colliders: this.still.length }
  }

  /** Circles of the people about: they move, so the walker steps round them by itself. */
  people(): ReturnType<LivingCitizensSystem['colliders']> {
    return this.citizens.colliders()
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const off of this.undo.reverse()) off()
    this.undo.length = 0
    this.scene.environment = null
    this.scene.clear()
  }
}
