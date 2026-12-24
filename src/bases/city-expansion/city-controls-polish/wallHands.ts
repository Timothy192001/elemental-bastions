// The hands on a defended wall: joins the controls, the climb and the camera to the upper-wall defense (EB OV-32) with one
// `update` a frame. It names only the parts of `WallDefense` and `RampartWalker` it uses, so both fit as they are.
import { recenterYaw } from '../../../game/camera.ts'
import type { CameraSpot, Shape, WalkerInput } from '../../walker/index.ts'
import type { CityControls, CityHands } from './cityControls.ts'
import { type CityContext, noContext } from './cityContext.ts'
import { type ClimbOffer, ClimbAssist, type Flight, flightNear } from './climbAssist.ts'
import { type AssistFrame, RampartCameraAssist, boxEdge } from './rampartCameraAssist.ts'

interface Point {
  x: number
  y: number
  z: number
}

export interface DefenseLike {
  readonly space: {
    readonly plan: { stairs: readonly Flight[]; layout: { walls: { outer: { minX: number; maxX: number; minZ: number; maxZ: number } } } }
    isUp(feet: number): boolean
    cameraShapes(feet: number): Shape[]
    ground(x: number, z: number): number
  }
  readonly cannons: { near(x: number, y: number, z: number): { load: number; loadTime: number } | null }
  readonly hud: { readonly isOpen: boolean; toggle(): void } | null
  readonly manning: { load: number; loadTime: number } | null
  readonly gunnerSpot: { x: number; z: number; yaw: number } | null
  readonly facing: number | null
  useCannon(): boolean
  fire(): boolean
  cannonCamera(): CameraSpot | null
}

export interface RampartWalkerLike {
  readonly state: Point & { yaw: number; speed: number }
  readonly orbit: { yaw: number }
  face: number | null
  update(dt: number, input: WalkerInput & { jump?: boolean }): void
  stand(spot: { x: number; z: number; yaw: number }, dt: number): void
  cameraSpot(): CameraSpot
}

export interface WallHandsOptions {
  controls: Pick<CityControls, 'read' | 'context'>
  defense: DefenseLike
  walker: RampartWalkerLike
  /** what the cannons here are called (`CANNON_NAMES[faction].gun`) */
  gun: string
  /** 0: no camera help (default 1) */
  assist?: number
}

export const WALL_HANDS = {
  /** on to a cannon and off again (a second), and the parapet's thickness off the wall's outer face (m) */
  man: 3.5,
  parapet: 0.55,
  /** a throw goes this far over the middle of the picture, clear of the hero's head (m): not where the camera helps, for
   *  there the hero stands low and the middle of the picture is the ground */
  over: 0.9,
} as const

export interface WallHandsFrame {
  hands: CityHands
  /** where the camera stands and what it looks at */
  camera: CameraSpot
  /** hand this to `defense.update(dt, ...)` */
  frame: { player: RampartWalkerLike['state']; camera: { from: Point; dir: Point }; lookX: number; lookY: number; stickX: number; stickY: number }
}

export class WallHands {
  readonly assist: RampartCameraAssist
  readonly climb = new ClimbAssist()
  private readonly o: WallHandsOptions
  private offer: ClimbOffer | null = null
  private manned = 0
  private gun: CameraSpot | null = null

  constructor(o: WallHandsOptions) {
    this.o = o
    this.assist = new RampartCameraAssist(o.assist ?? 1)
  }

  /** Before `defense.update`. `squads`: the enemies (or their squads) outside; `aspect`: width by height of the picture. */
  update(dt: number, squads: AssistFrame['squads'], aspect: number): WallHandsFrame {
    const { controls, defense, walker } = this.o
    controls.context(this.context())
    const hands = controls.read(dt)
    for (const a of hands.actions) {
      if (a === 'cannon' || a === 'leave') {
        this.climb.stop()
        defense.useCannon()
      } else if (a === 'fire') defense.fire()
      else if (a === 'orders') defense.hud?.toggle()
      else if (a === 'climb' && this.offer) this.climb.start(this.offer, walker.state.x, walker.state.z)
    }

    const s = walker.state
    const post = defense.gunnerSpot
    // (a served cannon swings with the look and the stick: `frame` has both)
    if (post) walker.stand(post, dt)
    else {
      if (this.climb.drive(hands, s.x, s.z, walker.orbit.yaw, dt) && !hands.lookX) {
        const way = this.climb.heading(s.x, s.z)
        if (way !== null) walker.orbit.yaw = recenterYaw(walker.orbit.yaw, way, 2, Math.max(3, s.speed), 'strong', dt)
      }
      // up there: out over the battlement
      if (this.climb.arrived !== null) this.assist.face(this.climb.arrived)
      this.assist.turn(walker.orbit, dt, hands.lookX)
      walker.face = defense.facing
      walker.update(dt, hands)
    }

    const camera = this.camera(dt, squads, aspect, hands)
    const dir = { x: camera.aimX - camera.x, y: camera.aimY - camera.y + WALL_HANDS.over * (1 - this.assist.weight), z: camera.aimZ - camera.z }
    return { hands, camera, frame: { player: s, camera: { from: camera, dir }, lookX: hands.lookX, lookY: hands.lookY, stickX: hands.moveX, stickY: hands.moveY } }
  }

  /** A cut (a new fight, a teleport). */
  reset(): void {
    this.climb.stop()
    this.assist.reset()
    this.offer = this.gun = null
    this.manned = 0
  }

  private context(): CityContext {
    const { defense, walker, gun } = this.o
    const s = walker.state
    const c = noContext()
    this.offer = flightNear(defense.space.plan.stairs, s.x, s.z, defense.space.isUp(s.y), this.offer)
    c.climb = this.offer?.way ?? null
    c.climbing = this.climb.active
    const mine = defense.manning
    const near = mine ?? defense.cannons.near(s.x, s.y, s.z)
    if (near) c.cannon = { state: mine ? 'mine' : 'near', name: gun, load: near.load / near.loadTime }
    if (defense.hud) c.orders = { open: defense.hud.isOpen }
    return c
  }

  private camera(dt: number, squads: AssistFrame['squads'], aspect: number, hands: CityHands): CameraSpot {
    const { defense, walker } = this.o
    const s = walker.state
    const { outer } = defense.space.plan.layout.walls
    const p = WALL_HANDS.parapet
    const box = { minX: outer.minX + p, maxX: outer.maxX - p, minZ: outer.minZ + p, maxZ: outer.maxZ - p }
    const edge = boxEdge(box, s.x, s.z, walker.orbit.yaw)
    // (the ground they look down on is the one outside the wall)
    const field = defense.space.ground(s.x + Math.sin(edge.out) * (edge.gap + 4), s.z + Math.cos(edge.out) * (edge.gap + 4))
    const gun = defense.cannonCamera()
    const own = this.assist.apply(walker.cameraSpot(), {
      x: s.x, z: s.z, height: s.y - field, edge, squads, lookX: hands.lookX, lookY: hands.lookY, aspect,
      shapes: defense.space.cameraShapes(s.y), floor: s.y, active: !gun,
    }, dt)
    // over to the cannon's own view and back in one swing, also when it was left in the middle of it
    if (gun) this.gun = gun
    this.manned = Math.max(0, Math.min(1, this.manned + (gun ? dt : -dt) * WALL_HANDS.man))
    if (!this.gun || !this.manned) return own
    const k = this.manned * this.manned * (3 - 2 * this.manned)
    const mix = (a: number, b: number): number => a + (b - a) * k
    const g = this.gun
    return { x: mix(own.x, g.x), y: mix(own.y, g.y), z: mix(own.z, g.z), aimX: mix(own.aimX, g.aimX), aimY: mix(own.aimY, g.aimY), aimZ: mix(own.aimZ, g.aimZ) }
  }
}
