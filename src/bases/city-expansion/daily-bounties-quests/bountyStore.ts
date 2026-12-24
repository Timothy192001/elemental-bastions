// The board on this device (localStorage `elemental-bases-bounties-v1`), and the three things done with it: read,
// report, claim. It is read again every time, so a second open page neither loses progress nor collects twice.
import { bountyById, dayKey, type BountyDef, type BountyReward } from './bountyGenerator.ts'
import { EMPTY_BOARD, addProgress, claimable, markClaimed, normalizeBoard, rollBoard, type BountyReport, type BountyState } from './bountyRules.ts'

export const BOUNTIES_KEY = 'elemental-bases-bounties-v1'

/** Where rewards go. `basePurse.ts` is the player's real one. */
export interface BountyPurse {
  /** Gold the vault still has room for. */
  room(): number
  /** Pays all of it, or nothing and says false. */
  pay(reward: Readonly<BountyReward>, reason: string): boolean
}

export type ClaimResult =
  | { ok: true; reward: Readonly<BountyReward> }
  | { ok: false; why: 'nothing' | 'vault-full' | 'not-paid' }

/** What the device would not store: kept until the page closes. */
let unsaved: BountyState | null = null
const heard = new Set<() => void>()

function load(): BountyState {
  if (unsaved) return unsaved
  try {
    return normalizeBoard(JSON.parse(localStorage.getItem(BOUNTIES_KEY) ?? 'null'))
  } catch {
    return EMPTY_BOARD
  }
}

function save(s: BountyState): void {
  try {
    localStorage.setItem(BOUNTIES_KEY, JSON.stringify(s))
    unsaved = null
  } catch {
    unsaved = s
  }
  for (const f of heard) f()
}

/** The board as it is now: today's bounties, laid out if the day is new. Writes nothing. */
export const readBounties = (now = new Date()): BountyState => rollBoard(load(), dayKey(now))

/** Told after every change made on this page. Returns the way to stop. */
export function onBounties(f: () => void): () => void {
  heard.add(f)
  return () => void heard.delete(f)
}

/** Something that may count happened. Returns the bounties it finished, to say so on screen. */
export function reportBounties(reports: readonly BountyReport[], now = new Date()): BountyDef[] {
  if (!reports.length) return []
  const was = readBounties(now)
  const { state, met } = addProgress(was, reports)
  if (state !== was) save(state)
  return met
}

/** Collects a finished bounty (`BountyView.key`). It is marked first and paid second, so it can never pay twice. */
export function claimBounty(key: string, purse: BountyPurse, now = new Date()): ClaimResult {
  const was = readBounties(now)
  const entry = claimable(was, key)
  const def = entry && bountyById(entry.id)
  if (!def) return { ok: false, why: 'nothing' }
  if (purse.room() < def.reward.gold) return { ok: false, why: 'vault-full' }
  save(markClaimed(was, key))
  if (purse.pay(def.reward, 'Daily bounty')) return { ok: true, reward: def.reward }
  save(was)
  return { ok: false, why: 'not-paid' }
}
