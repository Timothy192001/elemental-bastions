// The Blacksmith's blueprints as data: nine a faction, one for each slot. Names were written for this game.
// Pure. What the numbers mean is in blacksmith.ts.
import type { FactionId, StatId } from '../core/index.ts'

/** The screen's three tabs. */
export type ForgeTab = 'hero' | 'army' | 'gadgets'
/** Who carries the piece. */
export type Wearer = 'hero' | 'army'
export type GearKind = 'weapon' | 'armor' | 'gadget'

export type SlotId =
  | 'hero-weapon' | 'hero-bracers' | 'hero-armor'
  | 'army-melee' | 'army-ranged' | 'army-armor'
  | 'gadget-strike' | 'gadget-ward' | 'gadget-field'

export interface SlotInfo {
  tab: ForgeTab
  wearer: Wearer
  kind: GearKind
  label: string
  /** Stat points a piece in this slot gives at each tier: the same for every faction. */
  points: readonly number[]
  /** What tier 1 costs: the same for every faction. */
  gold: number
  essence: number
}

const MAIN = [4, 6, 8, 10, 12] as const
const SIDE = [3, 4, 5, 6, 8] as const

export const SLOTS: Readonly<Record<SlotId, SlotInfo>> = {
  'hero-weapon': { tab: 'hero', wearer: 'hero', kind: 'weapon', label: 'Weapon', points: MAIN, gold: 100, essence: 10 },
  'hero-bracers': { tab: 'hero', wearer: 'hero', kind: 'armor', label: 'Bracers', points: SIDE, gold: 60, essence: 10 },
  'hero-armor': { tab: 'hero', wearer: 'hero', kind: 'armor', label: 'Armor', points: MAIN, gold: 100, essence: 10 },
  'army-melee': { tab: 'army', wearer: 'army', kind: 'weapon', label: 'Front rank', points: MAIN, gold: 140, essence: 10 },
  'army-ranged': { tab: 'army', wearer: 'army', kind: 'weapon', label: 'Back rank', points: SIDE, gold: 90, essence: 10 },
  'army-armor': { tab: 'army', wearer: 'army', kind: 'armor', label: 'Army armor', points: MAIN, gold: 140, essence: 10 },
  'gadget-strike': { tab: 'gadgets', wearer: 'hero', kind: 'gadget', label: 'Strike gadget', points: SIDE, gold: 50, essence: 20 },
  'gadget-ward': { tab: 'gadgets', wearer: 'hero', kind: 'gadget', label: 'Ward gadget', points: SIDE, gold: 50, essence: 20 },
  'gadget-field': { tab: 'gadgets', wearer: 'army', kind: 'gadget', label: 'Field gadget', points: SIDE, gold: 70, essence: 25 },
}

export const SLOT_IDS = Object.keys(SLOTS) as SlotId[]

/** How a piece shares out its points: stats and their weights, which add up to 100. */
export type StatWeights = Readonly<Partial<Record<StatId, number>>>

export interface Blueprint {
  /** `<faction>-<slot>`, which is what a save stores. */
  id: string
  faction: FactionId
  slot: SlotId
  name: string
  lore: string
  weights: StatWeights
}

type Entry = readonly [name: string, lore: string, weights: StatWeights]

const TABLE: Readonly<Record<FactionId, Readonly<Record<SlotId, Entry>>>> = {
  stone: {
    'hero-weapon': ['Cairnbreaker Maul', 'A river boulder on an oak haft. It asks only once.', { power: 60, defense: 20, endurance: 20 }],
    'hero-bracers': ['Quarry Grips', 'Slate knuckles, worn smooth by practice.', { power: 40, recovery: 40, agility: 20 }],
    'hero-armor': ['Deepstrata Plate', 'Seven beds of stone, pressed into one.', { defense: 50, health: 50 }],
    'army-melee': ['Ridgewall Glaives', 'Long blades for a line that does not step back.', { power: 60, defense: 40 }],
    'army-ranged': ['Gravel Slings', 'Every field is full of ammunition.', { power: 40, agility: 60 }],
    'army-armor': ['Hillguard Mantles', 'Shoulders like a hillside.', { defense: 50, health: 30, endurance: 20 }],
    'gadget-strike': ['Tremor Peg', 'Drive it in, and the ground speaks.', { power: 40, agility: 60 }],
    'gadget-ward': ['Keystone Charm', 'While it holds, so do you.', { recovery: 60, endurance: 40 }],
    'gadget-field': ['Rampart Seed', 'Plant at dusk, shelter by nightfall.', { recovery: 50, endurance: 50 }],
  },
  tide: {
    'hero-weapon': ['Undertow Crescent', 'It cuts on the way back.', { power: 50, health: 25, agility: 25 }],
    'hero-bracers': ['Eddy Wraps', 'Wet silk that remembers every turn.', { recovery: 50, agility: 50 }],
    'hero-armor': ['Pearlscale Coat', 'Light as spray, layered like a shoal.', { health: 50, defense: 50 }],
    'army-melee': ['Reefpoint Spears', 'Coral grows sharper each season.', { power: 60, health: 40 }],
    'army-ranged': ['Icicle Throwers', 'Winter, handed out by the bundle.', { power: 50, endurance: 50 }],
    'army-armor': ['Harbor Lamellar', 'Tied with sailor knots, so it never slips.', { defense: 40, health: 40, endurance: 20 }],
    'gadget-strike': ['Geyser Flask', 'Do not shake. Then shake.', { power: 60, endurance: 40 }],
    'gadget-ward': ['Moonwell Locket', 'One drop from a well that never dries.', { recovery: 60, health: 40 }],
    'gadget-field': ['Mist Lantern', 'It lights the way for friends only.', { agility: 50, recovery: 50 }],
  },
  flame: {
    'hero-weapon': ['Kilnheart Saber', 'Still warm from the day it was made.', { power: 60, endurance: 40 }],
    'hero-bracers': ['Cinder Cuffs', 'They glow a breath before you strike.', { agility: 50, power: 30, recovery: 20 }],
    'hero-armor': ['Emberweave Harness', 'Woven in the furnace, so it fears none.', { defense: 50, health: 50 }],
    'army-melee': ['Brandmarch Blades', 'A column of torches with an edge.', { power: 60, endurance: 40 }],
    'army-ranged': ['Sparkfall Bows', 'The night sky, arriving early.', { power: 40, agility: 60 }],
    'army-armor': ['Ashguard Vests', 'What has burned once will not burn again.', { defense: 60, health: 40 }],
    'gadget-strike': ['Flare Capsule', 'Small sun, short temper.', { power: 50, endurance: 50 }],
    'gadget-ward': ['Hearthstone Ember', 'A coal from home, never let out.', { recovery: 60, health: 40 }],
    'gadget-field': ['War Bellows', 'One long breath for the whole line.', { recovery: 60, endurance: 40 }],
  },
  gale: {
    'hero-weapon': ['Thermal Fan-Staff', 'Closed, a staff. Open, the weather.', { power: 50, agility: 30, endurance: 20 }],
    'hero-bracers': ['Slipstream Bands', 'The air makes room for them.', { agility: 50, endurance: 50 }],
    'hero-armor': ['Cloudstitch Mantle', 'Nothing to hit, and then something.', { defense: 50, health: 50 }],
    'army-melee': ['Kestrel Hooks', 'In, out, and already uphill.', { power: 60, agility: 40 }],
    'army-ranged': ['Whistling Darts', 'You hear the one that missed.', { power: 50, agility: 50 }],
    'army-armor': ['Featherquilt Jacks', 'A hundred small pockets of still air.', { defense: 50, health: 50 }],
    'gadget-strike': ['Squall Whistle', 'One note, three broken fences.', { power: 60, recovery: 40 }],
    'gadget-ward': ['Stillair Bell', 'Ring it, and the wind holds its breath.', { defense: 50, recovery: 50 }],
    'gadget-field': ['Updraft Kite', 'It carries orders faster than runners.', { recovery: 50, endurance: 50 }],
  },
}

export const BLUEPRINTS: readonly Blueprint[] = (Object.keys(TABLE) as FactionId[]).flatMap((faction) =>
  SLOT_IDS.map((slot) => {
    const [name, lore, weights] = TABLE[faction][slot]
    return { id: `${faction}-${slot}`, faction, slot, name, lore, weights }
  }),
)
