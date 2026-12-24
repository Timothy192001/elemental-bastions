// A city's whole navigation in one object: the map and compass on the page, the signposts in the scene, the waypoint
// and the way to it. A frame of the host: `steer`, then the walker, then `updatePlayerPose` and `update`.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { starterBaseLayout, type Point } from '../../layout/index.ts'
import { buildShapes, castLine, type BaseCollider, type InteractionPoint, type Shape, type WalkerInput } from '../../walker/index.ts'
import { CityNavigationHUD } from './hud.ts'
import { cityMapFromLayout, type CityMap, type CityPlace, type CustomBuilding } from './map.ts'
import { CityNavigator, type NavigatorEvents, type PlayerPose, type Waypoint } from './navigator.ts'
import { POSTS } from './posts.ts'
import { SignpostSet, WaypointLight, waypointColour, type NavQuality } from './signposts.ts'

/** Where a traveller comes out, and which way they look. */
export interface TravelSpot extends Point {
  yaw: number
  placeId: string | null
}

export interface CityNavigationOptions extends NavigatorEvents {
  faction: FactionId
  seed: number
  /** The city as it stands. Left out: the faction's starter base with this seed. */
  city?: CityMap
  /** What the player built themselves. */
  buildings?: readonly CustomBuilding[]
  /** A positioned element for the page's part; null for none (a scene without a HUD). The body by default. */
  parent?: HTMLElement | null
  quality?: NavQuality
  shadows?: boolean
  /** The ground's height; flat at 0 when left out. */
  groundAt?: (x: number, z: number) => number
  /** Puts the player there at once. Without it only running there is offered. */
  onTravel?: (to: TravelSpot) => void
  /** The big map was opened or closed. */
  onOpen?: (open: boolean) => void
  /** The key that opens the map (`KeyboardEvent.code`, M by default); null for none. */
  key?: string | null
  reduceMotion?: boolean
}

export class CityNavigation {
  /** Signposts and the waypoint's light: add it to the scene the city stands in. */
  readonly group = new THREE.Group()
  readonly navigator: CityNavigator
  readonly hud: CityNavigationHUD | null
  private readonly o: CityNavigationOptions
  private readonly light: WaypointLight
  private readonly ray = new THREE.Raycaster()
  private signs!: SignpostSet
  private walls: readonly Shape[] = []
  private gone = false

  constructor(options: CityNavigationOptions) {
    this.o = options
    this.group.name = 'city-navigation'
    const { faction, seed, city, buildings } = options
    this.navigator = new CityNavigator(city ?? cityMapFromLayout(starterBaseLayout(faction, seed)), buildings, {
      onWaypoint: (w) => {
        this.showWaypoint()
        options.onWaypoint?.(w)
      },
      onArrive: (w) => options.onArrive?.(w),
      onWalk: (walking, blocked) => {
        this.hud?.waypointChanged()
        options.onWalk?.(walking, blocked)
      },
    })
    const still = options.reduceMotion ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
    this.light = new WaypointLight(still)
    this.group.add(this.light.group)
    this.plant()
    const parent = options.parent === undefined && typeof document !== 'undefined' ? document.body : options.parent
    this.hud = parent
      ? new CityNavigationHUD({
          navigator: this.navigator, parent, key: options.key === undefined ? 'KeyM' : options.key, onOpen: options.onOpen,
          platePixels: options.quality === 'low' ? 768 : 1280,
          onTravel: options.onTravel ? () => this.travel() : undefined,
        })
      : null
  }

  private ground(x: number, z: number): number {
    return this.o.groundAt?.(x, z) ?? 0
  }

  private plant(): void {
    this.signs?.dispose()
    this.signs = new SignpostSet(this.navigator.map, this.navigator.posts, {
      quality: this.o.quality ?? 'high', shadows: this.o.shadows ?? false, groundAt: (x, z) => this.ground(x, z),
    })
    this.group.add(this.signs.group)
    this.walls = buildShapes(this.navigator.map.solids.map((s) => ({ kind: 'poly', points: s.map((p) => [p.x, p.z] as const) })))
  }

  private showWaypoint(): void {
    const w = this.navigator.waypoint
    this.light.show(w, w ? this.ground(w.x, w.z) : 0, waypointColour(this.navigator.map))
    this.hud?.waypointChanged()
  }

  get places(): readonly CityPlace[] {
    return this.navigator.places
  }

  get waypoint(): Waypoint | null {
    return this.navigator.waypoint
  }

  get isOpen(): boolean {
    return this.hud?.isOpen ?? false
  }

  /** The city grew, changed hands or was rebuilt: a new map at a new scale, new signposts. The waypoint stays where
   *  its place still stands. Afterwards read `colliders()` and `interactions()` again. */
  setCity(city: CityMap, buildings?: readonly CustomBuilding[]): void {
    if (this.gone) return
    this.navigator.setCity(city, buildings)
    this.changed()
  }

  /** The player put buildings up or took some down. */
  setBuildings(buildings: readonly CustomBuilding[]): void {
    if (this.gone) return
    this.navigator.setBuildings(buildings)
    this.changed()
  }

  private changed(): void {
    this.plant()
    this.hud?.cityChanged()
    this.showWaypoint()
  }

  /** A place's id, a spot on the ground, or null for none. False when there is no such place. */
  setWaypoint(to: string | Point | null): boolean {
    return !this.gone && this.navigator.setWaypoint(to)
  }

  updatePlayerPose(pose: PlayerPose): void {
    if (!this.gone) this.navigator.updatePlayerPose(pose)
  }

  /** Once a frame, after `updatePlayerPose`. */
  update(dt: number): void {
    if (this.gone) return
    this.light.update(dt)
    this.hud?.update(dt)
  }

  /** Runs to the waypoint by itself, or stops. Needs `steer` every frame. */
  walk(on = true): boolean {
    if (this.gone) return false
    if (on) return this.navigator.startWalk()
    this.navigator.stopWalk()
    return true
  }

  /** Fills in the walker's input while it runs by itself. Call it before `walker.update`. */
  steer(input: WalkerInput, camYaw: number, dt: number): boolean {
    return !this.gone && this.navigator.steer(input, camYaw, dt)
  }

  /** Travels to the waypoint, or to a place, at once. False without `onTravel` or without somewhere to go. */
  travel(placeId?: string): boolean {
    if (this.gone || !this.o.onTravel) return false
    if (placeId !== undefined && !this.navigator.setWaypoint(placeId)) return false
    const to = this.navigator.waypoint
    if (!to) return false
    this.navigator.setWaypoint(null)
    this.o.onTravel({ x: to.x, z: to.z, yaw: to.yaw, placeId: to.placeId })
    return true
  }

  /** A tap on the scene, in page pixels. On a signpost's board it sets the waypoint there and gives the place back;
   *  null: it meant something else. */
  tap(clientX: number, clientY: number, camera: THREE.Camera, view: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): CityPlace | null {
    if (this.gone || this.isOpen) return null
    const at = new THREE.Vector2(((clientX - view.left) / view.width) * 2 - 1, 1 - ((clientY - view.top) / view.height) * 2)
    this.ray.setFromCamera(at, camera)
    const ray = this.ray.ray.clone().applyMatrix4(this.group.matrixWorld.clone().invert())
    const hit = this.signs.pick(ray)
    if (!hit || !this.inSight(hit.post)) return null
    this.navigator.setWaypoint(hit.place.id)
    return hit.place
  }

  /** Whether no house or wall stands between the player and a spot. */
  private inSight(to: Point): boolean {
    const { x, z } = this.navigator.pose
    const far = Math.hypot(to.x - x, to.z - z)
    return far < 0.01 || castLine(this.walls, x, z, (to.x - x) / far, (to.z - z) / far, far) >= far
  }

  /** The signposts as the walker's prompts, and what to do when one is used. */
  interactions(): InteractionPoint[] {
    return this.navigator.interactions()
  }

  /** True when the prompt was a signpost's; the map is then open. */
  interact(zoneId: string): boolean {
    if (this.gone || !this.navigator.posts.some((p) => p.id === zoneId)) return false
    this.openMap()
    return true
  }

  colliders(): BaseCollider[] {
    const r = POSTS.radius
    return this.navigator.posts.map((p) => ({
      kind: 'poly', height: 3,
      points: Array.from({ length: 8 }, (_, i) => [p.x + Math.sin((i * Math.PI) / 4) * r, p.z + Math.cos((i * Math.PI) / 4) * r] as const),
    }))
  }

  openMap(): void {
    if (!this.gone) this.hud?.open()
  }

  closeMap(): void {
    this.hud?.close()
  }

  /** Hides the page's part, under a cutscene say. The signposts stay. */
  setVisible(on: boolean): void {
    if (!this.gone) this.hud?.setVisible(on)
  }

  /** Takes everything off the page and out of the scene, for good. */
  dispose(): void {
    if (this.gone) return
    this.navigator.setWaypoint(null)
    this.gone = true
    this.hud?.dispose()
    this.signs.dispose()
    this.light.dispose()
    this.group.removeFromParent()
  }
}

export const createCityNavigation = (options: CityNavigationOptions): CityNavigation => new CityNavigation(options)

// The same calls as plain functions, for a host that keeps no methods.
export const setWaypoint = (nav: CityNavigation, to: string | Point | null): boolean => nav.setWaypoint(to)
export const updatePlayerPose = (nav: CityNavigation, pose: PlayerPose): void => nav.updatePlayerPose(pose)
export const dispose = (nav: CityNavigation): void => nav.dispose()
