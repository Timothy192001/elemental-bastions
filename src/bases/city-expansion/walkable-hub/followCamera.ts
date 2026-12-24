// The camera behind the hero (pure: no DOM, no three.js): it trails the walker like Trial 2's, turns with the drag, comes
// in before a wall, a stair or a tower gets between them, and makes room at the side while a panel is open.
import { makeDuelCam, stepDuelCam } from '../../../game/bending-cam.ts'
import { recenterYaw } from '../../../game/camera.ts'
import { type CameraSpot, ORBIT, type Orbit, castLine, makeOrbit, orbitSpot, turnOrbit } from '../../walker/index.ts'
import type { HubGround } from './ground.ts'

export const FOLLOW = {
  /** how much of a jump it goes along with */
  leap: 0.62,
  /** never nearer than this over the ground (m) */
  over: 0.35,
  /** it moves over by this much so that hero and panel both have room (m), eased (share of the gap a second) */
  aside: 1.35,
  asideEase: 5,
} as const

export interface FollowFrame {
  x: number
  z: number
  /** the ground under the feet over the city's floor, and the feet over that (m) */
  base: number
  lift: number
  speed: number
  /** the way the walker goes (radians), for `assist` */
  runYaw: number
  lookX: number
  lookY: number
  wheel: number
  /** ease behind the run once nobody looks round: a phone's thumb is busy walking */
  assist: 'off' | 'gentle' | 'strong'
  /** a panel takes the right of the picture */
  aside: boolean
}

export class FollowCamera {
  readonly orbit: Orbit
  private readonly at = makeDuelCam()
  private readonly ground: HubGround
  private idle = 0
  private side = 0

  constructor(ground: HubGround, yaw: number) {
    this.ground = ground
    this.orbit = makeOrbit(yaw)
  }

  get yaw(): number {
    return this.orbit.yaw
  }

  /** Cut to the walker's back (a spawn, a teleport). */
  reset(yaw: number): void {
    Object.assign(this.orbit, makeOrbit(yaw))
    this.at.on = false
    this.side = 0
  }

  /** Where the camera stands (heights over the city's floor). */
  update(dt: number, f: FollowFrame): CameraSpot {
    const o = this.orbit
    this.idle = f.lookX || f.lookY ? 0 : this.idle + dt
    turnOrbit(o, f.lookX, f.lookY, f.wheel, dt)
    if (f.assist !== 'off') o.yaw = recenterYaw(o.yaw, f.runYaw, f.assist === 'strong' ? Math.max(this.idle, 1.6) : this.idle, f.speed, f.assist, dt)
    stepDuelCam(this.at, f.x, f.base + f.lift * FOLLOW.leap, f.z, dt)
    this.side += ((f.aside ? FOLLOW.aside : 0) - this.side) * (1 - Math.exp(-FOLLOW.asideEase * dt))
    const { x, y, z } = this.at
    // sideways first, as far as the walls let it
    const rx = -Math.cos(o.yaw)
    const rz = Math.sin(o.yaw)
    const room = this.side > 0.01 ? Math.max(0, castLine(this.ground.shapes, x, z, rx, rz, this.side + ORBIT.pad, y + ORBIT.aim) - ORBIT.pad) : 0
    const px = x + rx * room
    const pz = z + rz * room
    this.fit(px, y, pz, dt)
    const c = orbitSpot(o, px, y, pz)
    c.y = Math.max(c.y, this.ground.heightAt(c.x, c.z, c.y) + FOLLOW.over)
    return c
  }

  /** In at once before a wall, out again gently. Whatever is lower than the line of sight does not count. */
  private fit(x: number, y: number, z: number, dt: number): void {
    const o = this.orbit
    const bx = -Math.sin(o.yaw)
    const bz = -Math.cos(o.yaw)
    const flat = Math.cos(o.pitch)
    const most = o.dist * flat + ORBIT.pad
    let free = most
    for (const s of [0, -ORBIT.pad, ORBIT.pad]) free = Math.min(free, castLine(this.ground.shapes, x + bz * s, z - bx * s, bx, bz, most, y + ORBIT.aim, Math.tan(o.pitch)))
    o.reach = Math.min(Math.max(ORBIT.near, (free - ORBIT.pad) / flat), o.dist, o.reach + ORBIT.out * Math.max(0, dt))
  }
}
