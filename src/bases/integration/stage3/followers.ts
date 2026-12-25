// Who else marches in a base siege: soldiers that are seen but have no part in its rules. A feature says at its start whom
// it brings (`joinSieges`); each siege then asks before its walk-up, steps them with its own clock and draws them through
// the same crowd as everybody else, so they cost no draw call of their own.
import type { SiegeMatch } from './match.ts'
import type { Figure } from './types.ts'

export interface Followers {
  /** Those to draw now, attackers, with keys no soldier of the match has (from `FOLLOWER_KEYS` up). The same list all along. */
  readonly figures: readonly Figure[]
  /** After the match's own step, the same seconds. */
  step(dt: number): void
  info?(): Record<string, unknown>
}
/** Null: nobody for this siege. */
export type Muster = (m: SiegeMatch) => Followers | null

export const FOLLOWER_KEYS = 900_000

const musters = new Set<Muster>()

/** From now on this is asked at every siege. Returns what takes it back. */
export function joinSieges(muster: Muster): () => void {
  musters.add(muster)
  return () => void musters.delete(muster)
}

export function followersOf(m: SiegeMatch): Followers[] {
  const out: Followers[] = []
  for (const muster of musters) {
    try {
      const f = muster(m)
      if (f) out.push(f)
    } catch (e) {
      console.error('followers stay at home:', e) // (a siege is fought without them)
    }
  }
  return out
}
