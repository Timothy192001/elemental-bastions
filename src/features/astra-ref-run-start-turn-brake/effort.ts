import type { DrivePlace } from '../../game/motion-drive.ts'
import { clamp, ramp } from '../../game/motion-math.ts'

/** Impulses follow actual travel, independent of the stride clock and camera yaw. */
export class Effort {
  launch = 0
  bank = 0
  brake = 0
  dust = false
  lead = -1
  private speed = 0
  private ux = 0
  private uz = 0
  private starting = false
  private armed = false
  private pushTime = 1
  private stopTime = 1

  reset(): void {
    this.lead = -1
    this.speed = this.ux = this.uz = this.launch = this.bank = this.brake = 0
    this.starting = this.armed = this.dust = false
    this.pushTime = this.stopTime = 1
  }

  step(dt: number, p: DrivePlace, moving: boolean, sprint: boolean, home: boolean): void {
    const { vx, vz, yaw } = p
    const v = Math.sqrt(vx * vx + vz * vz)
    const last = this.speed
    const x = v > 0.1 ? vx / v : this.ux
    const z = v > 0.1 ? vz / v : this.uz
    const forward = ramp(x * Math.sin(yaw) + z * Math.cos(yaw), 0.5, 0.92)
    const running = moving && sprint && v > 0.35
    if (running && !this.starting && v > last && last < 4.3 && (last > 0 || v < 4.6)) this.pushTime = 0
    this.starting = running
    if (!running) this.pushTime = 1
    if (this.pushTime < 1) this.pushTime += dt
    // The yard builds pace over a longer first step. In a fight the start
    // clip already gives a deep drive by the time the rear boot comes up.
    const t = this.pushTime
    this.launch = forward * ramp(t, 0, 0.075) * ramp(t, home ? 0.38 : 0.22, 0.085)

    // Signed change of heading, projected onto the figure's left. A pure
    // reversal has no preferred side. Ease out over the next contact.
    const across = (x * this.uz - z * this.ux) * Math.min(last, v) / dt
    const target = forward * ramp(v, 2.8, 4.8) * clamp(across / 18, -1, 1)
    this.bank += (target - this.bank) * (1 - Math.exp(-dt * (target ? 19 : 13)))
    if (Math.abs(this.bank) < 0.001) this.bank = 0

    // Latch one stop per full sprint. Steering through a cut, easing down
    // to a walk and hitting a wall with the stick held are not releases.
    if (running && v >= 4.6 && forward > 0.8) this.armed = true
    if (moving) {
      this.stopTime = 1
      this.dust = false
      if (v < 3.6 || !sprint || forward < 0.4) this.armed = false
    } else if (this.armed) {
      this.armed = false
      this.lead = -1
      this.stopTime = 0
      this.dust = true
    }
    if (this.stopTime < 1) this.stopTime += dt
    const b = this.stopTime
    this.brake = ramp(b, 0, 0.16) * ramp(b, 0.58, 0.24)
    if (!this.brake) this.dust = false
    this.speed = v
    this.ux = x
    this.uz = z
  }
}
