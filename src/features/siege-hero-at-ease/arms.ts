// The arms on their way from one stance to the other (pure). The library sets hanging arms clear of the robe in one go, which
// is right for somebody who always stands so and a jerk of 50 degrees for fists that only now come down.
import { clamp01, quatMix, smooth } from '../../game/motion-math.ts'
import type { Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'

const ARMS = [BONE.clavL, BONE.armL, BONE.foreL, BONE.handL, BONE.clavR, BONE.armR, BONE.foreR, BONE.handR] as const

export class Arms {
  /** as they were drawn last, and as they were when they set out */
  private readonly last = new Float32Array(ARMS.length * 4)
  private readonly from = new Float32Array(ARMS.length * 4)
  /** ... and how far their elbows were let go straight (motion-body.ts `write`) */
  private wasLoose = 0
  private fromLoose = 0
  private known = false
  private t = 0
  private long = 0

  /** They go somewhere else from here on, and are there in `seconds`. */
  begin(seconds: number): void {
    if (!this.known) return
    this.from.set(this.last)
    this.fromLoose = this.wasLoose
    this.t = 0
    this.long = seconds
  }

  /** There sooner than was thought: a blow does not wait for them. */
  hurry(seconds: number): void {
    if (this.long - this.t > seconds) this.begin(seconds)
  }

  step(dt: number): void {
    if (this.t < this.long) this.t += dt
  }

  /** What is drawn: `pose` is changed, and remembered. Returns how loose the elbows are. */
  lay(pose: Pose, loose: number): number {
    const { from, last, t, long } = this
    const { rot } = pose
    const w = t < long ? smooth(clamp01(t / long)) : 1
    for (let i = 0; i < ARMS.length; i++) {
      const b = ARMS[i] * 4
      if (w < 1) quatMix(rot, b, from, i * 4, rot, b, w)
      for (let k = 0; k < 4; k++) last[i * 4 + k] = rot[b + k]
    }
    this.known = true
    return (this.wasLoose = w < 1 ? this.fromLoose + (loose - this.fromLoose) * w : loose)
  }

  /** They are on their way. */
  get moving(): boolean {
    return this.t < this.long
  }

  reset(): void {
    this.known = false
    this.t = this.long = 0
  }
}
