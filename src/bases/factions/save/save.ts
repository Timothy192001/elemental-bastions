// The Elemental Bases save: which faction you play, your hero, your base and what you own. The rules
// (starter profile, migration, making a stored value safe) are pure; loadBasesSave / writeBasesSave are the
// only I/O. It has its own localStorage key and never touches the player account (`eb_account`).
// Tests in save.test.ts.

export const BASES_SAVE_KEY = 'elemental-bases-save-v1'

/** Raise this when the shape changes, and add the step from the old number to MIGRATIONS. */
export const BASES_SAVE_VERSION = 1

export type BasesFaction = 'stone' | 'tide' | 'flame' | 'gale'

export const BASES_FACTIONS: readonly BasesFaction[] = ['stone', 'tide', 'flame', 'gale']

export interface BasesResources {
  gold: number
  essence: number
}

export interface BasesSave {
  version: number
  /** null until the first-launch Faction Picker has been answered. */
  faction: BasesFaction | null
  hero: { level: number; outfit: string }
  base: { level: number }
  resources: BasesResources
}

/** The regular outfit every faction's hero starts in. */
export const STARTER_OUTFIT = 'starter-regular'

export const STARTER_RESOURCES: Readonly<BasesResources> = { gold: 250, essence: 50 }

/** A fresh profile, before a faction is chosen. */
export function newBasesSave(faction: BasesFaction | null = null): BasesSave {
  return {
    version: BASES_SAVE_VERSION,
    faction,
    hero: { level: 1, outfit: STARTER_OUTFIT },
    base: { level: 1 },
    resources: { ...STARTER_RESOURCES },
  }
}

export function isBasesFaction(v: unknown): v is BasesFaction {
  return typeof v === 'string' && (BASES_FACTIONS as readonly string[]).includes(v)
}

type Raw = Record<string, unknown>

function record(v: unknown): Raw | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null
}

/** A whole number of at least `min`, or `fallback` if it is not a number at all. */
function whole(v: unknown, min: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(min, Math.floor(v)))
}

/** One step per old version: takes a save of that version to the next one. */
export type Migrations = Readonly<Record<number, (raw: Raw) => Raw>>

/** Version 1 is the first, so there is nothing to bring forward yet. */
const MIGRATIONS: Migrations = {}

/** Run every step from the save's own version up to `to`. A save with no version counts as version 1. */
export function migrateBasesSave(raw: Raw, steps: Migrations = MIGRATIONS, to = BASES_SAVE_VERSION): Raw {
  let out = raw
  for (let v = whole(raw.version, 1, 1); v < to; v++) out = steps[v]?.(out) ?? out
  return { ...out, version: to }
}

/** A stored value made safe, each bad field back to its starter value; null if it is not a save at all. */
export function normalizeBasesSave(value: unknown): BasesSave | null {
  const stored = record(value)
  if (!stored) return null
  const v = migrateBasesSave(stored)
  const hero = record(v.hero) ?? {}
  const base = record(v.base) ?? {}
  const resources = record(v.resources) ?? {}
  const outfit = hero.outfit
  return {
    version: BASES_SAVE_VERSION,
    faction: isBasesFaction(v.faction) ? v.faction : null,
    hero: {
      level: whole(hero.level, 1, 1),
      outfit: typeof outfit === 'string' && /^[a-z0-9_-]{1,40}$/.test(outfit) ? outfit : STARTER_OUTFIT,
    },
    base: { level: whole(base.level, 1, 1) },
    resources: {
      gold: whole(resources.gold, 0, STARTER_RESOURCES.gold),
      essence: whole(resources.essence, 0, STARTER_RESOURCES.essence),
    },
  }
}

/** The last save the device would not store (private browsing, storage full): kept until the page closes. */
let unsaved: string | null = null

/** The save on this device, or a fresh starter profile. Never throws and never writes. */
export function loadBasesSave(): BasesSave {
  try {
    const text = unsaved ?? localStorage.getItem(BASES_SAVE_KEY)
    if (text) return normalizeBasesSave(JSON.parse(text)) ?? newBasesSave()
  } catch {
    /* no storage, or not JSON: start fresh */
  }
  return newBasesSave()
}

/** Store the save. False if the device would not take it; it then lasts until the page closes. */
export function writeBasesSave(save: BasesSave): boolean {
  const text = JSON.stringify(normalizeBasesSave(save) ?? newBasesSave())
  try {
    localStorage.setItem(BASES_SAVE_KEY, text)
    unsaved = null
    return true
  } catch {
    unsaved = text
    return false
  }
}

/** True on a first launch (or after a lost save): show the Faction Picker before anything else. */
export function needsFactionChoice(): boolean {
  return loadBasesSave().faction === null
}

/** The Faction Picker's answer: stored at once, everything else in the save kept. */
export function chooseFaction(faction: BasesFaction): BasesSave {
  const save: BasesSave = { ...loadBasesSave(), faction }
  writeBasesSave(save)
  return save
}
