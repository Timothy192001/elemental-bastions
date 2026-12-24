// The adaptive quality scaler, pure: watches frame times and walks up and down `QUALITY_STEPS`.
//  - Late frames for most of a second: one step down. Good frames for some seconds: one step up.
//  - A rise that falls back makes the next try wait twice as long, so it does not see-saw.
//  - If the whole ladder makes no difference, drawing was not the trouble (a phone in low-power mode shows 30 a second
//    whatever is drawn): the picture gets everything back and the pace it does reach is the goal for a while.
import { QUALITY_STEPS, type QualityStep } from './config.ts'

export const SCALER = {
  goal: 1 / 60,
  /** Time constant of the average (s). */
  slow: 0.9,
  /** The first seconds are loading and shader work: not judged. */
  settleIn: 1.5,
  over: 1.2, downFor: 0.7, rest: 1.1,
  under: 1.07, upFor: 6, probe: 8, upMost: 96,
  judge: 2.5, noGain: 0.92, capped: 45, cappedMost: 720,
  /** A frame longer than this is a stall or a hidden tab, not a slow phone (s). */
  longest: 0.12,
} as const

export class FrameScaler {
  step = 0
  /** Average frame time (s). */
  average: number = SCALER.goal
  goal: number = SCALER.goal
  private age = 0
  private overT = 0
  private underT = 0
  private sinceDown = Infinity
  private sinceUp = Infinity
  private bottomT = 0
  /** Average frame time when it left the top. */
  private topTime = 0
  private upWait: number = SCALER.upFor
  private cappedLeft = 0
  private cappedFor: number = SCALER.capped

  get quality(): Readonly<QualityStep> {
    return QUALITY_STEPS[this.step]
  }

  /** True while the device holds a slower pace of its own, whatever is drawn. */
  get capped(): boolean {
    return this.cappedLeft > 0
  }

  /** Feed one frame's time (s); true when the step changed. */
  frame(dt: number): boolean {
    if (!(dt > 0) || dt > SCALER.longest) return false
    this.age += dt
    if (this.age < SCALER.settleIn) return false
    this.average += (dt - this.average) * (1 - Math.exp(-dt / SCALER.slow))
    this.sinceDown += dt
    this.sinceUp += dt
    if (this.cappedLeft > 0 && (this.cappedLeft -= dt) <= 0) this.goal = SCALER.goal
    const last = QUALITY_STEPS.length - 1
    this.overT = this.average > this.goal * SCALER.over ? this.overT + dt : 0
    this.underT = this.average < this.goal * SCALER.under ? this.underT + dt : 0

    if (this.overT > SCALER.downFor && this.sinceDown > SCALER.rest && this.step < last) {
      if (this.step === 0) this.topTime = this.average
      if (this.sinceUp < SCALER.probe) this.upWait = Math.min(SCALER.upMost, this.upWait * 2)
      this.sinceDown = this.overT = this.bottomT = 0
      this.step++
      return true
    }
    if (this.step === last && this.overT > 0) {
      this.bottomT += dt
      if (this.bottomT > SCALER.judge && this.topTime > 0 && this.average > this.topTime * SCALER.noGain) {
        this.goal = this.average
        this.cappedLeft = this.cappedFor
        this.cappedFor = Math.min(SCALER.cappedMost, this.cappedFor * 2)
        this.step = 0
        this.bottomT = this.overT = this.underT = 0
        return true
      }
    } else this.bottomT = 0
    if (this.step > 0 && this.underT > this.upWait) {
      this.underT = this.sinceUp = 0
      this.step--
      return true
    }
    return false
  }

  /** Start judging anew: after a loading screen or a change of city. */
  reset(step = 0): void {
    Object.assign(this, new FrameScaler())
    this.step = Math.max(0, Math.min(QUALITY_STEPS.length - 1, Math.floor(step)))
  }
}
