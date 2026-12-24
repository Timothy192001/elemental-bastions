// The cities that come with the game. The four faction presets are copies of the starter with changes laid over
// them, made the way any further city would be.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { duplicateBlueprintWithOverrides } from './duplicate.ts'
import type { CityBlueprint, PlotBlueprint, PlotKind } from './types.ts'

const BACK = Math.PI

const plot = (
  id: string,
  kind: PlotKind,
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  yaw = 0,
): PlotBlueprint => ({ id, kind, x, z, yaw, width, depth, height })

/** Seven districts round a plaza: War Gate in front (+z), homes behind, trade to the front, fighters to the back. */
export const STARTER_STRONGHOLD_BLUEPRINT: CityBlueprint = {
  schema: 1,
  id: 'starter-stronghold',
  name: 'Starter Stronghold',
  faction: 'stone',
  seed: 1,
  density: 'medium',
  origin: { x: 0, y: 0, z: 0, yaw: 0 },
  ground: { halfWidth: 46, halfDepth: 52 },
  districts: [
    {
      id: 'plaza',
      kind: 'plaza',
      x: 0,
      z: 0,
      yaw: 0,
      width: 26,
      depth: 26,
      plots: [plot('court', 'court', 0, 0, 22, 22, 0.1), plot('monument', 'monument', 0, 0, 5, 5, 6)],
      props: [
        { kind: 'bench', count: 6, place: 'edge' },
        { kind: 'planter', count: 6, place: 'edge' },
        { kind: 'banner', count: 4, place: 'edge' },
      ],
    },
    {
      id: 'market',
      kind: 'market',
      x: -28,
      z: 20,
      yaw: 0,
      width: 22,
      depth: 24,
      plots: [
        plot('market-hall', 'hall', 0, 6.5, 14, 9, 4.4, BACK),
        ...[-7.6, -2.6, 2.6, 7.6].map((x, i) => plot(`stall-back-${i + 1}`, 'stall', x, -1.5, 3.6, 2.8, 2.9, BACK)),
        ...[-7.6, -2.6, 2.6, 7.6].map((x, i) => plot(`stall-front-${i + 1}`, 'stall', x, -8, 3.6, 2.8, 2.9)),
      ],
      props: [
        { kind: 'crate', count: 9, place: 'wall' },
        { kind: 'barrel', count: 7, place: 'wall' },
        { kind: 'banner', count: 2, place: 'edge' },
      ],
    },
    {
      id: 'forge',
      kind: 'forge',
      x: 28,
      z: 20,
      yaw: 0,
      width: 22,
      depth: 24,
      plots: [
        plot('smithy', 'hall', -2.5, 6, 13, 10, 4.8, BACK),
        plot('furnace', 'furnace', 8, 5, 5, 5, 8.5, BACK),
        plot('coal-store', 'store', -7.5, -6, 5.5, 4.5, 2.8, Math.PI / 2),
        plot('work-yard', 'yard', 3.5, -5.5, 12, 9, 0.08),
      ],
      props: [
        { kind: 'crate', count: 5, place: 'wall' },
        { kind: 'barrel', count: 5, place: 'wall' },
        { kind: 'brazier', count: 3, place: 'scatter' },
        { kind: 'weaponRack', count: 2, place: 'edge' },
      ],
    },
    {
      id: 'barracks',
      kind: 'barracks',
      x: -28,
      z: -10,
      yaw: 0,
      width: 22,
      depth: 26,
      plots: [
        plot('longhouse-west', 'longhouse', -6, -4.5, 8, 15, 3.6),
        plot('longhouse-east', 'longhouse', 6, -4.5, 8, 15, 3.6),
        plot('drill-yard', 'yard', 0, 8, 18, 8, 0.08),
      ],
      props: [
        { kind: 'weaponRack', count: 4, place: 'edge' },
        { kind: 'banner', count: 3, place: 'edge' },
        { kind: 'barrel', count: 4, place: 'wall' },
        { kind: 'crate', count: 4, place: 'wall' },
      ],
    },
    {
      id: 'arena-quarter',
      kind: 'arenaQuarter',
      x: 28,
      z: -10,
      yaw: 0,
      width: 22,
      depth: 26,
      plots: [
        plot('arena', 'arena', 0, -3.5, 18, 18, 5),
        plot('pavilion-west', 'pavilion', -8, 9.5, 4, 4, 2.8),
        plot('pavilion-east', 'pavilion', 8, 9.5, 4, 4, 2.8),
      ],
      props: [
        { kind: 'banner', count: 6, place: 'edge' },
        { kind: 'brazier', count: 4, place: 'edge' },
        { kind: 'bench', count: 3, place: 'scatter' },
      ],
    },
    {
      id: 'residential',
      kind: 'residential',
      x: 0,
      z: -34,
      yaw: 0,
      width: 60,
      depth: 22,
      plots: [
        ...[-25, -16, -7.5, 7.5, 16, 25].map((x, i) => plot(`house-north-${i + 1}`, 'house', x, 6, 7.6, 7, 3.4, BACK)),
        ...[-25.5, -17, -8.5, 0, 8.5, 17, 25.5].map((x, i) => plot(`house-south-${i + 1}`, 'house', x, -6.2, 7.2, 7, 3.4)),
      ],
      props: [
        { kind: 'planter', count: 9, place: 'wall' },
        { kind: 'barrel', count: 6, place: 'wall' },
        { kind: 'crate', count: 4, place: 'wall' },
      ],
    },
    {
      id: 'war-gate',
      kind: 'warGate',
      x: 0,
      z: 44,
      yaw: 0,
      width: 84,
      depth: 14,
      plots: [
        plot('tower-west', 'gateTower', -8.5, 0, 7, 9, 10),
        plot('tower-east', 'gateTower', 8.5, 0, 7, 9, 10),
        plot('arch', 'gateArch', 0, 0, 10, 6, 8),
        plot('rampart-west', 'rampart', -26, 0, 28, 5, 6),
        plot('rampart-east', 'rampart', 26, 0, 28, 5, 6),
      ],
      props: [
        { kind: 'brazier', count: 4, place: 'wall' },
        { kind: 'weaponRack', count: 3, place: 'wall' },
        { kind: 'crate', count: 4, place: 'wall' },
      ],
    },
  ],
  roads: [
    { id: 'gate-avenue', kind: 'grid', points: [{ x: 0, z: 11 }, { x: 0, z: 52 }], width: 6, lanternEvery: 9 },
    { id: 'home-avenue', kind: 'grid', points: [{ x: 0, z: -11 }, { x: 0, z: -34 }], width: 5, lanternEvery: 9 },
    { id: 'west-street', kind: 'grid', points: [{ x: -11, z: 5.5 }, { x: -39, z: 5.5 }], width: 4.6, lanternEvery: 9 },
    { id: 'east-street', kind: 'grid', points: [{ x: 11, z: 5.5 }, { x: 39, z: 5.5 }], width: 4.6, lanternEvery: 9 },
    { id: 'home-lane', kind: 'grid', points: [{ x: -28, z: -34 }, { x: 28, z: -34 }], width: 4, lanternEvery: 11 },
    {
      id: 'west-lane',
      kind: 'spline',
      points: [{ x: -36, z: 5.5 }, { x: -41.6, z: 0 }, { x: -42, z: -18 }, { x: -38, z: -31 }, { x: -27, z: -34 }],
      width: 3,
      lanternEvery: 12,
    },
    {
      id: 'east-lane',
      kind: 'spline',
      points: [{ x: 36, z: 5.5 }, { x: 41.6, z: 0 }, { x: 42, z: -18 }, { x: 38, z: -31 }, { x: 27, z: -34 }],
      width: 3,
      lanternEvery: 12,
    },
  ],
  factionOverrides: {
    flame: { propSwap: { planter: 'brazier' } },
    gale: { propSwap: { brazier: 'banner' } },
  },
}

/** Broad and square: a longer market hall, a heavier gate, wide straight streets. */
const STONE = duplicateBlueprintWithOverrides(STARTER_STRONGHOLD_BLUEPRINT, {
  id: 'stone-slatehold',
  name: 'Slatehold',
  faction: 'stone',
  seed: 11,
  districts: {
    market: { plots: { 'market-hall': { width: 17, height: 4.8 } } },
    'war-gate': { plots: { 'tower-west': { depth: 11, height: 11 }, 'tower-east': { depth: 11, height: 11 } } },
  },
  roads: { 'home-avenue': { width: 6 } },
})

/** Forge first: the smithy takes the plaza's side of town with two furnaces, and the market moves across. */
const FLAME = duplicateBlueprintWithOverrides(STARTER_STRONGHOLD_BLUEPRINT, {
  id: 'flame-cinderlock',
  name: 'Cinderlock',
  faction: 'flame',
  seed: 23,
  districts: {
    market: { x: 28 },
    forge: {
      x: -28,
      plots: { smithy: { x: 0, width: 11 }, furnace: { x: 8.25, height: 10 } },
      addPlots: [plot('furnace-west', 'furnace', -8.25, 5, 5, 5, 10, BACK)],
    },
    plaza: { plots: { monument: { height: 7.5 } } },
    residential: { plots: { 'house-south-1': null, 'house-south-7': null } },
  },
})

/** Loose and open: the homes turn to the wind, the streets bend, the fighters' quarters change sides. */
const GALE = duplicateBlueprintWithOverrides(STARTER_STRONGHOLD_BLUEPRINT, {
  id: 'gale-kitemoor',
  name: 'Kitemoor',
  faction: 'gale',
  seed: 37,
  districts: {
    barracks: { x: 28 },
    'arena-quarter': { x: -28 },
    plaza: { plots: { monument: { height: 11 } } },
    residential: {
      plots: {
        'house-south-1': { yaw: 0.16, width: 6.2, depth: 6.2 },
        'house-south-2': { yaw: -0.14, width: 6.2, depth: 6.2, height: 4.4 },
        'house-south-3': { yaw: 0.12, width: 6.2, depth: 6.2 },
        'house-south-4': { width: 6.2, depth: 6.2, height: 5 },
        'house-south-5': { yaw: -0.12, width: 6.2, depth: 6.2 },
        'house-south-6': { yaw: 0.14, width: 6.2, depth: 6.2, height: 4.4 },
        'house-south-7': { yaw: -0.16, width: 6.2, depth: 6.2 },
      },
    },
  },
  roads: {
    'west-street': { kind: 'spline', points: [{ x: -11, z: 4 }, { x: -20, z: 5.9 }, { x: -30, z: 5.2 }, { x: -39, z: 5.5 }], width: 4 },
    'east-street': { kind: 'spline', points: [{ x: 11, z: 4 }, { x: 20, z: 5.9 }, { x: 30, z: 5.2 }, { x: 39, z: 5.5 }], width: 4 },
  },
})

/** Trade first: a wider plaza basin, a second market hall where the stalls' back row stood, and narrower lanes. */
const TIDE = duplicateBlueprintWithOverrides(STARTER_STRONGHOLD_BLUEPRINT, {
  id: 'tide-rillmarch',
  name: 'Rillmarch',
  faction: 'tide',
  seed: 41,
  districts: {
    plaza: { plots: { monument: { width: 8, depth: 8, height: 4 } } },
    market: {
      plots: {
        'market-hall': { x: -5.5, width: 9.5 },
        'stall-back-1': { z: -2 },
        'stall-back-4': { z: -2 },
      },
      addPlots: [plot('fish-hall', 'hall', 5.5, 6.5, 9.5, 9, 4, BACK)],
    },
    'arena-quarter': { plots: { arena: { height: 4.2 } } },
  },
  roads: { 'west-lane': { width: 2.6 }, 'east-lane': { width: 2.6 } },
})

/** One city plan for each faction. Any of them can still be copied into any other faction. */
export const FACTION_CITY_BLUEPRINTS: Readonly<Record<FactionId, CityBlueprint>> = {
  stone: STONE,
  flame: FLAME,
  gale: GALE,
  tide: TIDE,
}

export const CITY_BLUEPRINTS: readonly CityBlueprint[] = [
  STARTER_STRONGHOLD_BLUEPRINT,
  ...FACTION_IDS.map((f) => FACTION_CITY_BLUEPRINTS[f]),
]
