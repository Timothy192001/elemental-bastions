// The camera of the edit mode: looks down on the city at a fixed slant, slides over the ground, turns and zooms.
// Borrowed from the host: `give back` puts its place, turn and lens as they were.
import * as THREE from 'three'
import { clamp } from '../../core/index.ts'
import type { Rect } from '../../layout/index.ts'

export const VIEW = {
  /** radians down from level: steep enough to look over the city wall into a corner */
  pitch: 1.02,
  near: 12,
  far: 74,
  start: 34,
  /** seconds it takes to turn or zoom most of the way */
  ease: 0.12,
} as const

const Y = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

export class EditCamera {
  x = 0
  z = 0
  yaw = Math.PI
  private dist: number = VIEW.start
  private wantYaw = Math.PI
  private wantDist: number = VIEW.start
  private readonly camera: THREE.PerspectiveCamera
  private readonly bounds: Rect
  private readonly still: () => boolean
  private readonly ray = new THREE.Raycaster()
  private readonly ndc = new THREE.Vector2()
  private readonly hit = new THREE.Vector3()
  private readonly wasAt = new THREE.Vector3()
  private readonly wasTurn = new THREE.Quaternion()

  constructor(camera: THREE.PerspectiveCamera, bounds: Rect, still: () => boolean) {
    this.camera = camera
    this.bounds = bounds
    this.still = still
  }

  /** Starts over a place, seen from the side the player was looking from. */
  take(x: number, z: number): void {
    this.wasAt.copy(this.camera.position)
    this.wasTurn.copy(this.camera.quaternion)
    const d = this.camera.getWorldDirection(this.hit)
    // (to the nearest quarter: the grid lies straight on the screen)
    this.yaw = this.wantYaw = Math.round(Math.atan2(d.x, d.z) / (Math.PI / 2)) * (Math.PI / 2)
    this.dist = this.wantDist = VIEW.start
    this.moveTo(x, z)
  }

  giveBack(): void {
    this.camera.position.copy(this.wasAt)
    this.camera.quaternion.copy(this.wasTurn)
    this.camera.updateMatrixWorld()
  }

  moveTo(x: number, z: number): void {
    this.x = clamp(x, this.bounds.minX, this.bounds.maxX)
    this.z = clamp(z, this.bounds.minZ, this.bounds.maxZ)
    this.apply()
  }

  /** Slides by metres to the right of and up the screen. */
  slide(right: number, ahead: number): void {
    const s = Math.sin(this.yaw)
    const c = Math.cos(this.yaw)
    this.moveTo(this.x + ahead * s - right * c, this.z + ahead * c + right * s)
  }

  turn(by: number): void {
    this.wantYaw += by
  }
  /** On to the next quarter. */
  turnQuarter(dir: 1 | -1): void {
    const q = Math.PI / 2
    this.wantYaw = (dir > 0 ? Math.floor(this.wantYaw / q + 1e-6) + 1 : Math.ceil(this.wantYaw / q - 1e-6) - 1) * q
  }
  zoom(k: number): void {
    this.wantDist = clamp(this.wantDist * k, VIEW.near, VIEW.far)
  }
  get distance(): number {
    return this.dist
  }

  update(dt: number): void {
    const k = this.still() ? 1 : 1 - Math.exp(-dt / VIEW.ease)
    this.yaw += (this.wantYaw - this.yaw) * k
    this.dist += (this.wantDist - this.dist) * k
    this.apply()
  }

  private apply(): void {
    const flat = Math.cos(VIEW.pitch) * this.dist
    this.camera.position.set(this.x - Math.sin(this.yaw) * flat, Math.sin(VIEW.pitch) * this.dist, this.z - Math.cos(this.yaw) * flat)
    this.camera.lookAt(this.x, 0, this.z)
    this.camera.updateMatrixWorld()
  }

  /** The line of sight through a spot of the picture (0..1 from the top left). */
  sight(u: number, v: number): THREE.Ray {
    this.ray.setFromCamera(this.ndc.set(u * 2 - 1, 1 - v * 2), this.camera)
    return this.ray.ray
  }

  /** The ground at a spot of the picture. */
  ground(u: number, v: number): { x: number; z: number } | null {
    const p = this.sight(u, v).intersectPlane(Y, this.hit)
    return p && { x: p.x, z: p.z }
  }
}
