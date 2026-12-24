// What the Marketplace trades (pure data): five merchants, their wares, and what each ware does once it is used.
// Nothing here has a price in Cosmetic Shards but the Banner Weaver's banners (banners.ts), and those have no effect.

import { SLOT_IDS, recipesFor, type Recipe } from '../../blacksmith/crafting/index.ts'
import type { TroopRole, TroopTier } from '../../army/roster/index.ts'
import type { FactionId, Resources, StatId } from '../../core/index.ts'

export type MerchantId = 'quartermaster' | 'broker' | 'alchemist' | 'weaver' | 'trader'
export const MERCHANT_IDS: readonly MerchantId[] = ['quartermaster', 'broker', 'alchemist', 'weaver', 'trader']

export interface Merchant {
  readonly name: string
  /** One line on the merchant's screen. */
  readonly trade: string
}

export const MERCHANTS: Readonly<Record<MerchantId, Merchant>> = {
  quartermaster: { name: 'Quartermaster', trade: 'Rations, contracts and kit for your army.' },
  broker: { name: 'Blacksmith Broker', trade: 'Forge materials, and plans for your own workshop.' },
  alchemist: { name: 'Alchemist', trade: 'Elemental Essence, drawn off and sealed in glass.' },
  weaver: { name: 'Banner Weaver', trade: 'Banners for your walls. Looks only, for Cosmetic Shards.' },
  trader: { name: 'Trade Post', trade: 'Buys what you can spare. Prices move with every load.' },
}

export type MaterialId = 'ingot' | 'oil' | 'timber' | 'hide'
export const MATERIAL_IDS: readonly MaterialId[] = ['ingot', 'oil', 'timber', 'hide']

/** What one of a ware does when it is taken out of the pack. The host applies it (README, "Using the pack"). */
export type SupplyEffect =
  /** The fallen are replaced as if this many seconds had passed (roster `replenish`). */
  | { readonly kind: 'reinforce'; readonly seconds: number }
  /** The camp trains as if this many seconds had passed (training `tickTraining`). */
  | { readonly kind: 'train'; readonly seconds: number }
  /** Soldiers who join the roster. */
  | { readonly kind: 'recruit'; readonly role: TroopRole; readonly tier: TroopTier; readonly count: number }
  /** The army's stat in the next siege only. */
  | { readonly kind: 'siege-boost'; readonly stat: StatId; readonly percent: number }
  /** Takes this much off the price of a piece at the forge (`forgeDiscount`); a plan counts for its own recipe only. */
  | { readonly kind: 'forge'; readonly off: Readonly<Resources>; readonly recipe: string | null }

/** The most a siege boost may give: it helps, it does not decide. */
export const MOST_BOOST = 5

export type WareArt = 'ration' | 'bandage' | 'drill' | 'contract' | 'whetstone' | 'padding' | MaterialId | 'plan' | 'vial' | 'flask' | 'carboy' | 'essence'

export interface Ware {
  readonly id: string
  readonly merchant: Exclude<MerchantId, 'weaver'>
  readonly name: string
  readonly note: string
  readonly art: WareArt
  /** Worth in Base Gold, before the day's drift, the demand and the merchant's margin. */
  readonly worth: number
  /** What comes with one: essence straight into the purse, or something into the pack. */
  readonly gives: { readonly essence: number } | { readonly pack: string }
  /** How many a restock brings, least and most. Left out: the merchant does not sell it, only buys it. */
  readonly stock?: readonly [least: number, most: number]
  /** How many the merchant buys off you between two restocks. Left out: none. */
  readonly buys?: number
  /** How likely a restock has it, 0-1. Left out: always. */
  readonly chance?: number
}

/** What can lie in the pack. */
export interface PackItem {
  readonly id: string
  readonly name: string
  readonly art: WareArt
  readonly effect: SupplyEffect
}

const supply = (id: string, name: string, art: WareArt, effect: SupplyEffect): PackItem => ({ id, name, art, effect })

const SUPPLIES: readonly PackItem[] = [
  supply('rations', 'Field Rations', 'ration', { kind: 'reinforce', seconds: 600 }),
  supply('bandages', 'Bandage Rolls', 'bandage', { kind: 'reinforce', seconds: 240 }),
  supply('drill-book', 'Drill Ledger', 'drill', { kind: 'train', seconds: 300 }),
  supply('contract-vanguard', 'Vanguard Contract', 'contract', { kind: 'recruit', role: 'vanguard', tier: 1, count: 2 }),
  supply('contract-shield', 'Shieldbearer Contract', 'contract', { kind: 'recruit', role: 'shieldbearer', tier: 1, count: 2 }),
  supply('whetstones', 'Whetstone Set', 'whetstone', { kind: 'siege-boost', stat: 'power', percent: 3 }),
  supply('padding', 'Padded Liners', 'padding', { kind: 'siege-boost', stat: 'defense', percent: 3 }),
]

const forge = (gold: number, essence: number): SupplyEffect => ({ kind: 'forge', off: { gold, essence }, recipe: null })

const MATERIALS: Readonly<Record<MaterialId, PackItem & { worth: number }>> = {
  ingot: { ...supply('ingot', 'Ingot Bundle', 'ingot', forge(60, 0)), worth: 44 },
  oil: { ...supply('oil', 'Quench Oil', 'oil', forge(20, 5)), worth: 36 },
  timber: { ...supply('timber', 'Seasoned Timber', 'timber', forge(36, 0)), worth: 26 },
  hide: { ...supply('hide', 'Cured Hide', 'hide', forge(48, 0)), worth: 34 },
}

/** Every faction names its own essence. */
export const ESSENCE_NAMES: Readonly<Record<FactionId, string>> = {
  stone: 'Bedrock Essence',
  flame: 'Kindled Essence',
  gale: 'Highwind Essence',
  tide: 'Deepwater Essence',
}

export const planId = (recipe: string): string => `plan-${recipe}`

function planItem(r: Recipe): PackItem {
  return supply(planId(r.id), `Plan: ${r.name}`, 'plan', { kind: 'forge', off: { gold: 0, essence: 14 }, recipe: r.id })
}

const PLANS: readonly PackItem[] = (['stone', 'flame', 'gale', 'tide'] as const).flatMap((f) => recipesFor(f).map(planItem))

const PACK = new Map<string, PackItem>([...SUPPLIES, ...Object.values(MATERIALS), ...PLANS].map((i) => [i.id, i]))

export const packItem = (id: string): PackItem | undefined => PACK.get(id)

const inPack = (id: string): { pack: string } => ({ pack: id })

function supplyWare(id: string, worth: number, note: string, stock: readonly [number, number], chance?: number): Ware {
  const item = PACK.get(id)!
  return { id: `qm-${id}`, merchant: 'quartermaster', name: item.name, note, art: item.art, worth, gives: inPack(id), stock, chance }
}

function materialWare(merchant: 'broker' | 'trader', id: MaterialId, note: string, trade: Pick<Ware, 'stock' | 'buys'>): Ware {
  const m = MATERIALS[id]
  return { id: `${merchant}-${id}`, merchant, name: m.name, note, art: m.art, worth: m.worth, gives: inPack(id), ...trade }
}

/** Gold a single essence is worth: the rate at which the base's stores hold the two. */
export const ESSENCE_WORTH = 5
/** Essence in one load at the Trade Post. */
export const ESSENCE_LOAD = 10

const vial = (id: string, size: string, art: WareArt, essence: number, each: number, stock: readonly [number, number], f: FactionId): Ware => ({
  id: `al-${id}`, merchant: 'alchemist', name: `${size} of ${ESSENCE_NAMES[f]}`, note: `${essence} Elemental Essence, straight into your purse.`,
  art, worth: Math.round(essence * each), gives: { essence }, stock,
})

function build(faction: FactionId): readonly Ware[] {
  const recipes = recipesFor(faction)
  return [
    supplyWare('rations', 55, 'Your fallen are replaced as if ten minutes had passed.', [3, 6]),
    supplyWare('bandages', 24, 'Your fallen are replaced as if four minutes had passed.', [4, 8]),
    supplyWare('drill-book', 48, 'The Training Ground gets five minutes further at once.', [2, 5]),
    supplyWare('contract-vanguard', 95, 'Two tier 1 Vanguards join your roster.', [1, 3], 0.8),
    supplyWare('contract-shield', 95, 'Two tier 1 Shieldbearers join your roster.', [1, 3], 0.8),
    supplyWare('whetstones', 60, 'Your army has 3% more power in its next siege.', [1, 2], 0.7),
    supplyWare('padding', 60, 'Your army has 3% more defense in its next siege.', [1, 2], 0.7),

    materialWare('broker', 'ingot', 'Takes 60 gold off a piece at the forge.', { stock: [3, 7] }),
    materialWare('broker', 'oil', 'Takes 20 gold and 5 essence off a piece at the forge.', { stock: [3, 6] }),
    ...recipes.map((r): Ware => ({
      id: `br-${r.id}`, merchant: 'broker', name: `Plan: ${r.name}`, note: `Takes 14 essence off the next tier of your ${r.name}.`,
      art: 'plan', worth: 54, gives: inPack(planId(r.id)), stock: [1, 1], chance: 3 / SLOT_IDS.length,
    })),

    vial('vial', 'Vial', 'vial', 10, 6, [4, 8], faction),
    vial('flask', 'Flask', 'flask', 25, 5.8, [2, 5], faction),
    vial('carboy', 'Carboy', 'carboy', 60, 5.6, [1, 2], faction),

    {
      id: 'trader-essence', merchant: 'trader', name: `Load of ${ESSENCE_NAMES[faction]}`, note: `${ESSENCE_LOAD} Elemental Essence a load.`,
      art: 'essence', worth: ESSENCE_LOAD * ESSENCE_WORTH, gives: { essence: ESSENCE_LOAD }, stock: [2, 4], buys: 10,
    },
    materialWare('trader', 'timber', 'Takes 36 gold off a piece at the forge.', { stock: [3, 6], buys: 10 }),
    materialWare('trader', 'hide', 'Takes 48 gold off a piece at the forge.', { stock: [2, 5], buys: 10 }),
    materialWare('trader', 'ingot', 'Sold by the Broker; bought here.', { buys: 8 }),
    materialWare('trader', 'oil', 'Sold by the Broker; bought here.', { buys: 8 }),
  ]
}

const WARES: Readonly<Record<FactionId, readonly Ware[]>> = { stone: build('stone'), flame: build('flame'), gale: build('gale'), tide: build('tide') }

/** Everything a faction's Marketplace can ever have, in the order it is shown. */
export const waresOf = (faction: FactionId): readonly Ware[] => WARES[faction]

export const wareById = (faction: FactionId, id: string): Ware | undefined => WARES[faction].find((w) => w.id === id)
