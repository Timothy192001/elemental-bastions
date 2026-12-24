// What the Marketplace has on its shelves: wall cannon ammunition and building materials, their prices and how much the
// store room holds. Pure data. Building upgrades and looks are not here: their prices are `economy/upgrades`' and
// `progression/cosmetics`' own, so the same thing never has two prices.
import type { FactionId, Resources } from '../../core/index.ts'
import type { BuildingId } from '../../economy/upgrades/index.ts'

export type MaterialId = 'timber' | 'stone' | 'iron'
/** The names of the wall cannons' ammunition (OV-38, `cannon-upgrades`), two a faction. */
export type AmmoId =
  | 'shatter-boulder' | 'quake-mortar'
  | 'frost-lance' | 'surge-wave'
  | 'magma-mortar' | 'ember-scattershot'
  | 'cyclone-push' | 'razor-volley'
export type GoodId = MaterialId | AmmoId

export type Shelf = 'ammo' | 'materials'

export interface Good {
  id: GoodId
  shelf: Shelf
  name: string
  note: string
  /** For one: a shot, a load. */
  price: Readonly<Resources>
  /** Whose cannons shoot it; materials are everybody's. */
  faction?: FactionId
}

/** The most of one good the store room holds. */
export const ROOM: Readonly<Record<Shelf, number>> = { ammo: 60, materials: 30 }

/** The Marketplace buys back at this share of the price. Prices are even, so one at a time or all at once pays the same. */
export const BUY_BACK = 0.5

/** Gold for one Elemental Essence over the counter. Nothing sells essence, so nobody can trade in a circle. */
export const ESSENCE_GOLD = 2

/** The most of an upgrade's gold that materials may stand in for. */
export const MATERIAL_SHARE = 0.5

const PLAIN: Resources = { gold: 12, essence: 2 }
const HEAVY: Resources = { gold: 18, essence: 4 }

export const GOODS: readonly Good[] = [
  { id: 'shatter-boulder', shelf: 'ammo', faction: 'stone', name: 'Shatter Boulder', note: 'One heavy rock, made to break siege rams.', price: PLAIN },
  { id: 'quake-mortar', shelf: 'ammo', faction: 'stone', name: 'Quake Mortar', note: 'Shakes the ground and stuns a wide circle.', price: HEAVY },
  { id: 'frost-lance', shelf: 'ammo', faction: 'tide', name: 'Frost Lance', note: 'Freezes wall breakers, slows everybody near them.', price: PLAIN },
  { id: 'surge-wave', shelf: 'ammo', faction: 'tide', name: 'Surge Wave Shell', note: 'Breaks into a wave that carries a crowd away.', price: HEAVY },
  { id: 'magma-mortar', shelf: 'ammo', faction: 'flame', name: 'Magma Mortar', note: 'Leaves a pool that burns whoever stands in it.', price: PLAIN },
  { id: 'ember-scattershot', shelf: 'ammo', faction: 'flame', name: 'Ember Scattershot', note: 'Burning coals in a widening cone.', price: HEAVY },
  { id: 'cyclone-push', shelf: 'ammo', faction: 'gale', name: 'Cyclone Push', note: 'Blasts attackers back from the gate.', price: PLAIN },
  { id: 'razor-volley', shelf: 'ammo', faction: 'gale', name: 'Razor Wind Volley', note: 'Blades of wind that pass through a whole file.', price: HEAVY },
  { id: 'timber', shelf: 'materials', name: 'Seasoned Timber', note: 'For the walls, the forge and the camp.', price: { gold: 20, essence: 0 } },
  { id: 'stone', shelf: 'materials', name: 'Dressed Stone', note: 'For the walls, the turrets and the vault.', price: { gold: 30, essence: 0 } },
  { id: 'iron', shelf: 'materials', name: 'Wrought Iron', note: 'For the turrets, the forge, the camp and the vault.', price: { gold: 60, essence: 0 } },
]

/** What each structure is built of, dearest first. */
export const BUILT_OF: Readonly<Record<BuildingId, readonly MaterialId[]>> = {
  'outer-walls': ['stone', 'timber'],
  'elemental-turrets': ['iron', 'stone'],
  blacksmith: ['iron', 'timber'],
  'training-ground': ['iron', 'timber'],
  'citadel-vault': ['iron', 'stone'],
}

const BY_ID = new Map<string, Good>(GOODS.map((g) => [g.id, g]))
export const goodOf = (id: unknown): Good | null => BY_ID.get(id as string) ?? null

/** A faction's own ammunition, or the materials. */
export const goodsFor = (faction: FactionId, shelf: Shelf): Good[] =>
  GOODS.filter((g) => g.shelf === shelf && (!g.faction || g.faction === faction))

export const sellPrice = (g: Good): Resources => ({ gold: g.price.gold * BUY_BACK, essence: g.price.essence * BUY_BACK })
