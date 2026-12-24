// Rules at a steady pace below the frame rate. Pure.

export const PACER = {
  /** most steps in one frame: after a stall the siege loses time rather than stalling again */
  most: 3,
} as const

export class StepPacer {
  /** how far the frame is from the last step to the next one, 0..1 (for smooth-view.ts) */
  alpha = 1
  private left = 0

  /** Runs `step(1 / hz)` as often as `dt` s asks for. `before` comes ahead of each one. Returns how many ran. */
  run(dt: number, hz: number, step: (dt: number) => void, before?: () => void): number {
    const h = 1 / hz
    this.left += dt > 0 ? dt : 0
    let n = 0
    // (a hair early counts: 1/60 + 1/60 is not quite 1/30)
    while (this.left >= h - 1e-6 && n < PACER.most) {
      before?.()
      step(h)
      this.left = Math.max(0, this.left - h)
      n++
    }
    if (this.left > h) this.left = 0
    this.alpha = Math.min(1, this.left / h)
    return n
  }

  reset(): void {
    this.left = 0
    this.alpha = 1
  }
}
