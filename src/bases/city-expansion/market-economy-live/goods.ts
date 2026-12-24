// What the caravans carry (pure data). The ids are the Marketplace pack's own (rations, ingot, timber, ...), so what is
// bought here can go into the same pack; `worth` is Base Gold for one, before any price moves.
import type { FactionId } from '../../core/index.ts'

export type GoodId =
  | 'rations' | 'bandages' | 'drill-book' | 'contract-vanguard' | 'contract-shield' | 'whetstones' | 'padding'
  | 'ingot' | 'oil' | 'timber' | 'hide' | 'essence'

/** How a load looks on a wagon (cargo.ts). */
export type CargoKind = 'crate' | 'sack' | 'barrel' | 'jar' | 'chest' | 'ingots' | 'bale' | 'flasks'

export interface CaravanGood {
  readonly id: GoodId
  readonly name: string
  /** What a bundle of them is called. */
  readonly bundle: string
  readonly note: string
  readonly worth: number
  /** Pieces in a bundle, least and most, in steps of `step`. */
  readonly lot: readonly [least: number, most: number, step: number]
  /** The least a piece may ever cost, as a share of its worth. Goods that a trade post buys back stay well above what it
   *  pays (at most 0.76 of worth), so nothing can be carried from the caravan to the counter for profit. */
  readonly floor: number
  readonly cargo: CargoKind
}

const good = (id: GoodId, name: string, bundle: string, note: string, worth: number, lot: CaravanGood['lot'], floor: number, cargo: CargoKind): CaravanGood =>
  ({ id, name, bundle, note, worth, lot, floor, cargo })

export const GOODS: Readonly<Record<GoodId, CaravanGood>> = {
  rations: good('rations', 'Field Rations', 'Ration Wagonload', 'Each replaces the fallen as if ten minutes had passed.', 55, [4, 8, 1], 0.7, 'sack'),
  bandages: good('bandages', 'Bandage Rolls', 'Surgeon\u2019s Bale', 'Each replaces the fallen as if four minutes had passed.', 24, [6, 12, 2], 0.7, 'bale'),
  'drill-book': good('drill-book', 'Drill Ledgers', 'Drillmaster\u2019s Chest', 'Each puts the Training Ground five minutes further.', 48, [3, 6, 1], 0.7, 'chest'),
  'contract-vanguard': good('contract-vanguard', 'Vanguard Contracts', 'Vanguard Muster', 'Each brings two tier 1 Vanguards.', 95, [2, 4, 1], 0.72, 'chest'),
  'contract-shield': good('contract-shield', 'Shieldbearer Contracts', 'Shieldbearer Muster', 'Each brings two tier 1 Shieldbearers.', 95, [2, 4, 1], 0.72, 'chest'),
  whetstones: good('whetstones', 'Whetstone Sets', 'Grinder\u2019s Crate', 'Each gives 3% more power in one siege.', 60, [2, 3, 1], 0.76, 'crate'),
  padding: good('padding', 'Padded Liners', 'Quilter\u2019s Bale', 'Each gives 3% more defense in one siege.', 60, [2, 3, 1], 0.76, 'bale'),
  ingot: good('ingot', 'Ingot Bundles', 'Foundry Load', 'Each takes 60 gold off a piece at the forge.', 44, [6, 14, 2], 0.84, 'ingots'),
  oil: good('oil', 'Quench Oil', 'Oil Jar Rack', 'Each takes 20 gold and 5 essence off a piece at the forge.', 36, [5, 10, 1], 0.84, 'jar'),
  timber: good('timber', 'Seasoned Timber', 'Timber Stack', 'Each takes 36 gold off a piece at the forge.', 26, [10, 18, 2], 0.84, 'crate'),
  hide: good('hide', 'Cured Hides', 'Tanner\u2019s Bale', 'Each takes 48 gold off a piece at the forge.', 34, [6, 12, 2], 0.84, 'bale'),
  essence: good('essence', 'Elemental Essence', 'Sealed Essence Case', 'Straight into your purse.', 5, [40, 100, 20], 0.88, 'flasks'),
}

export const GOOD_IDS = Object.keys(GOODS) as GoodId[]

/** What each faction's caravans are known for: cheaper while they are in town, and what their wagons are piled with. */
export const SPECIALTIES: Readonly<Record<FactionId, readonly GoodId[]>> = {
  stone: ['ingot', 'whetstones', 'contract-shield'],
  flame: ['oil', 'contract-vanguard', 'drill-book'],
  tide: ['essence', 'bandages', 'rations'],
  gale: ['timber', 'hide', 'padding'],
}

/** Each faction's trading houses. */
export const HOUSES: Readonly<Record<FactionId, readonly string[]>> = {
  stone: ['Slateback Haulers', 'The Plumbline Company', 'Quarrymoor Carters'],
  flame: ['Cinderwheel Traders', 'The Banked Ember Company', 'Kilnroad Carters'],
  tide: ['Rillwater Factors', 'The Ninth Wave Company', 'Saltmere Carriers'],
  gale: ['Highreed Wayfarers', 'The Long Kite Company', 'Moorwind Carters'],
}

/** The kinds of cargo on a visitor's wagons: their specialties' first, always four different ones. */
export function cargoOf(visitor: FactionId): CargoKind[] {
  const kinds = [...SPECIALTIES[visitor].map((g) => GOODS[g].cargo), 'crate', 'sack', 'barrel', 'jar'] as CargoKind[]
  return [...new Set(kinds)].slice(0, 4)
}
