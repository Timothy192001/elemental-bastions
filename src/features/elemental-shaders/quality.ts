// Which of the two versions of the shaders is drawn (pure). Phones and the game's Low always get `low`. Elsewhere it is
// `high` until frames have been slow for a while, and comes back after a longer good spell; each try that fails doubles
// the wait, so it never swings to and fro.
import type { ShaderQuality } from '../../vfx/astra-shaders/index.ts'

export const PACE = {
  /** a frame longer than `slow` (s) is one too many, one shorter than `good` is fine */
  slow: 1 / 38,
  good: 1 / 50,
  /** seconds of it before anything changes */
  down: 1.2,
  up: 10,
  /** the longest wait for another try (s) */
  most: 160,
} as const

export class QualityKeeper {
  quality: ShaderQuality
  /** never `high`, whatever the frames do */
  readonly fixed: boolean
  private slow = 0
  private good = 0
  private wait: number = PACE.up
  private tried = false
  private allowed: boolean

  constructor(phone: boolean, tier: string) {
    this.fixed = phone
    this.allowed = tier !== 'low'
    this.quality = phone || !this.allowed ? 'low' : 'high'
  }

  /** The game's own quality has been looked at again. */
  tier(tier: string): void {
    const allowed = tier !== 'low'
    if (allowed === this.allowed) return
    this.allowed = allowed
    this.slow = this.good = 0
  }

  /** One frame of `dt` real seconds. True: the quality is another one now. */
  frame(dt: number): boolean {
    if (this.fixed || !(dt > 0)) return false
    if (this.quality === 'high') {
      this.slow = dt > PACE.slow ? this.slow + dt : Math.max(0, this.slow - dt * 2)
      if (this.allowed && this.slow < PACE.down) return false
      // (the game's Low is the player's wish, not a try that failed)
      if (this.allowed && this.tried) this.wait = Math.min(PACE.most, this.wait * 2)
      this.quality = 'low'
    } else {
      this.good = dt < PACE.good ? this.good + dt : Math.max(0, this.good - dt * 4)
      if (!this.allowed || this.good < this.wait) return false
      this.tried = true
      this.quality = 'high'
    }
    this.slow = this.good = 0
    return true
  }
}
