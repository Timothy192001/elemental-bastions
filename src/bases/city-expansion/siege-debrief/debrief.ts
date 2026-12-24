// What the debrief card says: the siege's score and its pay turned into words. Pure.
import { leagueFor } from '../../matchmaking/rating/index.ts'
import { earnedPoints, type Mastery } from '../../progression/mastery/index.ts'
import type { SiegeStats } from './siegeStatsTracker.ts'

export interface SiegeRewards {
  /** What the purse, the hero and the rating really changed by; below 0 is a loss. */
  gold: number
  skillPoints: number
  trophies: number
  /** Anything else worth a word: a new league, a hero level, soldiers who joined. */
  notes: readonly string[]
}

/** The part of Stage 2's `Profile` that is read. */
export interface ProfileSeen {
  wallet: { gold: number }
  mastery: Mastery
  rating: { rating: number }
}

/** What a siege paid: the profile before and after `endSiege`, and the lines it gave back. */
export function siegeRewards(before: ProfileSeen, after: ProfileSeen, lines: readonly string[] = []): SiegeRewards {
  const from = leagueFor(before.rating.rating)
  const to = leagueFor(after.rating.rating)
  return {
    gold: after.wallet.gold - before.wallet.gold,
    skillPoints: earnedPoints(after.mastery) - earnedPoints(before.mastery),
    trophies: after.rating.rating - before.rating.rating,
    // (the three numbers have places of their own on the card)
    notes: [
      ...(to.id === from.id ? [] : [`${to.min > from.min ? 'Up' : 'Down'} to ${to.name}`]),
      ...lines.filter((l) => !/^Trophies | gold$| Skill Points?$/.test(l)),
    ].map((l) => l[0].toUpperCase() + l.slice(1)),
  }
}

export type DebriefAction = 'base' | 'upgrade' | 'attack'

export const DEBRIEF_ACTIONS: readonly { id: DebriefAction; label: string }[] = [
  { id: 'base', label: 'Return to Walkable Base' },
  { id: 'upgrade', label: 'Upgrade Defenses' },
  { id: 'attack', label: 'Attack Next Base' },
]

export interface Gain {
  id: 'gold' | 'skill' | 'trophies'
  label: string
  value: number
}

export interface DebriefRow {
  id: 'wall' | 'cannons' | 'abilities' | 'orders' | 'soldiers'
  label: string
  value: string
  detail: string
  /** Bars under the row, 0-1 each: the wall's three sections, the share of orders carried out. */
  bars?: readonly number[]
}

export interface Debrief {
  won: boolean
  kicker: string
  title: string
  /** One sentence: what went best, or what to do about it. */
  line: string
  gains: readonly Gain[]
  rows: readonly DebriefRow[]
  notes: readonly string[]
  /** The button that is lit. */
  next: DebriefAction
}

const pct = (n: number): string => `${Math.round(n * 100)}%`
const some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Share of the player's orders that were carried out, or null when none came to an end. */
const kept = ({ done, failed }: SiegeStats['orders']): number | null => (done + failed ? done / (done + failed) : null)

function lineOf(s: SiegeStats): string {
  const attack = s.side === 'attacker'
  const { ability, blows } = s.hero
  if (s.won) {
    if (!attack && s.wall >= 0.995) return 'Not a scratch on the walls.'
    const best = Math.max(ability, attack ? 0 : s.cannons.kills, blows)
    if (best >= 3) {
      if (best === ability) return `Your element decided it: ${ability} felled.`
      if (best === blows) return `You led from the front: ${blows} felled with fists and feet.`
      return `Your cannons did the heavy work: ${s.cannons.kills} felled.`
    }
    return attack ? 'Your squads took it for you.' : 'Your garrison held the line.'
  }
  if (s.reason === 'retreat') return attack ? 'You kept the rest of your army for another day.' : 'Rebuild, and make the next one cost them more.'
  if (attack) {
    const standing = s.cannons.total - s.cannons.destroyed
    if (s.cannons.kills >= 6 && standing > 0) return `Their cannons felled ${s.cannons.kills} of your army. Focus Turrets first next time.`
    return s.wall < 0.5 ? 'You were nearly through. One more push will do it.' : 'Send every squad at one section to break it sooner.'
  }
  return s.cannons.destroyed * 2 >= s.cannons.total ? 'Your cannons fell first. Stronger ones will hold longer.' : 'The wall gave way. A stronger one buys you time.'
}

export function buildDebrief(s: SiegeStats, r: SiegeRewards, blocked: Partial<Record<DebriefAction, string>> = {}): Debrief {
  const attack = s.side === 'attacker'
  const { kills, destroyed, total } = s.cannons
  const share = kept(s.orders)
  const heroAll = s.hero.ability + s.hero.blows
  const breached = s.sections.filter((x) => x.share <= 0).length
  let next: DebriefAction = s.won ? 'attack' : 'base'
  if (!attack && (!s.won || s.wall < 0.5)) next = 'upgrade'
  if (blocked[next]) next = 'base'
  return {
    won: s.won,
    kicker: `${attack ? 'Base attack' : 'City defense'}, ${clock(s.seconds)}`,
    title: s.won ? (attack ? 'Base taken' : 'City held') : attack ? 'Attack beaten back' : 'City lost',
    line: lineOf(s),
    gains: [
      { id: 'gold', label: 'Gold', value: r.gold },
      { id: 'skill', label: r.skillPoints === 1 ? 'Skill Point' : 'Skill Points', value: r.skillPoints },
      { id: 'trophies', label: 'Trophies', value: r.trophies },
    ],
    rows: [
      {
        id: 'wall', label: attack ? 'Enemy wall left' : 'Wall left', value: pct(s.wall), bars: s.sections.map((x) => x.share),
        detail: breached ? `${some(breached, 'section')} broken` : s.wall >= 0.995 ? 'Untouched' : 'No breach',
      },
      attack
        ? { id: 'cannons', label: 'Lost to cannons', value: String(kills), detail: `${destroyed} of ${some(total, 'cannon')} destroyed` }
        : { id: 'cannons', label: 'Cannon kills', value: String(kills), detail: `${total - destroyed} of ${some(total, 'cannon')} standing` },
      {
        id: 'abilities', label: 'Element move kills', value: String(s.hero.ability),
        detail: heroAll ? `${s.hero.blows} more with fists and feet` : 'None by your own hand',
      },
      {
        id: 'orders', label: 'Soldier orders', value: share === null ? 'None' : pct(share),
        detail: share === null ? 'No order was seen through' : `${s.orders.done} of ${s.orders.done + s.orders.failed} carried out`,
        ...(share === null ? {} : { bars: [share] }),
      },
      { id: 'soldiers', label: 'Soldiers lost', value: String(s.soldiers.lost), detail: `Of ${s.soldiers.deployed} sent` },
    ],
    notes: r.notes,
    next,
  }
}
