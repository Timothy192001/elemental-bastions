// What the whole Elemental Bases save holds, how an older one is brought forward, and how a stored value is made safe.
// Pure. Storing it is store.ts, carrying it to another device is backup.ts. Tests in save.test.ts.
//
// Ids of skills, looks and buildings are kept even when nothing knows them yet: each module's own normalize function
// decides what still exists, so a save never loses something only because a module was not loaded or came later.
import { FACTION_IDS, type FactionId, type Resources } from '../core/index.ts'
import { normalizeItems, type ForgedItems } from '../blacksmith/index.ts'
import {
  STARTER_OUTFIT,
  STARTER_RESOURCES,
  isFactionId,
  migrateBasesSave,
  type BasesSave,
  type Migrations,
} from '../factions/save/index.ts'
import { SOLDIERS, SOLDIER_IDS, TRAINING, newTrainingGround, type SoldierId, type TrainingGround } from '../training/index.ts'

/** Version 1 is `factions/save`'s own save. When the shape changes, raise this and add the step to MIGRATIONS. */
export const GAME_SAVE_VERSION = 2

export const HEAT_TRACKS = ['duel', 'training', 'siege'] as const
export const TROOP_ROLES = ['vanguard', 'ranged', 'shieldbearer', 'breacher'] as const
export const TROOP_TIERS = [1, 2, 3] as const
export const LOOK_SLOTS = ['outfit', 'trail', 'victory'] as const

/** The hero, with what the mastery level needs. */
export interface HeroSave {
  level: number
  outfit: string
  /** XP into this level, and Insight earned over the hero's life. */
  xp: number
  insight: number
  /** Skill Points spent. */
  spent: number
  streak: number
  heat: Record<(typeof HEAT_TRACKS)[number], { value: number; at: number }>
}

export type TroopCounts = Record<(typeof TROOP_ROLES)[number], Record<(typeof TROOP_TIERS)[number], number>>

/** The siege army. */
export interface RosterSave {
  capacity: number
  troops: TroopCounts
  fallen: TroopCounts
  reinforceProgress: number
  lastSiege: { deployed: TroopCounts; survivors: TroopCounts; fallen: TroopCounts } | null
}

export interface SkillSave {
  points: number
  /** In the order they were unlocked. */
  unlocked: readonly string[]
}

export interface CosmeticsSave {
  owned: readonly string[]
  claimed: readonly string[]
  worn: Record<FactionId, Partial<Record<(typeof LOOK_SLOTS)[number], string>>>
}

/** Everything a player has in Elemental Bases. Plain JSON. */
export interface GameSave {
  version: number
  /** null until the first-launch Faction Picker has been answered. */
  faction: FactionId | null
  hero: HeroSave
  base: {
    level: number
    /** The Workshop's level. */
    workshop: number
    /** Level by building id. One that is missing has never been upgraded. */
    buildings: Record<string, number>
  }
  currencies: Resources & { shards: number }
  /** Pieces the Workshop has made. */
  items: ForgedItems
  army: {
    camps: Partial<Record<FactionId, TrainingGround>>
    /** When the camps were last brought up to date (ms); 0 = never. */
    campsAt: number
    /** null until the first soldier joins. */
    roster: RosterSave | null
  }
  /** A tree for each faction played so far. */
  skills: Partial<Record<FactionId, SkillSave>>
  cosmetics: CosmeticsSave
  trophies: { rating: number; lossStreak: number }
  /** Room for a module this save has no field for: plain JSON under the module's name, handed back as it was. */
  more: Record<string, unknown>
}

export function newSave(faction: FactionId | null = null): GameSave {
  return {
    version: GAME_SAVE_VERSION,
    faction,
    hero: {
      level: 1,
      outfit: STARTER_OUTFIT,
      xp: 0,
      insight: 0,
      spent: 0,
      streak: 0,
      heat: { duel: { value: 0, at: 0 }, training: { value: 0, at: 0 }, siege: { value: 0, at: 0 } },
    },
    base: { level: 1, workshop: 1, buildings: {} },
    currencies: { ...STARTER_RESOURCES, shards: 0 },
    items: {},
    army: { camps: {}, campsAt: 0, roster: null },
    skills: {},
    cosmetics: { owned: [], claimed: [], worn: { stone: {}, flame: {}, gale: {}, tide: {} } },
    trophies: { rating: 0, lossStreak: 0 },
    more: {},
  }
}

// ---- older saves ----

type Raw = Record<string, unknown>

function record(v: unknown): Raw | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null
}

const MIGRATIONS: Migrations = {
  // the purse got a third currency and a new name; everything else that is new starts empty
  1: ({ resources, ...rest }) => ({ ...rest, currencies: { ...record(resources), shards: 0 } }),
}

/** A save of any older version in today's shape; its values are still as they were stored. */
export function migrateSave(raw: Raw, steps: Migrations = MIGRATIONS, to = GAME_SAVE_VERSION): Raw {
  return migrateBasesSave(raw, steps, to)
}

/** The part of the save that `factions/save` stores. */
export function basesPart(s: GameSave): BasesSave {
  const { gold, essence } = s.currencies
  return {
    version: 1,
    faction: s.faction,
    hero: { level: s.hero.level, outfit: s.hero.outfit },
    base: { level: s.base.level },
    resources: { gold, essence },
  }
}

// ---- making a stored value safe ----

const MOST = Number.MAX_SAFE_INTEGER
/** Most ids in one list or map: far above what the game has, low enough that a broken save cannot fill the storage. */
const MOST_IDS = 1000

/** A finite number within limits, or `fallback` when it is not a number at all. */
function within(v: unknown, min: number, fallback: number, max = MOST): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
}

const whole = (v: unknown, min: number, fallback: number, max = MOST): number => Math.floor(within(v, min, fallback, max))

const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9_.-]{0,59}$/i.test(v)

function ids(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.filter(isId))].slice(0, MOST_IDS) : []
}

function readTroops(v: unknown): TroopCounts {
  const all = record(v) ?? {}
  const row = (role: (typeof TROOP_ROLES)[number]) => {
    const r = record(all[role]) ?? {}
    return { 1: whole(r[1], 0, 0), 2: whole(r[2], 0, 0), 3: whole(r[3], 0, 0) }
  }
  return { vanguard: row('vanguard'), ranged: row('ranged'), shieldbearer: row('shieldbearer'), breacher: row('breacher') }
}

function readRoster(v: unknown): RosterSave | null {
  const r = record(v)
  if (!r) return null
  const last = record(r.lastSiege)
  return {
    capacity: whole(r.capacity, 0, 0),
    troops: readTroops(r.troops),
    fallen: readTroops(r.fallen),
    reinforceProgress: within(r.reinforceProgress, 0, 0),
    lastSiege: last && {
      deployed: readTroops(last.deployed),
      survivors: readTroops(last.survivors),
      fallen: readTroops(last.fallen),
    },
  }
}

const isSoldier = (v: unknown, faction: FactionId): v is SoldierId =>
  typeof v === 'string' && Object.hasOwn(SOLDIERS, v) && SOLDIERS[v as SoldierId].faction === faction

function readCamp(v: unknown, faction: FactionId): TrainingGround | null {
  const r = record(v)
  if (!r) return null
  const camp = newTrainingGround(faction, whole(r.cap, 1, TRAINING.cap))
  const troops = record(r.troops) ?? {}
  for (const id of SOLDIER_IDS) {
    const n = isSoldier(id, faction) ? whole(troops[id], 0, 0) : 0
    if (n) camp.troops[id] = n
  }
  const queue: TrainingGround['queue'][number][] = []
  for (const item of Array.isArray(r.queue) ? r.queue : []) {
    const o = record(item)
    if (!o || !isSoldier(o.soldier, faction) || queue.length >= TRAINING.queue) continue
    const paid = record(o.paid) ?? {}
    queue.push({
      // (numbered anew only where two would share a number: the panel cancels by it)
      id: Math.max(whole(o.id, 1, 1, MOST / 2), (queue.at(-1)?.id ?? 0) + 1),
      soldier: o.soldier,
      paid: { gold: whole(paid.gold, 0, 0), essence: whole(paid.essence, 0, 0) },
    })
  }
  camp.queue = queue
  camp.progress = queue.length ? within(r.progress, 0, 0, SOLDIERS[queue[0].soldier].time) : 0
  camp.nextId = Math.max(whole(r.nextId, 1, 1), (queue.at(-1)?.id ?? 0) + 1)
  return camp
}

/** Plain JSON only, each entry on its own: one that cannot be stored does not cost the others. */
function readMore(v: unknown): Raw {
  const out: Raw = {}
  for (const [k, value] of Object.entries(record(v) ?? {}).slice(0, MOST_IDS)) {
    if (!isId(k)) continue
    try {
      const text = JSON.stringify(value) as string | undefined
      if (text !== undefined) out[k] = JSON.parse(text)
    } catch {
      /* a loop, or not JSON */
    }
  }
  return out
}

/** Any stored value as a safe save of today's version, sharing nothing with it; null if it is no save at all.
 *  A bad level, purse or faction goes back to what `was` had (the starter's by default), anything else to empty. */
export function normalizeSave(value: unknown, was: GameSave = newSave()): GameSave | null {
  const stored = record(value)
  if (!stored) return null
  const v = migrateSave(stored)
  const part = (k: keyof GameSave): Raw => record(v[k]) ?? {}
  const [hero, base, purse, army, skills, looks, trophies] =
    [part('hero'), part('base'), part('currencies'), part('army'), part('skills'), part('cosmetics'), part('trophies')]
  const out = newSave(isFactionId(v.faction) || v.faction === null ? v.faction : was.faction)

  out.hero.level = whole(hero.level, 1, was.hero.level)
  out.hero.outfit = isId(hero.outfit) ? hero.outfit : was.hero.outfit
  for (const k of ['xp', 'insight', 'spent', 'streak'] as const) out.hero[k] = whole(hero[k], 0, was.hero[k])
  const heat = record(hero.heat) ?? {}
  for (const t of HEAT_TRACKS) {
    const h = record(heat[t]) ?? {}
    out.hero.heat[t] = { value: within(h.value, 0, 0), at: within(h.at, 0, 0) }
  }

  out.base.level = whole(base.level, 1, was.base.level)
  out.base.workshop = whole(base.workshop, 1, was.base.workshop)
  for (const [id, level] of Object.entries(record(base.buildings) ?? {}).slice(0, MOST_IDS)) {
    if (isId(id)) out.base.buildings[id] = whole(level, 1, was.base.buildings[id] ?? 1)
  }

  for (const c of ['gold', 'essence', 'shards'] as const) out.currencies[c] = whole(purse[c], 0, was.currencies[c])
  out.items = normalizeItems(v.items)

  const camps = record(army.camps) ?? {}
  out.army.campsAt = whole(army.campsAt, 0, 0)
  out.army.roster = readRoster(army.roster)
  const worn = record(looks.worn) ?? {}
  for (const f of FACTION_IDS) {
    const camp = readCamp(camps[f], f)
    if (camp) out.army.camps[f] = camp
    const tree = record(skills[f])
    if (tree) out.skills[f] = { points: whole(tree.points, 0, 0), unlocked: ids(tree.unlocked) }
    const dress = record(worn[f]) ?? {}
    for (const slot of LOOK_SLOTS) {
      const id = dress[slot]
      if (isId(id)) out.cosmetics.worn[f][slot] = id
    }
  }
  out.cosmetics.owned = ids(looks.owned)
  out.cosmetics.claimed = ids(looks.claimed)

  out.trophies = { rating: whole(trophies.rating, 0, was.trophies.rating), lossStreak: whole(trophies.lossStreak, 0, 0) }
  out.more = readMore(v.more)
  return out
}
