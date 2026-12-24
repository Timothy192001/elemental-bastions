// What can stand on a ring slot: one standard footprint per building, so any of them can be set down any number of
// times. Pure data. Local frame: metres round the building's middle, its front (door side) at +z.
import type { DistrictKind, PlotBlueprint, PlotKind, PropMix } from '../../city-details/district-composer/types.ts'

export type BuildingKind =
  | 'plaza' | 'citadel-keep' | 'market' | 'training-yard' | 'blacksmith' | 'sparring-ring' | 'cottages' | 'guardhouse' | 'storehouse'
  | 'market-row' | 'workshops' | 'barracks' | 'stables' | 'homes'
  | 'shrine'
  | 'army-camp' | 'war-college' | 'grand-market' | 'caravan-yard' | 'housing-quarter'
  | 'war-camp' | 'parade-ground' | 'grand-arena'

/** What a building is for: the groups a preview or a map key sorts them into. */
export type DistrictGroup = 'civic' | 'trade' | 'craft' | 'military' | 'homes'

export interface BuildingSpec {
  name: string
  plural: string
  group: DistrictGroup
  /** How the city composer files it. */
  district: DistrictKind
  width: number
  depth: number
  /** Soldiers it houses. */
  garrison: number
  plots: readonly Readonly<PlotBlueprint>[]
  props: readonly Readonly<PropMix>[]
}

const p = (id: string, kind: PlotKind, x: number, z: number, width: number, depth: number, height: number, yaw = 0): PlotBlueprint =>
  ({ id, kind, x, z, yaw, width, depth, height })
const mix = (kind: PropMix['kind'], count: number, place: PropMix['place']): PropMix => ({ kind, count, place })
const BACK = Math.PI
/** `count` of the same thing side by side, `step` apart, round x = 0. */
const row = (id: string, kind: PlotKind, count: number, step: number, z: number, w: number, d: number, h: number, yaw = 0): PlotBlueprint[] =>
  Array.from({ length: count }, (_, i) => p(`${id}-${i + 1}`, kind, (i - (count - 1) / 2) * step, z, w, d, h, yaw))

export const BUILDINGS: Readonly<Record<BuildingKind, BuildingSpec>> = {
  // Ring 1: the starter base.
  plaza: {
    name: 'Plaza', plural: 'Plazas', group: 'civic', district: 'plaza', width: 20, depth: 20, garrison: 0,
    plots: [p('court', 'court', 0, 0, 18, 18, 0.1), p('monument', 'monument', 0, 0, 4, 4, 5)],
    props: [mix('bench', 4, 'edge'), mix('planter', 4, 'edge')],
  },
  'citadel-keep': {
    name: 'Citadel', plural: 'Citadels', group: 'civic', district: 'plaza', width: 18, depth: 14, garrison: 0,
    plots: [p('keep', 'hall', 0, -1, 14, 11, 7)],
    props: [mix('banner', 2, 'edge')],
  },
  market: {
    name: 'Marketplace', plural: 'Marketplaces', group: 'trade', district: 'market', width: 18, depth: 18, garrison: 0,
    plots: [p('hall', 'hall', 0, -4.5, 13, 8, 4.2), ...row('stall', 'stall', 3, 5.4, 5, 3.6, 2.8, 2.8)],
    props: [mix('crate', 5, 'wall'), mix('barrel', 3, 'wall')],
  },
  'training-yard': {
    name: 'Training Yard', plural: 'Training Yards', group: 'military', district: 'barracks', width: 18, depth: 18, garrison: 0,
    plots: [p('armoury', 'store', 0, -6, 10, 5, 3), p('yard', 'yard', 0, 3, 16, 11, 0.08)],
    props: [mix('weaponRack', 4, 'edge'), mix('banner', 2, 'edge')],
  },
  blacksmith: {
    name: 'Blacksmith', plural: 'Blacksmiths', group: 'craft', district: 'forge', width: 18, depth: 18, garrison: 0,
    plots: [p('smithy', 'hall', -3, -4, 11, 9, 4.6), p('furnace', 'furnace', 6, -5, 5, 5, 8), p('yard', 'yard', 0, 5, 14, 7, 0.08)],
    props: [mix('crate', 3, 'wall'), mix('barrel', 3, 'wall'), mix('brazier', 2, 'scatter')],
  },
  'sparring-ring': {
    name: 'Arena', plural: 'Arenas', group: 'civic', district: 'arenaQuarter', width: 18, depth: 18, garrison: 0,
    plots: [p('ring', 'arena', 0, 0, 16, 16, 4)],
    props: [mix('banner', 3, 'edge')],
  },
  cottages: {
    name: 'Cottage Pair', plural: 'Cottage Pairs', group: 'homes', district: 'residential', width: 16, depth: 12, garrison: 0,
    plots: row('house', 'house', 2, 8, -1, 7, 7, 3.4),
    props: [mix('planter', 2, 'wall'), mix('barrel', 2, 'wall')],
  },
  guardhouse: {
    name: 'Guardhouse', plural: 'Guardhouses', group: 'military', district: 'barracks', width: 16, depth: 12, garrison: 8,
    plots: [p('house', 'longhouse', 0, -1, 14, 8, 3.6)],
    props: [mix('weaponRack', 2, 'edge')],
  },
  storehouse: {
    name: 'Storehouse', plural: 'Storehouses', group: 'trade', district: 'market', width: 16, depth: 12, garrison: 0,
    plots: row('store', 'store', 2, 8, -1.5, 6.6, 7, 3.4),
    props: [mix('crate', 4, 'wall'), mix('barrel', 3, 'wall')],
  },

  // Ring 2 on: a town's streets.
  'market-row': {
    name: 'Market Row', plural: 'Market Rows', group: 'trade', district: 'market', width: 22, depth: 13, garrison: 0,
    plots: [...row('stall', 'stall', 4, 5.2, 3, 3.6, 2.8, 2.9), ...row('back-stall', 'stall', 4, 5.2, -4, 3.6, 2.8, 2.9)],
    props: [mix('crate', 4, 'wall'), mix('barrel', 2, 'wall')],
  },
  workshops: {
    name: 'Workshops', plural: 'Workshops', group: 'craft', district: 'forge', width: 24, depth: 14, garrison: 0,
    plots: [p('shop', 'hall', -5, -1, 12, 9, 4.4), p('kiln', 'furnace', 5, -2, 5, 5, 7), p('store', 'store', 9.7, 3, 4, 4.6, 2.8)],
    props: [mix('crate', 4, 'wall'), mix('barrel', 3, 'wall')],
  },
  barracks: {
    name: 'Barracks', plural: 'Barracks', group: 'military', district: 'barracks', width: 24, depth: 16, garrison: 12,
    plots: [p('west', 'longhouse', -7.5, -0.5, 8, 14, 3.6), p('east', 'longhouse', 7.5, -0.5, 8, 14, 3.6), p('yard', 'yard', 0, 0, 5, 14, 0.08)],
    props: [mix('weaponRack', 2, 'edge'), mix('banner', 2, 'edge')],
  },
  stables: {
    name: 'Stables', plural: 'Stables', group: 'military', district: 'barracks', width: 24, depth: 14, garrison: 0,
    plots: [p('stalls', 'longhouse', -3, -3, 16, 7, 3.4), p('hay', 'store', 9, -3, 5, 6, 3), p('paddock', 'yard', 0, 3.8, 22, 5, 0.08)],
    props: [mix('barrel', 3, 'wall'), mix('crate', 2, 'wall')],
  },
  homes: {
    name: 'Homes', plural: 'Rows of Homes', group: 'homes', district: 'residential', width: 26, depth: 12, garrison: 0,
    plots: row('house', 'house', 3, 8.6, -1, 7.4, 7, 3.4),
    props: [mix('planter', 3, 'wall'), mix('barrel', 2, 'wall')],
  },

  // Ring 3 on.
  shrine: {
    name: 'Shrine Court', plural: 'Shrine Courts', group: 'civic', district: 'plaza', width: 22, depth: 17, garrison: 0,
    plots: [
      p('court', 'court', 0, 0, 20, 15, 0.1), p('monument', 'monument', 0, -2, 5, 5, 7),
      p('west', 'pavilion', -7, 0, 4, 4, 2.8), p('east', 'pavilion', 7, 0, 4, 4, 2.8),
    ],
    props: [mix('planter', 4, 'edge'), mix('bench', 2, 'edge')],
  },

  // Ring 4 on: a city's quarters.
  'army-camp': {
    name: 'Army Camp', plural: 'Army Camps', group: 'military', district: 'barracks', width: 44, depth: 23, garrison: 24,
    plots: [
      p('command', 'longhouse', 0, -7, 15, 7.5, 3.8), ...[-19, -13, 13, 19].map((x, i) => p(`tent-back-${i + 1}`, 'pavilion', x, -7, 4.6, 4.6, 2.8)),
      ...[-19, 19].map((x, i) => p(`tent-front-${i + 1}`, 'pavilion', x, 4, 4.6, 4.6, 2.8)), p('drill', 'yard', 0, 4.5, 30, 11, 0.08),
    ],
    props: [mix('weaponRack', 5, 'edge'), mix('banner', 4, 'edge')],
  },
  'war-college': {
    name: 'War College', plural: 'War Colleges', group: 'civic', district: 'arenaQuarter', width: 30, depth: 22, garrison: 0,
    plots: [
      p('hall', 'hall', 0, -5, 18, 11, 6), p('west', 'pavilion', -12, 5, 5, 5, 3), p('east', 'pavilion', 12, 5, 5, 5, 3),
      p('yard', 'yard', 0, 6, 16, 8, 0.08),
    ],
    props: [mix('banner', 4, 'edge'), mix('bench', 2, 'edge')],
  },
  'grand-market': {
    name: 'Grand Market', plural: 'Grand Markets', group: 'trade', district: 'market', width: 40, depth: 24, garrison: 0,
    plots: [
      p('hall', 'hall', 0, -6, 20, 10, 5.4), p('west-store', 'store', -15, -6.5, 7, 7, 3.4), p('east-store', 'store', 15, -6.5, 7, 7, 3.4),
      ...row('stall', 'stall', 7, 5.4, 6.5, 3.6, 2.8, 2.9),
    ],
    props: [mix('crate', 6, 'wall'), mix('barrel', 4, 'wall')],
  },
  'caravan-yard': {
    name: 'Caravan Yard', plural: 'Caravan Yards', group: 'trade', district: 'market', width: 36, depth: 22, garrison: 0,
    plots: [...row('store', 'store', 4, 8.6, -6, 7, 7.5, 3.4), p('yard', 'yard', 0, 4.5, 32, 10, 0.08)],
    props: [mix('crate', 7, 'wall'), mix('barrel', 4, 'wall')],
  },
  'housing-quarter': {
    name: 'Housing Quarter', plural: 'Housing Quarters', group: 'homes', district: 'residential', width: 36, depth: 24, garrison: 0,
    plots: [...row('front', 'house', 4, 8.8, 5.5, 7.4, 7, 3.4), ...row('back', 'house', 4, 8.8, -5.5, 7.4, 7, 4.4, BACK)],
    props: [mix('planter', 4, 'wall'), mix('barrel', 3, 'wall')],
  },

  // Ring 5: what only a Grand Bastion has room for.
  'war-camp': {
    name: 'War Camp', plural: 'War Camps', group: 'military', district: 'barracks', width: 60, depth: 27, garrison: 44,
    plots: [
      p('command', 'hall', 0, -8, 16, 9, 5.4), p('west', 'longhouse', -14.5, -8, 8, 9, 3.6), p('east', 'longhouse', 14.5, -8, 8, 9, 3.6),
      ...[-26, -21, 21, 26].map((x, i) => p(`tent-back-${i + 1}`, 'pavilion', x, -8, 4.2, 4.6, 2.8)),
      ...[-26, -21, 21, 26].map((x, i) => p(`tent-front-${i + 1}`, 'pavilion', x, 5, 4.2, 4.6, 2.8)), p('drill', 'yard', 0, 5, 36, 15, 0.08),
    ],
    props: [mix('weaponRack', 7, 'edge'), mix('banner', 5, 'edge')],
  },
  'parade-ground': {
    name: 'Parade Ground', plural: 'Parade Grounds', group: 'military', district: 'barracks', width: 50, depth: 26, garrison: 0,
    plots: [p('stand', 'pavilion', 0, -9.5, 10, 5, 3.6), p('ground', 'yard', 0, 3, 46, 18, 0.08)],
    props: [mix('banner', 8, 'edge')],
  },
  'grand-arena': {
    name: 'Grand Arena', plural: 'Grand Arenas', group: 'civic', district: 'arenaQuarter', width: 28, depth: 27, garrison: 0,
    plots: [p('arena', 'arena', 0, 0, 25, 25, 7)],
    props: [mix('banner', 4, 'edge'), mix('brazier', 3, 'edge')],
  },
}

export const BUILDING_KINDS = Object.keys(BUILDINGS) as BuildingKind[]
