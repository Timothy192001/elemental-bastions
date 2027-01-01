// The camera comes nearer while the hero plays an emote, and goes back. Pure, and no garbage.
import type { CameraSpot } from '../../bases/walker/orbit.ts'
import { clamp01, mix, springTo, type Spring } from '../../game/motion-math.ts'

export const NEAR = {
  /** m from what it looks at: head, both open arms and a fist held high are in the picture */
  far: 2.3,
  /** s: how soon it is most of the way there, and back */
  time: 0.75,
  back: 0.85,
  /** whoever kneels has their head this much lower (m) */
  kneel: 0.5,
} as const

export class NearCamera {
  private readonly in: Spring = { x: 0, v: 0 }
  private readonly down: Spring = { x: 0, v: 0 }

  /** Cut to where the camera was. */
  reset(): void {
    this.in.x = this.in.v = this.down.x = this.down.v = 0
  }

  /** Once a frame. */
  step(on: boolean, kneeling: boolean, dt: number): void {
    springTo(this.in, on ? 1 : 0, on ? NEAR.time : NEAR.back, dt)
    springTo(this.down, on && kneeling ? 1 : 0, NEAR.back, dt)
    if (!on && Math.abs(this.in.x) < 1e-3 && Math.abs(this.in.v) < 1e-3) this.reset()
  }

  /** Moves the spot toward what it looks at, on that very line: nothing that was not in the way can get in the way. */
  apply(c: CameraSpot): void {
    if (this.in.x === 0) return
    const x = c.x - c.aimX
    const y = c.y - c.aimY
    const z = c.z - c.aimZ
    const far = Math.sqrt(x * x + y * y + z * z)
    // (already as near, by the wheel or by a wall: it stays)
    const k = far > NEAR.far ? mix(1, NEAR.far / far, clamp01(this.in.x)) : 1
    c.x = c.aimX + x * k
    c.y = c.aimY + y * k
    c.z = c.aimZ + z * k
    c.aimY -= NEAR.kneel * this.down.x
  }
}
