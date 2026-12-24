// A phone's frame budget, pure: what to give up, in which order, when frames take too long, and when to take it back.
// perf.ts feeds it every frame's time in Auto on a touch device; perf.ts, post.ts, fx.ts and earth-debris.ts obey it.
// Nothing here changes a shader or a light, so no step compiles anything: a tier switch (perf.ts) stays the last resort,
// and the picture keeps its lighting, shadows, bloom and materials all the way down.
//
//  - Particles (`share`, 0..1) follow the last few frames, within a tenth of a second: a Seismic Slam or two elements
//    meeting lasts less than a second, and by the time an average notices it is over. A burst keeps its shape with fewer,
//    slightly bigger pieces; how much of the screen one may cover (`cover`) shrinks with it, for that is what a phone pays
//    for.
//  - Steps (`BUDGET.steps`) follow about a second: the picture gets a tenth coarser, then the sun's shadows are drawn
//    every other frame, then the picture again, tenth by tenth.
//  - A rise that did not last makes the next try wait twice as long: no see-sawing (each step makes the targets anew).
//  - If the whole ladder does not make frames shorter, pixels were not the trouble: iOS in Low Power Mode shows 30 a
//    second whatever is drawn, and a slow processor does not care either. Then the picture gets its pixels back and the
//    pace it does reach becomes the goal, for a while.

export type BudgetTier = 'low' | 'medium' | 'high'

export interface BudgetStep {
  /** share of the tier's own pixel ratio */
  res: number
  /** the shadow map is drawn anew every this many frames */
  shadowEvery: number
}

export const BUDGET = {
  /** the frame time wanted (s) */
  goal: 1 / 60,
  steps: {
    low: [{ res: 1, shadowEvery: 1 }, { res: 0.9, shadowEvery: 1 }, { res: 0.8, shadowEvery: 1 }],
    medium: [{ res: 1, shadowEvery: 1 }, { res: 0.9, shadowEvery: 1 }, { res: 0.9, shadowEvery: 2 }, { res: 0.8, shadowEvery: 2 }, { res: 0.7, shadowEvery: 2 }],
    high: [{ res: 1, shadowEvery: 1 }, { res: 0.85, shadowEvery: 2 }, { res: 0.72, shadowEvery: 2 }, { res: 0.6, shadowEvery: 2 }],
  } as Record<BudgetTier, readonly BudgetStep[]>,
  /** time constants of the two averages (s) */
  fast: 0.12,
  slow: 0.9,
  /** a step down when the slow average is over the goal by this factor for `downFor` s, at most one every `rest` s */
  over: 1.2,
  downFor: 0.7,
  rest: 0.9,
  /** a step up when it is within this factor for `upFor` s; twice as long after each rise that fell back in `probe` s */
  under: 1.07,
  upFor: 6,
  probe: 8,
  upMost: 96,
  /** at the bottom for `judge` s and frames still take this share of what they did at the top: pixels are not it */
  judge: 2.5,
  noGain: 0.92,
  /** ... then the pace reached is the goal for this long (s) */
  settle: 45,
  /** particles: all of them up to this factor over the goal, `least` of them from this one on */
  easy: 1.12,
  hard: 2.1,
  least: 0.4,
  /** how fast the share falls and comes back (time constants, s) */
  shed: 0.08,
  regrow: 1.4,
  /** ... and with this many particles already alive the next ones thin out before a frame is ever late */
  crowd: { from: 420, to: 1100, least: 0.55 },
  /** longest frame that counts (s): one stall is not a slow phone */
  longest: 0.1,
} as const

export interface Budget {
  tier: BudgetTier
  step: number
  goal: number
  fastT: number
  slowT: number
  share: number
  /** the frame time at the top of the ladder, when the way down began */
  from: number
  overFor: number
  underFor: number
  sinceStep: number
  /** how long frames must be good before the next rise, and how long ago the last rise was */
  upWait: number
  sinceRise: number
  /** seconds the goal stays what the phone reaches (0: the usual goal) */
  capped: number
  /** steps taken, for the test hook */
  downs: number
  ups: number
}

export function newBudget(tier: BudgetTier): Budget {
  return { tier, step: 0, goal: BUDGET.goal, fastT: BUDGET.goal, slowT: BUDGET.goal, share: 1, from: BUDGET.goal, overFor: 0, underFor: 0, sinceStep: BUDGET.rest, upWait: BUDGET.upFor, sinceRise: Infinity, capped: 0, downs: 0, ups: 0 }
}

/** A new match: the phone is the same one, so its step stays; the load's frames are forgotten. */
export function restBudget(b: Budget): void {
  b.fastT = b.slowT = b.goal
  b.share = 1
  b.overFor = b.underFor = b.sinceStep = 0
}

/** Another tier: from the top, without what the last one taught. */
export function resetBudget(b: Budget, tier: BudgetTier): void {
  Object.assign(b, newBudget(tier), { downs: b.downs, ups: b.ups })
}

export function budgetStep(b: Budget): BudgetStep {
  const list = BUDGET.steps[b.tier]
  return list[Math.min(b.step, list.length - 1)]
}

/** Every step is taken, or none would help: only another tier can do more. */
export function budgetSpent(b: Budget): boolean {
  return b.capped > 0 || b.step >= BUDGET.steps[b.tier].length - 1
}

/** The share of a burst drawn at this frame time. */
export function shareFor(frame: number, goal: number): number {
  const x = (frame / goal - BUDGET.easy) / (BUDGET.hard - BUDGET.easy)
  return 1 - (1 - BUDGET.least) * Math.min(1, Math.max(0, x))
}

/** ... and with this many alive already. */
export function crowdShare(live: number): number {
  const c = BUDGET.crowd
  return 1 - (1 - c.least) * Math.min(1, Math.max(0, (live - c.from) / (c.to - c.from)))
}

/** One frame of `dt` s. True when the step changed (the caller sizes the picture anew). */
export function stepBudget(b: Budget, dt: number): boolean {
  if (!(dt > 0)) return false
  const t = Math.min(dt, BUDGET.longest)
  b.fastT += (t - b.fastT) * (1 - Math.exp(-t / BUDGET.fast))
  b.slowT += (t - b.slowT) * (1 - Math.exp(-t / BUDGET.slow))
  const want = shareFor(b.fastT, b.goal)
  b.share += (want - b.share) * (1 - Math.exp(-t / (want < b.share ? BUDGET.shed : BUDGET.regrow)))

  b.sinceStep += t
  b.sinceRise += t
  if (b.capped > 0 && (b.capped -= t) <= 0) {
    // (try for the full pace again)
    b.capped = 0
    b.goal = BUDGET.goal
  }
  const last = BUDGET.steps[b.tier].length - 1
  // (a burst that is over by now does not count, though the slow average still remembers it)
  b.overFor = b.slowT > b.goal * BUDGET.over && b.fastT > b.goal * BUDGET.over ? b.overFor + t : 0
  b.underFor = b.slowT < b.goal * BUDGET.under ? b.underFor + t : 0

  if (b.step === last && b.overFor > 0 && b.sinceStep >= BUDGET.judge && b.slowT > b.from * BUDGET.noGain) {
    b.step = 0
    b.goal = b.slowT
    b.capped = BUDGET.settle
    b.sinceStep = b.overFor = b.underFor = 0
    return true
  }
  if (b.sinceStep < BUDGET.rest) return false
  if (b.overFor >= BUDGET.downFor && b.step < last) {
    if (b.step === 0) b.from = b.fastT
    if (b.sinceRise < BUDGET.probe) b.upWait = Math.min(BUDGET.upMost, b.upWait * 2)
    b.step++
    b.downs++
    // (this step is judged by its own frames, not by the last one's still in the average)
    b.slowT = b.goal
    b.sinceStep = b.overFor = b.underFor = 0
    b.sinceRise = Infinity
    return true
  }
  if (b.underFor >= b.upWait && b.step > 0) {
    b.step--
    b.ups++
    b.sinceStep = b.sinceRise = b.overFor = b.underFor = 0
    return true
  }
  return false
}

/**
 * What the particle pools read (one for the page, like the pools' shared textures). `share`: of the particles asked for,
 * how many are made; `grow`: how much bigger those are; `cover`: how much of the usual biggest size one may have.
 */
export const LOAD_SHED = { share: 1, grow: 1, cover: 1, live: 0 }

export function shed(share: number): void {
  LOAD_SHED.share = share
  LOAD_SHED.grow = Math.pow(share, -0.22)
  LOAD_SHED.cover = 0.6 + 0.4 * share
}

/** Whether the next particle of a pool is made: `owed` runs on from call to call, so any share thins evenly. */
export function thin(owed: number): { make: boolean; owed: number } {
  const v = owed + LOAD_SHED.share
  return v >= 0.999 ? { make: true, owed: Math.max(0, v - 1) } : { make: false, owed: v }
}

/** Frame times in one line: average, the slow ends and how many were late. */
export interface FrameStats {
  frames: number
  fps: number
  p50: number
  p95: number
  p99: number
  worst: number
  /** share of frames over 20 ms, and over 34 */
  late: number
  veryLate: number
}

export function frameStats(times: ArrayLike<number>): FrameStats {
  const ms = Array.from(times, (t) => t * 1000).sort((a, b) => a - b)
  const n = ms.length
  if (!n) return { frames: 0, fps: 0, p50: 0, p95: 0, p99: 0, worst: 0, late: 0, veryLate: 0 }
  const at = (q: number): number => +ms[Math.min(n - 1, Math.floor(q * n))].toFixed(2)
  const over = (m: number): number => +(ms.filter((t) => t > m).length / n).toFixed(3)
  return { frames: n, fps: +((n * 1000) / ms.reduce((a, b) => a + b, 0)).toFixed(1), p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: +ms[n - 1].toFixed(2), late: over(20), veryLate: over(34) }
}
