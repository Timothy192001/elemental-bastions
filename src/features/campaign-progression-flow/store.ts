// The campaign's rank on this device (`localStorage`), and the base's own profile, which it raises.
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { PROFILE_KEY, saveProfile, type Profile } from '../../bases/integration/stage2/profile.ts'
import { normalizeProgress, raise, type Progress, type Rank } from './rules.ts'

export const PROGRESS_KEY = 'eb_campaign_rank_v1'
const VERSION = 1

/** What the device would not take: kept until the page closes. */
let unsaved: Progress | null = null

const stored = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null // no storage, or damaged
  }
}

/** Never throws, never writes. */
export const loadProgress = (): Progress => unsaved ?? normalizeProgress(stored(PROGRESS_KEY))

/** False if the device would not take it; it then lasts until the page closes. */
export function saveProgress(p: Progress): boolean {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ version: VERSION, ...p }))
    unsaved = null
  } catch {
    unsaved = p
  }
  return !unsaved
}

/** "New game" leaves a profile with nothing but its looks in it, and no version until it is first saved. The campaign then
 *  begins anew as well; the profile is saved at once, so that this is seen only once. */
export function newGameBegun(): boolean {
  const v = stored(PROFILE_KEY)
  if (typeof v !== 'object' || v === null || 'version' in v) return false
  saveProfile(stage2.load())
  return true
}

/** Raises the base to what the rank gives; its levels before and after. Read anew from storage, as every change of it is. */
export function raiseBase(rank: Rank): { was: Profile['levels']; now: Profile['levels'] } {
  const p = stage2.load()
  const now = raise(p.levels, rank)
  if (now !== p.levels) saveProfile({ ...p, levels: now })
  return { was: p.levels, now }
}
