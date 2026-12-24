// Looking the city over by hand: turn, tilt, zoom and slide round a point (pure). It starts from wherever the camera is,
// follows the hand softly, stays by the city, and out of its buildings: nearer to what it looks at with a wall behind it,
// up over a roof, whichever is less.
import { clamp } from '../../core/index.ts'
import type { Shot } from './tourCameraPath.ts'
import { ceilingOf, type Ceiling, type TourSite } from './tourSite.ts'

export const ORBIT = {
  nearest: 1.8,
  /** Against the city's radius. */
  farthest: 2.6,
  /** Radians: from under a face to nearly straight down. */
  lowest: -0.45,
  steepest: 1.45,
  /** Radians for a drag across the whole picture's height. */
  drag: 2.6,
  /** How quickly the camera follows the hand (a second). */
  follow: 10,
  /** Metres kept above the ground, and above roofs. */
  ground: 0.5,
  roofs: 1,
  /** Metres kept from a wall, and the least it keeps from what it looks at when a wall pushes it in. */
  walls: 0.4,
  pushed: 1.2,
  /** What it looks at stays between these, over the floor; the top is against the landmark's. */
  aimLow: 0.4,
  aimHigh: 1,
} as const

interface View {
  yaw: number
  pitch: number
  dist: number
  x: number
  y: number
  z: number
}

const KEYS: readonly (keyof View)[] = ['yaw', 'pitch', 'dist', 'x', 'y', 'z']

export class PhotoOrbit {
  private now: View = { yaw: 0, pitch: 0.3, dist: 10, x: 0, y: 0, z: 0 }
  private want: View = { ...this.now }
  private lift = 0
  private pull = 0
  /** The view it took over is left as it is, even hard by a wall, until a hand is on it. */
  private touched = false
  private roll = 0
  private readonly at = { x: 0, y: 0, z: 0 }
  private readonly site: TourSite
  private readonly ceiling: Ceiling

  constructor(site: TourSite) {
    this.site = site
    this.ceiling = ceilingOf(site, ORBIT.walls)
  }

  /** Take over from a view without a jump. */
  startFrom(s: Readonly<Shot>): void {
    const dx = s.x - s.tx
    const dy = s.y - s.ty
    const dz = s.z - s.tz
    const flat = Math.hypot(dx, dz)
    this.now = { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, flat), dist: Math.max(0.01, Math.hypot(flat, dy)), x: s.tx, y: s.ty, z: s.tz }
    this.want = { ...this.now }
    this.roll = s.roll
    this.lift = this.pull = 0
    this.hold()
    this.touched = false
  }

  /** `dx`, `dy`: the drag as a share of the picture's height, right and down. */
  turn(dx: number, dy: number): void {
    this.want.yaw -= dx * ORBIT.drag
    this.want.pitch += dy * ORBIT.drag
    this.hold()
  }

  /** Above 1 comes nearer. */
  zoom(k: number): void {
    if (!(k > 0) || !Number.isFinite(k)) return
    this.want.dist /= k
    this.hold()
  }

  /** Slides what is in the middle under the hand; shares of the picture's height again. */
  slide(dx: number, dy: number): void {
    const w = this.want
    const k = w.dist * 1.1
    const s = Math.sin(w.yaw)
    const c = Math.cos(w.yaw)
    // up and down the picture is over the ground seen from above, and up the wall seen from the side
    const over = Math.max(0, Math.sin(w.pitch))
    w.x += (-dx * c - dy * s * over) * k
    w.z += (dx * s - dy * c * over) * k
    w.y += dy * Math.cos(w.pitch) * k
    this.hold()
  }

  private hold(): void {
    this.touched = true
    const { want: w, site } = this
    w.pitch = clamp(w.pitch, ORBIT.lowest, ORBIT.steepest)
    w.dist = clamp(w.dist, ORBIT.nearest, site.radius * ORBIT.farthest)
    const dx = w.x - site.center.x
    const dz = w.z - site.center.z
    const k = Math.min(1, (site.radius * 1.2) / Math.max(1e-6, Math.hypot(dx, dz)))
    w.x = site.center.x + dx * k
    w.z = site.center.z + dz * k
    w.y = clamp(w.y, site.floorY + ORBIT.aimLow, site.floorY + Math.max(site.landmark.top * ORBIT.aimHigh, site.wallTop + 3))
  }

  /** Where the camera stands `d` metres from what it looks at. */
  private spot(d: number): void {
    const v = this.now
    const flat = Math.cos(v.pitch) * d
    this.at.x = v.x + Math.sin(v.yaw) * flat
    this.at.y = v.y + Math.sin(v.pitch) * d
    this.at.z = v.z + Math.cos(v.yaw) * flat
  }

  private bare(x: number, z: number): number {
    return this.site.groundAt ? this.site.groundAt(x, z) : this.site.floorY
  }

  /** How many metres too low it would be there for the building it is in; 0 out of them all. */
  private short(d: number): number {
    this.spot(d)
    const { x, y, z } = this.at
    const { floorY } = this.site
    const top = floorY + this.ceiling(x, z, y - floorY)
    return top > this.bare(x, z) + 1e-6 ? Math.max(0, top + ORBIT.roofs - y) : 0
  }

  update(dt: number, out: Shot): Shot {
    const k = 1 - Math.exp(-ORBIT.follow * Math.max(0, dt))
    for (const key of KEYS) this.now[key] += (this.want[key] - this.now[key]) * k
    this.roll *= 1 - k * 0.5
    const v = this.now
    out.tx = v.x
    out.ty = v.y
    out.tz = v.z
    out.roll = this.roll

    let [up, inward] = [0, 0]
    const over = this.touched ? this.short(v.dist) : 0
    if (over > 0) {
      up = over
      for (let d = v.dist - 0.3; d >= ORBIT.pushed && v.dist - d < over; d -= 0.3) {
        if (this.short(d) > 0) continue
        up = 0
        inward = v.dist - d
        break
      }
    }
    // Out of a building at once, back again gently.
    const ease = (from: number, to: number): number => to + (from - to) * Math.exp(-(to > from ? 14 : 5) * dt)
    this.lift = ease(this.lift, up)
    this.pull = ease(this.pull, inward)
    this.spot(v.dist - this.pull)
    out.x = this.at.x
    out.y = Math.max(this.at.y + this.lift, this.bare(this.at.x, this.at.z) + ORBIT.ground)
    out.z = this.at.z
    return out
  }
}
