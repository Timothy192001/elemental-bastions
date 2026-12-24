// The Hero Quarters' rules: trophies and what earns them, how many streak banners hang, what stands on which plinth at a
// city's level, and what the hero may put on. Pure: no DOM, no storage. Looks only: nothing here changes a fight.
import { type CharacterDesign, type Gauntlets, GAUNTLETS, OUTFITS, type OutfitTier, normalizeDesign } from '../../../game/character-design.ts'
import { recipesFor, tierOf, type OwnedGear } from '../../blacksmith/crafting/index.ts'
import { FACTION_IDS, clamp, type FactionId } from '../../core/index.ts'
import { LEAGUES, leagueFor } from '../../matchmaking/rating/index.ts'
import {
  SHARD_REWARDS, equipLook, isUnlocked, looksOf, normalizeCosmetics, unequipSlot, type CosmeticLook, type CosmeticsState,
} from '../../progression/cosmetics/index.ts'

// ---- the city's level -----------------------------------------------------------------------------------------------

export type CityLevel = 1 | 2 | 3 | 4 | 5
export const CITY_LEVELS: readonly CityLevel[] = [1, 2, 3, 4, 5]
export const cityLevel = (v: unknown): CityLevel => (typeof v === 'number' && Number.isFinite(v) ? (clamp(Math.floor(v), 1, 5) as CityLevel) : 1)

export interface LevelSpec {
  monument: string
  /** Metres from the ground to the monument's tip. */
  height: number
  plinths: number
  banners: number
}
export const LEVEL_SPECS: Readonly<Record<CityLevel, LevelSpec>> = {
  1: { monument: 'Founding Stone', height: 2.3, plinths: 2, banners: 2 },
  2: { monument: 'Crest Stone', height: 3.3, plinths: 3, banners: 4 },
  3: { monument: 'Crest Pillar', height: 4.7, plinths: 4, banners: 6 },
  4: { monument: 'High Crest', height: 6.4, plinths: 5, banners: 8 },
  5: { monument: 'Crown of the City', height: 8.6, plinths: 6, banners: 10 },
}

// ---- what was done --------------------------------------------------------------------------------------------------

/** What trophies are earned with; plain JSON for the save. */
export interface TrophyRecord {
  /** Sieges won as the attacker, and held as the defender. */
  siegesWon: number
  siegesHeld: number
  duelsWon: number
  /** Sieges won or held in a row, now and at best. */
  streak: number
  bestStreak: number
  /** The highest trophy rating ever reached. */
  bestRating: number
  /** Factions beaten in a siege at least once. */
  beaten: readonly FactionId[]
}

const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, 1e9) : 0)

/** Whatever was stored, made safe. */
export function normalizeRecord(value: unknown): TrophyRecord {
  const o = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const streak = whole(o.streak)
  const beaten = Array.isArray(o.beaten) ? o.beaten : []
  return {
    siegesWon: whole(o.siegesWon), siegesHeld: whole(o.siegesHeld), duelsWon: whole(o.duelsWon),
    streak, bestStreak: Math.max(streak, whole(o.bestStreak)), bestRating: whole(o.bestRating),
    beaten: FACTION_IDS.filter((f) => beaten.includes(f)),
  }
}
export const newRecord = (): TrophyRecord => normalizeRecord(null)

/** After a siege. `rating` is the player's after it. */
export function recordSiege(r: TrophyRecord, siege: { side: 'attacker' | 'defender'; won: boolean; foe: FactionId; rating?: number }): TrophyRecord {
  const { side, won, foe } = siege
  return normalizeRecord({
    ...r,
    siegesWon: r.siegesWon + (won && side === 'attacker' ? 1 : 0),
    siegesHeld: r.siegesHeld + (won && side === 'defender' ? 1 : 0),
    streak: won ? r.streak + 1 : 0,
    bestRating: Math.max(r.bestRating, siege.rating ?? 0),
    beaten: won ? [...r.beaten, foe] : r.beaten,
  })
}
export const recordDuel = (r: TrophyRecord, won: boolean): TrophyRecord => (won ? { ...r, duelsWon: r.duelsWon + 1 } : r)

// ---- trophies -------------------------------------------------------------------------------------------------------

export type TrophyId = 'gate-breaker' | 'wall-keeper' | 'long-march' | 'ring-crown' | 'ladder-cup' | 'fourfold-stone'
/** 0: not earned. */
export type Grade = 0 | 1 | 2 | 3
export const GRADE_NAMES = ['Not yet earned', 'Bronze', 'Silver', 'Gold'] as const

export interface Trophy {
  id: TrophyId
  name: string
  lore: string
  /** What is counted, and how many each grade takes. */
  count: (r: TrophyRecord) => number
  at: readonly [number, number, number]
  /** "10 sieges won": the goal in words. */
  goal: (n: number) => string
}

const times = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
const leagueRank = (rating: number): number => LEAGUES.indexOf(leagueFor(rating))

/** In the order they take the plinths when nothing is earned yet. */
export const TROPHIES: readonly Trophy[] = [
  { id: 'gate-breaker', name: 'Gatebreaker', lore: 'The ram that did not take no for an answer.', count: (r) => r.siegesWon, at: [1, 10, 40], goal: (n) => `Win ${times(n, 'siege')}` },
  { id: 'wall-keeper', name: 'Wallkeeper', lore: 'They came. They saw. They went home.', count: (r) => r.siegesHeld, at: [1, 10, 40], goal: (n) => `Hold your walls ${times(n, 'time')}` },
  { id: 'long-march', name: 'Long March', lore: 'One victory after another, tied to a single pole.', count: (r) => r.bestStreak, at: [3, 6, 10], goal: (n) => `Win ${n} sieges in a row` },
  { id: 'ring-crown', name: 'Ring Crown', lore: 'Won with bare hands, worn by nobody.', count: (r) => r.duelsWon, at: [5, 25, 100], goal: (n) => `Win ${times(n, 'arena fight')}` },
  { id: 'ladder-cup', name: 'Ladder Cup', lore: 'Every rung was somebody else.', count: (r) => leagueRank(r.bestRating), at: [1, 3, 5], goal: (n) => `Reach ${LEAGUES[n].name}` },
  { id: 'fourfold-stone', name: 'Fourfold Stone', lore: 'A quarter lights for every faction you have beaten.', count: (r) => r.beaten.length, at: [1, 2, 4], goal: (n) => `Beat ${n === 4 ? 'all four factions' : times(n, 'faction')} in a siege` },
]

export const gradeOf = (t: Trophy, r: TrophyRecord): Grade => t.at.filter((n) => t.count(r) >= n).length as Grade

export interface ShownTrophy {
  trophy: Trophy
  grade: Grade
}

/** What stands on the plinths: the best first, then what is still to be earned. */
export function shownTrophies(r: TrophyRecord, level: CityLevel): ShownTrophy[] {
  return TROPHIES.map((trophy) => ({ trophy, grade: gradeOf(trophy, r) }))
    .sort((a, b) => b.grade - a.grade)
    .slice(0, LEVEL_SPECS[level].plinths)
}
/** Earned, but this city has no plinth for them yet. */
export const trophiesInStore = (r: TrophyRecord, level: CityLevel): number =>
  TROPHIES.filter((t) => gradeOf(t, r) > 0).length - shownTrophies(r, level).filter((s) => s.grade > 0).length

/** Plain cloth, then a fringe, then gold thread. */
export type BannerTrim = 0 | 1 | 2
/** One banner a win in a row, as many as the courtyard has poles for; a defeat takes them all down. */
export function streakBanners(r: TrophyRecord, level: CityLevel): { hung: number; poles: number; trim: BannerTrim } {
  const poles = LEVEL_SPECS[level].banners
  return { hung: Math.min(r.streak, poles), poles, trim: r.streak >= 10 ? 2 : r.streak >= 5 ? 1 : 0 }
}

// ---- what the hero wears --------------------------------------------------------------------------------------------

export type FinishId = 'forged' | 'burnished' | 'crested'
/** A weapon's looks, and the tier of it that brings each. */
export const FINISHES: readonly { id: FinishId; name: string; tier: number }[] = [
  { id: 'forged', name: 'Forged', tier: 1 },
  { id: 'burnished', name: 'Burnished', tier: 3 },
  { id: 'crested', name: 'Crested', tier: 5 },
]
/** What is carried on the back, or null. */
export interface WeaponLook {
  id: string
  finish: FinishId
}

export interface HeroWear {
  /** Clothes' colours, as the base's Looks tab and this wardrobe both keep them. */
  cosmetics: CosmeticsState
  /** Armour, arm guards and accessories, as the character designer keeps them. */
  design: CharacterDesign
  weapon: WeaponLook | null
}

/** The two weapons a faction's Blacksmith makes for its hero. */
export const weaponsOf = (faction: FactionId): { id: string; name: string }[] =>
  recipesFor(faction, 'weapon').map(({ id, name }) => ({ id, name }))

export const finishesFor = (gear: OwnedGear, id: string): FinishId[] => FINISHES.filter((f) => tierOf(gear, id) >= f.tier).map((f) => f.id)

/** A stored look made safe: a weapon of this faction that is owned, in a finish it has reached. */
export function normalizeWeapon(value: unknown, faction: FactionId, gear: OwnedGear): WeaponLook | null {
  const o = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const weapon = weaponsOf(faction).find((w) => w.id === o.id)
  const finishes = weapon ? finishesFor(gear, weapon.id) : []
  if (!weapon || !finishes.length) return null
  return { id: weapon.id, finish: finishes.find((f) => f === o.finish) ?? finishes[0] }
}

export function normalizeWear(value: unknown, faction: FactionId, gear: OwnedGear): HeroWear {
  const o = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  return { cosmetics: normalizeCosmetics(o.cosmetics), design: normalizeDesign(o.design), weapon: normalizeWeapon(o.weapon, faction, gear) }
}

// ---- the stands -----------------------------------------------------------------------------------------------------

export type Stand =
  | { id: string; kind: 'robe'; name: string; note: string; look: CosmeticLook | null }
  | { id: string; kind: 'armor'; name: string; note: string; outfit: Exclude<OutfitTier, 'robes'> }
  | { id: string; kind: 'arms'; name: string; note: string }
  | { id: string; kind: 'weapon'; name: string; note: string; weapon: string }

/** Everything there is to walk up to: four robes and two suits of armour along the back wall, two weapons, arm guards. */
export function standsOf(faction: FactionId): Stand[] {
  const robes = [...looksOf(faction, 'skin'), ...looksOf(faction, 'robe')]
  const armor = OUTFITS.filter((o): o is typeof o & { id: Exclude<OutfitTier, 'robes'> } => o.id !== 'robes')
  return [
    { id: 'robe-own', kind: 'robe', name: 'Everyday robe', note: 'The clothes of your faction, as they are.', look: null },
    ...robes.map((look): Stand => ({ id: `robe-${look.id}`, kind: 'robe', name: look.name, note: look.note, look })),
    ...armor.map((o): Stand => ({ id: `armor-${o.id}`, kind: 'armor', name: o.name, note: o.note, outfit: o.id })),
    ...weaponsOf(faction).map((w): Stand => ({ id: `weapon-${w.id}`, kind: 'weapon', name: w.name, note: 'Carried on the back. A higher tier brings a finer finish.', weapon: w.id })),
    { id: 'arms', kind: 'arms', name: 'Arm guards', note: 'Wraps, bracers or kote, over any outfit.' },
  ]
}

export interface StandState {
  /** On the hero now, and so not on its stand. */
  worn: boolean
  unlocked: boolean
  /** What pressing does, or what is missing: the prompt's words. */
  label: string
}

const nextGauntlets = (now: Gauntlets): (typeof GAUNTLETS)[number] => GAUNTLETS[(GAUNTLETS.findIndex((g) => g.id === now) + 1) % GAUNTLETS.length]
const finishName = (id: FinishId): string => FINISHES.find((f) => f.id === id)!.name

function howToGet(look: CosmeticLook): string {
  if (look.shards !== undefined) return `${look.shards} Shards`
  return SHARD_REWARDS.find((r) => r.id === look.reward)?.name ?? 'a milestone'
}

export function standState(stand: Stand, wear: HeroWear, faction: FactionId, gear: OwnedGear): StandState {
  if (stand.kind === 'robe') {
    const { look } = stand
    const unlocked = look === null || isUnlocked(wear.cosmetics, look.id)
    const worn = wear.design.outfit === 'robes' && (wear.cosmetics.worn[faction].outfit ?? null) === (look?.id ?? null)
    return { worn, unlocked, label: worn ? `Wearing ${stand.name}` : unlocked ? `Wear ${stand.name}` : `${stand.name}: ${howToGet(look!)}` }
  }
  if (stand.kind === 'armor') {
    const worn = wear.design.outfit === stand.outfit
    return { worn, unlocked: true, label: worn ? `Take off ${stand.name}` : `Wear ${stand.name}` }
  }
  if (stand.kind === 'arms') return { worn: wear.design.gauntlets !== 'own', unlocked: true, label: `Arm guards: ${nextGauntlets(wear.design.gauntlets).name}` }
  const finishes = finishesFor(gear, stand.weapon)
  if (!finishes.length) return { worn: false, unlocked: false, label: `${stand.name}: make it at the Blacksmith` }
  const worn = wear.weapon?.id === stand.weapon
  if (!worn) return { worn, unlocked: true, label: `Carry ${stand.name}` }
  const next = finishes[finishes.indexOf(wear.weapon!.finish) + 1]
  return { worn, unlocked: true, label: next ? `${stand.name}: ${finishName(next)} finish` : `Put back ${stand.name}` }
}

/** The stand's prompt was pressed. The very same object when nothing changes (locked, or worn already). */
export function useStand(stand: Stand, wear: HeroWear, faction: FactionId, gear: OwnedGear): HeroWear {
  const now = standState(stand, wear, faction, gear)
  if (!now.unlocked) return wear
  switch (stand.kind) {
    case 'robe': {
      if (now.worn) return wear
      const cosmetics = stand.look ? equipLook(wear.cosmetics, stand.look.id) : unequipSlot(wear.cosmetics, faction, 'outfit')
      return { ...wear, cosmetics, design: { ...wear.design, outfit: 'robes' } }
    }
    case 'armor': return { ...wear, design: { ...wear.design, outfit: now.worn ? 'robes' : stand.outfit } }
    case 'arms': return { ...wear, design: { ...wear.design, gauntlets: nextGauntlets(wear.design.gauntlets).id } }
    case 'weapon': {
      const finishes = finishesFor(gear, stand.weapon)
      const next = now.worn ? finishes[finishes.indexOf(wear.weapon!.finish) + 1] : finishes[0]
      return { ...wear, weapon: next ? { id: stand.weapon, finish: next } : null }
    }
  }
}

