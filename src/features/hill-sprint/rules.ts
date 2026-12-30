// The numbers of a sprint on a hillside. Pure.
import { ramp } from '../../game/motion-math.ts'

export const HILL = {
  /** from a run to a sprint (m/s): slower than the first the legs are the solver's, as they were */
  pace: [2.4, 3.9],
  /** how much of the way goes straight ahead (1 = all): on a slant or sideways nothing changes */
  ahead: [0.8, 0.98],
  /** metres risen a metre: up to the first a hillside is run like level ground, past the second as before */
  up: [0.22, 0.32],
  down: [0.32, 0.42],
  /** how soon a new slope is taken for one (s): a kerb or a stair is over before that */
  ease: 0.08,
  /** a boot deeper in the slope than this is no landing (m) */
  deep: 0.3,
  /** farther than this in one tick is no step (m) */
  far: 1.5,
} as const

/** How much of a slope of `rise` metres a metre is taken for level ground at `v` m/s, `ahead` of it straight on (0..1). */
export function share(rise: number, v: number, ahead: number): number {
  const [full, none] = rise > 0 ? HILL.up : HILL.down
  return ramp(v, HILL.pace[0], HILL.pace[1]) * ramp(ahead, HILL.ahead[0], HILL.ahead[1]) * ramp(Math.abs(rise), none, full)
}

/** The slope somebody runs on, told by their own way over it: the ground itself is dear to ask. */
export class Hill {
  /** metres risen a metre, along the way they go */
  rise = 0
  /** the part of it that is run like level ground, and the way they go */
  level = 0
  ux = 0
  uz = 1
  /** what is taken off the height of the ground under each boot (m), and whether it is off just now */
  left = 0
  right = 0
  off = false
  private x = 0
  private y = 0
  private z = 0
  private fresh = true

  /** They are at x, y, z, `dt` later, facing `yaw`. The boots stand at x and z. */
  step(dt: number, x: number, y: number, z: number, yaw: number, lx: number, lz: number, rx: number, rz: number): void {
    const dx = x - this.x
    const dy = y - this.y
    const dz = z - this.z
    const far = Math.sqrt(dx * dx + dz * dz)
    const jump = this.fresh || far > HILL.far
    this.fresh = false
    this.x = x
    this.y = y
    this.z = z
    this.level = this.left = this.right = 0
    if (jump) {
      this.rise = 0
      return
    }
    // (who stands stays on the slope they came to)
    if (!(dt > 0) || far < 0.004) return
    const most = HILL.down[1]
    const now = dy / far
    this.rise += ((now > most ? most : now < -most ? -most : now) - this.rise) * (1 - Math.exp(-dt / HILL.ease))
    this.ux = dx / far
    this.uz = dz / far
    this.level = this.rise * share(this.rise, far / dt, this.ux * Math.sin(yaw) + this.uz * Math.cos(yaw))
    this.left = this.at(lx, lz)
    this.right = this.at(rx, rz)
  }

  /** How far the slope is over (or under) them at a place near by (m). */
  at(x: number, z: number): number {
    return this.level * ((x - this.x) * this.ux + (z - this.z) * this.uz)
  }
}
