// How the city changes over from one tier to the next, on a clock from 0 to 1: the change runs outward from the
// middle. What is outgrown sinks first, the ground is laid behind it, and the new city rises out of that. Pure.

export const GROWTH = {
  /** The share of the clock the change takes to run from the middle to the farthest wall. */
  sweep: 0.62,
  /** How long after the ground is laid the first piece starts, and how long one piece takes. */
  riseDelay: 0.1,
  rise: 0.26,
  sink: 0.2,
} as const

/** When a piece starts to move; `reach` is how far out it stands, 0 the middle and 1 the farthest wall. */
export function moveStart(kind: 'rise' | 'sink', reach: number): number {
  const r = Math.min(1, Math.max(0, reach))
  return kind === 'rise' ? GROWTH.riseDelay + r * GROWTH.sweep : r * GROWTH.sweep * 0.9
}

/** How much of a piece stands above the ground, 0 to 1. */
export function standing(kind: 'rise' | 'sink', start: number, clock: number): number {
  const t = Math.min(1, Math.max(0, (clock - start) / GROWTH[kind]))
  if (kind === 'sink') return 1 - t * t * (3 - 2 * t)
  // Quick out of the ground, slow to settle.
  return 1 - (1 - t) ** 3
}

/** How far out the new ground is laid, in shares of the way to the farthest wall; past 1 once it is all there. */
export function groundFront(clock: number): number {
  return (clock / GROWTH.sweep) * 1.08
}
