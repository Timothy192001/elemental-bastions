// What the shop has (pure data): dyes for the clothes, finishes for the armour, trails and victory stances, a family for
// each element. Everything is looks only, and everything can be earned by playing: no item changes a number in a fight,
// and the type has no place to say so. How they look on a fighter is looks.ts. Tests in shop.test.ts.

import type { ElementId } from '../game/elements.ts'
import type { RoleId } from '../game/motion-roles.ts'

export type Slot = 'outfit' | 'armor' | 'trail' | 'stance'
export type Money = 'coins' | 'shards'

/** Colours for the clothes (`coat`, `under`, `wrap`) and for metal and plate; what is left out stays as it is. */
export interface Dye {
  coat?: number
  under?: number
  wrap?: number
  metal?: number
  plate?: number
}
export type TrailKind = 'embers' | 'flames' | 'drops' | 'frost' | 'gravel' | 'dust' | 'leaves' | 'streamers'

export interface ShopItem {
  id: string
  el: ElementId
  name: string
  note: string
  slot: Slot
  price: number
  money: Money
  /** its colour in the list */
  swatch: number
  dye?: Dye
  trail?: TrailKind
  stance?: RoleId
}

export const FAMILY: Record<ElementId, string> = { fire: 'Flame', water: 'Tide', earth: 'Stone', air: 'Gale' }
export const SLOTS: readonly { id: Slot; name: string }[] = [
  { id: 'outfit', name: 'Outfits' },
  { id: 'armor', name: 'Armor finishes' },
  { id: 'trail', name: 'Trails' },
  { id: 'stance', name: 'Victory stances' },
]

const coins = (price: number) => ({ price, money: 'coins' as const })
const shards = (price: number) => ({ price, money: 'shards' as const })

export const CATALOG: readonly ShopItem[] = [
  { id: 'flame-cinder', el: 'fire', slot: 'outfit', name: 'Cinderwake', note: 'Ash grey over banked coals.', ...coins(120), swatch: 0x8a8280, dye: { coat: 0x77706e, under: 0x7a2412, wrap: 0x7a2412 } },
  { id: 'flame-dawn', el: 'fire', slot: 'outfit', name: 'Dawnfire', note: 'The orange of first light.', ...coins(300), swatch: 0xe0782a, dye: { coat: 0xc45c18, under: 0x4a1a10, wrap: 0xd9a441 } },
  { id: 'flame-plate', el: 'fire', slot: 'armor', name: 'Emberglass', note: 'Plate the red of glowing glass.', ...shards(12), swatch: 0xb8341c, dye: { metal: 0xff9a5a, plate: 0xb03018 } },
  { id: 'flame-steps', el: 'fire', slot: 'trail', name: 'Cinder Steps', note: 'Embers rise where you ran.', ...coins(160), swatch: 0xff7a2a, trail: 'embers' },
  { id: 'flame-wake', el: 'fire', slot: 'trail', name: 'Kindled Wake', note: 'Low flames lick at your heels.', ...shards(10), swatch: 0xffb040, trail: 'flames' },
  { id: 'flame-stance', el: 'fire', slot: 'stance', name: 'Rising Flame', note: 'A sweeping arc of the arm.', ...coins(200), swatch: 0xffd27a, stance: 'fire.arc.l' },

  { id: 'tide-moon', el: 'water', slot: 'outfit', name: 'Moonwater', note: 'Pale silver over deep blue.', ...coins(120), swatch: 0xb9c9d8, dye: { coat: 0xa9b9c8, under: 0x1c3558, wrap: 0x5f86ad } },
  { id: 'tide-coral', el: 'water', slot: 'outfit', name: 'Coral Deep', note: 'Reef teal with coral wraps.', ...coins(300), swatch: 0x1f8f8a, dye: { coat: 0x14706e, under: 0x0d2c3a, wrap: 0xd06a55 } },
  { id: 'tide-plate', el: 'water', slot: 'armor', name: 'Pearlscale', note: 'Plate with the sheen of a shell.', ...shards(12), swatch: 0xe6e4ee, dye: { metal: 0xdfe6f2, plate: 0xd8d2e6 } },
  { id: 'tide-steps', el: 'water', slot: 'trail', name: 'Rippling Steps', note: 'Drops leap up from your steps.', ...coins(160), swatch: 0x6cc4ff, trail: 'drops' },
  { id: 'tide-wake', el: 'water', slot: 'trail', name: 'Frostlight Wake', note: 'Ice glitters behind you.', ...shards(10), swatch: 0xd8f2ff, trail: 'frost' },
  { id: 'tide-stance', el: 'water', slot: 'stance', name: 'Still Harbor', note: 'A slow ring of the hands.', ...coins(200), swatch: 0x8ee7ff, stance: 'water.ring' },

  { id: 'stone-moss', el: 'earth', slot: 'outfit', name: 'Mossbound', note: 'The green of old walls.', ...coins(120), swatch: 0x5f7a3c, dye: { coat: 0x55703a, under: 0x3a3524, wrap: 0x7a6a44 } },
  { id: 'stone-canyon', el: 'earth', slot: 'outfit', name: 'Red Canyon', note: 'Layered rust and sand.', ...coins(300), swatch: 0xa8502e, dye: { coat: 0x98482a, under: 0xc7a26a, wrap: 0x4a2418 } },
  { id: 'stone-plate', el: 'earth', slot: 'armor', name: 'Geode', note: 'Plate cut from violet crystal.', ...shards(12), swatch: 0x7d5aa8, dye: { metal: 0xc7a8f0, plate: 0x7a58a6 } },
  { id: 'stone-steps', el: 'earth', slot: 'trail', name: 'Gravel Steps', note: 'Pebbles skip from your heels.', ...coins(160), swatch: 0x8a7458, trail: 'gravel' },
  { id: 'stone-wake', el: 'earth', slot: 'trail', name: 'Amber Dust Wake', note: 'Golden dust hangs in the air.', ...shards(10), swatch: 0xd8a850, trail: 'dust' },
  { id: 'stone-stance', el: 'earth', slot: 'stance', name: 'Unmoved Hill', note: 'Feet planted, a wall is raised.', ...coins(200), swatch: 0xc9a26a, stance: 'earth.wall' },

  { id: 'gale-storm', el: 'air', slot: 'outfit', name: 'Stormcloud', note: 'Slate grey, a pale lining.', ...coins(120), swatch: 0x5c6672, dye: { coat: 0x535d69, under: 0xb8c0c8, wrap: 0x2c333b } },
  { id: 'gale-lark', el: 'air', slot: 'outfit', name: 'Skylark', note: 'High summer blue and cream.', ...coins(300), swatch: 0x6fa9d8, dye: { coat: 0x5c98c8, under: 0xd8ccb0, wrap: 0xe8dcc0 } },
  { id: 'gale-plate', el: 'air', slot: 'armor', name: 'Silverwind', note: 'Bright plate, light as a feather.', ...shards(12), swatch: 0xd3dde4, dye: { metal: 0xf0f4f8, plate: 0xc8d6e0 } },
  { id: 'gale-steps', el: 'air', slot: 'trail', name: 'Drifting Leaves', note: 'Autumn leaves follow you.', ...coins(160), swatch: 0xd88a2a, trail: 'leaves' },
  { id: 'gale-wake', el: 'air', slot: 'trail', name: 'White Streamers', note: 'The wind draws lines behind you.', ...shards(10), swatch: 0xeef8ff, trail: 'streamers' },
  { id: 'gale-stance', el: 'air', slot: 'stance', name: 'Eye of the Wind', note: 'One turn, and all is calm.', ...coins(200), swatch: 0xf3f7fb, stance: 'air.cyclone' },
]

const BY_ID = new Map(CATALOG.map((i) => [i.id, i]))
export const itemOf = (id: unknown): ShopItem | null => BY_ID.get(id as string) ?? null

// ---- what a store may sell for real money ---------------------------------------------------------------------------

/** A product of a mobile store. Its price is the store's own text; none is written here. */
export interface ProductDef {
  id: string
  name: string
  note: string
  /** these items, for good */
  items: readonly string[]
  /** the Mastery Pass: one more Shard for each win that pays */
  pass: boolean
}
const family = (el: ElementId): ProductDef => ({
  id: `pack_${FAMILY[el].toLowerCase()}`, name: `${FAMILY[el]} Pack`, note: `Every ${FAMILY[el]} look at once.`,
  items: CATALOG.filter((i) => i.el === el).map((i) => i.id), pass: false,
})
export const PRODUCTS: readonly ProductDef[] = [
  family('fire'), family('water'), family('earth'), family('air'),
  { id: 'mastery_pass', name: 'Mastery Pass', note: 'One more Shard for every win. Shards buy looks, never strength.', items: [], pass: true },
]
export const productOf = (id: string): ProductDef | null => PRODUCTS.find((p) => p.id === id) ?? null
