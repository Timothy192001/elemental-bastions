import { softCap } from '../../game/body-physics.ts'
import { quatInvMul, quatMul, quatNormalize, ramp, springTo } from '../../game/motion-math.ts'
import { ROOT_TURN, type Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'

// Contiguous chain from spine_01 through Head. The middle chest follows
// the lower back, and neck and head together cancel 90% of the tilt.
const SHARE = new Float64Array([0.68, 0.32, 0, -0.65, -0.25])

/** Extra trunk motion over the graph's whole-body lean. World axes keep a brake
 * pointing against travel even when the fighter is turning to face a foe. */
export class Momentum {
  readonly x = { x: 0, v: 0 }
  readonly z = { x: 0, v: 0 }
  private readonly q = new Float32Array(12)
  private speed = -1
  private ux = 0
  private uz = 1
  private push = 0
  private bank = 0

  reset(): void {
    this.speed = -1
    this.push = this.bank = 0
    this.x.x = this.x.v = this.z.x = this.z.v = 0
  }

  step(dt: number, velocity: { vx: number; vz: number }, relaxed: boolean): void {
    if (!(dt > 0)) return
    const { vx, vz } = velocity
    const v = Math.sqrt(vx * vx + vz * vz)
    const last = this.speed
    this.speed = v
    // Measure the change of travel direction, independent of look yaw. The
    // cross product gives speed * sin(angle) / dt, zero on an about-face.
    const ux = v > 0.1 ? vx / v : this.ux
    const uz = v > 0.1 ? vz / v : this.uz
    const turn = ux * this.uz - uz * this.ux
    this.ux = ux
    this.uz = uz
    if (last < 0) return

    // Average the impulse across the first step. A short walk input can have
    // the same initial acceleration as a sprint, so scale by speed as well.
    // Keep the last braking impulse. After a full tick at rest, let the
    // springs settle without feeding them the previous step's acceleration.
    const k = v === 0 && last === 0 ? 1 : 1 - Math.exp(-dt / (relaxed ? 0.095 : 0.075))
    const weight = ramp(Math.max(v, last), 0.4, 5)
    const effort = relaxed ? 0.18 + 0.82 * weight : 0.36 + 0.64 * weight
    this.push += ((v - last) * effort / dt - this.push) * k
    this.bank += (turn * Math.min(v, last) / dt - this.bank) * k
    const pitch = this.push > 0 ? softCap(this.push * 0.026, 0.29)
      : relaxed ? softCap(this.push * 0.021, 0.19) : softCap(this.push * 0.03, 0.25)
    const roll = softCap(this.bank * (relaxed ? 0.016 : 0.018), 0.15)
    const ease = relaxed ? 0.19 : 0.145
    springTo(this.x, pitch * ux + roll * uz, ease, dt)
    springTo(this.z, pitch * uz - roll * ux, ease, dt)
  }

  /** Rotate above the pelvis so planted feet and stride targets stay intact.
   * Take most of the rotation back at the neck to keep the gaze steady. */
  apply(pose: Pose, yaw: number): void {
    const x = this.x.x, z = this.z.x
    const angle = Math.sqrt(x * x + z * z)
    if (angle < 0.0005) return
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    const ax = (z * cos + x * sin) / angle
    const az = (z * sin - x * cos) / angle
    // One pass up the chain. Avoid rebuilding each parent and boxing the
    // floating-point arguments of four turnBone calls on Node 22.
    const q = this.q, r = pose.rot
    quatMul(q, 0, ROOT_TURN, 0, r, BONE.pelvis * 4)
    for (let b = BONE.spine1; b <= BONE.head; b++) {
      const j = b * 4
      const half = angle * SHARE[b - BONE.spine1] * 0.5
      if (half) {
        const s = Math.sin(half)
        q[4] = ax * s
        q[5] = 0
        q[6] = az * s
        q[7] = Math.cos(half)
        quatMul(q, 8, q, 4, q, 0)
        quatInvMul(q, 8, q, 0, q, 8)
        quatMul(r, j, q, 8, r, j)
        quatNormalize(r, j)
      }
      quatMul(q, 0, q, 0, r, j)
    }
  }
}
