// What is kept on the device. Everything earned is in the base's own profile (`elemental-bases-progress-v1`), which has
// a version, is made safe field by field when read, and has a second copy that repairs it (stage4/keep.ts). Here is the
// one way to change it, and the report that waits for the way home: a page closed on the end screen still tells it.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { loadProfile, saveProfile, type Profile } from '../../bases/integration/stage2/profile.ts'
import { settleTime } from '../../bases/integration/stage2/rules.ts'
import { HOLDINGS, type Holdings } from './rules.ts'

/** Reads the profile anew, changes it and keeps it whole. False if the device would not store it (it then lasts until the
 *  page closes) or if nothing changed. */
export function changeProfile(by: (p: Profile) => Profile): boolean {
  const now = Date.now()
  const was = settleTime(loadProfile(now), now)
  const next = by(was)
  return next !== was && saveProfile(next)
}

export const REPORT_KEY = 'eb_loop_report_v1'
export const REPORT_VERSION = 1

export interface Report {
  faction: FactionId
  title: string
  gained: Holdings
}

/** The device's own answer to a full or closed storage. */
let unsaved: Report | null = null

/** A stored report, or null for anything that is none: a newer version's too, for nothing is lost with it but a line. */
export function readReport(text: string | null): Report | null {
  try {
    const v = JSON.parse(text ?? 'null') as { version?: unknown; faction?: unknown; title?: unknown; gained?: Record<string, unknown> } | null
    if (v?.version !== REPORT_VERSION || typeof v.title !== 'string' || !FACTION_IDS.includes(v.faction as FactionId)) return null
    const gained = Object.fromEntries(HOLDINGS.map((k) => [k, Number.isSafeInteger(v.gained?.[k]) ? v.gained![k] : 0])) as Holdings
    return { faction: v.faction as FactionId, title: v.title.slice(0, 60), gained }
  } catch {
    return null
  }
}

export function loadReport(): Report | null {
  if (unsaved) return unsaved
  try {
    return readReport(localStorage.getItem(REPORT_KEY))
  } catch {
    return null
  }
}

/** Adds to a report nobody has seen yet (a rematch); null takes it away. */
export function keepReport(r: Report | null): void {
  const was = r && loadReport()
  if (r && was?.faction === r.faction) {
    const { gained } = r
    r = { ...r, gained: Object.fromEntries(HOLDINGS.map((k) => [k, was.gained[k] + gained[k]])) as Holdings }
  }
  unsaved = null
  try {
    if (!r) return localStorage.removeItem(REPORT_KEY)
    localStorage.setItem(REPORT_KEY, JSON.stringify({ version: REPORT_VERSION, ...r }))
  } catch {
    unsaved = r
  }
}
