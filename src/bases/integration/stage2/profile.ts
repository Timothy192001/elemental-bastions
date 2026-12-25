// What Stage 2 keeps of a player: purse, buildings, hero mastery, skills, army, gear, looks and trophies, in one
// localStorage entry, so a purchase is stored whole or not at all. The rules (a fresh profile, making a stored one safe)
// are pure; loadProfile / saveProfile are the only I/O. The older bases save keeps the faction and gets a copy of the
// purse and the levels. Tests in stage2.test.ts.
import { ROSTER, TROOP_ROLES, TROOP_TIERS, newRoster, troopCounts, type ArmyRoster, type TroopCounts } from '../../army/roster/index.ts'
import { normalizeGear, type Loadout, type OwnedGear } from '../../blacksmith/crafting/index.ts'
import { normalizeItems, type ForgedItems } from '../../blacksmith/index.ts'
import { FACTION_IDS, clamp, type FactionId } from '../../core/index.ts'
import { BUILDING_IDS, MAX_LEVEL, MIN_LEVEL, starterLevels, type BuildingLevels } from '../../economy/upgrades/index.ts'
import { newWallet, normalizeWallet, type Wallet } from '../../economy/wallet/index.ts'
import { loadBasesSave, writeBasesSave, type BasesSave } from '../../factions/save/index.ts'
import { normalizeRating, type RatingState } from '../../matchmaking/rating/index.ts'
import { normalizeCosmetics, type CosmeticsState } from '../../progression/cosmetics/index.ts'
import { newMastery, normalizeMastery, type Mastery } from '../../progression/mastery/index.ts'
import { normalizeSkillState, spentPoints } from '../../progression/skills/index.ts'
import { SOLDIERS, TRAINING, newTrainingGround, type SoldierId, type TrainingGround, type TrainingOrder } from '../../training/index.ts'

export const PROFILE_KEY = 'elemental-bases-progress-v1'
/** 2: stone and the army's extra housing. A profile of version 1 has none of either. */
export const PROFILE_VERSION = 2

/** Room for soldiers beyond the Training Ground's own: wings are built with stone, beds are won in sieges. */
export const HOUSING = { mostWings: 5, perWing: 4, mostBeds: 10, mostStone: 9999 } as const

type PerFaction<T> = Readonly<Partial<Record<FactionId, T>>>

export interface Profile {
  /** Gold and essence. Its shards stay 0: Cosmetic Shards have one home, the shop's purse. */
  wallet: Wallet
  /** Quarried and salvaged in fights; it builds barracks wings (src/features/one-player-loop-rewards). */
  stone: number
  housing: { readonly wings: number; readonly beds: number }
  levels: Readonly<BuildingLevels>
  /** One hero for all factions; `spent` is always what the skills below cost. */
  mastery: Mastery
  /** Ids of the unlocked skills. */
  skills: Readonly<Record<FactionId, readonly string[]>>
  /** Orders only: a trained soldier goes into the roster, so `troops` stays empty. */
  camps: PerFaction<TrainingGround>
  rosters: PerFaction<ArmyRoster>
  /** Made on the Blacksmith's screen. */
  items: ForgedItems
  /** The alternative pieces, which that screen does not have. */
  gear: OwnedGear
  loadouts: PerFaction<Loadout>
  cosmetics: CosmeticsState
  rating: RatingState
  /** When camps and rosters were last brought up to date (ms). */
  at: number
}

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})
const whole = (v: unknown, most = Number.MAX_SAFE_INTEGER): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, most) : 0
const seconds = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0)

const spentOn = (skills: Profile['skills']): number =>
  FACTION_IDS.reduce((n, faction) => n + spentPoints({ faction, points: 0, unlocked: skills[faction] }), 0)

function perFaction<T>(value: unknown, read: (v: Raw, faction: FactionId) => T): Partial<Record<FactionId, T>> {
  const raw = record(value)
  const out: Partial<Record<FactionId, T>> = {}
  for (const f of FACTION_IDS) if (Object.hasOwn(raw, f)) out[f] = read(record(raw[f]), f)
  return out
}

/** No army is ever this big; it only keeps a damaged save from freezing the page. */
const MOST_TROOPS = 999

function readTroops(value: unknown): TroopCounts {
  const raw = record(value)
  const out = troopCounts()
  for (const role of TROOP_ROLES) for (const tier of TROOP_TIERS) out[role][tier] = whole(record(raw[role])[tier], MOST_TROOPS)
  return out
}

function readRoster(v: Raw): ArmyRoster {
  const last = record(v.lastSiege)
  return {
    ...newRoster(whole(v.capacity)),
    troops: readTroops(v.troops),
    fallen: readTroops(v.fallen),
    reinforceProgress: Math.min(seconds(v.reinforceProgress), ROSTER.reinforceSeconds[3]),
    lastSiege: v.lastSiege ? { deployed: readTroops(last.deployed), survivors: readTroops(last.survivors), fallen: readTroops(last.fallen) } : null,
  }
}

function readCamp(v: Raw, faction: FactionId): TrainingGround {
  const queue: TrainingOrder[] = []
  for (const item of Array.isArray(v.queue) ? v.queue.slice(0, TRAINING.queue) : []) {
    const o = record(item)
    const paid = record(o.paid)
    if (typeof o.soldier !== 'string' || !Object.hasOwn(SOLDIERS, o.soldier) || SOLDIERS[o.soldier as SoldierId].faction !== faction) continue
    // (the ids stay, so a camp screen that is open cancels the order it shows)
    const id = Math.max(whole(o.id, 1e9), (queue.at(-1)?.id ?? 0) + 1)
    queue.push({ id, soldier: o.soldier as SoldierId, paid: { gold: whole(paid.gold), essence: whole(paid.essence) } })
  }
  return { ...newTrainingGround(faction), queue, progress: queue.length ? seconds(v.progress) : 0, nextId: Math.max(whole(v.nextId, 1e9), (queue.at(-1)?.id ?? 0) + 1) }
}

/** A stored value made safe, field by field. What the older save knows fills in for a profile that is not there. */
export function normalizeProfile(value: unknown, save: Pick<BasesSave, 'resources' | 'hero'>, now: number): Profile {
  const v = record(value)
  const wallet = normalizeWallet(v.wallet) ?? newWallet(save.resources)
  const levels = starterLevels()
  for (const id of BUILDING_IDS) levels[id] = clamp(whole(record(v.levels)[id]), MIN_LEVEL, MAX_LEVEL)
  const skills = Object.fromEntries(
    FACTION_IDS.map((f) => [f, normalizeSkillState({ unlocked: record(v.skills)[f] }, f).unlocked]),
  ) as Record<FactionId, readonly string[]>
  const mastery = v.mastery ? normalizeMastery(v.mastery) : newMastery(save.hero.level)
  const rating = record(v.rating)
  const at = seconds(v.at)
  return {
    wallet: { ...wallet, shards: 0 },
    stone: whole(v.stone, HOUSING.mostStone),
    housing: { wings: whole(record(v.housing).wings, HOUSING.mostWings), beds: whole(record(v.housing).beds, HOUSING.mostBeds) },
    levels,
    mastery: { ...mastery, spent: spentOn(skills) },
    skills,
    camps: perFaction(v.camps, readCamp),
    rosters: perFaction(v.rosters, readRoster),
    items: normalizeItems(v.items),
    gear: normalizeGear(v.gear),
    // (checked against what is owned each time it is read)
    loadouts: perFaction(v.loadouts, (l) => l as unknown as Loadout),
    cosmetics: normalizeCosmetics(v.cosmetics),
    rating: { rating: normalizeRating(rating.rating as number), lossStreak: whole(rating.lossStreak) },
    // (a clock that was set back since trains nobody, and does not stop the camps for good)
    at: at > 0 && at <= now ? at : now,
  }
}

/** The last profile the device would not store: kept until the page closes. */
let unsaved: Profile | null = null

/** Never throws, never writes. */
export function loadProfile(now: number): Profile {
  if (unsaved) return unsaved
  let stored: unknown = null
  try {
    stored = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null')
  } catch {
    /* no storage, or damaged: the older save's copy of the purse and the hero's level is left */
  }
  return normalizeProfile(stored, loadBasesSave(), now)
}

/** False if the device would not take it; it then lasts until the page closes. */
export function saveProfile(p: Profile): boolean {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...p, version: PROFILE_VERSION }))
    unsaved = null
  } catch {
    unsaved = p
  }
  writeBasesSave({
    ...loadBasesSave(),
    resources: { gold: p.wallet.gold, essence: p.wallet.essence },
    hero: { ...loadBasesSave().hero, level: p.mastery.level },
    base: { level: baseLevel(p) },
  })
  return unsaved === null
}

/** Soldiers the army can hold on top of what the Training Ground's level gives. */
export const extraRoom = ({ housing }: Pick<Profile, 'housing'>): number => housing.wings * HOUSING.perWing + housing.beds

/** The base's own level, 1-10: the average of its five structures, rounded down. */
export const baseLevel = (p: Pick<Profile, 'levels'>): number =>
  Math.floor(BUILDING_IDS.reduce((n, id) => n + p.levels[id], 0) / BUILDING_IDS.length)
