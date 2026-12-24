// Shows the technique on a fighter's body with clips the game already has: on the ground the element's own finisher, laid
// into `CaptainState.bend` so that its blow comes exactly at the technique's; off a wall the Ground Pound's coil, dive and
// landing. Call `update` once a tick after the surge has stepped and before the body's own update.
import type { Captain, CaptainState } from '../../../game/captain.ts'
import { strikePlan, strikeTime, type StrikePlan } from '../../../game/motion-drive.ts'
import { ULTIMATES } from './ultimates.ts'
import type { ElementalSurge } from './elementalSurge.ts'

export class SurgeBody {
  private readonly show = { clip: '', t: 0, serial: 0, lift: 0, legs: 0 }
  private plan: StrikePlan | null = null
  private last = 0
  private dived = false

  constructor(private readonly captain: Pick<Captain, 'animator'>, private readonly state: CaptainState) {}

  update(surge: ElementalSurge): void {
    const { state: s } = this
    const dive = surge.diving()
    if (dive) {
      s.pounding = this.dived = true
      s.grounded = false
      s.vy = dive.vy
      return
    }
    if (this.dived) {
      // (the drive plays the landing when a dive ends on the ground)
      this.dived = s.pounding = false
      s.grounded = true
      s.vy = 0
    }
    if (!surge.busy || surge.descent) return this.release()
    if (surge.serial !== this.last) {
      this.last = surge.serial
      this.begin(surge)
    }
    if (!this.plan) return
    this.show.t = strikeTime(this.plan, surge.time)
    s.bend = this.show
  }

  /** Give the body back. */
  release(): void {
    if (this.state.bend === this.show) this.state.bend = null
    if (this.dived) this.dived = this.state.pounding = false
    this.plan = null
  }

  private begin(surge: ElementalSurge): void {
    const u = ULTIMATES[surge.faction]
    const lib = this.captain.animator.motion?.body.lib
    const own = lib?.named(u.clip)
    const clip = own ?? lib?.named(u.orElse)
    this.plan = null
    if (!clip) return
    const at = clip.fx.find((e) => e.name === u.mark)?.t ?? clip.strike
    this.plan = strikePlan(at, clip.clip.duration, u.windup, u.windup + u.recover)
    this.show.clip = own ? u.clip : u.orElse
    this.show.serial = 9000 + surge.serial
  }
}
