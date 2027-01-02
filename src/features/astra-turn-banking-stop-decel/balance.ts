import type { DrivePlace } from '../../game/motion-drive.ts'
import { ramp, springTo } from '../../game/motion-math.ts'

/** Angles in figure space. Track travel separately from the camera and the
 * turn of the hips. Positive roll means the runner's left shoulder is lower. */
export class Balance {
  private speed = 0
  private x = 0
  private z = 0
  private sprint = false
  private changing = 1
  private readonly lean = { x: 0, v: 0 }
  private readonly pace = { x: 0, v: 0 }
  private strength = 0
  private armed = false
  bank = 0
  pitch = 0
  transition = 0
  stop = 1
  brake = 0

  reset(): void {
    this.speed = this.x = this.z = this.strength = 0
    this.armed = this.sprint = false
    this.changing = this.stop = 1
    this.lean.x = this.lean.v = this.pace.x = this.pace.v = 0
    this.bank = this.pitch = this.transition = this.brake = 0
  }

  step(p: DrivePlace, dt: number, moving: boolean, sprint: boolean): void {
    const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
    const old = this.speed
    const x = v > 0.1 ? p.vx / v : 0
    const z = v > 0.1 ? p.vz / v : 0
    const forward = ramp(x * Math.sin(p.yaw) + z * Math.cos(p.yaw), 0.45, 0.94)
    // Centripetal acceleration, signed even across the yaw seam. A reversal
    // has no inside shoulder. Cap the target for tight stick flicks.
    const across = (x * this.z - z * this.x) * Math.min(v, old) / dt
    const target = moving ? forward * ramp(v, 1.8, 4.8) * 0.39 * Math.tanh(across / 13) : 0
    const roll = springTo(this.lean, target, Math.abs(target) > Math.abs(this.bank) ? 0.135 : 0.245, dt)
    this.bank = Math.abs(roll) > 0.001 ? roll : 0

    // Carry the chest through a change of gear while the legs immediately
    // follow speed. From rest the launch layer already shapes the first push.
    const run = moving && sprint
    if (moving && run !== this.sprint && old > 1 && (run || old > 2.2)) {
      // A second tap during the handoff keeps the current influence.
      this.changing = Math.min(this.changing, 0.09 * ramp(this.changing, 0.65, 0.38))
    }
    if (!moving) this.changing = 1
    this.changing = Math.min(1, this.changing + dt)
    this.transition = forward * ramp(this.changing, 0, 0.09) * ramp(this.changing, 0.65, 0.38)
    const cruise = 0.05 + 0.29 * ramp(v, 1.6, 5.2)
    const push = run ? 0.15 * ramp((v - old) / dt, 0, 6) * ramp(v, 5.2, 2) : 0
    this.pitch = springTo(this.pace, cruise + push, run ? 0.2 : 0.32, dt)

    // Only a release can start a catch. Ignore wall collisions, a cut,
    // and easing down to a walk with the stick still pressed.
    if (moving) {
      this.stop = 1
      this.armed = v > 2.6 && forward > 0.6
      this.strength = ramp(v, 2.6, 5)
    } else if (this.armed) {
      this.armed = false
      this.stop = 0
    }
    this.stop = Math.min(1, this.stop + dt)
    this.brake = this.strength * ramp(this.stop, 0, 0.12) * ramp(this.stop, 0.58, 0.29)
    this.sprint = run
    this.speed = v
    this.x = x
    this.z = z
  }
}
