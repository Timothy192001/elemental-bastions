// What a phone's processor gives up, and when (pure). `frame-budget.ts` and `performance-guard` give up pixels, shadow
// redraws and particles: that helps a graphics chip. What is left of a late frame is the processor's, and most of that is
// bodies being posed. So far-off ones move a little less often, step by step; whoever is near is never touched.

export interface LoadStep {
  /** captains past 22 m: times as long between two poses (`smooth.ts`) */
  ease: number
  /** people of the city past 26 m: posed every so many frames (`living-citizens/view.ts`) */
  every: number
}

export const LOAD = {
  /** the frame time wanted (s) */
  goal: 1 / 60,
  steps: [{ ease: 1, every: 3 }, { ease: 1.4, every: 4 }, { ease: 1.9, every: 5 }] as readonly LoadStep[],
  /** time constant of the average (s) */
  slow: 0.9,
  /** down when the average is over the goal by this factor for `downFor` s, at most one step every `rest` s */
  over: 1.25,
  downFor: 1.2,
  rest: 2,
  /** up when it is within this factor for `upFor` s; twice as long after every rise that fell back within `probe` s */
  under: 1.08,
  upFor: 6,
  probe: 8,
  upMost: 96,
  /** at the bottom for `judge` s with frames still at this share of what they were: it was not the bodies, so they get
   *  their poses back and are left alone for `settle` s */
  judge: 3,
  noGain: 0.95,
  settle: 60,
  /** the longest frame that counts (s): one stall is not a slow phone */
  longest: 0.1,
} as const

export interface Load {
  step: number
  slowT: number
  /** the frame time when the way down began */
  from: number
  overFor: number
  underFor: number
  sinceStep: number
  sinceRise: number
  upWait: number
  settled: number
}

export function newLoad(): Load {
  return { step: 0, slowT: LOAD.goal, from: LOAD.goal, overFor: 0, underFor: 0, sinceStep: LOAD.rest, sinceRise: Infinity, upWait: LOAD.upFor, settled: 0 }
}

/** One frame of `dt` seconds. True if the step changed. Changes `l` in place and makes nothing. */
export function stepLoad(l: Load, dt: number): boolean {
  if (!(dt > 0)) return false
  const t = Math.min(dt, LOAD.longest)
  l.slowT += (t - l.slowT) * (1 - Math.exp(-t / LOAD.slow))
  l.sinceStep += t
  l.sinceRise += t
  if (l.settled > 0) {
    l.settled -= t
    return false
  }
  l.overFor = l.slowT > LOAD.goal * LOAD.over ? l.overFor + t : 0
  l.underFor = l.slowT < LOAD.goal * LOAD.under ? l.underFor + t : 0
  const last = LOAD.steps.length - 1
  if (l.step === last && l.overFor > 0 && l.sinceStep >= LOAD.judge && l.slowT > l.from * LOAD.noGain) {
    l.settled = LOAD.settle
    return go(l, 0)
  }
  if (l.step < last && l.overFor >= LOAD.downFor && l.sinceStep >= LOAD.rest) {
    if (l.step === 0) l.from = l.slowT
    if (l.sinceRise < LOAD.probe) l.upWait = Math.min(LOAD.upMost, l.upWait * 2)
    return go(l, l.step + 1)
  }
  if (l.step > 0 && l.underFor >= l.upWait && l.sinceStep >= LOAD.rest) {
    l.sinceRise = 0
    return go(l, l.step - 1)
  }
  return false
}

function go(l: Load, step: number): true {
  l.step = step
  l.overFor = l.underFor = l.sinceStep = 0
  return true
}

/** Seconds to the next look for new materials: often while a screen is being built, seldom after. */
export const sweepWait = (sinceMode: number): number => (sinceMode < 5 ? 0.25 : 3)
