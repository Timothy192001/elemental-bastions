// The hero's stride, taken down for the crowd: a body is walked by the game's own motion (whatever moves the hero moves it:
// graph, planted feet, #444's running stride) until its steps are even, then one stride is told picture by picture.

/** Whoever can walk ahead (+z) at a pace. */
export interface Walker {
  /** One tick at `speed` m/s. */
  step(speed: number, dt: number): void
  /** The left boot carries weight now. */
  stands(): boolean
}

const TICK = 1 / 60
/** Seconds until the steps are even, and the longest anybody waits for a boot to come down. */
const SETTLE = 1.6
const LONGEST = 3
/** Ticks walked in one go before a picture may be drawn in between (the menu is up meanwhile). */
const GO = 10

/**
 * Calls `take(k)` for `k` 0..`frames`, evenly over one stride that begins as the left boot comes down (`frames` is the
 * next time it does, so 0 and `frames` are one pose but for the breath). Returns the ground one stride covers, in metres;
 * 0 when no stride could be found.
 */
export async function takeStride(w: Walker, speed: number, frames: number, take: (k: number) => void, breath?: () => Promise<void>): Promise<number> {
  let gone = 0
  const step = async (dt: number): Promise<void> => {
    if (++gone % GO === 0) await breath?.()
    w.step(speed, dt)
  }
  /** seconds until the left boot next comes down, -1 never */
  const land = async (dt: number): Promise<number> => {
    let was = true
    for (let t = dt; t < LONGEST; t += dt) {
      await step(dt)
      const now = w.stands()
      if (now && !was) return t
      was = now
    }
    return -1
  }
  for (let t = 0; t < SETTLE; t += TICK) await step(TICK)
  if ((await land(TICK)) < 0) return 0
  let seconds = 0
  const strides = 5
  for (let i = 0; i < strides; i++) {
    const t = await land(TICK)
    if (t < 0) return 0
    seconds += t / strides
  }
  // whole ticks to a picture, about as long as the game's
  const ticks = Math.max(1, Math.round(seconds / frames / TICK))
  const dt = seconds / frames / ticks
  if ((await land(dt)) < 0) return 0
  take(0)
  for (let k = 1; k <= frames; k++) {
    for (let i = 0; i < ticks; i++) await step(dt)
    take(k)
  }
  return speed * seconds
}
