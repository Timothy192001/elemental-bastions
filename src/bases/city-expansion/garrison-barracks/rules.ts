// The garrison's rules (pure): which squads the roster's soldiers make, what they carry, the banner they stand under and
// where they are posted. Soldiers themselves stay in the army's roster (army/roster): this only keeps what is a squad's own,
// so the two can never disagree. Every function returns a new book and leaves the one it was given alone.
import { FACTION_IDS, clamp, type FactionId, type Resources } from '../../core/index.ts'
import {
  ROSTER, TROOP_TIERS, addTroops, capacityFor, newRoster, roleCount, sumTroops, troopCounts, troopPower,
  type ArmyRoster, type TroopCounts, type TroopRole,
} from '../../army/roster/index.ts'

export type SquadKind = 'infantry' | 'skirmisher' | 'shield' | 'breaker'
export const SQUAD_KINDS: readonly SquadKind[] = ['infantry', 'skirmisher', 'shield', 'breaker']

/** Where a squad is sent when the horn sounds. */
export type Post = 'reserve' | 'wall' | 'attack'
export const POSTS: readonly Post[] = ['reserve', 'wall', 'attack']
export const POST_NAMES: Readonly<Record<Post, string>> = { reserve: 'In reserve', wall: 'Wall Defense', attack: 'Attack Army' }

export type GearSlot = 'weapon' | 'armor'
export const GEAR_SLOTS: readonly GearSlot[] = ['weapon', 'armor']
export type GearTier = 1 | 2 | 3 | 4 | 5
export const MAX_GEAR_TIER = 5

/** What a squad is good at, 0-100. */
export interface SquadStats { attack: number; defense: number; siege: number; pace: number }
export type SquadStat = keyof SquadStats
export const SQUAD_STATS: readonly SquadStat[] = ['attack', 'defense', 'siege', 'pace']

export interface KindDef {
  role: TroopRole
  name: string
  one: string
  brief: string
  stats: Readonly<SquadStats>
  /** What one tier of a slot adds. */
  gain: Readonly<Record<GearSlot, Readonly<Partial<SquadStats>>>>
  /** Names of the five tiers. */
  gear: Readonly<Record<GearSlot, readonly [string, string, string, string, string]>>
  /** The post they are best at: a tenth more power there. */
  best: Post
}

export const KINDS: Readonly<Record<SquadKind, KindDef>> = {
  infantry: {
    role: 'vanguard', name: 'Infantry', one: 'Infantry', best: 'attack',
    brief: 'Spears in close order. They hold the middle and lead the way in.',
    stats: { attack: 46, defense: 42, siege: 22, pace: 60 },
    gain: { weapon: { attack: 9, siege: 2 }, armor: { defense: 8, pace: -1 } },
    gear: {
      weapon: ['Ash Spear', 'Barbed Spear', 'Winged Spear', 'Long Partisan', 'Sworn Partisan'],
      armor: ['Quilted Coat', 'Studded Leather', 'Banded Cuirass', 'Steel Cuirass', 'Sworn Plate'],
    },
  },
  skirmisher: {
    role: 'ranged', name: 'Elemental Skirmishers', one: 'Skirmisher', best: 'wall',
    brief: 'They throw their element from behind the line, and are gone before the answer comes.',
    stats: { attack: 54, defense: 24, siege: 30, pace: 78 },
    gain: { weapon: { attack: 9, siege: 3 }, armor: { defense: 6 } },
    gear: {
      weapon: ['Bound Focus', 'Caged Focus', 'Forked Focus', 'Ringed Focus', 'Crowned Focus'],
      armor: ['Felt Jack', 'Laced Jack', 'Light Brigandine', 'Fine Brigandine', 'Warded Brigandine'],
    },
  },
  shield: {
    role: 'shieldbearer', name: 'Shield Bearers', one: 'Shield Bearer', best: 'wall',
    brief: 'A door that walks. Whoever stands behind them stays standing.',
    stats: { attack: 28, defense: 58, siege: 16, pace: 42 },
    gain: { weapon: { attack: 5, defense: 3 }, armor: { defense: 8, pace: -1 } },
    gear: {
      weapon: ['Plank Shield', 'Bossed Shield', 'Iron-Bound Shield', 'Steel-Faced Shield', 'Bulwark Shield'],
      armor: ['Heavy Quilt', 'Hide and Iron', 'Lamellar Coat', 'Full Lamellar', 'Bulwark Harness'],
    },
  },
  breaker: {
    role: 'breacher', name: 'Siege Breakers', one: 'Siege Breaker', best: 'attack',
    brief: 'Long mauls and patience. Gates, braces and hinges are their trade.',
    stats: { attack: 40, defense: 36, siege: 58, pace: 38 },
    gain: { weapon: { attack: 4, siege: 8 }, armor: { defense: 7, pace: -1 } },
    gear: {
      weapon: ['Mason\u2019s Maul', 'Shod Maul', 'Beaked Maul', 'Gate Maul', 'Hinge-Splitter'],
      armor: ['Leather Apron', 'Riveted Apron', 'Plated Coat', 'Sapper Plate', 'Rampart Plate'],
    },
  },
}

export const GARRISON = {
  /** What tier 2 costs a squad, and how much more each tier after it. Weapons ask for more essence, armour for more gold. */
  cost: { weapon: { gold: 70, essence: 14 }, armor: { gold: 90, essence: 8 }, growth: 1.75 },
  /** A full set of tier 5 gear makes a squad this much stronger; each slot gives half. */
  gearPower: 0.6,
  /** More power at the post a kind is best at. */
  bestPost: 1.1,
  squadSize: ROSTER.squadSize,
} as const

// ---- banners -----------------------------------------------------------------------------------------------------------

export type BannerPattern = 'plain' | 'halves' | 'band' | 'chevron' | 'quarters' | 'stripes'
export type BannerEmblem = 'sigil' | 'spear' | 'focus' | 'tower' | 'maul' | 'star' | 'moon' | 'feather'
export type BannerCut = 'straight' | 'swallow' | 'point'
export const BANNER_PATTERNS: readonly BannerPattern[] = ['plain', 'halves', 'band', 'chevron', 'quarters', 'stripes']
export const BANNER_EMBLEMS: readonly BannerEmblem[] = ['sigil', 'spear', 'focus', 'tower', 'maul', 'star', 'moon', 'feather']
export const BANNER_CUTS: readonly BannerCut[] = ['straight', 'swallow', 'point']

/** Dyes, as seen (0xrrggbb). */
export const DYES: readonly { name: string; color: number }[] = [
  { name: 'Moss', color: 0x4b6b34 },
  { name: 'Slate', color: 0x59636a },
  { name: 'Deep sea', color: 0x1f4f7d },
  { name: 'Frost', color: 0xa9cfdc },
  { name: 'Madder', color: 0x9b2a26 },
  { name: 'Ember', color: 0xd9752b },
  { name: 'Ochre', color: 0xc79a3b },
  { name: 'Undyed', color: 0xd9cfb6 },
  { name: 'Heather', color: 0x6d4c74 },
  { name: 'Soot', color: 0x26252a },
]

export interface BannerDesign {
  /** Places in `DYES`. */
  field: number
  second: number
  mark: number
  pattern: BannerPattern
  emblem: BannerEmblem
  cut: BannerCut
}

const FACTION_DYES: Readonly<Record<FactionId, readonly [field: number, second: number, mark: number]>> = {
  stone: [0, 1, 7], flame: [4, 9, 5], gale: [7, 1, 2], tide: [2, 3, 7],
}
const KIND_EMBLEM: Readonly<Record<SquadKind, BannerEmblem>> = { infantry: 'spear', skirmisher: 'focus', shield: 'tower', breaker: 'maul' }

/** The banner a squad is given with its colours; `index` keeps two squads of a kind apart. */
export function defaultBanner(faction: FactionId, kind: SquadKind, index = 0): BannerDesign {
  const [field, second, mark] = FACTION_DYES[faction]
  const at = SQUAD_KINDS.indexOf(kind) + index
  return { field, second, mark, pattern: BANNER_PATTERNS[at % BANNER_PATTERNS.length], emblem: KIND_EMBLEM[kind], cut: BANNER_CUTS[at % BANNER_CUTS.length] }
}

const oneOf = <T>(list: readonly T[], v: unknown, other: T): T => (list.includes(v as T) ? (v as T) : other)
const dye = (v: unknown, other: number): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < DYES.length ? (v as number) : other)

/** A usable banner from whatever a save or a caller has; parts that make no sense come from `base`. */
export function tidyBanner(v: unknown, base: BannerDesign): BannerDesign {
  const b = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof BannerDesign, unknown>>
  return {
    field: dye(b.field, base.field),
    second: dye(b.second, base.second),
    mark: dye(b.mark, base.mark),
    pattern: oneOf(BANNER_PATTERNS, b.pattern, base.pattern),
    emblem: oneOf(BANNER_EMBLEMS, b.emblem, base.emblem),
    cut: oneOf(BANNER_CUTS, b.cut, base.cut),
  }
}

/** A mark in the cloth's own dye cannot be seen. */
export const bannerReads = (b: BannerDesign): boolean => b.mark !== b.field

// ---- what is stored ----------------------------------------------------------------------------------------------------

/** `kind-number`, counted from 1: the same squad for as long as the garrison stands. */
export type SquadId = `${SquadKind}-${number}`

export interface SquadRecord {
  weapon: GearTier
  armor: GearTier
  banner: BannerDesign
  post: Post
}

/** What the save holds. Only squads that differ from a new one are in it; plain JSON. */
export interface GarrisonState {
  faction: FactionId
  squads: Partial<Record<SquadId, SquadRecord>>
}

/** Everything the barracks reads and changes. */
export interface GarrisonBook {
  garrison: GarrisonState
  roster: ArmyRoster
  resources: Resources
  /** The best gear the smithy can make (`blacksmith` upgrade, `gearTier`). Left out: all five tiers. */
  smithTier?: number
}

export const newGarrison = (faction: FactionId): GarrisonState => ({ faction, squads: {} })

export function newGarrisonBook(faction: FactionId, resources: Readonly<Resources> = { gold: 0, essence: 0 }, roster: ArmyRoster = newRoster()): GarrisonBook {
  return { garrison: newGarrison(faction), roster, resources: { ...resources } }
}

/** The most squads one kind can come to, with the barracks at its highest level. */
const MOST = Math.ceil(capacityFor(ROSTER.capacity.maxLevel) / GARRISON.squadSize)

export function parseSquadId(id: string): { kind: SquadKind; index: number } | null {
  const m = /^([a-z]+)-([1-9]\d?)$/.exec(id)
  const kind = SQUAD_KINDS.find((k) => k === m?.[1])
  if (!m || !kind) return null
  const index = Number(m[2]) - 1
  return index < MOST ? { kind, index } : null
}

const tier = (v: unknown): GearTier => clamp(Number.isFinite(v) ? Math.floor(v as number) : 1, 1, MAX_GEAR_TIER) as GearTier

/** A usable garrison from whatever a save holds. */
export function normalizeGarrison(v: unknown, faction: FactionId): GarrisonState {
  const from = (v && typeof v === 'object' ? v : {}) as { faction?: unknown; squads?: unknown }
  const own = oneOf(FACTION_IDS, from.faction, faction)
  const out = newGarrison(own)
  if (!from.squads || typeof from.squads !== 'object') return out
  for (const [id, r] of Object.entries(from.squads as Record<string, unknown>)) {
    const is = parseSquadId(id)
    if (!is || !r || typeof r !== 'object') continue
    const s = r as Partial<Record<keyof SquadRecord, unknown>>
    out.squads[id as SquadId] = {
      weapon: tier(s.weapon),
      armor: tier(s.armor),
      banner: tidyBanner(s.banner, defaultBanner(own, is.kind, is.index)),
      post: oneOf(POSTS, s.post, 'reserve'),
    }
  }
  return out
}

// ---- squads ------------------------------------------------------------------------------------------------------------

export interface Squad extends SquadRecord {
  id: SquadId
  kind: SquadKind
  /** Its place among its kind, from 0. */
  index: number
  name: string
  /** Who stands in it, by role and tier, and how many that is. */
  troops: TroopCounts
  size: number
  stats: SquadStats
  power: number
}

const NUMERAL = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh']

const recordOf = (g: GarrisonState, kind: SquadKind, index: number): SquadRecord =>
  g.squads[`${kind}-${index + 1}`] ?? { weapon: 1, armor: 1, banner: defaultBanner(g.faction, kind, index), post: 'reserve' }

export function squadStats(kind: SquadKind, weapon: GearTier, armor: GearTier): SquadStats {
  const { stats, gain } = KINDS[kind]
  const of = (s: SquadStat): number => clamp(stats[s] + (gain.weapon[s] ?? 0) * (weapon - 1) + (gain.armor[s] ?? 0) * (armor - 1), 0, 100)
  return { attack: of('attack'), defense: of('defense'), siege: of('siege'), pace: of('pace') }
}

/** What gear and post make of soldiers' own power. */
export function gearFactor(kind: SquadKind, weapon: GearTier, armor: GearTier, post: Post): number {
  const gear = 1 + (GARRISON.gearPower * (weapon + armor - 2)) / (2 * (MAX_GEAR_TIER - 1))
  return gear * (KINDS[kind].best === post ? GARRISON.bestPost : 1)
}

/**
 * Every squad in the garrison. A kind's soldiers fill its squads six at a time, the most seasoned first; every kind keeps
 * at least one squad, empty or not, so its rack and its banner are always there.
 */
export function squadsOf(book: GarrisonBook): Squad[] {
  const out: Squad[] = []
  for (const kind of SQUAD_KINDS) {
    const { role, name } = KINDS[kind]
    const seasoned = [...TROOP_TIERS].reverse().flatMap((t) => Array.from({ length: book.roster.troops[role][t] }, () => t))
    const n = Math.max(1, Math.ceil(seasoned.length / GARRISON.squadSize))
    for (let index = 0; index < n; index++) {
      const r = recordOf(book.garrison, kind, index)
      const who = seasoned.slice(index * GARRISON.squadSize, (index + 1) * GARRISON.squadSize)
      const troops = troopCounts(who.map((t) => ({ role, tier: t, count: 1 })))
      out.push({
        ...r,
        id: `${kind}-${index + 1}`,
        kind,
        index,
        name: `${NUMERAL[index] ?? `${index + 1}th`} ${name}`,
        troops,
        size: who.length,
        stats: squadStats(kind, r.weapon, r.armor),
        power: Math.round(troopPower(troops) * gearFactor(kind, r.weapon, r.armor, r.post)),
      })
    }
  }
  return out
}

export const squadById = (book: GarrisonBook, id: string): Squad | null => squadsOf(book).find((s) => s.id === id) ?? null

function change(book: GarrisonBook, s: Squad, part: Partial<SquadRecord>): GarrisonBook {
  const { weapon, armor, banner, post } = { ...s, ...part }
  return { ...book, garrison: { ...book.garrison, squads: { ...book.garrison.squads, [s.id]: { weapon, armor, banner, post } } } }
}

// ---- gear --------------------------------------------------------------------------------------------------------------

/** What it costs a squad to go up to `to` (2-5). */
export function gearCost(slot: GearSlot, to: number): Resources {
  const c = GARRISON.cost[slot]
  const k = GARRISON.cost.growth ** (clamp(Math.floor(to), 2, MAX_GEAR_TIER) - 2)
  const round = (n: number): number => Math.round(n / 5) * 5
  return { gold: round(c.gold * k), essence: Math.max(1, Math.round(c.essence * k)) }
}

export type UpgradeBlock = 'squad' | 'empty' | 'best' | 'smithy' | 'gold' | 'essence'

/** Why a slot cannot go up now; null when it can. */
export function upgradeBlock(book: GarrisonBook, id: string, slot: GearSlot): UpgradeBlock | null {
  const s = squadById(book, id)
  if (!s) return 'squad'
  if (s[slot] >= MAX_GEAR_TIER) return 'best'
  if (s.size === 0) return 'empty'
  if (s[slot] + 1 > (book.smithTier ?? MAX_GEAR_TIER)) return 'smithy'
  const cost = gearCost(slot, s[slot] + 1)
  if (book.resources.gold < cost.gold) return 'gold'
  if (book.resources.essence < cost.essence) return 'essence'
  return null
}

export type UpgradeResult = { ok: true; book: GarrisonBook; tier: GearTier } | { ok: false; why: UpgradeBlock }

export function upgradeGear(book: GarrisonBook, id: string, slot: GearSlot): UpgradeResult {
  const why = upgradeBlock(book, id, slot)
  const s = squadById(book, id)
  if (why || !s) return { ok: false, why: why ?? 'squad' }
  const to = (s[slot] + 1) as GearTier
  const cost = gearCost(slot, to)
  const next = change(book, s, { [slot]: to })
  return { ok: true, tier: to, book: { ...next, resources: { ...book.resources, gold: book.resources.gold - cost.gold, essence: book.resources.essence - cost.essence } } }
}

// ---- banners and posts -------------------------------------------------------------------------------------------------

/** New colours for a squad; whatever `part` leaves out stays. An unknown squad changes nothing. */
export function setBanner(book: GarrisonBook, id: string, part: Partial<BannerDesign>): GarrisonBook {
  const s = squadById(book, id)
  return s ? change(book, s, { banner: tidyBanner({ ...s.banner, ...part }, s.banner) }) : book
}

/** Send a squad to a post. An empty squad can be given one too: whoever joins it goes there. */
export function assignSquad(book: GarrisonBook, id: string, post: Post): GarrisonBook {
  const s = squadById(book, id)
  return s && POSTS.includes(post) && s.post !== post ? change(book, s, { post }) : book
}

export interface PostReport { squads: Squad[]; soldiers: number; power: number; troops: TroopCounts }

/** Who stands at each post: `troops` of 'attack' is what a siege takes along, of 'wall' what a defense starts with. */
export function deployment(book: GarrisonBook): Record<Post, PostReport> {
  const all = squadsOf(book)
  const at = (post: Post): PostReport => {
    const squads = all.filter((s) => s.post === post && s.size > 0)
    return {
      squads,
      soldiers: squads.reduce((n, s) => n + s.size, 0),
      power: squads.reduce((n, s) => n + s.power, 0),
      troops: sumTroops(squads.map((s) => s.troops)),
    }
  }
  return { reserve: at('reserve'), wall: at('wall'), attack: at('attack') }
}

/** Soldiers of a kind in the whole garrison. */
export const kindCount = (book: GarrisonBook, kind: SquadKind): number => roleCount(book.roster.troops, KINDS[kind].role)

/** A garrison with some soldiers in it, for previews and labs. */
export function sampleBook(faction: FactionId, perKind = 6, resources: Readonly<Resources> = { gold: 1500, essence: 300 }): GarrisonBook {
  let roster = newRoster(capacityFor(ROSTER.capacity.maxLevel))
  for (const kind of SQUAD_KINDS) roster = addTroops(roster, { role: KINDS[kind].role, tier: 1, count: perKind }).roster
  return newGarrisonBook(faction, resources, roster)
}
