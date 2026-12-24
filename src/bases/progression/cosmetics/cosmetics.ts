// Cosmetic Shards in Elemental Bases: looks for each faction's hero, what they cost, and which milestones pay Shards.
// Looks only, never strength: the types have no place for a stat and refuse one that is slipped in (`NoPower`).
// Pure: no DOM, no storage, no clock. The Shards themselves are kept by a `ShardPurse` (shop-bridge.ts has the
// shop's), what is owned and worn by the save. Tests in cosmetics.test.ts.

import type { RoleId } from '../../../game/motion-roles.ts'
import type { Dye, TrailKind } from '../../../shop/catalog.ts'
import { FACTION_IDS, type FactionId, type StatId } from '../../core/index.ts'
import type { FactionMultipliers } from '../../factions/stats/index.ts'

// ---- no pay-to-win --------------------------------------------------------------------------------------------------

/** Every name a number that matters in a fight or a base could go by. */
export type PowerKey =
  | StatId
  | keyof FactionMultipliers
  | 'stat' | 'stats' | 'bonus' | 'bonuses' | 'multiplier' | 'multipliers' | 'boost' | 'buff' | 'perk' | 'level'
  | 'hp' | 'speed' | 'attack' | 'armorValue' | 'stamina' | 'energy' | 'xp' | 'gold' | 'essence' | 'skillPoints' | 'trophies'

/** Anything that has one of those fields is not a look: the compiler refuses it, also when it comes in a variable. */
export type NoPower = { readonly [K in PowerKey]?: never }

// ---- the looks ------------------------------------------------------------------------------------------------------

export type LookKind = 'skin' | 'robe' | 'trail' | 'victory'
/** Where a look is worn. A skin and a hooded robe are both clothes, so one takes the other's place. */
export type LookSlot = 'outfit' | 'trail' | 'victory'

export const SLOT_OF: Readonly<Record<LookKind, LookSlot>> = { skin: 'outfit', robe: 'outfit', trail: 'trail', victory: 'victory' }
export const LOOK_SLOTS: readonly LookSlot[] = ['outfit', 'trail', 'victory']
export const KIND_NAMES: Readonly<Record<LookKind, string>> = {
  skin: 'Skins',
  robe: 'Hooded robes',
  trail: 'Elemental trails',
  victory: 'Victory animations',
}

/** How a robe's hood sits: up over the brow, or down on the shoulders. */
export type Hood = 'up' | 'down'

type Appearance =
  | { readonly kind: 'skin'; readonly dye: Readonly<Dye> }
  | { readonly kind: 'robe'; readonly dye: Readonly<Dye>; readonly hood: Hood }
  | { readonly kind: 'trail'; readonly trail: TrailKind }
  | { readonly kind: 'victory'; readonly stance: RoleId }

/** Bought with Shards, or handed over with a milestone: one or the other, and no other currency exists for a look. */
type Source =
  | { readonly shards: number; readonly reward?: never }
  | { readonly reward: RewardId; readonly shards?: never }

export type CosmeticLook = NoPower & Appearance & Source & {
  readonly id: string
  readonly faction: FactionId
  readonly name: string
  readonly note: string
  /** Its colour in a list, 0xrrggbb. */
  readonly swatch: number
}

/** The milestones that pay, each once for good. Matches are not here: the shop already pays Shards for wins. */
export type RewardId = 'first-duel-win' | 'first-siege-defense' | 'first-siege-win' | 'hero-level-10' | 'hero-level-25'

export interface ShardReward extends NoPower {
  readonly id: RewardId
  readonly name: string
  readonly shards: number
}

export const SHARD_REWARDS: readonly ShardReward[] = [
  { id: 'first-duel-win', name: 'First Arena win', shards: 5 },
  { id: 'first-siege-defense', name: 'First siege held', shards: 8 },
  { id: 'first-siege-win', name: 'First siege won', shards: 8 },
  { id: 'hero-level-10', name: 'Hero level 10', shards: 10 },
  { id: 'hero-level-25', name: 'Hero level 25', shards: 15 },
]

export const PRICES: Readonly<Record<LookKind, number>> = { skin: 14, robe: 20, trail: 10, victory: 12 }

export const LOOKS: readonly CosmeticLook[] = [
  { id: 'eb-stone-quarry', faction: 'stone', kind: 'skin', name: 'Quarrymaster', note: 'Slate cloth with copper fittings.', shards: PRICES.skin, swatch: 0x6a6f74, dye: { coat: 0x62676c, under: 0x2f3134, wrap: 0x8a5a38, metal: 0xc07a48 } },
  { id: 'eb-stone-hollow', faction: 'stone', kind: 'robe', name: 'Hollowroot Robe', note: 'Bark brown, the hood drawn low.', shards: PRICES.robe, swatch: 0x5a4630, hood: 'up', dye: { coat: 0x54412c, under: 0x2a2118, wrap: 0x7f8a4a } },
  { id: 'eb-stone-elder', faction: 'stone', kind: 'robe', name: 'Elder Monolith Robe', note: 'Chalk and moss, for a hero of level 25.', reward: 'hero-level-25', swatch: 0xcfc8b4, hood: 'down', dye: { coat: 0xc2bba6, under: 0x4d5c34, wrap: 0x8c7a4c } },
  { id: 'eb-stone-trail', faction: 'stone', kind: 'trail', name: 'Rubble Wake', note: 'Small stones tumble after you.', shards: PRICES.trail, swatch: 0x8f8270, trail: 'gravel' },
  { id: 'eb-stone-victory', faction: 'stone', kind: 'victory', name: 'Last Word', note: 'One stomp, and the ground agrees.', shards: PRICES.victory, swatch: 0xb08c58, stance: 'earth.stomp' },

  { id: 'eb-flame-lantern', faction: 'flame', kind: 'skin', name: 'Lanternkeeper', note: 'Soot black lit with brass.', shards: PRICES.skin, swatch: 0xd49a3a, dye: { coat: 0x2c2624, under: 0x8c3a14, wrap: 0xc98a2e, metal: 0xe0b050 } },
  { id: 'eb-flame-hearth', faction: 'flame', kind: 'robe', name: 'Hearthwarden Robe', note: 'Deep crimson, the hood drawn low.', shards: PRICES.robe, swatch: 0x8a1f1c, hood: 'up', dye: { coat: 0x7c1a18, under: 0x24110e, wrap: 0xd06a28 } },
  { id: 'eb-flame-elder', faction: 'flame', kind: 'robe', name: 'Elder Pyre Robe', note: 'White heat and gold, for a hero of level 25.', reward: 'hero-level-25', swatch: 0xf0dcb4, hood: 'down', dye: { coat: 0xe2cfa8, under: 0xa83a18, wrap: 0xd8a03c } },
  { id: 'eb-flame-trail', faction: 'flame', kind: 'trail', name: 'Furnace Wake', note: 'Fire follows in your footsteps.', shards: PRICES.trail, swatch: 0xff8c38, trail: 'flames' },
  { id: 'eb-flame-victory', faction: 'flame', kind: 'victory', name: 'Curtain of Sparks', note: 'A turning kick to end the show.', shards: PRICES.victory, swatch: 0xffb45a, stance: 'fire.kick' },

  { id: 'eb-gale-cartographer', faction: 'gale', kind: 'skin', name: 'Cloud Cartographer', note: 'Parchment and ink blue.', shards: PRICES.skin, swatch: 0xd6c7a0, dye: { coat: 0xcabb94, under: 0x26364f, wrap: 0x4a6484, metal: 0xc8ccd0 } },
  { id: 'eb-gale-dusk', faction: 'gale', kind: 'robe', name: 'Duskwind Robe', note: 'Evening violet, the hood drawn low.', shards: PRICES.robe, swatch: 0x66587e, hood: 'up', dye: { coat: 0x5c4f74, under: 0x221d30, wrap: 0xb4a6c8 } },
  { id: 'eb-gale-elder', faction: 'gale', kind: 'robe', name: 'Elder Zephyr Robe', note: 'Snow and sky, for a hero of level 25.', reward: 'hero-level-25', swatch: 0xe8f0f4, hood: 'down', dye: { coat: 0xdce6ec, under: 0x5a88a8, wrap: 0xc4b27a } },
  { id: 'eb-gale-trail', faction: 'gale', kind: 'trail', name: 'Ribbon Wake', note: 'Pale ribbons of wind trail behind.', shards: PRICES.trail, swatch: 0xdff0f8, trail: 'streamers' },
  { id: 'eb-gale-victory', faction: 'gale', kind: 'victory', name: 'Lighter Than Applause', note: 'A leap, and a soft way down.', shards: PRICES.victory, swatch: 0xc4dcea, stance: 'air.leap' },

  { id: 'eb-tide-harbor', faction: 'tide', kind: 'skin', name: 'Harbor Pilot', note: 'Navy wool with rope wraps.', shards: PRICES.skin, swatch: 0x27405f, dye: { coat: 0x223954, under: 0xd4cdb8, wrap: 0xb0915c, metal: 0xa8b4bc } },
  { id: 'eb-tide-abyss', faction: 'tide', kind: 'robe', name: 'Deepcurrent Robe', note: 'Abyss teal, the hood drawn low.', shards: PRICES.robe, swatch: 0x12484e, hood: 'up', dye: { coat: 0x104046, under: 0x081c22, wrap: 0x58b0a8 } },
  { id: 'eb-tide-elder', faction: 'tide', kind: 'robe', name: 'Elder Spring Robe', note: 'Foam and pale blue, for a hero of level 25.', reward: 'hero-level-25', swatch: 0xd4ecee, hood: 'down', dye: { coat: 0xc6e0e4, under: 0x2c6a94, wrap: 0xe4d8b0 } },
  { id: 'eb-tide-trail', faction: 'tide', kind: 'trail', name: 'Brook Wake', note: 'A spring wells up where you ran.', shards: PRICES.trail, swatch: 0x5ab8e8, trail: 'drops' },
  { id: 'eb-tide-victory', faction: 'tide', kind: 'victory', name: 'Quiet Water', note: 'Open hands, and a long breath.', shards: PRICES.victory, swatch: 0xa0dcf0, stance: 'water.heal' },
]

const BY_ID = new Map(LOOKS.map((l) => [l.id, l]))
export const lookOf = (id: unknown): CosmeticLook | null => BY_ID.get(id as string) ?? null
export const looksOf = (faction: FactionId, kind?: LookKind): CosmeticLook[] =>
  LOOKS.filter((l) => l.faction === faction && (!kind || l.kind === kind))
const rewardOf = (id: unknown): ShardReward | null => SHARD_REWARDS.find((r) => r.id === id) ?? null

// ---- what a player has and wears ------------------------------------------------------------------------------------

export type Outfitting = Readonly<Partial<Record<LookSlot, string>>>

/** For the save. The Shards are not in it: they have one home, the purse. */
export interface CosmeticsState {
  /** Looks that are the player's, in the order of LOOKS. */
  readonly owned: readonly string[]
  /** What each faction's hero wears. */
  readonly worn: Readonly<Record<FactionId, Outfitting>>
  /** Milestones already paid. */
  readonly claimed: readonly RewardId[]
}

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})
const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : [])

/** Whatever was stored, made safe: only looks that exist, a milestone's looks only with the milestone, and nothing
 *  worn that is not owned or is another faction's. */
export function normalizeCosmetics(value: unknown): CosmeticsState {
  const raw = record(value)
  const has = list(raw.owned)
  const paid = list(raw.claimed)
  const claimed = SHARD_REWARDS.map((r) => r.id).filter((id) => paid.includes(id))
  const owned = LOOKS.filter((l) => (l.reward ? claimed.includes(l.reward) : has.includes(l.id))).map((l) => l.id)
  const dress = (faction: FactionId): Outfitting => {
    const out: Partial<Record<LookSlot, string>> = {}
    const from = record(record(raw.worn)[faction])
    for (const slot of LOOK_SLOTS) {
      const look = lookOf(from[slot])
      if (look && look.faction === faction && SLOT_OF[look.kind] === slot && owned.includes(look.id)) out[slot] = look.id
    }
    return out
  }
  return { owned, claimed, worn: Object.fromEntries(FACTION_IDS.map((f) => [f, dress(f)])) as Record<FactionId, Outfitting> }
}

export const newCosmetics = (): CosmeticsState => normalizeCosmetics(null)

export const isUnlocked = (s: CosmeticsState, id: string): boolean => s.owned.includes(id)

export function isEquipped(s: CosmeticsState, id: string): boolean {
  const look = lookOf(id)
  return look !== null && s.worn[look.faction][SLOT_OF[look.kind]] === id
}

export type LookStatus = 'equipped' | 'owned' | 'reward' | 'affordable' | 'short'

/** What to show on a look's card. 'reward': only its milestone gives it. */
export function lookStatus(s: CosmeticsState, look: CosmeticLook, shards: number): LookStatus {
  if (isUnlocked(s, look.id)) return isEquipped(s, look.id) ? 'equipped' : 'owned'
  if (look.shards === undefined) return 'reward'
  return shards >= look.shards ? 'affordable' : 'short'
}

/** Put an owned look on its faction's hero, in place of what was in that slot. The same state when it cannot be. */
export function equipLook(s: CosmeticsState, id: string): CosmeticsState {
  const look = lookOf(id)
  if (!look || !isUnlocked(s, id) || isEquipped(s, id)) return s
  return { ...s, worn: { ...s.worn, [look.faction]: { ...s.worn[look.faction], [SLOT_OF[look.kind]]: id } } }
}

export function unequipSlot(s: CosmeticsState, faction: FactionId, slot: LookSlot): CosmeticsState {
  if (!s.worn[faction][slot]) return s
  const { [slot]: _off, ...rest } = s.worn[faction]
  return { ...s, worn: { ...s.worn, [faction]: rest } }
}

/** What a faction's hero wears, as looks. */
export function wornLooks(s: CosmeticsState, faction: FactionId): CosmeticLook[] {
  return LOOK_SLOTS.map((slot) => lookOf(s.worn[faction][slot])).filter((l): l is CosmeticLook => l !== null)
}

// ---- Shards ---------------------------------------------------------------------------------------------------------

/** Where the Shards are kept. There must be only one, whoever owns it. */
export interface ShardPurse {
  shards(): number
  /** Add (or, below zero, take) this many. False, and nothing changed, if that cannot be done or be stored. */
  change(by: number): boolean
}

export type CosmeticsResult =
  | { readonly ok: true; readonly state: CosmeticsState; readonly shards: number }
  | { readonly ok: false; readonly state: CosmeticsState; readonly error: 'unknown' | 'already' | 'reward-only' | 'purse' }
  | { readonly ok: false; readonly state: CosmeticsState; readonly error: 'short'; readonly missing: number }

/** Buy a look for Shards. `shards` is what was paid; a refusal costs nothing. It is not put on by itself. */
export function buyLook(s: CosmeticsState, id: string, purse: ShardPurse): CosmeticsResult {
  const look = lookOf(id)
  if (!look) return { ok: false, state: s, error: 'unknown' }
  if (isUnlocked(s, id)) return { ok: false, state: s, error: 'already' }
  if (look.shards === undefined) return { ok: false, state: s, error: 'reward-only' }
  const missing = look.shards - purse.shards()
  if (missing > 0) return { ok: false, state: s, error: 'short', missing }
  if (!purse.change(-look.shards)) return { ok: false, state: s, error: 'purse' }
  return { ok: true, state: normalizeCosmetics({ ...s, owned: [...s.owned, id] }), shards: look.shards }
}

/** A milestone was reached: its Shards, and its looks for all four factions, once. Whether it really was reached is
 *  the caller's to know. */
export function claimReward(s: CosmeticsState, id: RewardId, purse: ShardPurse): CosmeticsResult {
  const reward = rewardOf(id)
  if (!reward) return { ok: false, state: s, error: 'unknown' }
  if (s.claimed.includes(id)) return { ok: false, state: s, error: 'already' }
  if (!purse.change(reward.shards)) return { ok: false, state: s, error: 'purse' }
  return { ok: true, state: normalizeCosmetics({ ...s, claimed: [...s.claimed, id] }), shards: reward.shards }
}
