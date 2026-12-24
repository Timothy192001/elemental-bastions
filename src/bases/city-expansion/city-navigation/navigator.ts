// Finding one's way (pure: no DOM, no Three): the player on the map, the waypoint, the way to it, and walking there
// by itself.
import type { FactionId } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'
import { ORBIT, type InteractionPoint, type WalkerInput } from '../../walker/index.ts'
import { bearing, wrap } from './compass.ts'
import { WalkGrid, routeLength, type DistanceField } from './grid.ts'
import { withBuildings, type CityMap, type CityPlace, type CustomBuilding, type PlaceKind } from './map.ts'
import { POSTS, placeSignposts, writeBoards, type Signpost } from './posts.ts'

export const WALK = {
  /** Near enough to have arrived (m). */
  arrive: 1.8,
  /** The way is worked out again after this much walking (m). */
  again: 1,
  /** A corner is passed at this distance (m). */
  corner: 0.7,
  /** A push of the stick this big takes over again. */
  take: 0.25,
  /** No nearer for this long (s): something is in the way, stop. */
  patience: 3,
  /** How fast the view turns toward the way (1/s). */
  look: 1.6,
} as const

export interface PlayerPose {
  x: number
  z: number
  /** The way the body faces. */
  yaw: number
  /** The way the camera looks; the map is held that way up. Left out: `yaw`. */
  camYaw?: number
}

export interface Waypoint extends Point {
  /** The place it is on; null for a pin put on open ground. */
  placeId: string | null
  kind: PlaceKind | 'pin'
  name: string
  yaw: number
}

export interface NavigatorEvents {
  onWaypoint?: (waypoint: Waypoint | null) => void
  onArrive?: (waypoint: Waypoint) => void
  /** Walking by itself began or ended; `blocked`: it ended because the way was not free. */
  onWalk?: (walking: boolean, blocked: boolean) => void
}

/** The walker's prompt at a signpost. */
export const SIGNPOST_LABEL = 'Read Signpost'

export class CityNavigator {
  map!: CityMap
  grid!: WalkGrid
  posts: Signpost[] = []
  readonly pose: Required<PlayerPose>
  waypoint: Waypoint | null = null
  /** From the player to the waypoint, corner by corner; empty without one. */
  route: Point[] = []
  walking = false
  /** Goes up whenever the city itself changed. */
  version = 0
  private base: CityMap
  private buildings: readonly CustomBuilding[]
  private readonly events: NavigatorEvents
  private readonly fields = new Map<string, DistanceField>()
  private goal: DistanceField | null = null
  private readonly routedAt = { x: Infinity, z: Infinity }
  private left = Infinity
  private waited = 0

  constructor(city: CityMap, buildings: readonly CustomBuilding[] = [], events: NavigatorEvents = {}) {
    this.events = events
    this.base = city
    this.buildings = buildings
    this.pose = { x: city.spawn.x, z: city.spawn.z, yaw: city.spawn.yaw, camYaw: city.spawn.yaw }
    this.rebuild()
  }

  get faction(): FactionId {
    return this.map.faction
  }

  get places(): readonly CityPlace[] {
    return this.map.places
  }

  /** The city grew, or another one was entered. A waypoint stays where its place still stands. */
  setCity(city: CityMap, buildings: readonly CustomBuilding[] = this.buildings): void {
    this.base = city
    this.buildings = buildings
    this.rebuild()
  }

  setBuildings(buildings: readonly CustomBuilding[]): void {
    this.setCity(this.base, buildings)
  }

  private rebuild(): void {
    const map = withBuildings(this.base, this.buildings)
    const grid = new WalkGrid(map)
    this.fields.clear()
    // Everybody has to be able to stand where a place is visited.
    this.map = { ...map, places: map.places.map((p) => ({ ...p, stand: grid.nearest(p.stand.x, p.stand.z) ?? p.stand })) }
    this.grid = grid
    this.posts = placeSignposts(this.map, grid)
    grid.block(this.posts, POSTS.radius)
    writeBoards(this.posts, this.map, grid, (p) => this.fieldOf(p))
    this.version++
    const old = this.waypoint
    if (!old) return
    const walking = this.walking
    if (!this.setWaypoint(old.placeId ?? { x: old.x, z: old.z })) this.setWaypoint(null)
    else if (walking) this.startWalk()
  }

  place(id: string): CityPlace | undefined {
    return this.map.places.find((p) => p.id === id)
  }

  private fieldOf(p: CityPlace): DistanceField {
    let f = this.fields.get(p.id)
    if (!f) this.fields.set(p.id, (f = this.grid.field(p.stand)))
    return f
  }

  /** Metres to walk from the player to a place; Infinity when there is no way. */
  distanceTo(p: CityPlace): number {
    const route = this.grid.route(this.fieldOf(p), this.pose, p.stand)
    return route.length ? routeLength(route) : Infinity
  }

  /** Metres left to the waypoint. */
  get distance(): number {
    return routeLength(this.route)
  }

  /** A place by its id, a spot on the ground, or null to take the pin away. False: no such place, nothing changed. */
  setWaypoint(to: string | Point | null): boolean {
    let next: Waypoint | null = null
    let field: DistanceField | null = null
    if (typeof to === 'string') {
      const p = this.place(to)
      if (!p) return false
      next = { ...p.stand, placeId: p.id, kind: p.kind, name: p.name, yaw: p.yaw }
      field = this.fieldOf(p)
    } else if (to) {
      const at = Number.isFinite(to.x) && Number.isFinite(to.z) ? this.grid.nearest(to.x, to.z) : null
      if (!at) return false
      next = { ...at, placeId: null, kind: 'pin', name: 'Marked Spot', yaw: bearing(this.pose, at) }
      field = this.grid.field(at)
    }
    this.stopWalk()
    this.waypoint = next
    this.goal = field
    this.reroute()
    this.events.onWaypoint?.(next)
    return true
  }

  updatePlayerPose(pose: PlayerPose): void {
    if (!Number.isFinite(pose.x + pose.z + pose.yaw)) return
    const p = this.pose
    p.x = pose.x
    p.z = pose.z
    p.yaw = pose.yaw
    p.camYaw = pose.camYaw ?? pose.yaw
    const to = this.waypoint
    if (!to) return
    if (Math.hypot(p.x - to.x, p.z - to.z) < WALK.arrive) {
      this.setWaypoint(null)
      this.events.onArrive?.(to)
      return
    }
    if (Math.hypot(p.x - this.routedAt.x, p.z - this.routedAt.z) >= WALK.again) this.reroute()
    else if (this.route.length) {
      this.route[0] = { x: p.x, z: p.z }
      if (this.route.length > 2 && Math.hypot(p.x - this.route[1].x, p.z - this.route[1].z) < WALK.corner) this.route.splice(1, 1)
    }
  }

  private reroute(): void {
    this.routedAt.x = this.pose.x
    this.routedAt.z = this.pose.z
    this.route = this.waypoint && this.goal ? this.grid.route(this.goal, this.pose, this.waypoint) : []
  }

  /** Walks to the waypoint by itself from the next `steer` on. False: nowhere to go. */
  startWalk(): boolean {
    if (!this.waypoint || this.route.length < 2) return false
    if (!this.walking) {
      this.walking = true
      this.left = Infinity
      this.waited = 0
      this.events.onWalk?.(true, false)
    }
    return true
  }

  stopWalk(blocked = false): void {
    if (!this.walking) return
    this.walking = false
    this.events.onWalk?.(false, blocked)
  }

  /**
   * Takes the stick while it walks by itself: call it with this frame's input before the walker gets it. The player's
   * own push of the stick ends it. True: the input was filled in.
   */
  steer(input: WalkerInput, camYaw: number, dt: number): boolean {
    if (!this.walking) return false
    if (Math.hypot(input.moveX, input.moveY) > WALK.take) {
      this.stopWalk()
      return false
    }
    const left = this.distance
    if (left < this.left - 0.4) {
      this.left = left
      this.waited = 0
    } else if ((this.waited += dt) > WALK.patience) {
      this.stopWalk(true)
      return false
    }
    const to = this.route[1]
    if (!to) return false
    const yaw = bearing(this.pose, to)
    const off = wrap(yaw - camYaw)
    input.moveX = -Math.sin(off)
    input.moveY = Math.cos(off)
    input.sprint = left > 6
    // The view comes round behind the walk unless the player is looking about.
    if (!input.lookX && !input.lookY) input.lookX = (-off * Math.min(1, WALK.look * dt)) / ORBIT.yawRate
    return true
  }

  /** The signposts as the walker's prompts; their `zoneId` is the post's id. */
  interactions(): InteractionPoint[] {
    return this.posts.map((p) => ({ zoneId: p.id, label: SIGNPOST_LABEL, x: p.x, z: p.z, range: 2 }))
  }
}
