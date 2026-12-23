// Mastery, bounties and rewards (pure: no DOM, no Three, no storage). What a finished match earns, the ranks, the three
// bounties of a day, and what Mastery Coins buy. index.ts wires it to the game. Tests in progression.test.ts.

import type { ElementId } from '../game/elements.ts'

export const PROGRESSION_KEY = 'eb_progression_v1'
export const MASTERY_ELS: readonly ElementId[] = ['fire', 'water', 'earth', 'air']

// ---- tuning ---------------------------------------------------------------------------------------------------------

export const RANKS = [
  { name: 'Initiate', from: 0 },
  { name: 'Adept', from: 300 },
  { name: 'Master', from: 1500 },
  { name: 'Grandmaster', from: 4500 },
] as const

export const XP = {
  finish: 30,
  win: 70,
  /** each win in a row after the first adds this share of the match's XP, up to `streakCap` */
  streak: 0.1,
  streakCap: 0.5,
}

/** Style: what it is called, XP each, and how many of them a match pays for (so nobody farms a standing foe). */
export const STYLE = {
  combos: { name: '3-hit combo', xp: 4, most: 15 },
  flips: { name: 'Aerial flip', xp: 3, most: 10 },
  guards: { name: 'Parry / block', xp: 3, most: 15 },
  signatures: { name: 'Signature move', xp: 5, most: 10 },
} as const
export type StyleId = keyof typeof STYLE
export const STYLE_IDS = Object.keys(STYLE) as StyleId[]

export const COINS = {
  /** the very first finished match: enough for the first reward */
  welcome: 60,
  /** reaching a new rank with an element */
  rank: 40,
}

export type RewardId = 'golden-trim' | 'frost-trail' | 'ember-aura' | 'grandmaster-crest'
export const REWARDS: readonly { id: RewardId; name: string; note: string; price: number }[] = [
  { id: 'golden-trim', name: 'Golden Trim', note: 'Your outfit is edged in gold light.', price: 60 },
  { id: 'frost-trail', name: 'Frost Trail', note: 'Frost crystals hang where you ran.', price: 160 },
  { id: 'ember-aura', name: 'Ember Aura', note: 'Embers rise around you.', price: 240 },
  { id: 'grandmaster-crest', name: 'Grandmaster Crest', note: 'A gold crest under your feet and the title Grandmaster. Free once an element is Grandmaster.', price: 500 },
]

/** What a bounty counts. */
export type Metric = StyleId | 'matches' | 'wins' | 'kills' | 'style'
export interface BountyDef {
  id: string
  text: string
  metric: Metric
  goal: number
  coins: number
}
const bounty = (id: string, text: string, metric: Metric, goal: number, coins: number): BountyDef => ({ id, text, metric, goal, coins })
/** One of each row a day: a quick one, one for skill, one that takes a while. */
export const BOUNTY_POOLS: readonly (readonly BountyDef[])[] = [
  [bounty('play-1', 'Finish a match', 'matches', 1, 60), bounty('combo-5', 'Land five 3-hit combos', 'combos', 5, 60), bounty('flip-3', 'Do 3 aerial flips', 'flips', 3, 60)],
  [
    bounty('guard-10', 'Parry or block 10 blows', 'guards', 10, 60), bounty('sig-5', 'Use 5 signature moves', 'signatures', 5, 60),
    bounty('combo-15', 'Land fifteen 3-hit combos', 'combos', 15, 60), bounty('flip-10', 'Do 10 aerial flips', 'flips', 10, 60),
  ],
  [bounty('win-2', 'Win 2 matches', 'wins', 2, 100), bounty('kill-12', 'Defeat 12 foes', 'kills', 12, 100), bounty('style-150', 'Earn 150 style XP', 'style', 150, 100)],
]
const BOUNTY_BY_ID = new Map(BOUNTY_POOLS.flat().map((b) => [b.id, b]))

// ---- the saved state ------------------------------------------------------------------------------------------------

export interface BountyState {
  id: string
  n: number
  paid: boolean
}
export interface Progression {
  v: 1
  xp: Record<ElementId, number>
  coins: number
  streak: number
  bestStreak: number
  matches: number
  wins: number
  owned: RewardId[]
  worn: RewardId[]
  /** the local date the bounties are for, YYYY-MM-DD */
  day: string
  bounties: BountyState[]
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0)
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Whatever was stored, made safe. */
export function normalizeProgression(raw: unknown): Progression {
  const o = record(raw)
  const xp = record(o.xp)
  const has = (list: unknown, id: RewardId): boolean => Array.isArray(list) && list.includes(id)
  const owned = REWARDS.filter((r) => has(o.owned, r.id)).map((r) => r.id)
  const streak = count(o.streak)
  const matches = count(o.matches)
  return {
    v: 1,
    xp: { earth: count(xp.earth), fire: count(xp.fire), air: count(xp.air), water: count(xp.water) },
    coins: count(o.coins),
    streak,
    bestStreak: Math.max(streak, count(o.bestStreak)),
    matches,
    wins: Math.min(matches, count(o.wins)),
    owned,
    worn: owned.filter((id) => has(o.worn, id)),
    day: typeof o.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : '',
    bounties: (Array.isArray(o.bounties) ? o.bounties : []).map(record).filter((b) => BOUNTY_BY_ID.has(b.id as string)).slice(0, 3)
      .map((b) => ({ id: b.id as string, n: count(b.n), paid: b.paid === true })),
  }
}

// ---- ranks ----------------------------------------------------------------------------------------------------------

export interface RankView {
  index: number
  name: string
  /** XP into this rank and what the next one takes (`need` 0: there is none) */
  into: number
  need: number
  share: number
}
export function rankOf(xp: number): RankView {
  let index = 0
  RANKS.forEach((r, i) => {
    if (xp >= r.from) index = i
  })
  const next = RANKS[index + 1]
  const into = xp - RANKS[index].from
  const need = next ? next.from - RANKS[index].from : 0
  return { index, name: RANKS[index].name, into, need, share: need ? into / need : 1 }
}

// ---- the day's bounties ---------------------------------------------------------------------------------------------

/** The local date of `d` as YYYY-MM-DD (not UTC: the bounties change at the player's own midnight). */
export function dayKey(d: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** The three bounties of a date: the same for everybody that day, never the same quick or long one two days running. */
export function bountiesFor(day: string): BountyDef[] {
  const [y, m, d] = day.split('-').map(Number)
  const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000)
  const picks: BountyDef[] = []
  BOUNTY_POOLS.forEach((pool, row) => {
    // (a slow turn of each row against the others, so the threes do not repeat every few days)
    let i = n + (row ? Math.floor(n / pool.length) : 0)
    while (picks.some((p) => p.metric === pool[i % pool.length].metric)) i++
    picks.push(pool[i % pool.length])
  })
  return picks
}

/** A new day: new bounties. The same day: nothing changes. */
export function rollDay(p: Progression, day: string): Progression {
  if (p.day === day && p.bounties.length === 3) return p
  return { ...p, day, bounties: bountiesFor(day).map((b) => ({ id: b.id, n: 0, paid: false })) }
}

export interface BountyView extends BountyDef {
  n: number
  done: boolean
}
/** The day's bounties as shown; `t`: with what the running match has added so far. */
export function bountyViews(p: Progression, t?: MatchTally): BountyView[] {
  return p.bounties.map((b) => {
    const def = BOUNTY_BY_ID.get(b.id)!
    const n = Math.min(def.goal, b.n + (t && !b.paid ? amount(def.metric, t) : 0))
    return { ...def, n: b.paid ? def.goal : n, done: b.paid || n >= def.goal }
  })
}

// ---- a match --------------------------------------------------------------------------------------------------------

export type StyleTally = Record<StyleId, number>
export const noStyle = (): StyleTally => ({ combos: 0, flips: 0, guards: 0, signatures: 0 })
export interface MatchTally {
  style: StyleTally
  kills: number
  /** how it ended; undefined while it goes on */
  won?: boolean
}

export const styleXp = (s: StyleTally): number => STYLE_IDS.reduce((sum, id) => sum + Math.min(s[id], STYLE[id].most) * STYLE[id].xp, 0)

function amount(m: Metric, t: MatchTally): number {
  if (m === 'matches') return t.won === undefined ? 0 : 1
  if (m === 'wins') return t.won ? 1 : 0
  if (m === 'kills') return t.kills
  return m === 'style' ? styleXp(t.style) : t.style[m]
}

export const streakBonus = (streak: number): number => Math.min(XP.streakCap, Math.max(0, streak - 1) * XP.streak)

export interface MatchReward {
  element: ElementId
  won: boolean
  /** all of it, with the streak's share */
  xp: number
  style: number
  streakXp: number
  before: RankView
  after: RankView
  rankUp: boolean
  coins: number
  /** what the coins were for */
  coinsFor: string[]
  bounties: BountyDef[]
}

/** The state after a finished match, and what it earned. */
export function applyMatch(p: Progression, element: ElementId, t: MatchTally & { won: boolean }): { state: Progression; reward: MatchReward } {
  const streak = t.won ? p.streak + 1 : 0
  const style = styleXp(t.style)
  const base = XP.finish + (t.won ? XP.win : 0) + style
  const streakXp = Math.round(base * streakBonus(streak))
  const xp = base + streakXp
  const before = rankOf(p.xp[element])
  const after = rankOf(p.xp[element] + xp)
  const coinsFor: string[] = []
  const paid: BountyDef[] = []
  let coins = 0
  if (p.matches === 0) {
    coins += COINS.welcome
    coinsFor.push('First match')
  }
  const views = bountyViews(p, t)
  const bounties = p.bounties.map((b, i) => {
    if (b.paid) return b
    if (views[i].done) {
      coins += views[i].coins
      paid.push(BOUNTY_BY_ID.get(b.id)!)
    }
    return { ...b, n: views[i].n, paid: views[i].done }
  })
  if (paid.length) coinsFor.push(paid.length === 1 ? 'Bounty' : `${paid.length} bounties`)
  if (after.index > before.index) {
    coins += COINS.rank * (after.index - before.index)
    coinsFor.push(after.name)
  }
  // the crest is a Grandmaster's by right
  const owned = after.index === RANKS.length - 1 && !p.owned.includes('grandmaster-crest') ? [...p.owned, 'grandmaster-crest' as const] : p.owned
  const state: Progression = {
    ...p, xp: { ...p.xp, [element]: p.xp[element] + xp }, coins: p.coins + coins, streak, bestStreak: Math.max(p.bestStreak, streak),
    matches: p.matches + 1, wins: p.wins + (t.won ? 1 : 0), owned, bounties,
  }
  return { state, reward: { element, won: t.won, xp, style, streakXp, before, after, rankUp: after.index > before.index, coins, coinsFor, bounties: paid } }
}

// ---- rewards --------------------------------------------------------------------------------------------------------

export const rewardOf = (id: RewardId): (typeof REWARDS)[number] => REWARDS.find((r) => r.id === id)!

/** Pay for a reward and put it on; the same state when it cannot be had. */
export function buyReward(p: Progression, id: RewardId): Progression {
  const { price } = rewardOf(id)
  if (p.owned.includes(id) || p.coins < price) return p
  return { ...p, coins: p.coins - price, owned: [...p.owned, id], worn: [...p.worn, id] }
}

export function toggleReward(p: Progression, id: RewardId): Progression {
  if (!p.owned.includes(id)) return p
  return { ...p, worn: p.worn.includes(id) ? p.worn.filter((x) => x !== id) : [...p.worn, id] }
}

/** The next reward to go for (null: all are owned). */
export const nextReward = (p: Progression): (typeof REWARDS)[number] | null => REWARDS.find((r) => !p.owned.includes(r.id)) ?? null

// ---- watching a match -----------------------------------------------------------------------------------------------

/** What the game shows each frame: running counts, from which the style is read. */
export interface MatchSample {
  /** the player's hits in a row, and whether that row still goes on */
  hits: number
  rowOn: boolean
  /** blows parried or blocked by the player's fighter (starts again with a new one) */
  guards: number
  flips: number
  kills: number
}

/** Turns the game's running counts into the match's tally. */
export class StyleWatch {
  readonly tally: MatchTally = { style: noStyle(), kills: 0 }
  private last: MatchSample
  private paidRow = false

  /** `from`: the counts as the match begins (some run on from the last one). */
  constructor(from: MatchSample) {
    this.last = { ...from }
  }

  /** What was new in this sample. */
  step(s: MatchSample): StyleId[] {
    const got: StyleId[] = []
    const { style } = this.tally
    // a count that went down belongs to a new fighter: all of it is new
    const more = (now: number, was: number): number => (now < was ? now : now - was)
    if (!s.rowOn || s.hits < this.last.hits) this.paidRow = false
    if (s.rowOn && s.hits >= 3 && !this.paidRow) {
      this.paidRow = true
      style.combos++
      got.push('combos')
    }
    for (const id of ['guards', 'flips'] as const) {
      const n = more(s[id], this.last[id])
      if (n > 0) got.push(id)
      style[id] += n
    }
    this.tally.kills = s.kills
    this.last = { ...s }
    return got
  }

  signature(): void {
    this.tally.style.signatures++
  }
}
