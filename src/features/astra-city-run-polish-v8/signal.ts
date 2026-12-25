import { WALKER, type WalkerState } from '../../bases/walker/walker.ts'
import type { MotionDrive } from '../../game/motion-drive.ts'

/** Keep the foot clock on measured displacement. Only filter the upper body's
 * speed and the heading preview used by the graph's existing lateral lean. */
export class CitySignal {
  speed = 0
  preview = 0

  step(dt: number, w: WalkerState, p: MotionDrive['place']): void {
    const v = Math.hypot(p.vx, p.vz)
    const target = Math.min(v, WALKER.speed * WALKER.sprint)
    this.speed += (target - this.speed) * (1 - Math.exp(-dt / .035))
    const want = Math.hypot(w.wantX, w.wantZ)
    const ahead = p.vz * w.wantZ + p.vx * w.wantX
    const cross = p.vz * w.wantX - p.vx * w.wantZ
    // A small lead into a running turn. Never pick a side for a reversal.
    const lead = v > 1 && want > .1 && ahead >= 0 ? .04 * cross / (v * want) : 0
    this.preview += (lead - this.preview) * (1 - Math.exp(-dt / .055))
    p.sprint = w.sprint && want > .1
    if (want < .05) {
      p.wishX = p.wishZ = 0
    } else if (v < 1 || ahead < 0) {
      p.wishX = w.wantX / want
      p.wishZ = w.wantZ / want
    } else {
      const c = Math.cos(this.preview) / v
      const s = Math.sin(this.preview) / v
      p.wishX = p.vx * c + p.vz * s
      p.wishZ = p.vz * c - p.vx * s
    }
  }
}
