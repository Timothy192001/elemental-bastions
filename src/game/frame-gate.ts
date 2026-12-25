// Which of the browser's frames the game answers (pure). A phone with a 120 or 144 a second screen calls twice as often as
// the picture needs: it draws everything twice, gets hot, is slowed down by its own system and then stutters. On such a
// screen the gate lets every second call through, so frames come at an even 60 (or 72) and the phone stays cool.
// 60 and 90 a second screens, and phones that do not reach their screen's pace, are left alone: every call is a frame.

export const GATE = {
  /** the pace it keeps to (frames a second): a screen at least twice as fast (with this much slack) shares its calls out */
  fps: 60,
  slack: 0.92,
  /** calls looked back at, and how many of those must be short before the screen counts as a fast one */
  look: 40,
  need: 12,
} as const

export class FrameGate {
  /** off: every call is a frame (computers, and until a feature turns it on) */
  on = false
  /** calls to a frame, as it stands */
  every = 1
  passed = 0
  skipped = 0
  private refresh = 0
  private lastCall = -1
  private lastFrame = -1
  private i = 0
  private readonly gaps = new Float64Array(GATE.look)

  /** Once per call of the browser with its time (ms). True: draw this one. */
  due(now: number): boolean {
    if (!this.on) return true
    const gap = now - this.lastCall
    this.lastCall = now
    this.learn(gap)
    const since = now - this.lastFrame
    // by the clock, not by counting: a long frame swallows calls, and the next one is then due at once
    if (this.every > 1 && since >= 0 && since < (this.every - 0.4) * this.refresh) {
      this.skipped++
      return false
    }
    this.lastFrame = now
    this.passed++
    return true
  }

  private learn(gap: number): void {
    const { gaps } = this
    gaps[this.i] = gap
    if (++this.i < gaps.length) return
    this.i = 0
    const short = 1000 / (GATE.fps * 2 * GATE.slack)
    let n = 0
    let sum = 0
    for (let k = 0; k < gaps.length; k++) {
      if (!(gaps[k] > 2 && gaps[k] < short)) continue
      n++
      sum += gaps[k]
    }
    if (n < GATE.need) {
      this.every = 1
      return
    }
    this.refresh = sum / n
    this.every = Math.max(1, Math.round(1000 / this.refresh / GATE.fps - 0.35))
  }
}

/** The game's own (`game.ts` asks it at the top of every frame; `mobile-fps-smoothness` turns it on, on phones). */
export const frameGate = new FrameGate()
