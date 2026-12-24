// The 24 props as numbers: what each is for, and the room it takes. Pure. The test holds the drawn models to these.
import type { FactionId } from '../../core/index.ts'
import type { AreaKind, LocalBox, MicroPropId, MicroRole } from './types.ts'

/** Anything lower than this over a walker's way counts as standing in it. */
export const HEAD_ROOM = 2.2
export const VARIANTS = 2
/** Where the wind blows to: x and z, length 1. */
export const WIND_DIR = [0.8, 0.6] as const
/** Flags on bare poles are drawn streaming downwind (their own +x), whichever way the pole was set. */
export const FLIES: readonly MicroPropId[] = ['silk-pennant', 'ribbon-pole']
/** The width between the posts of a span at stretch 1. */
export const SPAN_INNER = 5

export interface MicroPropInfo {
  id: MicroPropId
  faction: FactionId
  name: string
  role: MicroRole
  /** What a walker cannot go through; empty for things lying flat. */
  solids: readonly LocalBox[]
  /** Half sizes of everything the prop covers, overhead parts too. */
  reach: { hw: number; hd: number }
  height: number
  /** How likely it is to be picked, by kind of place; 0 never. */
  weight: Readonly<Record<AreaKind, number>>
}

type Weights = readonly [street: number, plaza: number, market: number, courtyard: number]

function one(
  faction: FactionId, id: MicroPropId, name: string, role: MicroRole, height: number,
  solids: readonly (readonly [x: number, z: number, hw: number, hd: number])[],
  w: Weights, reach?: readonly [hw: number, hd: number],
): MicroPropInfo {
  const boxes = solids.map(([x, z, hw, hd]) => ({ x, z, hw, hd, h: height }))
  const [hw, hd] = reach ?? [
    Math.max(...boxes.map((b) => Math.abs(b.x) + b.hw)),
    Math.max(...boxes.map((b) => Math.abs(b.z) + b.hd)),
  ]
  return {
    id, faction, name, role, height, solids: boxes, reach: { hw, hd },
    weight: { street: w[0], plaza: w[1], market: w[2], courtyard: w[3] },
  }
}

const LIST: readonly MicroPropInfo[] = [
  one('tide', 'frost-lantern', 'Carved frost-lantern', 'marker', 2, [[0, 0, 0.33, 0.33]], [3, 3, 2, 2]),
  one('tide', 'dock-rope', 'Coiled dock rope', 'clutter', 0.8, [[0, 0, 0.78, 0.5]], [2, 1, 3, 2]),
  one('tide', 'ice-cistern', 'Ice-crystal cistern', 'feature', 1.75, [[0, 0, 0.95, 0.95]], [0, 3, 1, 3]),
  one('tide', 'cobble-puddle', 'Wet cobblestone puddle', 'flat', 0.05, [], [3, 2, 3, 2], [1.05, 0.85]),
  one('tide', 'dyed-banner', 'Hanging blue-dyed banner', 'marker', 3.8, [[0, 0, 0.62, 0.3]], [2, 2, 2, 1], [0.75, 0.45]),
  one('tide', 'wooden-crates', 'Wooden crates', 'clutter', 1.4, [[0, 0, 0.85, 0.6]], [2, 0, 4, 2]),

  one('stone', 'monolith-bollard', 'Mossy carved monolith', 'marker', 1.4, [[0, 0, 0.32, 0.32]], [4, 3, 2, 2]),
  one('stone', 'quarry-barrow', 'Quarry wheelbarrow', 'clutter', 0.95, [[0, 0, 0.45, 1]], [1, 0, 3, 2]),
  one('stone', 'granite-stack', 'Stacked dressed granite', 'clutter', 1.2, [[0, 0, 0.92, 0.62]], [2, 1, 2, 3]),
  one('stone', 'iron-brazier', 'Iron brazier', 'marker', 1.45, [[0, 0, 0.45, 0.45]], [2, 3, 2, 2]),
  one('stone', 'terraced-planter', 'Terraced planter box', 'edge', 1.3, [[0, 0, 1.24, 0.66]], [2, 3, 1, 3]),
  one('stone', 'bronze-bell', 'Bronze bell', 'feature', 2.6, [[0, 0, 1.08, 0.42]], [0, 3, 1, 2], [1.12, 0.5]),

  one('flame', 'obsidian-chain', 'Forged chain on obsidian posts', 'edge', 1.15, [[0, 0, 1.38, 0.2]], [3, 3, 1, 1]),
  one('flame', 'ember-cauldron', 'Glowing ember cauldron', 'marker', 1.15, [[0, 0, 0.56, 0.56]], [2, 3, 2, 3]),
  one('flame', 'basalt-obelisk', 'Volcanic basalt obelisk', 'feature', 3.3, [[0, 0, 0.55, 0.55]], [0, 3, 1, 2]),
  one('flame', 'weapon-rack', 'Blackened weapon rack', 'clutter', 2.1, [[0, 0, 1.02, 0.42]], [1, 0, 3, 3]),
  one('flame', 'silk-pennant', 'Crimson silk pennant', 'marker', 4.31, [[0, 0, 0.32, 0.32]], [3, 2, 2, 1], [1.75, 1.75]),
  one('flame', 'iron-grate', 'Iron grate', 'flat', 0.05, [], [3, 2, 2, 2], [0.78, 0.53]),

  one('gale', 'limestone-balustrade', 'Pale limestone balustrade', 'edge', 1.15, [[0, 0, 1.3, 0.22]], [3, 3, 0, 2]),
  one('gale', 'chime-arch', 'Cedar wind-chime arch', 'span', 3.9,
    [[-2.72, 0, 0.2, 0.3], [2.72, 0, 0.2, 0.3]], [1, 0, 0, 0], [3.35, 0.5]),
  one('gale', 'ribbon-pole', 'Prayer-ribbon pole', 'marker', 4, [[0, 0, 0.32, 0.32]], [2, 3, 1, 2], [1.35, 1.35]),
  one('gale', 'sandstone-bench', 'Carved sandstone bench', 'clutter', 0.63, [[0, 0, 0.98, 0.32]], [2, 3, 2, 3]),
  one('gale', 'brass-lantern', 'Hanging brass lantern', 'marker', 2.95, [[0, 0, 0.62, 0.25]], [3, 2, 3, 2]),
  one('gale', 'silk-sail', 'Fluttering silk sail', 'canopy', 3.6,
    [[-2, -1.6, 0.17, 0.17], [2, -1.6, 0.17, 0.17], [0, 1.7, 0.17, 0.17]], [0, 1, 3, 3], [2.35, 2.1]),
]

export const MICRO_PROPS = Object.fromEntries(LIST.map((p) => [p.id, p])) as Readonly<Record<MicroPropId, MicroPropInfo>>
export const MICRO_PROP_IDS: readonly MicroPropId[] = LIST.map((p) => p.id)

const of = (f: FactionId): readonly MicroPropInfo[] => LIST.filter((p) => p.faction === f)
export const FACTION_PROPS: Readonly<Record<FactionId, readonly MicroPropInfo[]>> = {
  tide: of('tide'), stone: of('stone'), flame: of('flame'), gale: of('gale'),
}
