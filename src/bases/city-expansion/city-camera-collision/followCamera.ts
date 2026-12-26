// The camera over a walker's shoulder (pure). The base walker's orbit says where it is asked to look and from how far
// (drag, wheel, pad: walker/orbit.ts); this decides where it can stand: beside the head, in front of whatever is
// behind, above the steps of a stair, and without a jerk on the way there. Yaw 0 looks along +z.
import { recenterYaw, type CamAssist } from '../../../game/camera.ts'
import { wrapAngle } from '../../../game/smooth.ts'
import { ORBIT, type CameraSpot, type Orbit } from '../../walker/orbit.ts'
import { rampHeight, inRect } from './citySolids.ts'
import type { CityCollision, Vec } from './wallCollisionResolver.ts'

export const FOLLOW = {
  /** metres behind the walker when a walk begins (the wheel changes it) */
  dist: 4.4,
  /** it looks past this side of the head, at this height over the feet (m); less on an upright phone */
  shoulder: 0.55,
  aim: 1.5,
  wide: 1.3,
  /** its own size (m), and the nearest it comes */
  pad: 0.25,
  near: 0.35,
  /** how quickly it follows over the ground and up steps (share of the gap a second), and how far it may trail (m) */
  lag: 16,
  lagMost: 0.3,
  climb: 7,
  /** drawn in when a wall closes in, let out again (shares a second; out: at most m/s) */
  in: 9,
  out: 2.4,
  outMost: 4,
  /** walls to either side are felt before they are in the way: angle off the view (rad), and how much they count */
  whiskers: [[0.3, 0.5], [0.65, 0.22]] as readonly (readonly [number, number])[],
  /** kept inside the edges of a stair, whose hand rail stands there (m) */
  rail: 0.4,
  /** kept over the steps behind (m), and how quickly it tilts for them (share a second) */
  steps: 0.75,
  tilt: 5,
  /** and over any floor under it (m) */
  floor: 0.3,
  /** nearer than this the walker's own body is not drawn; it comes back at `show` (m) */
  hide: 0.75,
  show: 0.95,
} as const

export interface FollowIn {
  dt: number
  x: number
  /** the height the feet are drawn at */
  y: number
  z: number
  /** the walker's velocity (m/s) */
  vx: number
  vz: number
  /** the player turned the view this frame */
  looked: boolean
  /** picture width over height */
  aspect: number
  assist: CamAssist
}

export class FollowCamera {
  readonly spot: CameraSpot = { x: 0, y: 0, z: 0, aimX: 0, aimY: 0, aimZ: 0 }
  /** which shoulder: 1 the right one, -1 the left */
  side: 1 | -1 = 1
  /** metres from the aim to the camera now */
  reach: number = FOLLOW.dist
  /** false: so near that the body would fill the picture */
  bodyShown = true
  private readonly orbit: Orbit
  private readonly at: Vec = { x: 0, y: 0, z: 0 }
  private shoulder = 0
  private pitch: number
  private idle = 0
  private fresh = true

  constructor(orbit: Orbit) {
    this.orbit = orbit
    orbit.dist = FOLLOW.dist
    this.pitch = orbit.pitch
  }

  /** The walker was put somewhere else: be there at once. */
  cut(): void {
    this.fresh = true
  }

  update(world: CityCollision, i: FollowIn): void {
    const { orbit, at } = this
    const dt = Math.max(0, i.dt)
    const ease = (k: number): number => (this.fresh ? 1 : 1 - Math.exp(-k * dt))
    this.idle = i.looked ? 0 : this.idle + dt
    orbit.yaw = wrapAngle(recenterYaw(orbit.yaw, Math.atan2(i.vx, i.vz), this.idle, Math.hypot(i.vx, i.vz), i.assist, dt))

    // the point it goes round trails the walker a little
    const k = ease(FOLLOW.lag)
    at.x += (i.x - at.x) * k
    at.z += (i.z - at.z) * k
    const off = Math.hypot(i.x - at.x, i.z - at.z)
    if (off > FOLLOW.lagMost) {
      at.x = i.x + ((at.x - i.x) * FOLLOW.lagMost) / off
      at.z = i.z + ((at.z - i.z) * FOLLOW.lagMost) / off
    }
    at.y += (i.y + FOLLOW.aim - at.y) * ease(FOLLOW.climb)

    const sin = Math.sin(orbit.yaw)
    const cos = Math.cos(orbit.yaw)
    // out to the shoulder, as far as there is room beside the walker
    const wish = FOLLOW.shoulder * Math.min(1, i.aspect / FOLLOW.wide)
    const beside = { x: -cos * this.side, y: 0, z: sin * this.side }
    const room = Math.max(0, Math.min(world.sight(at, beside, wish + FOLLOW.pad) - FOLLOW.pad, this.inRails(world, beside)))
    this.shoulder = Math.min(room, this.shoulder + (wish - this.shoulder) * ease(FOLLOW.out))
    const aim: Vec = { x: at.x + beside.x * this.shoulder, y: at.y, z: at.z + beside.z * this.shoulder }

    // steps that rise behind the walker are looked over, not into
    const need = this.overSteps(world, aim, sin, cos)
    this.pitch += (Math.max(orbit.pitch, need) - this.pitch) * (need > orbit.pitch || this.pitch > orbit.pitch + 1e-3 ? ease(FOLLOW.tilt) : 1)
    if (orbit.pitch > this.pitch) this.pitch = orbit.pitch
    const flat = Math.cos(this.pitch)
    const rise = Math.sin(this.pitch)

    // what is behind: the middle of the picture and its edges must be free, what is further out is felt coming
    let hard = orbit.dist
    const back: Vec = { x: -sin * flat, y: rise, z: -cos * flat }
    const from: Vec = { x: 0, y: 0, z: 0 }
    for (const [side, up] of [[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1]]) {
      from.x = aim.x - cos * side * FOLLOW.pad
      from.y = aim.y + up * FOLLOW.pad
      from.z = aim.z + sin * side * FOLLOW.pad
      hard = Math.min(hard, world.sight(from, back, orbit.dist + FOLLOW.pad) - FOLLOW.pad)
    }
    hard = Math.max(FOLLOW.near, hard)
    let want = hard
    for (const [angle, count] of FOLLOW.whiskers) {
      for (const s of [-1, 1]) {
        const yaw = orbit.yaw + angle * s
        const seen = world.sight(aim, { x: -Math.sin(yaw) * flat, y: rise, z: -Math.cos(yaw) * flat }, orbit.dist)
        want = Math.min(want, orbit.dist + (seen - orbit.dist) * count)
      }
    }
    if (this.fresh) this.reach = want
    else if (want < this.reach) this.reach += (want - this.reach) * ease(FOLLOW.in)
    else this.reach += Math.min(FOLLOW.outMost * dt, (want - this.reach) * ease(FOLLOW.out))
    // (never through a wall, however gently it would like to go)
    this.reach = Math.max(FOLLOW.near, Math.min(this.reach, hard))

    const { spot } = this
    spot.x = aim.x + back.x * this.reach
    spot.y = aim.y + back.y * this.reach
    spot.z = aim.z + back.z * this.reach
    spot.y = Math.max(spot.y, world.surfaceAt(spot.x, spot.z, spot.y) + FOLLOW.floor)
    spot.aimX = aim.x
    spot.aimY = aim.y
    spot.aimZ = aim.z
    const near = Math.hypot(spot.x - i.x, spot.y - (i.y + FOLLOW.aim), spot.z - i.z)
    this.bodyShown = near > (this.bodyShown ? FOLLOW.hide : FOLLOW.show)
    this.fresh = false
  }

  /** On a stair: how far out along `d` the aim keeps clear of its hand rail. */
  private inRails(world: CityCollision, d: Vec): number {
    const { at } = this
    const stairs = world.parts.ramps.find((r) => inRect(r, at.x, at.z) && at.y >= rampHeight(r, at.x, at.z))
    if (!stairs) return Infinity
    const room = (p: number, lo: number, hi: number, v: number): number => (Math.abs(v) < 1e-6 ? Infinity : (v > 0 ? hi - FOLLOW.rail - p : p - lo - FOLLOW.rail) / Math.abs(v))
    return stairs.axis === 'x' ? room(at.z, stairs.minZ, stairs.maxZ, d.z) : room(at.x, stairs.minX, stairs.maxX, d.x)
  }

  /** The pitch at which the view clears the stairs behind the aim. */
  private overSteps(world: CityCollision, aim: Vec, sin: number, cos: number): number {
    let need = -Infinity
    for (const r of world.parts.ramps) {
      if (!inRect(r, aim.x, aim.z) || aim.y < rampHeight(r, aim.x, aim.z)) continue
      for (let s = 0.5; s <= this.orbit.dist; s += 0.5) {
        const x = aim.x - sin * s
        const z = aim.z - cos * s
        if (!inRect(r, x, z)) break
        need = Math.max(need, Math.atan2(rampHeight(r, x, z) + FOLLOW.steps - aim.y, s))
      }
    }
    return Math.min(ORBIT.pitchMax, need)
  }
}
