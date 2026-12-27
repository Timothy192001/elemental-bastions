import { WIND, gustAt } from '../../game/wind.ts'

export const LINKS = 10
export const LENGTH = 0.078

/** Spring chain. Each link follows the one ahead, with a weaker pull from the wind at its tip. */
export class Sash {
  readonly anchor = { x: 0, y: 0, z: 0 }
  readonly points = new Float64Array((LINKS + 1) * 3)
  private readonly links = new Float64Array(this.points.length)
  private readonly velocity = new Float64Array(this.points.length)
  private time = 0
  private ready = false

  reset(): void {
    this.ready = false
  }

  step(dt: number, vx: number, vz: number): void {
    const { x, y, z } = this.anchor
    const p = this.points, links = this.links, v = this.velocity
    const dx = x - p[0], dy = y - p[1], dz = z - p[2]
    if (!this.ready || dx * dx + dy * dy + dz * dz > 2.25) {
      this.ready = true
      v.fill(0)
      links.fill(0)
      for (let i = 4; i < p.length; i += 3) links[i] = -1
    }
    p[0] = x
    p[1] = y
    p[2] = z
    const steps = Math.max(1, Math.ceil(dt * 120))
    const h = dt / steps
    const drag = Math.exp(-32 * h)
    const wind = 0.25 + 0.9 * gustAt(x, z, this.time)
    const run = Math.min(1, (vx * vx + vz * vz) / 25)
    for (let j = 0; j < steps; j++) {
      this.time += h
      for (let i = 3; i < p.length; i += 3) {
        const wave = Math.sin(this.time * 14 - i * 0.21) * run
        const ax = WIND.dirX * wind - vx + vz * wave * 0.21
        const az = WIND.dirZ * wind - vz - vx * wave * 0.21
        const ay = -4.8 + run * 3.4 + wave * 1.6
        const follow = i === 3 ? 0 : 0.76
        const air = (1 - follow) / Math.sqrt(ax * ax + ay * ay + az * az)
        // Unit vectors keep each link the same length, even through a reversal.
        let norm = 0
        for (let k = i; k < i + 3; k++) {
          const target = (k === i ? ax : k === i + 1 ? ay : az) * air + links[k - 3] * follow
          v[k] = v[k] * drag + (target - links[k]) * 1050 * h
          links[k] += v[k] * h
          norm += links[k] * links[k]
        }
        const scale = 1 / (Math.sqrt(norm) || 1)
        for (let k = i; k < i + 3; k++) links[k] *= scale
      }
    }
    for (let i = 3; i < p.length; i++) p[i] = p[i - 3] + links[i] * LENGTH
  }
}

export const LIFE = 0.32

/** Each landing scatters one central puff and two smaller wisps. */
export class Dust {
  readonly origin = { x: 0, y: 0, z: 0 }
  readonly slots = Array.from({ length: 9 }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, size: 0, age: LIFE }))
  private next = 0
  private down = 3

  reset(): void {
    this.down = 3
    this.next = 0
    for (let i = 0; i < this.slots.length; i++) this.slots[i].age = LIFE
  }

  // Record both boots even below sprint speed. Accelerating on a planted
  // foot or joining a body mid-stride must not count as a new landing.
  landed(side: number, planted: boolean): boolean {
    const bit = 1 << side
    const strike = planted && !(this.down & bit)
    this.down = planted ? this.down | bit : this.down & ~bit
    return strike
  }

  emit(vx: number, vz: number): void {
    const { x, y, z } = this.origin
    for (let i = -1; i <= 1; i++) {
      const p = this.slots[this.next]
      this.next = (this.next + 1) % this.slots.length
      p.x = x
      p.y = y
      p.z = z
      p.vx = -0.09 * vx + i * vz * 0.12
      p.vz = -0.09 * vz - i * vx * 0.12
      p.size = i === 0 ? 0.48 : 0.3
      p.age = 0
    }
  }
}
