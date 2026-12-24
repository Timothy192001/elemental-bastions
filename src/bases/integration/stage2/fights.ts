// The fights a base starts: which of the game's matches each one is today, and what it pays. Pure.
//
// Base sieges themselves are Stage 3. Until then an attack is played as Bastion Siege and a defense as Last Stand,
// against the skill and element of the AI base that was drawn. `fightSetup` is the one place that says so.
import { buildSiegeSquads, recordSiege, siegeRecruits, takeRecruits, troopCounts, troopTotal, type SiegeSquad, type TroopCounts } from '../../army/roster/index.ts'
import { pointsFor, type ArenaConfig, type ArenaOutcome } from '../../arena-gate/index.ts'
import { FACTION_IDS, toElement, type FactionId, type Resources, type Rng } from '../../core/index.ts'
import { siegePayout, type SiegeSide } from '../../economy/rewards/index.ts'
import { generateAiBase, type AiBase } from '../../matchmaking/ai-bases/index.ts'
import type { AiBase as QueuedBase } from '../../matchmaking/queue/index.ts'
import { applyResult } from '../../matchmaking/rating/index.ts'
import { SHARD_REWARDS, claimReward, type RewardId, type ShardPurse } from '../../progression/cosmetics/index.ts'
import { MASTERY, addXp, award, earnedPoints, type MasteryActivity, type MasteryGain } from '../../progression/mastery/index.ts'
import { learnedTactics, type TacticId } from '../../progression/skills/index.ts'
import type { ElementId } from '../../../game/elements.ts'
import type { Difficulty } from '../../../game/bot-skill.ts'
import type { MatchSetup } from '../../../game/modes.ts'
import { baseLevel, type Profile } from './profile.ts'
import { bonusesOf, earn, openRanks, pay, rosterOf, skillsOf } from './rules.ts'

export const FIGHT_PAY = {
  /** The arena foes' hero level by difficulty: how much a win teaches. */
  foeLevel: { recruit: 4, samurai: 12, shogun: 25, master: 40 } as Readonly<Record<Difficulty, number>>,
  drill: { recruit: 1, samurai: 2, shogun: 3, master: 5 } as Readonly<Record<Difficulty, number>>,
  /** Damage dealt in Free Training that makes a perfect drill. */
  drillDamage: 600,
  /** An Arena win on Easy; a loss pays `loss` of it. Without it a player with an empty purse could be stuck: only a
   *  siege pays gold otherwise, and an attack needs soldiers. */
  arenaPurse: { gold: 40, essence: 5, loss: 0.25, difficulty: { recruit: 1, samurai: 1.25, shogun: 1.5, master: 2 } as Readonly<Record<Difficulty, number>> },
} as const

export interface ArenaFight {
  kind: 'arena'
  faction: FactionId
  foe: FactionId
  config: ArenaConfig
}

export interface SiegeFight {
  kind: 'siege'
  faction: FactionId
  side: SiegeSide
  /** What the queue called it. */
  name: string
  opponent: AiBase
  skill: Difficulty
  /** Level of the base that is attacked, 1-10. */
  level: number
  /** Who marches, for the siege of Stage 3; today's matches bring their own soldiers, so nobody here can fall. */
  squads: readonly SiegeSquad[]
  tactics: readonly TacticId[]
}

export type BaseFight = ArenaFight | SiegeFight

export function arenaFight(config: ArenaConfig, rng: Rng): ArenaFight {
  const others = FACTION_IDS.filter((f) => f !== config.faction)
  return { kind: 'arena', faction: config.faction, foe: others[Math.floor(rng() * others.length)], config }
}

export function siegeFight(p: Profile, faction: FactionId, side: SiegeSide, drawn: QueuedBase): SiegeFight {
  const opponent = generateAiBase(drawn.rating, drawn.seed, drawn.faction)
  return {
    kind: 'siege', faction, side, name: drawn.name, opponent, skill: drawn.skill,
    level: side === 'attacker' ? Math.max(1, Math.round((opponent.wallLevel + opponent.turretLevel) / 2)) : baseLevel(p),
    squads: buildSiegeSquads(rosterOf(p, faction)),
    tactics: learnedTactics(skillsOf(p, faction)),
  }
}

/** The team doors have no match behind them yet: the game has no 2v2 or 3v3 rules. */
export const canPlay = (c: ArenaConfig): boolean => c.mode === '1v1' || c.mode === 'training'

/** The game's match for a fight. `neighbours`: the two bastions beside the player's, one of whom fights along. */
export function fightSetup(f: BaseFight, neighbours: readonly ElementId[]): Partial<MatchSetup> {
  if (f.kind === 'arena') {
    const dojo = f.config.mode === 'training' ? 'bot' : null
    return { mode: 'duel', difficulty: f.config.difficulty, weather: 'clear', duel: { foe: toElement(f.foe), rounds: 3, standoff: !dojo, dojo } }
  }
  const foe = toElement(f.opponent.faction)
  if (f.side === 'defender') return { mode: 'stand', map: 'ruined-plain', difficulty: f.skill, weather: 'clear', endless: false }
  return {
    mode: 'siege', map: 'bastions', teams: 'duo', ally: neighbours.find((e) => e !== foe), army: 'standard',
    difficulty: f.skill, weather: 'clear',
  }
}

export interface FightEnd {
  outcome: ArenaOutcome
  /** Damage the player dealt. */
  damage: number
  /** Of the base that was attacked, 0-1. */
  destroyed: number
  /** Soldiers of `squads` who fell; nobody when the match did not use them. */
  fallen?: TroopCounts
}

export interface Paid {
  profile: Profile
  /** What to tell the player, one short piece each. */
  lines: string[]
}

const signed = (n: number): string => (n < 0 ? `\u2212${-n}` : `+${n}`)
const purseText = (r: Readonly<Resources>, sign: 1 | -1 = 1): string[] =>
  (['gold', 'essence'] as const).flatMap((c) => (r[c] ? [`${signed(sign * r[c])} ${c}`] : []))

/** One milestone's Shards, once for good. */
function milestone(at: Paid, id: RewardId, purse: ShardPurse): Paid {
  const r = claimReward(at.profile.cosmetics, id, purse)
  if (!r.ok) return at
  const name = SHARD_REWARDS.find((x) => x.id === id)?.name
  return { profile: { ...at.profile, cosmetics: r.state }, lines: [...at.lines, `${name}: +${r.shards} Shards`] }
}

/** The hero levels that pay. Also asked when the base opens, for a hero who was there before there were Shards. */
export function levelMilestones(at: Paid, purse: ShardPurse): Paid {
  const { level } = at.profile.mastery
  let next = at
  if (level >= 10) next = milestone(next, 'hero-level-10', purse)
  if (level >= 25) next = milestone(next, 'hero-level-25', purse)
  return next
}

/** XP and Skill Points for an activity; `more` is flat XP, `points` whole Skill Points, on top. */
function teach(p: Profile, a: MasteryActivity, now: number, more = 0, points = 0): { profile: Profile; lines: string[]; gain: MasteryGain } {
  const { mastery, gain } = award(p.mastery, a, now)
  const most = MASTERY.insight.perPoint * MASTERY.insight.mostPoints
  const extra = Math.round(more * gain.freshness)
  const after = { ...addXp(mastery, extra), insight: Math.min(most, mastery.insight + points * MASTERY.insight.perPoint) }
  const won = earnedPoints(after) - earnedPoints(p.mastery)
  const lines: string[] = []
  if (gain.xp + extra > 0 && p.mastery.level < MASTERY.maxLevel) lines.push(`+${gain.xp + extra} Mastery XP`)
  if (after.level > p.mastery.level) lines.push(`Hero level ${after.level}`)
  if (won > 0) lines.push(`+${won} Skill Point${won > 1 ? 's' : ''}`)
  return { profile: { ...p, mastery: after }, lines, gain }
}

/** An Arena match or a training is over. Walking out of a match pays nothing; training only ever ends that way. */
export function endArena(p: Profile, f: ArenaFight, end: FightEnd, now: number, purse: ShardPurse): Paid {
  const { mode, difficulty } = f.config
  if (mode === 'training') {
    const score = Math.min(1, end.damage / FIGHT_PAY.drillDamage)
    if (!(score > 0)) return { profile: p, lines: [] }
    return levelMilestones(teach(p, { kind: 'training', difficulty: FIGHT_PAY.drill[difficulty], score }, now), purse)
  }
  if (end.outcome === 'left') return { profile: p, lines: [] }
  const won = end.outcome === 'win'
  const t = teach(p, { kind: 'duel', size: mode, foeLevel: FIGHT_PAY.foeLevel[difficulty], won }, now, pointsFor(f.config, end.outcome))
  const { gold, essence, loss, difficulty: hard } = FIGHT_PAY.arenaPurse
  const k = hard[difficulty] * (won ? 1 : loss) * t.gain.freshness
  const { profile, added } = earn(t.profile, { gold: Math.round(gold * k), essence: Math.round(essence * k) }, 'Arena')
  const paid = levelMilestones({ profile, lines: [...t.lines, ...purseText(added)] }, purse)
  return won ? milestone(paid, 'first-duel-win', purse) : paid
}

/** A siege is over. One that was left is a lost one, or nobody would ever lose trophies. */
export function endSiege(p: Profile, f: SiegeFight, end: FightEnd, now: number, purse: ShardPurse, rng: Rng): Paid {
  const won = end.outcome === 'win'
  const attacking = f.side === 'attacker'
  const result = { winner: won === attacking ? 'attacker' : 'defender', defenderLevel: f.level, destructionPct: end.destroyed * 100 } as const
  const owned = { gold: p.wallet.gold, essence: p.wallet.essence }
  const { earned, penalty } = siegePayout(f.side, result, owned)

  const t = teach(p, { kind: 'siege', side: attacking ? 'attack' : 'defense', tier: f.level, won }, now, 0, earned.skillPoints)
  const rating = applyResult(p.rating, f.opponent.trophies, won)
  let next: Profile = { ...t.profile, rating: { rating: rating.rating, lossStreak: rating.lossStreak } }
  const lines = [`Trophies ${signed(rating.delta)}${rating.promoted ? `, up to ${rating.league.name}` : rating.demoted ? `, down to ${rating.league.name}` : ''}`]

  const k = 1 + bonusesOf(p, f.faction).income
  const got = earn(next, { gold: Math.round(earned.gold * k), essence: Math.round(earned.essence * k) }, attacking ? 'Siege won' : 'Siege held')
  next = pay(got.profile, penalty, 'Siege lost') ?? got.profile
  lines.push(...purseText(got.added), ...purseText(penalty, -1))
  if (won && (earned.gold * k > got.added.gold + 1 || earned.essence * k > got.added.essence + 1)) lines.push('the vault is full')

  // (the roster names the recruits by role and tier; the payout's bare head count is the same reward and is not paid twice)
  const sent = openRanks(next, f.faction)
  const back = recordSiege(sent, sent.troops, end.fallen ?? troopCounts())
  const joined = takeRecruits(back, siegeRecruits({ won: won && attacking, baseLevel: f.level }, back.lastSiege, rng))
  next = { ...next, rosters: { ...next.rosters, [f.faction]: joined.roster } }
  const n = troopTotal(joined.joined)
  if (n) lines.push(`${n} soldier${n > 1 ? 's' : ''} joined`)

  const paid = levelMilestones({ profile: next, lines: [...lines, ...t.lines] }, purse)
  return won ? milestone(paid, attacking ? 'first-siege-win' : 'first-siege-defense', purse) : paid
}
