// The siege campaign's rules and data: twelve missions, what opens them, what their stars ask and pay. Pure (no DOM, no
// storage). Every mission is a base siege the game can already play: its `preset` is the AI base the War Gate's queue
// would hand over, but always the same one. Tests in single-player-campaign.test.ts.
import { troopTotal, type TroopCounts } from '../../army/roster/index.ts'
import { FACTION_IDS, type FactionId, type Resources } from '../../core/index.ts'
import { STANCE_NAMES, garrisonSize, generateAiBase, type AiBase } from '../../matchmaking/ai-bases/index.ts'
import { aiSkillFor, type AiBase as SiegePreset } from '../../matchmaking/queue/index.ts'
import type { LookId } from './campaignLooks.ts'

export type { SiegePreset }

export type MissionTier = 'outpost' | 'keep' | 'citadel'
export const TIERS: readonly MissionTier[] = ['outpost', 'keep', 'citadel']
export const TIER_NAMES: Readonly<Record<MissionTier, string>> = {
  outpost: 'Outpost Skirmish',
  keep: 'Fortified Keep',
  citadel: 'Grand Citadel',
}

export type MissionId = `${FactionId}-${MissionTier}`

/** What each star asks. Every star is won once and kept: a later run may bring the one that was missed. */
export type StarId = 'win' | 'swift' | 'spared'
export const STAR_IDS: readonly StarId[] = ['win', 'swift', 'spared']

export interface CampaignMission {
  readonly id: MissionId
  /** Whose land it is: the enemy. */
  readonly faction: FactionId
  readonly tier: MissionTier
  readonly name: string
  readonly text: string
  readonly preset: Readonly<SiegePreset>
  /** The second star: taken within this many seconds, both stages together. */
  readonly swift: number
  /** The third star: at most this share of the soldiers who marched has fallen. */
  readonly spared: number
  /** Paid once with each star: loot for the win, Shards for `swift`, a base look for `spared`. */
  readonly loot: Readonly<Resources>
  readonly shards: number
  readonly look: LookId
}

export const REGIONS: Readonly<Record<FactionId, string>> = {
  gale: 'Highreed Passes',
  tide: 'Saltmere Shallows',
  flame: 'Cinder Reach',
  stone: 'Quarry Marches',
}

export const CAMPAIGN = {
  /** Stars, from anywhere, before any citadel opens (its region's keep has to be taken as well). */
  citadelStars: 10,
} as const

const mission = (
  faction: FactionId, tier: MissionTier, name: string, text: string, [rating, seed]: readonly [number, number],
  [swift, spared]: readonly [number, number], [gold, essence, shards]: readonly [number, number, number],
): CampaignMission => ({
  id: `${faction}-${tier}`, faction, tier, name, text, preset: { name, faction, rating, seed, skill: aiSkillFor(rating) },
  swift, spared, loot: { gold, essence }, shards, look: `${faction}-${tier}`,
})

/** All twelve, from the easiest to the hardest. */
export const MISSIONS: readonly CampaignMission[] = [
  mission('gale', 'outpost', 'Kitewatch Post', 'A lookout on a windy ledge. Its lancers like to ride out and meet you.', [0, 18], [180, 0.5], [240, 40, 2]),
  mission('tide', 'outpost', 'Eddy Landing', 'A toll jetty behind a low wall. Its crew stays in and shoots.', [150, 159], [180, 0.5], [280, 46, 2]),
  mission('flame', 'outpost', 'Charcoal Camp', 'Burners and breakers, quick to charge and slow to retreat.', [300, 240], [170, 0.5], [330, 55, 2]),
  mission('stone', 'outpost', 'Rubble Post', 'A squat fort of leftovers. The shields at the gate will not move.', [450, 146], [170, 0.4], [390, 65, 2]),

  mission('gale', 'keep', 'Whistling Keep', 'Every gap in the wall sings, and there is an archer behind each one.', [900, 207], [165, 0.4], [620, 100, 4]),
  mission('tide', 'keep', 'Floodgate Keep', 'The sluices hold back the bay. Its guard comes out with the current.', [1150, 218], [165, 0.4], [980, 160, 4]),
  mission('flame', 'keep', 'Furnace Keep', 'The forges never cool, and neither does the garrison.', [1400, 1], [165, 0.5], [1100, 180, 4]),
  mission('stone', 'keep', 'Millstone Keep', 'Thick walls, buried plates and patient defenders.', [1700, 218], [165, 0.4], [1570, 260, 4]),

  mission('gale', 'citadel', 'Citadel of the Long Wind', 'Thirty veterans, and a wind that is on their side.', [2300, 193], [200, 0.6], [3200, 520, 6]),
  mission('tide', 'citadel', 'Deepwell Citadel', 'Ice on the wall, water under the floor and turrets at every corner.', [2800, 296], [200, 0.6], [5000, 840, 6]),
  mission('flame', 'citadel', 'Ashcrown Citadel', 'The largest garrison in the four lands, and it does not wait for you.', [3300, 13], [200, 0.6], [9000, 1500, 6]),
  mission('stone', 'citadel', 'Bedrock Citadel', 'The last gate. Nobody has seen it open from the outside.', [3850, 56], [200, 0.5], [15000, 2500, 8]),
]

const BY_ID: ReadonlyMap<unknown, CampaignMission> = new Map(MISSIONS.map((m) => [m.id, m]))
export const missionOf = (id: unknown): CampaignMission | null => BY_ID.get(id) ?? null
export const missionIn = (faction: FactionId, tier: MissionTier): CampaignMission => BY_ID.get(`${faction}-${tier}`)!

/** The base behind a mission: the very one the siege builds from its preset. */
export const missionBase = ({ preset }: CampaignMission): AiBase => generateAiBase(preset.rating, preset.seed, preset.faction)

export interface MissionFacts {
  soldiers: number
  walls: number
  turrets: number
  turretLevel: number
  stance: string
}

export function missionFacts(m: CampaignMission): MissionFacts {
  const b = missionBase(m)
  return { soldiers: garrisonSize(b), walls: b.wallLevel, turrets: b.turrets.length, turretLevel: b.turretLevel, stance: STANCE_NAMES[b.stance] }
}

// ---- stars ------------------------------------------------------------------------------------------------------------

export interface MissionResult {
  won: boolean
  /** Of both stages together, without the walk-up. */
  seconds: number
  /** Soldiers of the player's own who marched, and who of them fell. */
  sent: number
  fallen: number
}

/** The result of a siege in this module's words. */
export const missionResult = (won: boolean, seconds: number, squads: readonly { readonly troops: TroopCounts }[], fallen?: TroopCounts): MissionResult => ({
  won, seconds, sent: squads.reduce((n, s) => n + troopTotal(s.troops), 0), fallen: fallen ? troopTotal(fallen) : 0,
})

/** The stars one run is worth. A lost siege has none, and a number that is no number wins nothing. */
export function starsOf(m: CampaignMission, r: MissionResult): StarId[] {
  if (!r.won) return []
  const stars: StarId[] = ['win']
  if (r.seconds > 0 && r.seconds <= m.swift) stars.push('swift')
  if (r.sent > 0 && r.fallen >= 0 && r.fallen <= mostFallen(m, r.sent)) stars.push('spared')
  return stars
}

/** How many of `sent` soldiers may fall for the third star. */
export const mostFallen = (m: CampaignMission, sent: number): number => Math.floor(sent * m.spared + 1e-9)

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export function starText(m: CampaignMission, star: StarId): string {
  if (star === 'win') return 'Take the base'
  if (star === 'swift') return `Take it within ${clock(m.swift)}`
  return `Lose at most ${Math.round(m.spared * 100)}% of your soldiers`
}

// ---- what is open -----------------------------------------------------------------------------------------------------

/** The stars held, by mission. */
export type Stars = Readonly<Partial<Record<MissionId, readonly StarId[]>>>

export const starsHeld = (s: Stars, id: MissionId): readonly StarId[] => s[id] ?? []
export const starCount = (s: Stars): number => MISSIONS.reduce((n, m) => n + starsHeld(s, m.id).length, 0)
export const MOST_STARS = MISSIONS.length * STAR_IDS.length

/** Why a mission cannot be started yet; null when it can. */
export function missionLock(s: Stars, m: CampaignMission): string | null {
  const before = TIERS[TIERS.indexOf(m.tier) - 1]
  // (one that was taken stays open, whatever the rules become)
  if (!before || starsHeld(s, m.id).length) return null
  const first = missionIn(m.faction, before)
  const missing = m.tier === 'citadel' ? Math.max(0, CAMPAIGN.citadelStars - starCount(s)) : 0
  const stars = `${missing} more star${missing === 1 ? '' : 's'}`
  if (!starsHeld(s, first.id).includes('win')) return missing ? `Take ${first.name} first, and win ${stars}` : `Take ${first.name} first`
  return missing ? `Win ${stars} anywhere` : null
}

/** What to show first: the easiest open mission not yet taken, else the easiest with a star missing, else the last. */
export function nextMission(s: Stars): CampaignMission {
  const open = MISSIONS.filter((m) => !missionLock(s, m))
  return open.find((m) => !starsHeld(s, m.id).length) ?? open.find((m) => starsHeld(s, m.id).length < STAR_IDS.length) ?? MISSIONS[MISSIONS.length - 1]
}

export const regionStars = (s: Stars, faction: FactionId): number => TIERS.reduce((n, t) => n + starsHeld(s, `${faction}-${t}`).length, 0)
export const regionTaken = (s: Stars, faction: FactionId): boolean => TIERS.every((t) => starsHeld(s, `${faction}-${t}`).length > 0)
export const campaignWon = (s: Stars): boolean => FACTION_IDS.every((f) => regionTaken(s, f))
