// How the Stage 2 modules work on one profile: what is bought, trained, forged, worn and learned. Pure: every function
// gives back a new profile, or the very same one when nothing could be done. Fights and what they pay are in fights.ts.
import {
  TROOP_ROLES, addTroops, newRoster, replenish, roleCount, setCapacity, troopTotal, type ArmyRoster, type TroopRole,
} from '../../army/roster/index.ts'
import {
  EMPTY_LOADOUT, LOADOUT_PLACES, SLOTS as RECIPE_SLOTS, combineEffects, craft, equip, gearEffect, gearMultipliers, normalizeLoadout,
  quoteCraft, recipeById, recipesFor, tierOf, type CraftQuote, type GearOwner, type GearTier, type Loadout, type LoadoutPlace, type Recipe,
} from '../../blacksmith/crafting/index.ts'
import { MAX_TIER, SLOTS, blueprintById, blueprintsFor, itemStats } from '../../blacksmith/index.ts'
import type { FactionId, Resources, StatBlock } from '../../core/index.ts'
import { applyUpgrade, getBuildingStats, type BuildingId } from '../../economy/upgrades/index.ts'
import { credit, spend, type Amounts, type Wallet } from '../../economy/wallet/index.ts'
import type { HubState } from '../../hub/index.ts'
import { ratingDelta, getMatchBand, leagueFor } from '../../matchmaking/rating/index.ts'
import { skillPoints, spendPoints } from '../../progression/mastery/index.ts'
import {
  SKILL_TREES, learnedMoves, passiveBonuses, respec, spentPoints, unlockSkill, type SkillBonuses, type SkillBranch, type SkillState,
} from '../../progression/skills/index.ts'
import { newTrainingGround, roomQueued, roomUsed, soldiersOf, tickTraining, troopCount, type TrainingGround } from '../../training/index.ts'
import type { ProgressHudState } from '../../ui/progress-hud/index.ts'
import type { GateStatus } from '../../war-gate/index.ts'
import { extraRoom, type Profile } from './profile.ts'

// ---- the purse ------------------------------------------------------------------------------------------------------

/** The wallet's own storage table is by base level; the Citadel Vault's is the one that is used, so this is past it. */
const PAST_ITS_CAPS = 1e6

export const vaultOf = (p: Profile): Resources => {
  const { goldCap, essenceCap } = getBuildingStats('citadel-vault', p.levels['citadel-vault'])
  return { gold: goldCap, essence: essenceCap }
}

const add = (w: Wallet, amounts: Amounts, reason: string): Wallet => credit(w, amounts, reason, PAST_ITS_CAPS).wallet

/** Put in what the vault has room for; `added` is what went in. */
export function earn(p: Profile, gain: Readonly<Resources>, reason: string): { profile: Profile; added: Resources } {
  const cap = vaultOf(p)
  const fits = (c: keyof Resources): number => Math.min(gain[c], Math.max(0, cap[c] - p.wallet[c]))
  const added = { gold: fits('gold'), essence: fits('essence') }
  return { profile: { ...p, wallet: add(p.wallet, added, reason) }, added }
}

/** Pay all of it, or null. */
export function pay(p: Profile, cost: Amounts, reason: string): Profile | null {
  const r = spend(p.wallet, cost, reason)
  return r.ok ? { ...p, wallet: r.wallet } : null
}

/** The purse as another module left it. A refund always comes back whole, also into a full vault. */
function purseNow(p: Profile, now: Readonly<Resources>, reason: string): Profile {
  const gold = now.gold - p.wallet.gold
  const essence = now.essence - p.wallet.essence
  const paid = pay(p, { gold: Math.max(0, -gold), essence: Math.max(0, -essence) }, reason) ?? p
  return { ...paid, wallet: add(paid.wallet, { gold: Math.max(0, gold), essence: Math.max(0, essence) }, reason) }
}

export function upgrade(p: Profile, id: BuildingId): Profile {
  const next = applyUpgrade({ levels: p.levels, resources: p.wallet }, id)
  if (next.levels === p.levels) return p
  return { ...purseNow(p, next.resources, `Upgrade: ${id}`), levels: next.levels }
}

// ---- the army: the roster has the soldiers, the camp only its orders ------------------------------------------------

const MELEE: readonly TroopRole[] = TROOP_ROLES.filter((r) => r !== 'ranged')

export const rosterOf = (p: Profile, f: FactionId): ArmyRoster => p.rosters[f] ?? newRoster()

/** The camp as its own screen wants it: with the roster's soldiers in the yard, callers for the ranged. */
export function campOf(p: Profile, f: FactionId): TrainingGround {
  const [guard, caller] = soldiersOf(f)
  const { troops } = rosterOf(p, f)
  const cap = getBuildingStats('training-ground', p.levels['training-ground']).troopCapacity + extraRoom(p)
  return {
    ...(p.camps[f] ?? newTrainingGround(f)),
    cap,
    troops: { [guard.id]: MELEE.reduce((n, r) => n + roleCount(troops, r), 0), [caller.id]: roleCount(troops, 'ranged') },
  }
}

/** Soldiers who could still join: the camp's free room, less what is on order. */
const freeRoom = (g: TrainingGround): number => Math.max(0, g.cap - roomUsed(g) - roomQueued(g))

/** A guard fills whichever close-combat role has the fewest, so squads come out mixed. */
function enlist(r: ArmyRoster, guards: number, callers: number): ArmyRoster {
  // (they were paid for: nobody is turned away)
  let next = setCapacity(r, troopTotal(r.troops) + guards + callers)
  for (let i = 0; i < guards; i++) {
    const role = MELEE.reduce((a, b) => (roleCount(next.troops, b) < roleCount(next.troops, a) ? b : a))
    next = addTroops(next, { role, tier: 1, count: 1 }).roster
  }
  return addTroops(next, { role: 'ranged', tier: 1, count: callers }).roster
}

/** Keep a camp that may have trained soldiers since `campOf` gave it out. */
function keepCamp(p: Profile, g: TrainingGround): Profile {
  const f = g.faction
  const [guard, caller] = soldiersOf(f)
  const was = campOf(p, f)
  const guards = troopCount(g, guard.id) - troopCount(was, guard.id)
  const callers = troopCount(g, caller.id) - troopCount(was, caller.id)
  const roster = guards + callers > 0 ? enlist(rosterOf(p, f), guards, callers) : rosterOf(p, f)
  return { ...p, camps: { ...p.camps, [f]: { ...g, troops: {} } }, rosters: { ...p.rosters, [f]: roster } }
}

/** The army with room for as many as the camp has. */
export function openRanks(p: Profile, f: FactionId): ArmyRoster {
  const r = rosterOf(p, f)
  return setCapacity(r, troopTotal(r.troops) + freeRoom(campOf(p, f)))
}

/** The profile as it is at `now`: camps have trained, reinforcements have come. */
export function settleTime(p: Profile, now: number): Profile {
  const s = Math.max(0, (now - p.at) / 1000)
  let next = p
  const { trainSpeed } = getBuildingStats('training-ground', p.levels['training-ground'])
  for (const g of Object.values(p.camps)) next = keepCamp(next, tickTraining(campOf(next, g.faction), s * trainSpeed).ground)
  for (const f of Object.keys(next.rosters) as FactionId[]) {
    next = { ...next, rosters: { ...next.rosters, [f]: replenish(openRanks(next, f), s).roster } }
  }
  return { ...next, at: now }
}

// ---- the four building screens (src/bases/hub) ----------------------------------------------------------------------

/** The best tier the Blacksmith makes; its last level would allow one more than there is. */
export const forgeTier = (p: Profile): number => Math.min(MAX_TIER, getBuildingStats('blacksmith', p.levels.blacksmith).gearTier)

export function toHub(p: Profile, f: FactionId): HubState {
  return {
    resources: { gold: p.wallet.gold, essence: p.wallet.essence },
    workshop: forgeTier(p),
    items: p.items,
    camps: { [f]: campOf(p, f) },
    at: p.at,
  }
}

export function fromHub(p: Profile, f: FactionId, h: HubState): Profile {
  const forged = JSON.stringify(h.items) !== JSON.stringify(p.items)
  const camp = h.camps[f]
  const paid = purseNow(p, h.resources, forged ? 'Blacksmith' : 'Training Ground')
  const next = { ...(camp ? keepCamp(paid, camp) : paid), items: h.items }
  return forged ? carryNew(next, f) : next
}

/** What the War Gate says: this army, and the trophies an even match would move. */
export function gateStatus(p: Profile, own: GateStatus): GateStatus {
  const { rating, lossStreak } = p.rating
  const foe = getMatchBand(rating, lossStreak).target
  const turrets = p.levels['elemental-turrets']
  return {
    attack: {
      ...own.attack,
      trophiesWin: ratingDelta(rating, foe, true, lossStreak),
      trophiesLose: Math.min(rating, -ratingDelta(rating, foe, false, lossStreak)),
    },
    defense: { ...own.defense, turretsReady: turrets, turretsTotal: turrets },
  }
}

// ---- gear -----------------------------------------------------------------------------------------------------------
// Two modules make gear. The Blacksmith's screen forges nine pieces a faction; crafting has seven, five of them under
// the same ids. Those five are one piece, made on that screen and worth what it says; crafting adds the other two (a
// second weapon, a second army armor) and what may be carried at once.

/** The two pieces a faction makes besides what the Blacksmith's screen has. */
export const extrasFor = (f: FactionId): Recipe[] => recipesFor(f).filter((r) => !blueprintById(r.id))

export function gearOwner(p: Profile, f: FactionId): GearOwner {
  const gear: Record<string, GearTier> = {}
  for (const r of recipesFor(f)) {
    const tier = blueprintById(r.id) ? p.items[r.id]?.tier : tierOf(p.gear, r.id)
    if (tier) gear[r.id] = tier as GearTier
  }
  return { faction: f, gear }
}

export const loadoutOf = (p: Profile, f: FactionId): Loadout => normalizeLoadout(p.loadouts[f], gearOwner(p, f))

const placeFits = (place: LoadoutPlace, r: Recipe): boolean => place.startsWith(RECIPE_SLOTS[r.slot].kind)

export function carry(p: Profile, f: FactionId, place: LoadoutPlace, id: string): Profile {
  const was = loadoutOf(p, f)
  const next = equip(was, gearOwner(p, f), place, id)
  return next === was ? p : { ...p, loadouts: { ...p.loadouts, [f]: next } }
}

/** A new piece goes where nothing is carried yet. */
function carryNew(p: Profile, f: FactionId): Profile {
  const owner = gearOwner(p, f)
  let next = loadoutOf(p, f)
  for (const r of recipesFor(f)) {
    if (!tierOf(owner.gear, r.id) || Object.values(next).includes(r.id)) continue
    const free = LOADOUT_PLACES.find((place) => next[place] === null && placeFits(place, r))
    if (free) next = equip(next, owner, free, r.id)
  }
  return { ...p, loadouts: { ...p.loadouts, [f]: next } }
}

const craftState = (p: Profile, f: FactionId) => ({ faction: f, forgeTier: forgeTier(p), resources: p.wallet as Resources, gear: p.gear })

export const quoteExtra = (p: Profile, f: FactionId, id: string): CraftQuote => quoteCraft(craftState(p, f), id)

export function craftExtra(p: Profile, f: FactionId, id: string): Profile {
  if (blueprintById(id)) return p
  const was = craftState(p, f)
  const next = craft(was, id)
  if (next === was) return p
  return carryNew({ ...purseNow(p, next.resources, `Crafted: ${recipeById(id)?.name ?? id}`), gear: next.gear }, f)
}

/** What everything carried does to the hero and to the army, in percent, never past crafting's GEAR_LIMIT. */
export function gearEffects(p: Profile, f: FactionId): Record<'hero' | 'army', StatBlock> {
  const carried = Object.values(loadoutOf(p, f) ?? EMPTY_LOADOUT)
  const of = (wearer: 'hero' | 'army'): StatBlock => combineEffects([
    ...blueprintsFor(f)
      .filter((b) => SLOTS[b.slot].wearer === wearer && p.items[b.id] && (!recipeById(b.id) || carried.includes(b.id)))
      .map((b) => itemStats(b, p.items[b.id].tier, p.items[b.id].design)),
    ...extrasFor(f)
      .filter((r) => RECIPE_SLOTS[r.slot].wearer === wearer && carried.includes(r.id))
      .map((r) => gearEffect(r, tierOf(p.gear, r.id))),
  ])
  return { hero: of('hero'), army: of('army') }
}

// ---- skills ---------------------------------------------------------------------------------------------------------

/** One hero, so one pool of Skill Points for all four trees. */
export const skillsOf = (p: Profile, f: FactionId): SkillState => ({ faction: f, points: skillPoints(p.mastery), unlocked: p.skills[f] })

export function learn(p: Profile, f: FactionId, id: string): Profile {
  const was = skillsOf(p, f)
  const next = unlockSkill(id, was)
  const mastery = next === was ? null : spendPoints(p.mastery, spentPoints(next) - spentPoints(was))
  return mastery ? { ...p, mastery, skills: { ...p.skills, [f]: next.unlocked } } : p
}

export function unlearn(p: Profile, f: FactionId, branch?: SkillBranch): Profile {
  const was = skillsOf(p, f)
  const next = respec(was, branch)
  const back = spentPoints(was) - spentPoints(next)
  return back ? { ...p, mastery: { ...p.mastery, spent: p.mastery.spent - back }, skills: { ...p.skills, [f]: next.unlocked } } : p
}

export const bonusesOf = (p: Profile, f: FactionId): SkillBonuses => passiveBonuses(skillsOf(p, f))

/** What the hero takes into a fight started from the base. */
export interface HeroEdge {
  health: number
  /** Multiplies the damage dealt, and taken. */
  dealt: number
  taken: number
  /** Multiply the running speed, and how fast health comes back. */
  speed: number
  heal: number
  /** The game's ids of the moves in the tree that are not learned yet. */
  locked: readonly string[]
}

export function heroEdge(p: Profile, f: FactionId): HeroEdge {
  const gear = gearMultipliers(gearEffects(p, f).hero)
  const skills = bonusesOf(p, f)
  const known = learnedMoves(skillsOf(p, f))
  return {
    health: gear.maxHp * (1 + skills.heroHealth),
    dealt: gear.damage * (1 + skills.heroDamage),
    taken: gear.damageTaken,
    speed: gear.moveSpeed,
    heal: gear.recoveryRate * (1 + skills.healing),
    locked: SKILL_TREES[f].flatMap((n) => (n.moveId && !known.includes(n.moveId) ? [n.moveId] : [])),
  }
}

// ---- the bar on top ---------------------------------------------------------------------------------------------------

export function hudState(p: Profile, f: FactionId, shards: number): ProgressHudState {
  const { id, name } = leagueFor(p.rating.rating)
  const army = openRanks(p, f)
  return {
    gold: p.wallet.gold,
    essence: p.wallet.essence,
    shards,
    trophies: p.rating.rating,
    league: { id, name },
    heroLevel: p.mastery.level,
    skillPoints: skillPoints(p.mastery),
    army: { ready: troopTotal(army.troops), capacity: army.capacity },
  }
}
