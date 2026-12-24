// The medals won in the Dojo Trials, kept on this device, and the Mastery Coins they pay (the one wallet of
// src/progression, which the shop spends from). Every medal pays once, ever: practice is no way round a match.
import { readProgression, saveProgression } from '../../progression/store.ts'
import { MEDALS, TRIAL_IDS, medalFor, type Medal, type Result, type TrialId } from './trials.ts'

export const MEDALS_KEY = 'eb_dojo_trials_v1'

/** What each medal pays the first time. A better one won at once pays those under it too. */
export const MEDAL_COINS: Readonly<Record<Medal, number>> = { bronze: 10, silver: 15, gold: 25 }

export interface TrialRecord {
  best: number
  medal: Medal | null
}
export type Records = Readonly<Record<TrialId, TrialRecord>>

const rank = (m: Medal | null): number => (m ? MEDALS.indexOf(m) + 1 : 0)

/** Coins from the medal somebody has to the one they won now. */
export const coinsFor = (had: Medal | null, won: Medal | null): number =>
  MEDALS.slice(rank(had), Math.max(rank(had), rank(won))).reduce((n, m) => n + MEDAL_COINS[m], 0)

/** Whatever the device holds, made safe. */
export function normalizeRecords(value: unknown): Records {
  const o = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const one = (id: TrialId): TrialRecord => {
    const r = (typeof o[id] === 'object' && o[id] !== null ? o[id] : {}) as Record<string, unknown>
    const best = typeof r.best === 'number' && Number.isFinite(r.best) ? Math.min(1000, Math.max(0, Math.round(r.best))) : 0
    const kept = MEDALS.find((m) => m === r.medal) ?? null
    const due = medalFor(best)
    // (a medal once won stays, also if the scores for them change)
    return { best, medal: rank(kept) >= rank(due) ? kept : due }
  }
  return Object.fromEntries(TRIAL_IDS.map((id) => [id, one(id)])) as Record<TrialId, TrialRecord>
}

/** What the device would not store: kept until the page closes, so that no medal pays twice. */
let unsaved: Records | null = null

/** Never throws. */
export function loadRecords(): Records {
  if (unsaved) return unsaved
  try {
    return normalizeRecords(JSON.parse(localStorage.getItem(MEDALS_KEY) ?? 'null'))
  } catch {
    return normalizeRecords(null)
  }
}

function saveRecords(r: Records): void {
  try {
    localStorage.setItem(MEDALS_KEY, JSON.stringify(r))
    unsaved = null
  } catch {
    unsaved = r
  }
}

export interface Award {
  coins: number
  /** a better score than ever before */
  record: boolean
  /** a better medal than ever before */
  medal: boolean
}

/** Keeps a result and pays what it earned. */
export function award(trial: TrialId, r: Result): Award {
  const all = loadRecords()
  const was = all[trial]
  const coins = coinsFor(was.medal, r.medal)
  const medal = rank(r.medal) > rank(was.medal)
  const record = r.score > was.best
  if (record || medal) saveRecords({ ...all, [trial]: { best: Math.max(was.best, r.score), medal: medal ? r.medal : was.medal } })
  if (coins > 0) {
    const p = readProgression()
    saveProgression({ ...p, coins: p.coins + coins })
  }
  return { coins, record, medal }
}
