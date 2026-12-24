// One damped spring, stepped by its exact solution. However long the frame, it lands where the real spring would be: it
// cannot blow up, and 30, 60 and 120 frames a second draw the same swing. Pure.

export interface Spring {
  x: number
  v: number
}

export const makeSpring = (x = 0): Spring => ({ x, v: 0 })

/** Move `s` toward `to` for `dt` seconds. `speed`: rad/s; `damp`: share of critical damping, 0 < damp < 1. */
export function stepSpring(s: Spring, to: number, speed: number, damp: number, dt: number): void {
  if (!(dt > 0)) return
  const e = s.x - to
  const zw = damp * speed
  const wd = speed * Math.sqrt(Math.max(1e-4, 1 - damp * damp))
  const fade = Math.exp(-zw * dt)
  const c = Math.cos(wd * dt) * fade
  const n = (Math.sin(wd * dt) * fade) / wd
  const v = s.v
  s.x = to + e * c + (v + zw * e) * n
  s.v = v * c - (zw * v + speed * speed * e) * n
}

/** Hold `s` between `lo` and `hi`: at its end the cloth stops, and only a speed that leads back in is kept. */
export function clampSpring(s: Spring, lo: number, hi: number): void {
  if (!Number.isFinite(s.x) || !Number.isFinite(s.v)) {
    s.x = s.v = 0
    return
  }
  if (s.x > hi) {
    s.x = hi
    if (s.v > 0) s.v = 0
  } else if (s.x < lo) {
    s.x = lo
    if (s.v < 0) s.v = 0
  }
}

/** Ease a wanted swing into its limits: nearly itself while small, never past `lo` (below 0) or `hi`. */
export function softLimit(want: number, lo: number, hi: number): number {
  const most = want < 0 ? -lo : hi
  return most <= 0 ? 0 : most * Math.tanh(want / most)
}
