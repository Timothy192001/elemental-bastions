// Which cannons a player has upgraded, one arsenal a faction, and buying the next tier with the base's gold. The gold is in
// the base's own profile; the arsenal has an entry of its own beside it, so neither has to know the other.
import { baseLevel, loadProfile, saveProfile } from '../../bases/integration/stage2/profile.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { normalizeArsenal, upgradeCannon, type Arsenal } from '../../bases/city-expansion/cannon-upgrades/cannonRules.ts'
import { MOUNTS, MOUNT_IDS, refusalText, tierName, tierOf } from './tiers.ts'

export const CANNONS_KEY = 'elemental-bases-cannons-v1'

/** Everything stored, made safe. Never throws. */
function readAll(): Record<FactionId, Arsenal> {
  let raw: unknown = null
  try {
    raw = JSON.parse(localStorage.getItem(CANNONS_KEY) ?? 'null')
  } catch {
    /* no storage, or damaged: every cannon is the city's own */
  }
  const of = (raw as { arsenals?: Record<string, unknown> } | null)?.arsenals
  return Object.fromEntries(FACTION_IDS.map((f) => [f, normalizeArsenal(of?.[f], f, MOUNT_IDS)])) as Record<FactionId, Arsenal>
}

function write(all: Record<FactionId, Arsenal>): boolean {
  try {
    localStorage.setItem(CANNONS_KEY, JSON.stringify({ version: 1, arsenals: all }))
    return true
  } catch {
    return false
  }
}

export const loadArsenal = (f: FactionId): Arsenal => readAll()[f]

export interface Purse {
  gold: number
  level: number
}

export function readPurse(now = Date.now()): Purse {
  const p = loadProfile(now)
  return { gold: p.wallet.gold, level: baseLevel(p) }
}

export interface Bought {
  ok: boolean
  /** a line for the player */
  text: string
}

/** Paid and built, or nothing changes. Both are read anew, so a second open page cannot spend the same gold. */
export function buyTier(f: FactionId, id: string, now = Date.now()): Bought {
  const all = readAll()
  const p = loadProfile(now)
  const r = upgradeCannon(all[f], id, p.wallet, baseLevel(p))
  if (!r.ok) return { ok: false, text: `${refusalText(r.refused)}.` }
  if (!write({ ...all, [f]: r.arsenal })) return { ok: false, text: 'This device does not keep saves, so nothing was bought.' }
  if (!saveProfile({ ...p, wallet: r.wallet })) {
    // (what was not paid for is not built)
    write(all)
    saveProfile(p)
    return { ok: false, text: 'This device could not save it, so nothing was bought.' }
  }
  const { name } = MOUNTS.find((m) => m.id === id)!
  return { ok: true, text: `${name}: ${tierName(tierOf(r.arsenal, id))} mounted. It stands on the wall when you defend.` }
}
