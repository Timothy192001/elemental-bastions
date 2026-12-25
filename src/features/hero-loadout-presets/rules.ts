// What a loadout is (pure): an outfit of the Wardrobe, an aura and the weapon that is carried. Three a faction in every save
// slot, and the aura the hero has now. What is stored may come from a stranger's base code, so all of it is checked here.
// Tiers are never stored: a piece has the tier the Blacksmith gave it, whichever loadout carries it.
import { recipeById } from '../../bases/blacksmith/crafting/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { normalizeOutfit, presetOf, sameOutfit, type Outfit } from '../../bases/city-expansion/hero-outfit-wardrobe/outfitCatalog.ts'

/** Loadouts a faction has in one save slot. */
export const PLACES = 3

/** `drift`: motes round the hero. `ring`: light on the ground. `mantle`: both. */
export type AuraId = 'none' | 'drift' | 'ring' | 'mantle'
export const AURA_IDS: readonly AuraId[] = ['none', 'drift', 'ring', 'mantle']

export const AURA_NAMES: Readonly<Record<FactionId, Readonly<Record<AuraId, string>>>> = {
  flame: { none: 'No aura', drift: 'Cinder Drift', ring: 'Kiln Ring', mantle: 'Hearth Mantle' },
  tide: { none: 'No aura', drift: 'Spindrift', ring: 'Still Pool', mantle: 'Riptide Mantle' },
  stone: { none: 'No aura', drift: 'Quarry Dust', ring: 'Cairn Ring', mantle: 'Bedrock Mantle' },
  gale: { none: 'No aura', drift: 'Thistle Drift', ring: 'Vane Ring', mantle: 'Skylark Mantle' },
}

export interface Loadout {
  outfit: Outfit
  aura: AuraId
  /** the piece's id, or null if none was carried: then whatever is carried stays */
  weapon: string | null
}

export type Places = readonly (Loadout | null)[]

export interface FactionLoadouts {
  aura: AuraId
  places: Places
}

export type SavedLoadouts = Readonly<Partial<Record<FactionId, FactionLoadouts>>>

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})

const readAura = (v: unknown): AuraId => AURA_IDS.find((a) => a === v) ?? 'none'

/** Is this a weapon of that faction's hero? */
export function isWeapon(f: FactionId, id: unknown): id is string {
  const r = typeof id === 'string' ? recipeById(id) : undefined
  return r?.faction === f && (r.slot === 'hero-weapon' || r.slot === 'hero-weapon-2')
}

function readLoadout(f: FactionId, v: unknown): Loadout | null {
  const raw = record(v)
  if (typeof raw.outfit !== 'object' || raw.outfit === null) return null
  return { outfit: normalizeOutfit(raw.outfit), aura: readAura(raw.aura), weapon: isWeapon(f, raw.weapon) ? raw.weapon : null }
}

/** One faction's part of anything at all; always PLACES long. */
export function readFaction(f: FactionId, value: unknown): FactionLoadouts {
  const all = record(value)
  const raw = record(Object.hasOwn(all, f) ? all[f] : null)
  const places = Array.isArray(raw.places) ? raw.places : []
  return { aura: readAura(raw.aura), places: Array.from({ length: PLACES }, (_, i) => readLoadout(f, places[i])) }
}

/** `value` with one faction's part changed; the others are kept as far as they can be read. */
export function withFaction(value: unknown, f: FactionId, change: (was: FactionLoadouts) => FactionLoadouts): SavedLoadouts {
  const all = record(value)
  const out: Partial<Record<FactionId, FactionLoadouts>> = {}
  for (const id of FACTION_IDS) if (Object.hasOwn(all, id)) out[id] = readFaction(id, all)
  out[f] = change(readFaction(f, all))
  return out
}

export const putPlace = (s: FactionLoadouts, at: number, l: Loadout | null): FactionLoadouts => ({ ...s, places: s.places.map((was, i) => (i === at ? l : was)) })

/** Does the hero have all of `l` on now? */
export const isWorn = (l: Loadout, now: Loadout): boolean =>
  sameOutfit(l.outfit, now.outfit) && l.aura === now.aura && (l.weapon === null || l.weapon === now.weapon)

/** A loadout goes by its outfit's name. */
export const nameOf = (f: FactionId, l: Loadout): string => presetOf(f, l.outfit)?.name ?? 'Own mix'
