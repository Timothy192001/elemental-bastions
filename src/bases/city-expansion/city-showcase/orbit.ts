// Looking a city over by hand: turn, tilt, zoom and slide round a point on its ground. Pure.
import { clamp } from '../../core/index.ts'
import type { Shot } from './flight.ts'
import { fitDistance, type CitySite } from './site.ts'

export const ORBIT = {
  nearest: 9,
  /** Against `fitDistance`. */
  farthest: 1.35,
  lowest: 0.06,
  steepest: 1.45,
  /** Radians for a drag across the whole picture's height. */
  drag: 2.6,
  /** How quickly the camera follows the hand, a second. */
  follow: 9,
  /** Radians a second it turns by itself until it is touched. */
  drift: 0.045,
  clearance: 2.5,
  /** Looks this far under its point, against its distance: the city stands clear of the bar at the bottom. */
  under: 0.1,
} as const

interface View {
  yaw: number
  pitch: number
  dist: number
  x: number
  y: number
  z: number
}

const VIEW_KEYS: readonly (keyof View)[] = ['yaw', 'pitch', 'dist', 'x', 'y', 'z']

export class OrbitRig {
  private now: View = { yaw: 0.6, pitch: 0.5, dist: 100, x: 0, y: 4, z: 0 }
  private want: View = { ...this.now }
  private site: CitySite
  private far = 200
  /** Extra height that keeps the camera above the roofs. */
  private lift = 0
  /** How much of `ORBIT.under` is in; a flight ends without it. */
  private under = 1
  /** Turning by itself. */
  drifting = true

  constructor(site: CitySite) {
    this.site = site
  }

  /** Take over from a flight without a jump. */
  startFrom(s: Shot): void {
    const dx = s.x - s.tx
    const dy = s.y - s.ty
    const dz = s.z - s.tz
    const flat = Math.hypot(dx, dz)
    this.now = { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, flat), dist: Math.hypot(flat, dy), x: s.tx, y: s.ty, z: s.tz }
    this.want = { ...this.now }
    this.lift = 0
    this.under = 0
    this.hold()
  }

  /** Another city, or another picture shape: keep the angle, ease to where all of it is seen. */
  frame(site: CitySite, fov: number, aspect: number, reframe = true): void {
    this.site = site
    const fit = fitDistance(site.half, fov, aspect)
    this.far = fit * ORBIT.farthest
    if (reframe) Object.assign(this.want, { dist: fit, x: site.x, y: Math.min(site.top, 40) * 0.3, z: site.z, pitch: Math.max(this.want.pitch, 0.42) })
    this.hold()
  }

  /** Straight to where it was easing to. */
  settle(): void {
    this.now = { ...this.want }
  }

  /** `dx`, `dy`: the drag as a share of the picture's height. */
  turn(dx: number, dy: number): void {
    this.drifting = false
    this.want.yaw -= dx * ORBIT.drag
    this.want.pitch += dy * ORBIT.drag
    this.hold()
  }

  /** Above 1 comes nearer. */
  zoom(k: number): void {
    if (!(k > 0)) return
    this.drifting = false
    this.want.dist /= k
    this.hold()
  }

  /** Slide the ground under the hand; shares of the picture's height again. */
  slide(dx: number, dy: number): void {
    this.drifting = false
    const k = this.want.dist * 1.1
    const s = Math.sin(this.want.yaw)
    const c = Math.cos(this.want.yaw)
    this.want.x += (-dx * c - dy * s) * k
    this.want.z += (dx * s - dy * c) * k
    this.hold()
  }

  private hold(): void {
    const { want: w, site } = this
    w.pitch = clamp(w.pitch, ORBIT.lowest, ORBIT.steepest)
    w.dist = clamp(w.dist, ORBIT.nearest, this.far)
    w.x = clamp(w.x, site.x - site.half, site.x + site.half)
    w.z = clamp(w.z, site.z - site.half, site.z + site.half)
  }

  update(dt: number, out: Shot): Shot {
    if (this.drifting) this.want.yaw += ORBIT.drift * dt
    const k = 1 - Math.exp(-ORBIT.follow * dt)
    for (const key of VIEW_KEYS) this.now[key] += (this.want[key] - this.now[key]) * k
    const v = this.now
    const flat = Math.cos(v.pitch) * v.dist
    this.under += (1 - this.under) * (1 - Math.exp(-2 * dt))
    out.tx = v.x
    out.ty = v.y - v.dist * ORBIT.under * this.under
    out.tz = v.z
    out.x = v.x + Math.sin(v.yaw) * flat
    out.z = v.z + Math.cos(v.yaw) * flat
    const free = v.y + Math.sin(v.pitch) * v.dist
    const floor = this.site.ceiling(out.x, out.z) + ORBIT.clearance
    const short = Math.max(0, floor - free)
    // Up at once, down gently.
    this.lift = short >= this.lift ? Math.min(short, this.lift + Math.max(dt * 60, (short - this.lift) * k * 2)) : this.lift + (short - this.lift) * k * 0.4
    out.y = free + this.lift
    out.roll = 0
    return out
  }
}
