// What a drill pays, and what the yard remembers (pure but for the last part, which keeps it on this device). Practice
// pays gold and essence by its grade up to a daily allowance: enough to be worth a visit, never a way round a siege.
// Tests in training-drills.test.ts.
import { FACTION_IDS, type FactionId, type Resources } from '../../core/index.ts'
import { GRADES, type DrillResult, type Grade } from './comboMeter.ts'
import { DRILL_IDS, DRILL_LEVELS, type DrillId, type DrillLevel } from './drillSequence.ts'

export const DRILL_PAY = {
  grade: { S: { gold: 24, essence: 4 }, A: { gold: 18, essence: 3 }, B: { gold: 12, essence: 2 }, C: { gold: 6, essence: 1 }, D: { gold: 0, essence: 0 } } as Readonly<Record<Grade, Resources>>,
  level: { novice: 1, adept: 1.25, master: 1.5 } as Readonly<Record<DrillLevel, number>>,
  /** the most the yard pays in a day, all drills and factions together (two Arena wins, about) */
  day: { gold: 90, essence: 12 } as Readonly<Resources>,
} as const

export const DRILLS_KEY = 'elemental-bases-drills-v1'

export interface Best {
  score: number
  grade: Grade
}

type BestKey = `${FactionId}.${DrillId}.${DrillLevel}`
export const bestKey = (f: FactionId, d: DrillId, l: DrillLevel): BestKey => `${f}.${d}.${l}`

export interface DrillLog {
  best: Readonly<Partial<Record<BestKey, Best>>>
  /** the player's own date (YYYY-MM-DD) the allowance below was used on */
  day: string
  paid: Readonly<Resources>
}

export const newLog = (day = ''): DrillLog => ({ best: {}, day, paid: { gold: 0, essence: 0 } })

/** The date where the player is. */
export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The log on `day`: a new day has a new allowance; a clock set back has not. */
export function onDay(log: DrillLog, day: string): DrillLog {
  if (day === log.day) return log
  return day > log.day ? { ...log, day, paid: { gold: 0, essence: 0 } } : { ...log, day }
}

/** What is left of the day's allowance. */
export const allowance = (log: DrillLog): Resources => ({
  gold: Math.max(0, DRILL_PAY.day.gold - log.paid.gold), essence: Math.max(0, DRILL_PAY.day.essence - log.paid.essence),
})

/** What a grade is worth, before the allowance. */
export function drillPay(grade: Grade, level: DrillLevel): Resources {
  const k = DRILL_PAY.level[level]
  const { gold, essence } = DRILL_PAY.grade[grade]
  return { gold: Math.round(gold * k), essence: Math.round(essence * k) }
}

/** ... and what of it is still paid today. */
export function payable(log: DrillLog, grade: Grade, level: DrillLevel): Resources {
  const left = allowance(log)
  const full = drillPay(grade, level)
  return { gold: Math.min(left.gold, full.gold), essence: Math.min(left.essence, full.essence) }
}

/** The allowance after `added` really went into the vault (what found no room there is not used up). */
export const usePay = (log: DrillLog, added: Readonly<Resources>): DrillLog => ({
  ...log, paid: { gold: log.paid.gold + added.gold, essence: log.paid.essence + added.essence },
})

/** Keeps the result if it is the best score so far. */
export function keepBest(log: DrillLog, key: BestKey, r: Pick<DrillResult, 'score' | 'grade'>): { log: DrillLog; record: boolean } {
  if (r.score <= (log.best[key]?.score ?? 0)) return { log, record: false }
  return { log: { ...log, best: { ...log.best, [key]: { score: r.score, grade: r.grade } } }, record: true }
}

// ---- on this device ----

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})
const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1e9, Math.max(0, Math.floor(v))) : 0)

export function normalizeLog(value: unknown): DrillLog {
  const v = record(value)
  const paid = record(v.paid)
  const raw = record(v.best)
  const best: Partial<Record<BestKey, Best>> = {}
  for (const f of FACTION_IDS) for (const d of DRILL_IDS) for (const l of DRILL_LEVELS) {
    const key = bestKey(f, d, l)
    const b = record(raw[key])
    const score = whole(b.score)
    if (score > 0) best[key] = { score, grade: GRADES.find((g) => g === b.grade) ?? 'D' }
  }
  return {
    best,
    day: typeof v.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(v.day) ? v.day : '',
    paid: { gold: whole(paid.gold), essence: whole(paid.essence) },
  }
}

/** The last log the device would not store: kept until the page closes. */
let unsaved: DrillLog | null = null

/** Never throws. */
export function loadLog(): DrillLog {
  if (unsaved) return unsaved
  try {
    return normalizeLog(JSON.parse(localStorage.getItem(DRILLS_KEY) ?? 'null'))
  } catch {
    return newLog()
  }
}

/** False if the device would not take it. */
export function saveLog(log: DrillLog): boolean {
  try {
    localStorage.setItem(DRILLS_KEY, JSON.stringify({ version: 1, ...log }))
    unsaved = null
  } catch {
    unsaved = log
  }
  return unsaved === null
}
