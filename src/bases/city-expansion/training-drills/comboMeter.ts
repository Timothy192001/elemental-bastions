// The combo meter (pure): hits in a row raise what each one scores; a miss starts it over. The grade looks only at how
// well the beats were met, so a single slip early on costs the same as one late. Tests in training-drills.test.ts.
import { DRILL, isHit, type Judgement, type Verdict } from './drillSequence.ts'

export const METER = {
  points: { perfect: 100, good: DRILL.goodShare * 100 },
  /** this many in a row, and every hit scores so many times as much */
  tiers: [{ from: 0, times: 1 }, { from: 5, times: 2 }, { from: 10, times: 3 }, { from: 15, times: 4 }],
  /** the least share of a perfect run for each grade */
  grades: [['S', 0.9], ['A', 0.75], ['B', 0.55], ['C', 0.3]],
} as const

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D'
export const GRADES: readonly Grade[] = ['D', 'C', 'B', 'A', 'S']

export interface ComboMeter {
  streak: number
  best: number
  score: number
  counts: Record<Verdict, number>
  /** all the seconds off the beat of the presses that hit */
  off: number
}

export const newMeter = (): ComboMeter => ({ streak: 0, best: 0, score: 0, counts: { perfect: 0, good: 0, early: 0, late: 0, wrong: 0, lost: 0 }, off: 0 })

const tierOf = (streak: number): number => METER.tiers.reduce((n, t, i) => (streak >= t.from ? i : n), 0)

/** How many times its points a hit scores with this many in a row (itself counted). */
export const timesFor = (streak: number): number => METER.tiers[tierOf(streak)].times

/** How far the meter has filled towards the next step (0..1; 1 at the top). */
export function meterFill(streak: number): number {
  const i = tierOf(streak)
  const next = METER.tiers[i + 1]
  return next ? (streak - METER.tiers[i].from) / (next.from - METER.tiers[i].from) : 1
}

/** Counts one judgement; gives the points it was worth. */
export function meterTake(m: ComboMeter, j: Judgement): number {
  m.counts[j.verdict]++
  if (!isHit(j.verdict)) {
    m.streak = 0
    return 0
  }
  m.streak++
  m.best = Math.max(m.best, m.streak)
  m.off += j.off
  const points = METER.points[j.verdict as 'perfect' | 'good'] * timesFor(m.streak)
  m.score += points
  return points
}

export interface DrillResult {
  score: number
  grade: Grade
  /** share of a perfect run, 0..1 */
  accuracy: number
  perfect: number
  good: number
  missed: number
  best: number
  /** seconds off the beat on average, of the presses that hit: below 0 = a little soon */
  off: number
}

export function gradeOf(accuracy: number): Grade {
  for (const [g, least] of METER.grades) if (accuracy >= least - 1e-9) return g
  return 'D'
}

export function resultOf(m: ComboMeter, beats: number): DrillResult {
  const { perfect, good } = m.counts
  const accuracy = beats > 0 ? (perfect + good * DRILL.goodShare) / beats : 0
  const hits = perfect + good
  return { score: m.score, grade: gradeOf(accuracy), accuracy, perfect, good, missed: beats - hits, best: m.best, off: hits ? m.off / hits : 0 }
}
