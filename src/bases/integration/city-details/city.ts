// Both views share the courtyard, outer quarter, lighting, sky, hero and controls.
import * as THREE from 'three'
import { createCityLandmarksSystem, type CityLandmarks } from '../../city-details/banners-emblems-water/index.ts'
import { FLAT_FLOOR, cityFloor } from './floor.ts'
import { composeCityScene, type CityScene } from '../../city-details/district-composer/index.ts'
import { createCityFloraSystem, type CityFloraSystem } from '../../city-details/flora-foliage/index.ts'
import { createCityAtmosphere, fixtureCircles, type CityAtmosphere, type TimeOfDay } from '../../city-details/lighting-atmosphere/index.ts'
import { createLivingCitizensSystem, type LivingCitizensSystem } from '../../city-details/living-citizens/index.ts'
import { createDistrict, disposeBuildingAssets, type BuildingDistrict } from '../../city-details/modular-buildings/index.ts'
import { StreetPropCluster, StreetPropLibrary, propColliders } from '../../city-details/street-props/index.ts'
import { createCityThemeKit, disposeThemeKit, type CityThemeKit } from '../../city-details/theme-kits/index.ts'
import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout, walkerBoxes, type CityPerimeter } from '../../city-details/walls-gates-towers/index.ts'
import type { FactionId } from '../../core/index.ts'
import { buildShapes, pushOut, WALKER, type BaseCollider, type PolyCollider } from '../../walker/index.ts'
import { zoneOf, type Point } from '../../layout/index.ts'
import { ArtSurfaces } from './art-surfaces.ts'
import { architectureTheme } from './faction-architecture.ts'
import { courtyard } from './courtyard.ts'
import { construct, drillAndForge, highCity, market, Mason } from './architecture.ts'
import { plots, settlementStore, spawn, footprint, type Building } from './construction.ts'
import { gust, LIFE, LivingCity, wallFlags } from './living-city.ts'
import { buildYardPieces } from './pieces.ts'
import { CITY_QUALITY, outpostLots, outpostWaypoints, outerQuarter, planCityDetails, type CityPlanFull, type CityQuality } from './plan.ts'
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

export type BaseView = 'outpost' | 'city'

interface District {
  root: THREE.Group
  walls: CityPerimeter
  houses: BuildingDistrict
  props: StreetPropCluster
  citizens: LivingCitizensSystem
  landmarks: CityLandmarks
  life: LivingCity
  solids: BaseCollider[]
}

export class CityWorld {
  readonly scene = new THREE.Scene()
  readonly plan: CityPlanFull
  readonly quality: CityQuality
  /** How high the floor is drawn: known once the outer quarter stands. */
  floor = FLAT_FLOOR
  /** The same walker receives a fresh footprint list on a build, a view change or a gate transition. */
  onColliders: (() => void) | null = null
  private readonly o: CityWorldOptions
  private readonly style: ReturnType<typeof architectureTheme>
  private sky!: CitySky
  private kit!: CityThemeKit
  private readonly art = new ArtSurfaces()
  private library!: StreetPropLibrary
  private flora!: CityFloraSystem
  private air!: CityAtmosphere
  private readonly districts = {} as Record<BaseView, District>
  private current: BaseView = 'outpost'
  private readonly built = new Map<number, ReturnType<typeof construct>>()
  readonly settlement: ReturnType<typeof settlementStore>
  get view(): BaseView { return this.current }
  private get active() { return this.districts[this.current] }
  private outer!: CityScene
  private readonly undo: (() => void)[] = []
  private readonly still: BaseCollider[] = []
  private time = 0
  private gate = 0
  private night = -1
  private stale = true
  private gone = false

  constructor(o: CityWorldOptions) {
    this.o = o
    this.quality = o.quality
    this.style = architectureTheme(o.faction, o.seed)
    this.settlement = settlementStore(o.faction)
    this.plan = planCityDetails(o.faction, o.seed)
  }

  /** Builds it all, a module at a time: `rest` is awaited between them, so the page can draw how far it is. */
  async build(rest: (done: number, what: string) => Promise<void>): Promise<boolean> {
    const { faction, seed, quality, time } = this.o
    const q = CITY_QUALITY[quality]
    const { layout } = this.plan
    const { scene, undo } = this
    const keep = <T>(made: T, object: THREE.Object3D | null, off: () => void): T => {
      if (object) scene.add(object)
      undo.push(off)
      return made
    }
    let floor: ReturnType<typeof courtyard>
    const steps: [string, () => void | Promise<void>][] = [
      // first, for it settles how many lights there are and which fog
      ['Lighting the braziers', () => {
        const air = (this.air = createCityAtmosphere(scene, { faction, seed, quality, time, shadows: q.shadows, places: this.plan.places }))
        undo.push(() => air.dispose())
        const sun = air.root.getObjectByName('city-sun')
        if (q.shadows && sun instanceof THREE.DirectionalLight) sun.shadow.mapSize.setScalar(2048)
        const sky = new CitySky(faction, seed)
        this.sky = keep(sky, sky.group, () => sky.dispose())
      }],
      ['Cutting the stone', async () => {
        const plain = createCityThemeKit({ faction, seed, textureSize: q.kit, palette: this.style.palette })
        undo.push(() => disposeThemeKit(plain), () => this.art.dispose())
        await plain.warm()
        await this.art.paint(seed, () => new Promise((done) => setTimeout(done, 0)))
        if (this.gone) return
        const kit = this.kit = this.art.kit(plain)
        const yards = buildYardPieces(layout, kit, q.shadows)
        keep(yards, yards, () => {
          for (const m of yards.children) (m as THREE.Mesh).geometry.dispose()
        })
      }],
      ['Packing the courtyard', () => {
        floor = courtyard(layout, this.kit, this.art)
        keep(floor, floor.root, floor.dispose)
        this.library = new StreetPropLibrary({ theme: this.style.props, textureSize: q.props })
        undo.push(() => {
          this.library.dispose()
          disposeFortressMaterials()
          disposeBuildingAssets()
        })
        const yard = new Mason(this.library)
        drillAndForge(yard, zoneOf(layout, 'training-ground').centre, this.plan.places.fires.find((p) => p.kind === 'hearth')!, this.plan.props)
        const pieces = yard.finish(this.kit, q.shadows)
        this.still.push(...pieces.solids)
        keep(pieces, pieces.root, pieces.dispose)
      }],
      ['Raising the garrison', () => {
        this.districts.outpost = this.makeDistrict('outpost')
        this.settlement.buildings.forEach((b, i) => { if (b) this.replace(i, b) })
      }],
      ['Raising the citadel', () => {
        this.districts.city = this.makeDistrict('city')
        this.districts.city.root.add(floor.plaza)
      }],
      ['Planting the trees', () => {
        const flora = this.flora = createCityFloraSystem({ faction, seed, detail: quality, site: this.plan.site, groundAt: this.plan.heightAt, shadows: q.shadows })
        this.districts.city.root.add(flora.group)
        this.districts.city.solids.push(...flora.colliders.map((c) => circle(c.x, c.z, c.r, c.kind === 'tree' ? 1.2 : 0.8)))
        undo.push(() => flora.dispose())
      }],
      ['Opening the outer quarter', () => {
        const outer = (this.outer = composeCityScene(outerQuarter(faction, seed, quality)))
        keep(outer, outer.group, () => outer.dispose())
        this.floor = cityFloor(outer.plan.roads, quality)
      }],
    ]
    for (const [i, [what, make]] of steps.entries()) {
      await rest(i / steps.length, what)
      if (this.gone) return false
      await make()
      if (this.gone) return false
    }
    this.still.push(
      ...fixtureCircles(this.plan.places).map((c) => c.id === 'forge-hearth' ? footprint(c, 1.6, 2.14, 5.7) : circle(c.x, c.z, c.r, 2)),
      ...layout.solids.filter((s) => s.id.startsWith('rail') || s.id.startsWith('dummy')).map((s) => poly(s.area, s.height)),
      ...this.outer.colliders.filter((c) => c.minY < 2.4).map((c): BaseCollider => ({ kind: 'box', minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, height: c.maxY })),
    )
    await rest(1, 'Opening the gates')
    return !this.gone
  }

  private makeDistrict(view: BaseView): District {
    const giant = view === 'city'
    const { faction, seed, quality } = this.o
    const { layout, landmarks: flags } = this.plan
    const q = CITY_QUALITY[quality]
    const root = new THREE.Group()
    root.name = view
    root.visible = !giant
    this.scene.add(root)
    const height = giant ? 9 : 5
    const walls = buildCityPerimeter(perimeterFromLayout(layout, {
      height, theme: this.style.walls, watchtowers: giant ? 3 : 1, stairs: false,
      damageTier: giant ? 'fortified' : 'intact', textureSize: q.walls,
      detail: quality === 'low' || !giant ? 'lite' : 'full',
    }))
    this.undo.push(() => walls.dispose())
    walls.setPortcullis(0)
    walls.setOpen(0)
    const lots = giant ? this.plan.lots : outpostLots(this.plan)
    const houses = createDistrict({ faction, seed, lots, theme: this.style.houses, ranges: q.ranges })
    this.undo.push(() => houses.dispose())
    const mason = new Mason(this.library)
    const { gateOpening, thickness } = layout.walls
    mason.detail.perimeter(walls.modules, height, gateOpening.maxX - gateOpening.minX, thickness)
    for (const lot of lots) if (lot.prefab === 'barracks-lodge') {
      mason.detail.at(lot.x, 0, lot.z, () => mason.detail.barracks(), lot.yaw)
    }
    if (giant) highCity(mason)
    const forgeSide = Math.sign(zoneOf(layout, 'workshop').centre.x)
    const placements = giant ? this.plan.props : [
      ...market(mason, Math.sign(zoneOf(layout, 'marketplace').centre.x)),
      ...this.plan.props.filter((p) => {
        if (p.kind === 'barrel') return p.variant === 1 && Math.sign(p.x) === forgeSide
        return p.z < 17 && ['anvil', 'quench-trough', 'weapon-rack', 'armor-rack', 'bench'].includes(p.kind)
      }),
    ]
    for (const p of placements) if (p.kind === 'market-stall') {
      mason.detail.at(p.x, 0, p.z, () => mason.detail.stall(p.scale ?? 1, p.variant ?? 0), p.yaw)
    }
    // The upper wards are outside the walls. Casting from these distant roofs would shade the entire plaza.
    const architecture = mason.finish(this.kit, !giant && q.shadows)
    this.undo.push(architecture.dispose)
    const props = new StreetPropCluster({ library: this.library, placements, near: quality === 'low' ? 11 : 20, shadows: q.shadows })
    this.undo.push(() => props.dispose())
    const yard = zoneOf(layout, 'training-ground').centre
    const flying = wallFlags(walls.walkways, LIFE[quality].every)
    const war = [
      ...flags.war.filter((p) => giant || Math.abs(p.z) > 15),
      { x: yard.x, z: yard.z + 7.5 },
      { x: yard.x - Math.sign(yard.x) * 6, z: yard.z + 7.5 },
    ]
    const landmarks = createCityLandmarksSystem({ faction, seed, detail: quality }, {
      layout,
      placements: giant ? {
        ...flags, war,
        // Keep the sightline from the gate to the keep open. Leave the swags over the market.
        buntings: flags.buntings.filter((s) => s.posts),
        pennants: [...flags.pennants.filter((s) => s.z < 0 || s.z > 22), ...flying],
      } : { war, centerpiece: null, guardians: [], pennants: flying, buntings: [] },
    })
    this.undo.push(() => landmarks.dispose())
    const waypoints = giant ? this.plan.waypoints : outpostWaypoints(this.plan)
    const life = new LivingCity({
      faction, seed, quality, height, waypoints, shadows: q.shadows,
      walkways: walls.walkways, inner: layout.walls.inner, buildings: houses.buildings, fires: this.plan.places.fires,
      stalls: placements.filter((p) => p.kind === 'market-stall'), smoke: this.air.smoke,
    })
    this.undo.push(() => life.dispose())
    const citizens = createLivingCitizensSystem({
      faction, seed, maxCount: giant ? q.people : 9, waypoints, onSpark: life.strike, sparks: false,
      quality: quality === 'low' ? 'low' : 'high', castShadow: q.shadows,
    })
    this.undo.push(() => citizens.dispose())
    root.add(walls.group, houses, props.group, architecture.root, landmarks.object, citizens.group, life.group)
    this.art.apply(walls.group)
    this.art.apply(houses)
    // Elevated supplies already sit on a solid platform.
    const solids = [
      ...architecture.solids, ...propColliders(placements.filter((p) => !p.y)),
      // (the flags' feet are up on the walls)
      ...landmarks.colliders.filter((c) => c.kind !== 'poly' || c.points.every(([x, z]) => Math.abs(x) < layout.walls.inner.maxX && Math.abs(z) < layout.walls.inner.maxZ)),
      ...houses.buildings.flatMap((b) => b.solids.map((s) => poly(s.area, Math.max(s.height, wide(s.area) ? 8 : 0)))),
    ]
    return { root, walls, houses, props, citizens, landmarks, life, solids }
  }

  switchView(next: BaseView, player: Point): void {
    if (next === this.current) return
    this.active.root.visible = false
    this.current = next
    this.active.root.visible = true
    this.active.walls.setOpen(this.gate * this.gate * (3 - 2 * this.gate))
    const at = this.clearSpot(player)
    player.x = at.x
    player.z = at.z
    this.onColliders?.()
  }

  /** A new wall can cover the player's old position. At compound corners the normal
   *  slide solver can alternate between two solids, so search outward for clear ground. */
  private clearSpot(player: Point): Point {
    const shapes = buildShapes(this.colliders())
    const { x, z } = player
    const direct = pushOut(shapes, x, z, WALKER.radius)
    if (direct.free) return direct
    const inward = Math.atan2(-x, -z)
    for (let r = 0.5; r <= 12; r += 0.5) {
      for (let i = 0; i < 32; i++) {
        const a = inward + i * Math.PI / 16
        const px = x + r * Math.sin(a), pz = z + r * Math.cos(a)
        const at = pushOut(shapes, px, pz, WALKER.radius + 0.1)
        if (at.free && at.x === px && at.z === pz) return at
      }
    }
    return spawn
  }

  private replace(index: number, b: Building | null, player?: Point): boolean {
    const next = b && construct(plots[index], b, this.kit, this.library, CITY_QUALITY[this.quality].shadows)
    if (next && player) {
      const shapes = buildShapes(next.solids)
      const occupied = (p: Point, radius: number) => {
        const at = pushOut(shapes, p.x, p.z, radius)
        return at.x !== p.x || at.z !== p.z
      }
      if (occupied(player, WALKER.radius) || this.people().some((p) => occupied(p, p.radius))) {
        next.dispose()
        return false
      }
    }
    this.built.get(index)?.dispose()
    this.built.delete(index)
    if (next) {
      next.root.name = `outpost-plot-${index}`
      this.built.set(index, next)
      this.districts.outpost.root.add(next.root)
    }
    this.settlement.buildings[index] = b
    this.onColliders?.()
    return true
  }

  place(index: number, b: Building | null, player: Point): string {
    if (this.current !== 'outpost' || !plots[index]) return 'Select an outpost plot.'
    if (!this.replace(index, b, player)) return 'Clear the plot before building.'
    if (!this.settlement.save()) return 'Local storage unavailable. Changes last for this visit.'
    return b ? (b.level === 1 ? 'Built' : 'Upgraded') : 'Plot cleared'
  }

  colliders(): BaseCollider[] {
    const built = this.current === 'outpost' ? [...this.built.values()].flatMap((b) => b.solids) : []
    return [...this.still, ...this.active.solids, ...built, ...walkerBoxes(this.active.walls.colliders)]
  }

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
      for (const district of Object.values(this.districts)) district.houses.setNight(night)
    }
    // One shared emissive multiplier for the coals and firelit glass.
    this.library.setGlow(1.15 + night + 0.09 * Math.sin(this.time * 5) + 0.04 * Math.sin(this.time * 11))
    const { walls, houses, citizens, landmarks, life, props } = this.active
    // the War Gate opens for whoever comes near it, from either side
    const want = Math.hypot(player.x, player.z - 41.5) < GATE.near ? 1 : 0
    if (want !== this.gate) {
      const wasOpen = this.gateOpen
      const step = dt / GATE.seconds
      this.gate = want > this.gate ? Math.min(1, this.gate + step) : Math.max(0, this.gate - step)
      // (nobody is shut in the arch)
      walls.setOpen(this.gate * this.gate * (3 - 2 * this.gate))
      if (wasOpen !== this.gateOpen) this.onColliders?.()
    }
    walls.update(this.time)
    houses.update(eye, this.time)
    props.update(this.time, camera)
    if (this.current === 'city') this.flora.update(dt, look.wind * 0.6)
    landmarks.setWind(gust(look.wind, this.time))
    landmarks.update(dt)
    citizens.update(dt, player)
    life.update(dt, player)
    this.outer.update(dt)
  }

  private get gateOpen() {
    // A closed gate is one solid. An open gate has a solid at each side.
    let leaves = 0
    for (const c of this.active.walls.colliders) if (c.kind === 'door' && c.solid) leaves++
    return leaves === 2
  }

  info() {
    return { view: this.current, gate: this.gate, citizens: this.active?.citizens.citizens.length ?? 0,
      colliders: this.active ? this.colliders().length : 0, plots: this.settlement.buildings,
      life: this.active?.life.info() }
  }

  /** Circles of the people about: they move, so the walker steps round them by itself. */
  people(): ReturnType<LivingCitizensSystem['colliders']> {
    return [...this.active.citizens.colliders(), ...this.active.life.colliders()]
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const b of this.built.values()) b.dispose()
    this.built.clear()
    for (const off of this.undo.reverse()) off()
    this.undo.length = 0
    this.scene.environment = null
    this.scene.clear()
  }
}
