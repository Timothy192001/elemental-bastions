// Shared types for Elemental Bases. Pure: the only import is a type, so nothing here pulls in the game.
import type { ElementId } from '../../game/elements.ts'

/** The four factions, by the names players see. */
export type FactionId = 'stone' | 'tide' | 'flame' | 'gale'

/** Every faction, in the same order as the game's own `ORDER` (earth, fire, air, water). */
export const FACTION_IDS: readonly FactionId[] = ['stone', 'flame', 'gale', 'tide']

export const FACTION_TO_ELEMENT: Readonly<Record<FactionId, ElementId>> = {
  stone: 'earth',
  tide: 'water',
  flame: 'fire',
  gale: 'air',
}

export const ELEMENT_TO_FACTION: Readonly<Record<ElementId, FactionId>> = {
  earth: 'stone',
  water: 'tide',
  fire: 'flame',
  air: 'gale',
}

export function toElement(faction: FactionId): ElementId {
  return FACTION_TO_ELEMENT[faction]
}

export function toFaction(element: ElementId): FactionId {
  return ELEMENT_TO_FACTION[element]
}

export const FACTION_NAMES: Readonly<Record<FactionId, string>> = {
  stone: 'Stone',
  tide: 'Tide',
  flame: 'Flame',
  gale: 'Gale',
}

/** Colours as 0xrrggbb. */
export interface FactionColors {
  main: number
  dark: number
  accent: number
}

/** The same colours as the element's armour in `ELEMENTS` (core.test.ts keeps the two in step). */
export const FACTION_COLORS: Readonly<Record<FactionId, Readonly<FactionColors>>> = {
  stone: { main: 0x3d9a34, dark: 0x1d5620, accent: 0x8dff78 },
  tide: { main: 0x1d78c4, dark: 0x0c3e72, accent: 0x8ee7ff },
  flame: { main: 0xd0272c, dark: 0x6e1418, accent: 0xff7a3c },
  gale: { main: 0xb7c3cc, dark: 0x667480, accent: 0xf3f7fb },
}

/** A unit's or hero's six stats, each 0-100. */
export interface StatBlock {
  power: number
  defense: number
  agility: number
  health: number
  recovery: number
  endurance: number
}

export type StatId = keyof StatBlock

export interface Resources {
  gold: number
  essence: number
}

/** Goes up whenever `SaveShape` changes in a way older saves need converting for. */
export const SAVE_VERSION = 1

/** What a save holds. A skeleton: `BasesSave` (`factions/save/`) is what is stored; later steps add their own fields. */
export interface SaveShape {
  /** The `SAVE_VERSION` that wrote it; a plain number, since an older save is read before it is converted. */
  version: number
  faction: FactionId
  resources: Resources
}
