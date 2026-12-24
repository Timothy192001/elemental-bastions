// Blacksmith crafting (EB 2.6): what can be made, what each tier costs and does in a fight, and what is carried.
// Pure: no DOM, no storage; every change returns a new object. Tests in crafting.test.ts.
//
// Why it is fair: a slot costs and gives the same in every faction, every piece takes something away as well,
// and nothing somebody carries, all together, moves one of their numbers by more than GEAR_LIMIT percent.
import { clamp, type FactionId, type Resources, type StatBlock, type StatId } from '../../core/index.ts'
import { STAT_IDS, type FactionMultipliers } from '../../factions/stats/index.ts'

export type GearTier = 1 | 2 | 3 | 4 | 5
export const GEAR_TIERS: readonly GearTier[] = [1, 2, 3, 4, 5]
export const MAX_TIER = 5

/** The most all of a wearer's gear together changes one stat, up or down, in percent. */
export const GEAR_LIMIT = 15

export type GearKind = 'weapon' | 'gadget' | 'armor'
/** Whose numbers a piece changes. */
export type Wearer = 'hero' | 'army'

export type SlotId =
  | 'hero-weapon' | 'hero-weapon-2'
  | 'gadget-strike' | 'gadget-ward' | 'gadget-field'
  | 'army-armor' | 'army-armor-2'

interface SlotInfo {
  kind: GearKind
  wearer: Wearer
  /** Price of tier 1. */
  cost: Readonly<Resources>
}

const WEAPON: SlotInfo = { kind: 'weapon', wearer: 'hero', cost: { gold: 100, essence: 10 } }
const GADGET: SlotInfo = { kind: 'gadget', wearer: 'hero', cost: { gold: 50, essence: 20 } }
const ARMOR: SlotInfo = { kind: 'armor', wearer: 'army', cost: { gold: 140, essence: 10 } }

export const SLOTS: Readonly<Record<SlotId, Readonly<SlotInfo>>> = {
  'hero-weapon': WEAPON,
  'hero-weapon-2': WEAPON,
  'gadget-strike': GADGET,
  'gadget-ward': GADGET,
  'gadget-field': { kind: 'gadget', wearer: 'army', cost: { gold: 70, essence: 25 } },
  'army-armor': ARMOR,
  'army-armor-2': ARMOR,
}
export const SLOT_IDS = Object.keys(SLOTS) as SlotId[]

/** Percent per tier for a piece's main stat, its second stat and the stat it takes from. */
export const EFFECT_PER_TIER: Readonly<Record<GearKind, readonly [main: number, second: number, drawback: number]>> = {
  weapon: [2, 1, -1],
  gadget: [1, 1, -1],
  armor: [2, 1, -1],
}

/** Each tier costs `growth` times the one before, rounded to `step`. */
export const COST = { growth: 1.8, step: 5 } as const

export interface Recipe {
  /** `<faction>-<slot>`: what a save stores. */
  id: string
  faction: FactionId
  slot: SlotId
  name: string
  main: StatId
  second: StatId
  drawback: StatId
}

type Entry = readonly [name: string, main: StatId, second: StatId, drawback: StatId]

// Power, defense and health decide a trade of blows, so every faction gets them in the same slots: power from
// weapons and strike gadgets, one of the other two from the ward, both from the first armor. What a piece takes is
// agility, recovery or endurance; only the second armor, which is for speed, gives up defense or health.
const TABLE: Readonly<Record<FactionId, Readonly<Record<SlotId, Entry>>>> = {
  stone: {
    'hero-weapon': ['Cairnbreaker Maul', 'power', 'endurance', 'agility'],
    'hero-weapon-2': ['Bedrock Pike', 'endurance', 'power', 'agility'],
    'gadget-strike': ['Tremor Peg', 'power', 'agility', 'endurance'],
    'gadget-ward': ['Keystone Charm', 'defense', 'recovery', 'agility'],
    'gadget-field': ['Rampart Seed', 'recovery', 'endurance', 'agility'],
    'army-armor': ['Hillguard Mantles', 'defense', 'health', 'agility'],
    'army-armor-2': ['Slatewalker Jerkins', 'agility', 'endurance', 'defense'],
  },
  tide: {
    'hero-weapon': ['Undertow Crescent', 'power', 'agility', 'endurance'],
    'hero-weapon-2': ['Stillpool Glaive', 'recovery', 'power', 'agility'],
    'gadget-strike': ['Geyser Flask', 'power', 'endurance', 'recovery'],
    'gadget-ward': ['Tidewell Locket', 'recovery', 'health', 'agility'],
    'gadget-field': ['Mist Lantern', 'agility', 'recovery', 'endurance'],
    'army-armor': ['Harbor Lamellar', 'defense', 'health', 'agility'],
    'army-armor-2': ['Driftweave Coats', 'recovery', 'agility', 'defense'],
  },
  flame: {
    'hero-weapon': ['Kilnheart Saber', 'power', 'endurance', 'recovery'],
    'hero-weapon-2': ['Wickfire Twinblades', 'agility', 'power', 'recovery'],
    'gadget-strike': ['Flare Capsule', 'power', 'endurance', 'agility'],
    'gadget-ward': ['Homefire Ember', 'recovery', 'health', 'agility'],
    'gadget-field': ['War Bellows', 'recovery', 'endurance', 'agility'],
    'army-armor': ['Ashguard Vests', 'defense', 'health', 'agility'],
    'army-armor-2': ['Coalrunner Wraps', 'agility', 'endurance', 'defense'],
  },
  gale: {
    'hero-weapon': ['Thermal Fan-Staff', 'power', 'agility', 'endurance'],
    'hero-weapon-2': ['Contrail Sickle', 'agility', 'power', 'endurance'],
    'gadget-strike': ['Squall Whistle', 'power', 'recovery', 'endurance'],
    'gadget-ward': ['Stillair Bell', 'defense', 'recovery', 'agility'],
    'gadget-field': ['Updraft Kite', 'agility', 'endurance', 'recovery'],
    'army-armor': ['Featherquilt Jacks', 'defense', 'health', 'agility'],
    'army-armor-2': ['Thistledown Cloaks', 'agility', 'recovery', 'health'],
  },
}

export const RECIPES: readonly Recipe[] = (Object.keys(TABLE) as FactionId[]).flatMap((faction) =>
  SLOT_IDS.map((slot) => {
    const [name, main, second, drawback] = TABLE[faction][slot]
    return { id: `${faction}-${slot}`, faction, slot, name, main, second, drawback }
  }),
)

const byId = new Map(RECIPES.map((r) => [r.id, r]))

export const recipeById = (id: string): Recipe | undefined => byId.get(id)

export function recipesFor(faction: FactionId, kind?: GearKind): Recipe[] {
  return RECIPES.filter((r) => r.faction === faction && (!kind || SLOTS[r.slot].kind === kind))
}

/** Any stored or passed number as a tier; 0 = not made. */
function cleanTier(tier: unknown): GearTier | 0 {
  return typeof tier === 'number' && !Number.isNaN(tier) ? (clamp(Math.floor(tier), 0, MAX_TIER) as GearTier | 0) : 0
}

// ---- Making and upgrading ----

/** The tier of every piece made so far, by recipe id. */
export type OwnedGear = Readonly<Record<string, GearTier>>

/** The part of a save crafting reads and changes; a bigger object with these fields works too. */
export interface CraftState {
  faction: FactionId
  /** The best tier this Blacksmith can make. */
  forgeTier: number
  resources: Readonly<Resources>
  gear: OwnedGear
}

export function tierOf(gear: OwnedGear, id: string): GearTier | 0 {
  return Object.hasOwn(gear, id) ? cleanTier(gear[id]) : 0
}

/** What going up to `tier` costs, from the tier below. */
export function craftCost(recipe: Recipe, tier: GearTier): Resources {
  const k = COST.growth ** (tier - 1)
  const price = (v: number): number => Math.round((v * k) / COST.step) * COST.step
  const { gold, essence } = SLOTS[recipe.slot].cost
  return { gold: price(gold), essence: price(essence) }
}

/** Why a piece cannot be made or raised now, for the screen to say. */
export type CraftBlock =
  | { reason: 'unknown' | 'other-faction' | 'max-tier' }
  | { reason: 'forge-tier'; needs: GearTier }
  | { reason: 'resources'; missing: Resources }

export type CraftQuote =
  | { ok: true; tier: GearTier; cost: Resources }
  | { ok: false; block: CraftBlock }

/** The next tier of a piece (tier 1 = making it), its price, or what stands in the way. */
export function quoteCraft(state: CraftState, id: string): CraftQuote {
  const recipe = byId.get(id)
  if (!recipe) return { ok: false, block: { reason: 'unknown' } }
  if (recipe.faction !== state.faction) return { ok: false, block: { reason: 'other-faction' } }
  const now = tierOf(state.gear, id)
  if (now === MAX_TIER) return { ok: false, block: { reason: 'max-tier' } }
  const tier = (now + 1) as GearTier
  if (!(state.forgeTier >= tier)) return { ok: false, block: { reason: 'forge-tier', needs: tier } }
  const cost = craftCost(recipe, tier)
  const { gold, essence } = state.resources
  if (gold >= cost.gold && essence >= cost.essence) return { ok: true, tier, cost }
  // `|| 0`: a balance that is not a number counts as nothing.
  const missing = {
    gold: Math.max(0, cost.gold - (gold || 0)),
    essence: Math.max(0, cost.essence - (essence || 0)),
  }
  return { ok: false, block: { reason: 'resources', missing } }
}

/** Makes a piece, or raises it one tier, and pays for it; the very same state if that cannot be done. */
export function craft<S extends CraftState>(state: S, id: string): S {
  const q = quoteCraft(state, id)
  if (!q.ok) return state
  const { gold, essence } = state.resources
  return {
    ...state,
    resources: { ...state.resources, gold: gold - q.cost.gold, essence: essence - q.cost.essence },
    gear: { ...state.gear, [id]: q.tier },
  }
}

// ---- Loadouts ----

/** Two gadgets are carried out of three, so there is always one to leave at home. */
export type LoadoutPlace = 'weapon' | 'gadget1' | 'gadget2' | 'armor'
export const LOADOUT_PLACES: readonly LoadoutPlace[] = ['weapon', 'gadget1', 'gadget2', 'armor']

const PLACE_KIND: Readonly<Record<LoadoutPlace, GearKind>> = {
  weapon: 'weapon',
  gadget1: 'gadget',
  gadget2: 'gadget',
  armor: 'armor',
}

/** A recipe id in each place, or null for nothing. */
export type Loadout = Readonly<Record<LoadoutPlace, string | null>>

export const EMPTY_LOADOUT: Loadout = Object.freeze({ weapon: null, gadget1: null, gadget2: null, armor: null })

export type GearOwner = Pick<CraftState, 'faction' | 'gear'>

/** Whether this piece is made, of the owner's faction, and belongs in that place. */
export function canEquip(owner: GearOwner, place: LoadoutPlace, id: string): boolean {
  const r = byId.get(id)
  return !!r && r.faction === owner.faction && SLOTS[r.slot].kind === PLACE_KIND[place] && tierOf(owner.gear, id) > 0
}

/** Puts a piece in a place (null empties it). A gadget already in the other place swaps with this one. The very
 *  same loadout if the piece cannot go there. */
export function equip(loadout: Loadout, owner: GearOwner, place: LoadoutPlace, id: string | null): Loadout {
  if (loadout[place] === id || (id !== null && !canEquip(owner, place, id))) return loadout
  const next = { ...loadout, [place]: id }
  for (const p of LOADOUT_PLACES) if (id !== null && p !== place && loadout[p] === id) next[p] = loadout[place]
  return next
}

// ---- What gear does ----

const noChange = (): StatBlock => ({ power: 0, defense: 0, agility: 0, health: 0, recovery: 0, endurance: 0 })

/** What one piece does to each stat, in percent; above 0 is always better. */
export function gearEffect(recipe: Recipe, tier: number): StatBlock {
  const out = noChange()
  const t = cleanTier(tier)
  const [main, second, drawback] = EFFECT_PER_TIER[SLOTS[recipe.slot].kind]
  out[recipe.main] += main * t
  out[recipe.second] += second * t
  // Skipped at 0, where it would leave a -0.
  if (t) out[recipe.drawback] += drawback * t
  return out
}

/** Several effects on one wearer added up, each stat held within GEAR_LIMIT both ways. */
export function combineEffects(effects: readonly Readonly<StatBlock>[]): StatBlock {
  const out = noChange()
  for (const s of STAT_IDS) {
    out[s] = clamp(effects.reduce((sum, e) => sum + e[s], 0), -GEAR_LIMIT, GEAR_LIMIT)
  }
  return out
}

/** What a loadout does to the hero and to the army, in percent. Anything that may not be carried counts for nothing. */
export function loadoutEffects(loadout: Loadout, owner: GearOwner): Record<Wearer, StatBlock> {
  const worn = Object.values(normalizeLoadout(loadout, owner)).flatMap((id) => (id ? (byId.get(id) ?? []) : []))
  const of = (wearer: Wearer): StatBlock =>
    combineEffects(worn.filter((r) => SLOTS[r.slot].wearer === wearer).map((r) => gearEffect(r, tierOf(owner.gear, r.id))))
  return { hero: of('hero'), army: of('army') }
}

/** Percents as the multipliers a fight uses, in the same shape as a faction's own. 1 = unchanged. As there, put
 *  `recoveryRate` or `cooldown` on a timer, never both. */
export function gearMultipliers(effect: Readonly<StatBlock>): FactionMultipliers {
  const k = (s: StatId, sign: 1 | -1 = 1): number => (100 + sign * clamp(effect[s], -GEAR_LIMIT, GEAR_LIMIT)) / 100
  return {
    damage: k('power'),
    damageTaken: k('defense', -1),
    moveSpeed: k('agility'),
    maxHp: k('health'),
    recoveryRate: k('recovery'),
    cooldown: k('recovery', -1),
    abilityEndurance: k('endurance'),
  }
}

// ---- Stored values made safe ----

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** Stored gear: unknown pieces left out, tiers whole and 1-5. */
export function normalizeGear(value: unknown): Record<string, GearTier> {
  const out: Record<string, GearTier> = {}
  if (!isRecord(value)) return out
  for (const { id } of RECIPES) {
    const tier = Object.hasOwn(value, id) ? cleanTier(value[id]) : 0
    if (tier) out[id] = tier
  }
  return out
}

/** A stored loadout: every place emptied that holds something not made, of another faction, misplaced or doubled. */
export function normalizeLoadout(value: unknown, owner: GearOwner): Loadout {
  const out: Record<LoadoutPlace, string | null> = { ...EMPTY_LOADOUT }
  if (!isRecord(value)) return out
  for (const p of LOADOUT_PLACES) {
    const id = value[p]
    if (typeof id === 'string' && canEquip(owner, p, id) && !Object.values(out).includes(id)) out[p] = id
  }
  return out
}
