// The numbers and words of siege-tactics-cannon-flow (pure): where the army forms up behind the gate, and how far a raid
// or a siege has come.

export const FLOW = {
  /** the ranks behind the gate: men in a rank, room between two (m), and how far behind its inner face the first one
   *  stands, clear of the doors, which swing inwards */
  across: 8,
  gap: 1.15,
  behind: 5.4,
  /** s between two looks at the progress */
  every: 0.2,
  /** a share this low is shown as a warning */
  low: 0.35,
} as const

export interface Spot {
  x: number
  z: number
}

/** Places for `n` men behind a gate whose inner face is at `inner`: full ranks, the first one nearest to the gate. */
export function musterSpots(n: number, inner: number): Spot[] {
  return Array.from({ length: n }, (_, i) => {
    const rank = Math.floor(i / FLOW.across)
    const inRank = Math.min(FLOW.across, n - rank * FLOW.across)
    return { x: ((i % FLOW.across) - (inRank - 1) / 2) * FLOW.gap, z: inner - FLOW.behind - rank * FLOW.gap }
  })
}

const share = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** How much of wave `n` (from 1) is beaten, 0-1, while `wave` is on or just over. `most`: the raiders this wave had at its
 *  largest, `left`: those that are left. */
export const waveDone = (n: number, wave: number, fighting: boolean, left: number, most: number): number =>
  n < wave ? 1 : n > wave ? 0 : fighting ? (most > 0 ? 1 - share(left / most) : 0) : 1

/** All of them in a row. */
export function wavesDone(waves: number, wave: number, fighting: boolean, left: number, most: number): number[] {
  return Array.from({ length: waves }, (_, i) => waveDone(i + 1, wave, fighting, left, most))
}

/** (what is there at all never reads 0%) */
export const percent = (v: number): string => `${Math.ceil(share(v) * 100 - 1e-9)}%`
