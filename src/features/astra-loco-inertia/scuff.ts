import type { ContactShadows } from '../../game/contact-shadow.ts'
import { ramp } from '../../game/motion-math.ts'

/** One short scrape per boot, left at the last loaded toe. The two thresholds
 * keep small changes in paving height from repeatedly triggering a release. */
export class Scuff {
  private down = false
  private x = 0
  private y = 0
  private z = 0
  private dx = 0
  private dy = 0
  private dz = 0
  private strength = 0
  private life = 0

  reset(): void {
    this.down = false
    this.life = 0
  }

  step(dt: number, x: number, sole: number, z: number, velocity: { vx: number; vz: number },
       floor: ((x: number, z: number) => number) | null, base: number): void {
    this.life = Math.max(0, this.life - dt / 0.24)
    const { vx, vz } = velocity
    const speed = Math.sqrt(vx * vx + vz * vz)
    if (speed <= 2.6) {
      this.down = false
      return
    }
    const ground = floor ? floor(x, z) : base
    const gap = sole - ground
    if (gap <= 0.014) {
      this.life = 0
      this.strength = ramp(speed, 2.6, 5.5)
      this.down = true
      this.x = x
      this.y = ground
      this.z = z
      const step = (0.035 + 0.036 * this.strength) / speed
      this.dx = vx * step
      this.dz = vz * step
    } else if (this.down && gap > 0.032) {
      this.down = false
      // Sample the far end just once. Leave no mark spanning a stair edge.
      const back = floor ? floor(this.x - 2 * this.dx, this.z - 2 * this.dz) : this.y
      this.dy = (back - this.y) * 0.5
      if (Math.abs(this.dy) > 0.045) return
      this.life = 1
    }
  }

  /** Taper a dark streak backwards in the existing contact pass. Draw last
   * so real contacts always have first claim on its fixed instance budget. */
  draw(shadows: ContactShadows): void {
    if (this.life <= 0) return
    const dark = this.strength * this.life * 0.32
    const r = 0.04 + 0.025 * this.strength
    for (let i = 0; i < 3; i++) {
      const y = this.y + i * this.dy
      shadows.part(this.x - this.dx * i, y, this.z - this.dz * i, y, r * (1 - i * 0.14), dark * (1 - i * 0.26))
    }
  }
}
