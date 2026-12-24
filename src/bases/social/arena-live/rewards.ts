// What a live duel pays. Pure. The points are the arena doors' own (`arena-gate`), at Medium: a person is no easier.
import { arenaReward, type ArenaOutcome } from '../../arena-gate/index.ts'
import type { LaneResult, LiveSize, Winner } from './messages.ts'

export const LIVE_PAY = {
  level: 'samurai',
  /** Matches a day that pay against the same person; the rest are for fun. */
  perFoe: 5,
} as const

/** Whose match it was: most duels won, then most rounds; otherwise nobody's. */
export function teamWinner(lanes: readonly LaneResult[]): Winner {
  let duels = 0
  let rounds = 0
  for (const l of lanes) {
    duels += l.w === 2 ? 0 : l.w === 0 ? 1 : -1
    rounds += l.wins[0] - l.wins[1]
  }
  const d = duels || rounds
  return d > 0 ? 0 : d < 0 ? 1 : 2
}

/** Paid matches today, by foe. Plain JSON, for a save. */
export interface LiveLedger {
  day: string
  foes: Record<string, number>
}

export const newLedger = (): LiveLedger => ({ day: '', foes: {} })

export function normalizeLedger(v: unknown): LiveLedger {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Partial<LiveLedger>
  const foes = typeof o.foes === 'object' && o.foes !== null ? Object.entries(o.foes) : []
  return { day: typeof o.day === 'string' ? o.day : '', foes: Object.fromEntries(foes.filter(([, n]) => Number.isInteger(n) && n > 0)) }
}

export interface LiveReward {
  matchId: string
  size: LiveSize
  outcome: Exclude<ArenaOutcome, 'left'>
  /** Skill Points; 0 once the day's paid matches against one of these foes are used up. */
  points: number
  capped: boolean
  /** The same match in the words of hero mastery's `award()` (EB 2.3). A bank uses this or `points`, not both. */
  activity: { kind: 'duel'; size: LiveSize; foeLevel: number; won: boolean }
}

export function payLive(
  ledger: LiveLedger, day: string,
  m: { matchId: string; size: LiveSize; outcome: LiveReward['outcome']; foes: readonly { id: string; level?: number }[] },
): { ledger: LiveLedger; reward: LiveReward } {
  const foes = new Map(ledger.day === day ? Object.entries(ledger.foes) : [])
  const capped = m.foes.some((f) => (foes.get(f.id) ?? 0) >= LIVE_PAY.perFoe)
  if (!capped) for (const f of m.foes) foes.set(f.id, (foes.get(f.id) ?? 0) + 1)
  const levels = m.foes.map((f) => Math.max(1, Math.min(50, Math.round(f.level ?? 1) || 1)))
  const foeLevel = Math.round(levels.reduce((a, b) => a + b, 0) / Math.max(1, levels.length))
  return {
    ledger: { day, foes: Object.fromEntries(foes) },
    reward: {
      matchId: m.matchId, size: m.size, outcome: m.outcome, capped, points: capped ? 0 : arenaReward(m.size, LIVE_PAY.level)[m.outcome],
      activity: { kind: 'duel', size: m.size, foeLevel, won: m.outcome === 'win' },
    },
  }
}
