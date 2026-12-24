// The board's state and what changes it (pure): a new day, progress, a claim. bountyStore.ts keeps it.
import type { FactionId } from '../../core/index.ts'
import { bountiesFor, bountyById, dayNumber, isDay, type BountyDef, type BountyMetric } from './bountyGenerator.ts'

export interface BountyEntry {
  /** The date it was on the board for. */
  day: string
  id: string
  n: number
  claimed: boolean
}

export interface BountyState {
  v: 1
  day: string
  today: readonly BountyEntry[]
  /** Finished on an earlier day and not collected yet: nobody loses a reward to midnight or a full vault. */
  owed: readonly BountyEntry[]
}

/** Something that counts, as a match tells it. */
export interface BountyReport {
  metric: BountyMetric
  n: number
  /** The factions of both sides, where that matters. */
  factions?: readonly FactionId[]
}

export const BOARD = {
  /** The oldest fall off after this many. */
  owed: 6,
  /** A stored date this many days ahead was a wrong clock, not a trip across time zones. */
  ahead: 2,
} as const

export const EMPTY_BOARD: BountyState = { v: 1, day: '', today: [], owed: [] }

const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0)
const goalOf = (id: string): number => bountyById(id)?.goal ?? 0
export const isDone = (e: BountyEntry): boolean => e.n >= goalOf(e.id)
export const entryKey = (e: Pick<BountyEntry, 'day' | 'id'>): string => `${e.day}:${e.id}`

const entries = (v: unknown): BountyEntry[] =>
  (Array.isArray(v) ? v : []).flatMap((x: unknown) => {
    const o = (x ?? {}) as Record<string, unknown>
    const def = bountyById(o.id)
    return def && isDay(o.day) ? [{ day: o.day, id: def.id, n: Math.min(def.goal, whole(o.n)), claimed: o.claimed === true }] : []
  })

/** Whatever was stored, made safe. A board that does not match its date is laid out again with what fits kept. */
export function normalizeBoard(raw: unknown): BountyState {
  const o = (raw !== null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (!isDay(o.day)) return EMPTY_BOARD
  const day = o.day
  const had = entries(o.today)
  const seen = new Set<string>()
  const owed = entries(o.owed).filter((e) => e.day < day && isDone(e) && !e.claimed && !seen.has(entryKey(e)) && seen.add(entryKey(e)))
  return {
    v: 1, day,
    today: bountiesFor(day).map((b) => had.find((e) => e.id === b.id && e.day === day) ?? { day, id: b.id, n: 0, claimed: false }),
    owed: owed.slice(-BOARD.owed),
  }
}

/** The board on `day`. The same object if nothing changed. A clock set back a little does not deal the day again. */
export function rollBoard(s: BountyState, day: string): BountyState {
  if (s.day) {
    const ahead = dayNumber(s.day) - dayNumber(day)
    if (ahead === 0 || (ahead > 0 && ahead <= BOARD.ahead)) return s
  }
  const left = s.today.filter((e) => isDone(e) && !e.claimed)
  return {
    v: 1, day,
    today: bountiesFor(day).map((b) => ({ day, id: b.id, n: 0, claimed: false })),
    owed: [...s.owed, ...left].slice(-BOARD.owed),
  }
}

const counts = (def: BountyDef, r: BountyReport): boolean => def.metric === r.metric && (!def.faction || !!r.factions?.includes(def.faction))

/** Adds what happened to today's bounties. `met`: those this finished. The same state if none of them counts it. */
export function addProgress(s: BountyState, reports: readonly BountyReport[]): { state: BountyState; met: BountyDef[] } {
  const met: BountyDef[] = []
  let changed = false
  const today = s.today.map((e) => {
    const def = bountyById(e.id)
    if (!def || e.claimed || isDone(e)) return e
    const more = reports.reduce((n, r) => n + (counts(def, r) ? whole(r.n) : 0), 0)
    if (!more) return e
    changed = true
    const n = Math.min(def.goal, e.n + more)
    if (n >= def.goal) met.push(def)
    return { ...e, n }
  })
  return { state: changed ? { ...s, today } : s, met }
}

/** The finished, uncollected entry of this key. */
export const claimable = (s: BountyState, key: string): BountyEntry | null =>
  [...s.owed, ...s.today].find((e) => entryKey(e) === key && isDone(e) && !e.claimed) ?? null

/** Marks it collected; the same state if there is nothing to collect. The caller pays. */
export function markClaimed(s: BountyState, key: string): BountyState {
  if (!claimable(s, key)) return s
  return {
    ...s,
    today: s.today.map((e) => (entryKey(e) === key ? { ...e, claimed: true } : e)),
    owed: s.owed.filter((e) => entryKey(e) !== key),
  }
}

export interface BountyView {
  key: string
  def: BountyDef
  n: number
  state: 'open' | 'done' | 'claimed'
  owed: boolean
}

export function boardViews(s: BountyState): BountyView[] {
  const view = (e: BountyEntry, owed: boolean): BountyView[] => {
    const def = bountyById(e.id)
    return def ? [{ key: entryKey(e), def, n: e.n, state: e.claimed ? 'claimed' : isDone(e) ? 'done' : 'open', owed }] : []
  }
  return [...s.today.flatMap((e) => view(e, false)), ...s.owed.flatMap((e) => view(e, true))]
}
