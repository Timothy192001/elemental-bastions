// The base walker with a third dimension: a drop-in for `BaseWalker` that climbs the stairs to the walls, minds what
// is in its way at its own height, and is followed by the shoulder camera.
import type { CamAssist } from '../../../game/camera.ts'
import { wrapAngle } from '../../../game/smooth.ts'
import { turnOrbit, type CameraSpot } from '../../walker/orbit.ts'
import { BaseWalker, WALKER, stepWalker, type BaseWalkerOptions, type WalkerInput } from '../../walker/walker.ts'
import type { CitySite } from './citySolids.ts'
import { FollowCamera } from './followCamera.ts'
import { CityCollision } from './wallCollisionResolver.ts'

export interface CityWalkerOptions extends Omit<BaseWalkerOptions, 'colliders' | 'groundAt'> {
  site: CitySite
  /** picture width over height, asked each frame (left out: a wide one) */
  aspect?: () => number
  /** the camera swings round behind a run by itself (the game's "Camera follow" setting; left out: off) */
  assist?: () => CamAssist
}

export const CLIMB = {
  /** the drawn feet follow the steps this quickly (share of the gap a second) */
  feet: 14,
  /** above this over the ground the yard's doors are out of reach (m) */
  doors: 1.5,
  /** moved further than this from outside between two frames it was put there, not pushed (m) */
  warp: 0.8,
  /** how far round it looks for walls in a step (m) */
  reach: 0.9,
} as const

export class CityWalker extends BaseWalker {
  readonly follow: FollowCamera
  world: CityCollision
  /** what the feet stand on, and where they are drawn */
  private floor = 0
  private feet = 0
  private lastX = 0
  private lastZ = 0
  private readonly o: CityWalkerOptions

  constructor(o: CityWalkerOptions) {
    super({ ...o, colliders: [] })
    this.o = o
    this.world = new CityCollision(o.site)
    this.follow = new FollowCamera(this.orbit)
    this.land()
    this.look(0, false)
  }

  /** Metres over the yard: 0 on the ground, 7 on the walls. */
  get raised(): number {
    return this.floor - this.world.parts.groundAt(this.state.x, this.state.z)
  }

  override get groundY(): number {
    return this.feet
  }

  override cameraSpot(): CameraSpot {
    return this.follow.spot
  }

  /** The gate's leaves are read as they move, so there is nothing to renew; whoever was put somewhere is stood there. */
  override setColliders(): void {
    this.moved()
  }

  /** Houses or walls were put up or taken down. */
  setSite(site: CitySite): void {
    this.world = new CityCollision(site)
    // (no jump to the top of a wall for somebody beside it)
    const s = this.state
    this.floor = this.world.surfaceAt(s.x, s.z, this.floor)
    if (this.world.shapesAt(s.x, s.z, this.floor, 0).length) this.land()
  }

  private land(): void {
    const s = this.state
    const at = this.world.settle(s.x, s.z, WALKER.radius)
    s.x = this.lastX = at.x
    s.z = this.lastZ = at.z
    this.floor = this.feet = at.y
    this.follow.cut()
  }

  /** What was done to the walker from outside since the last frame: a push by the townsfolk, or a new place. */
  private moved(): void {
    const s = this.state
    const d = Math.hypot(s.x - this.lastX, s.z - this.lastZ)
    if (d > CLIMB.warp) this.land()
    else if (d > 0) this.settleStep()
  }

  /** From where it last stood to where it is now: not over an edge, and on whatever is underfoot there. */
  private settleStep(): void {
    const s = this.state
    const to = this.world.keepOn({ x: this.lastX, z: this.lastZ }, s, this.floor, WALKER.radius)
    if (to.held === 'x' || to.held === 'both') s.mv.vx = 0
    if (to.held === 'z' || to.held === 'both') s.mv.vz = 0
    s.x = this.lastX = to.x
    s.z = this.lastZ = to.z
    this.floor = this.world.surfaceAt(s.x, s.z, this.floor)
  }

  override update(dt: number, input: WalkerInput): void {
    const s = this.state
    turnOrbit(this.orbit, input.lookX, input.lookY, input.wheel, dt)
    this.moved()
    const time = Math.min(WALKER.frameMost, dt)
    if (time > 0) {
      const n = Math.ceil(time / WALKER.step - 1e-6)
      const yaw = s.yaw
      let way = 0
      for (let i = 0; i < n; i++) {
        const { x, z } = s
        stepWalker(s, input, this.orbit.yaw, this.world.shapesAt(x, z, this.floor, CLIMB.reach), time / n)
        this.settleStep()
        way += Math.hypot(s.x - x, s.z - z)
      }
      s.speed = way / time
      s.turnRate = -wrapAngle(s.yaw - yaw) / time
      this.feet += (this.floor - this.feet) * (1 - Math.exp(-CLIMB.feet * time))
    }
    this.look(dt, input.lookX !== 0 || input.lookY !== 0)
    // a door below the wall is not at hand from its top
    const up = this.raised > CLIMB.doors
    this.interactions.update(up ? Infinity : s.x, s.z, input.interact)
  }

  private look(dt: number, looked: boolean): void {
    const s = this.state
    this.follow.update(this.world, {
      dt, looked, x: s.x, y: this.feet, z: s.z, vx: s.mv.vx, vz: s.mv.vz,
      aspect: this.o.aspect?.() ?? 1.6, assist: this.o.assist?.() ?? 'off',
    })
  }
}
