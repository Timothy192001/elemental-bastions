// Frame pacing (Tim, 13 Dec: "make the graphics look super fluid"), pure. The browser's frame timestamps jitter
// (a 60 Hz phone reports 15.8, 17.4, 16.1 ms ... for frames the screen shows exactly 16.7 ms apart), and moving the
// world by that raw time makes everything shiver a little even at a full frame rate. Here the display's refresh
// interval is learned from recent frames, each frame's time is snapped to a whole number of refreshes (1 for a
// normal frame, 2 for a dropped one), and the difference is carried to the next frames so the game clock never
// drifts from the real one. Anything that does not look like a steady display (a long stall, a tab coming back, a
// screen with no steady rate) passes through unchanged.

export const PACE = {
  /** frames kept to learn the refresh interval */
  window: 24,
  /** refresh intervals we trust (s): 30 to 240 Hz */
  minRefresh: 1 / 240,
  maxRefresh: 1 / 30,
  /** a frame snaps when within this share of a whole number of refreshes */
  tolerance: 0.3,
  /** most refreshes one frame may snap to; longer frames pass through raw */
  maxSnap: 4,
  /** the carried difference is kept within this many refreshes (a jump past it is dropped, not paid back) */
  maxDebt: 1,
  /** a learned interval needs this share of the window to agree with it, within `agreeTol` of a whole number of refreshes */
  agree: 0.6,
  agreeTol: 0.15,
}

export interface Pacer {
  /** the last frames' raw times (s), a ring */
  hist: number[]
  at: number
  /** the learned refresh interval (s), 0 until learned */
  refresh: number
  /** raw time not yet handed out (s; may be negative) */
  debt: number
}

export function newPacer(): Pacer {
  return { hist: [], at: 0, refresh: 0, debt: 0 }
}

/** The refresh interval from recent frames: the median of the frames that look like single refreshes, if enough agree. */
export function learnRefresh(hist: readonly number[]): number {
  const ok = hist.filter((t) => t >= PACE.minRefresh * (1 - PACE.tolerance) && t <= PACE.maxRefresh * (1 + PACE.tolerance))
  if (ok.length < PACE.window / 2) return 0
  const sorted = [...ok].sort((a, b) => a - b)
  // the most common frame is the refresh: start from the median (dropped frames sit well above it), then average
  // the frames near it, since a timestamp's jitter cancels out between neighbouring frames
  const mid = sorted[Math.floor(sorted.length / 2)]
  let sum = 0
  let n = 0
  for (const t of sorted) {
    if (Math.abs(t - mid) <= mid * PACE.tolerance) {
      sum += t
      n++
    }
  }
  const r = n ? sum / n : 0
  if (r < PACE.minRefresh || r > PACE.maxRefresh) return 0
  let agree = 0
  for (const t of hist) {
    const n = Math.round(t / r)
    if (n >= 1 && n <= PACE.maxSnap && Math.abs(t - n * r) <= r * PACE.agreeTol) agree++
  }
  return agree >= hist.length * PACE.agree ? r : 0
}

/** The paced time step for a frame that took `raw` seconds. */
export function paceFrame(p: Pacer, raw: number): number {
  if (!(raw > 0)) return 0
  if (p.hist.length < PACE.window) p.hist.push(raw)
  else p.hist[p.at] = raw
  p.at = (p.at + 1) % PACE.window
  if (p.at === 0 || p.refresh === 0) p.refresh = learnRefresh(p.hist)
  const r = p.refresh
  if (!r) {
    p.debt = 0
    return raw
  }
  const want = raw + p.debt
  const n = Math.round(want / r)
  if (n < 1 || n > PACE.maxSnap || Math.abs(want - n * r) > r * PACE.tolerance) {
    // not a steady frame (a stall, a hiccup the snap cannot hide): hand out the raw time, forget the debt
    p.debt = 0
    return raw
  }
  const out = n * r
  p.debt = Math.max(-r * PACE.maxDebt, Math.min(r * PACE.maxDebt, want - out))
  return out
}
