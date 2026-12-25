// Leads a camera from the game's own picture to the closing one, and says where it is each frame.
import * as THREE from 'three'
import type { Kind } from './figures.ts'
import { SHOT, lookAt, shotFor, type Shot, type Spot } from './shot.ts'

const DIR = new THREE.Vector3()

export class Framing {
  t = 0
  readonly eye: Spot = { x: 0, y: 0, z: 0 }
  readonly aim: Spot = { x: 0, y: 0, z: 0 }
  readonly shot: Shot
  private readonly was: { eye: Spot; aim: Spot }
  private readonly cut: boolean
  private readonly floor: (x: number, z: number) => number

  /** `solid`: whether a point is inside something; `floor`: the ground under the camera. */
  constructor(kind: Kind, camera: THREE.PerspectiveCamera, me: Spot & { yaw: number }, other: Spot | null, cut: boolean, solid: (x: number, y: number, z: number) => boolean, floor: (x: number, z: number) => number) {
    this.cut = cut
    this.floor = floor
    const p = camera.position
    camera.getWorldDirection(DIR)
    const far = Math.hypot(p.x - me.x, p.y - me.y - 1, p.z - me.z)
    this.was = { eye: { x: p.x, y: p.y, z: p.z }, aim: { x: p.x + DIR.x * far, y: p.y + DIR.y * far, z: p.z + DIR.z * far } }
    const free = (x: number, y: number, z: number): boolean => {
      for (let i = 2; i <= 9; i++) {
        const u = i / 8 // (a little further than the camera itself: it is no point)
        const [sx, sy, sz] = [me.x + (x - me.x) * u, me.y + 1 + (y - me.y - 1) * u, me.z + (z - me.z) * u]
        if (floor(sx, sz) > sy - 0.2 || solid(sx, sy, sz)) return false
      }
      return true
    }
    this.shot = shotFor(kind, me, p, other, camera.fov, camera.aspect, free)
  }

  step(dt: number, me: Spot): void {
    this.t += dt
    lookAt(this.shot, me, this.t, this.was, this.cut, this.eye, this.aim)
    this.eye.y = Math.max(this.eye.y, this.floor(this.eye.x, this.eye.z) + SHOT.low)
  }
}
