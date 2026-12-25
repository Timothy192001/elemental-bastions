import { Vector4, MathUtils } from 'three'
import { makeRng } from '../../bases/core/index.ts'

const { smoothstep, damp } = MathUtils

/** Lid travel from the first downward movement. A short hold covers slower frames. */
export function blink(t: number): number {
  return smoothstep(t, 0, 0.066) * (1 - smoothstep(t, 0.105, 0.246))
}

export function breath(t: number): number {
  const phase = 1.51 * t + 0.14 * Math.sin(t * 0.48)
  return 0.83 * Math.sin(phase) - 0.17 * Math.cos(2 * phase)
}

export function flex(t: number, phase: number, speed: number): number {
  return (0.045 + 0.03 * Math.sin(t * 1.53 + phase) + 0.012 * Math.sin(t * 3.7 + phase))
    / (1 + speed * 0.42)
}

export class Expression {
  // xy = iris displacement in mm, z = blink, w = focus (negative for victory)
  readonly eyes = new Vector4(0, 0, 0, 0)
  private readonly random = makeRng(0x6b83)
  private untilBlink = this.interval()
  private untilLook = 0.24
  private x = 0
  private y = 0

  private interval(): number {
    return 3.2 + 2.6 * this.random()
  }

  step(dt: number, combat: boolean, victory: boolean, yaw: number): void {
    const e = this.eyes
    this.untilBlink -= dt
    if (this.untilBlink < -0.246) this.untilBlink += this.interval()
    e.z = blink(-this.untilBlink)
    e.w = damp(e.w, victory ? -1 : combat ? 1 : 0, 7, dt)
    this.untilLook -= dt
    if (this.untilLook <= 0) {
      this.untilLook = 0.54 + this.random() * 1.65
      this.x = (this.random() - 0.5) * 2.9
      this.y = (this.random() - 0.5) * 1.15
    }
    const freedom = 1 - 0.7 * Math.max(0, e.w)
    e.x = damp(e.x, MathUtils.clamp(yaw * 4, -1.3, 1.3) + this.x * freedom, 39, dt)
    e.y = damp(e.y, this.y * freedom - 0.4 * e.w, 33, dt)
  }
}
