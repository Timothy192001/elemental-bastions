// The day's in-base bounties (pure): five a day, one from each trade and one from the citizens. One state per PLAYER, not
// per city or faction: the day's jobs are kept in it, so a second city or another faction never gives a second set.
import { clamp, makeRng } from '../../core/index.ts'
import type { NpcRole } from './types.ts'

/** What happened in the base. The first six come from the game (`record`); the module sees the other three itself. */
export type BaseEvent =
  | 'squad-trained' | 'dummy-struck' | 'market-trade' | 'gear-forged' | 'wall-upgraded' | 'building-upgraded'
  | 'wall-post-seen' | 'citizen-met' | 'district-seen'
const EVENTS: readonly BaseEvent[] = [
  'squad-trained', 'dummy-struck', 'market-trade', 'gear-forged', 'wall-upgraded', 'building-upgraded',
  'wall-post-seen', 'citizen-met', 'district-seen',
]
/** Only different ones count: the same neighbour greeted twice is one neighbour. */
const DISTINCT: ReadonlySet<BaseEvent> = new Set(['wall-post-seen', 'citizen-met', 'district-seen'])

export interface BountyReward {
  gold: number
  essence: number
  skillPoints: number
}

interface BountyTask {
  giver: NpcRole
  title: string
  detail: string
  event: BaseEvent
  goal: number
  /** At base level 1. */
  gold: number
  essence: number
}

const task = (giver: NpcRole, title: string, detail: string, event: BaseEvent, goal: number, gold: number, essence: number): BountyTask =>
  ({ giver, title, detail, event, goal, gold, essence })

/** Every job there is. An id stays what it is once shipped: saves hold it. */
export const BOUNTY_TASKS = {
  'forge-one': task('blacksmith', 'Fresh from the Anvil', 'Forge 1 piece of gear', 'gear-forged', 1, 90, 14),
  'raise-one': task('blacksmith', 'Good Iron, Good Timber', 'Upgrade 1 building', 'building-upgraded', 1, 110, 16),
  'drill-squad': task('sergeant', 'Boots on the Yard', 'Train 1 squad', 'squad-trained', 1, 90, 12),
  'strike-dummies': task('sergeant', 'Straw Never Lies', 'Strike the practice dummies 3 times', 'dummy-struck', 3, 60, 10),
  'trade-one': task('market', 'Keep the Scales Moving', 'Make 1 trade at the market', 'market-trade', 1, 60, 12),
  'trade-two': task('market', 'A Good Day for Business', 'Make 2 trades at the market', 'market-trade', 2, 90, 16),
  'raise-wall': task('scout', 'One Course Higher', 'Upgrade the walls once', 'wall-upgraded', 1, 120, 18),
  'walk-posts': task('scout', 'Eyes on the Wall', 'Visit 3 lookout posts by the gate', 'wall-post-seen', 3, 60, 10),
  'meet-citizens': task('citizen', 'Know Your Neighbours', 'Talk with 3 citizens', 'citizen-met', 3, 50, 8),
  'walk-city': task('citizen', 'A Turn About Town', 'Walk through 4 districts', 'district-seen', 4, 50, 8),
} as const satisfies Record<string, BountyTask>
export type BountyTaskId = keyof typeof BOUNTY_TASKS
const TASKS: Readonly<Record<BountyTaskId, BountyTask>> = BOUNTY_TASKS
const TASK_IDS = Object.keys(TASKS) as BountyTaskId[]

export const BOUNTY = {
  /** How much more a job pays with each base level (the vault grows faster than this). */
  perLevel: 0.35,
  maxLevel: 10,
  /** Bounties a day that also pay a Skill Point. */
  skillPointsADay: 1,
} as const

const GIVERS: readonly NpcRole[] = ['blacksmith', 'sergeant', 'market', 'scout', 'citizen']

export interface StoredBounty {
  task: BountyTaskId
  /** Base level when it was given: fixes what it pays. */
  level: number
  skillPoints: number
  count: number
  /** What was already counted, for jobs that ask for different ones. */
  seen: readonly string[]
  claimed: boolean
}

/** What a save holds. `normalizeBounties` makes a stored one safe. */
export interface BountyState {
  /** Local calendar day, in days since 1970; 0: none given yet. */
  day: number
  bounties: readonly StoredBounty[]
}

export interface BaseBounty {
  /** Good for this day only, e.g. `20446:forge-one`. */
  id: string
  task: BountyTaskId
  giver: NpcRole
  title: string
  detail: string
  progress: number
  goal: number
  done: boolean
  claimed: boolean
  reward: Readonly<BountyReward>
}

/** The device's own calendar day. */
export function localDay(now: number): number {
  const d = new Date(now)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

export const newBounties = (): BountyState => ({ day: 0, bounties: [] })

const levelOf = (v: number): number => (Number.isFinite(v) ? clamp(Math.floor(v), 1, BOUNTY.maxLevel) : 1)

/** The state on `day`: today's five if the day is new. A clock set back gives nothing new. */
export function bountiesFor(state: BountyState, day: number, seed: number, news: { baseLevel: number; wallsMaxed?: boolean }): BountyState {
  if (day <= state.day) return state
  const rng = makeRng(Math.imul(day, 7919) ^ Math.imul(seed | 0, 104729))
  const level = levelOf(news.baseLevel)
  const picked = GIVERS.map((giver) => {
    const can = TASK_IDS.filter((id) => TASKS[id].giver === giver && !(news.wallsMaxed && id === 'raise-wall'))
    // yesterday's job only comes again when there is no other
    const fresh = can.filter((id) => !state.bounties.some((b) => b.task === id))
    const from = fresh.length && rng() < 0.75 ? fresh : can
    return from[Math.floor(rng() * from.length)]
  })
  const rich = Math.floor(rng() * picked.length)
  return {
    day,
    bounties: picked.map((task, i) => ({ task, level, skillPoints: i === rich ? BOUNTY.skillPointsADay : 0, count: 0, seen: [], claimed: false })),
  }
}

export function rewardOf(b: Pick<StoredBounty, 'task' | 'level' | 'skillPoints'>): BountyReward {
  const k = 1 + BOUNTY.perLevel * (levelOf(b.level) - 1)
  const { gold, essence } = TASKS[b.task]
  return { gold: Math.round((gold * k) / 5) * 5, essence: Math.round(essence * k), skillPoints: b.skillPoints }
}

export function listBounties(state: BountyState): BaseBounty[] {
  return state.bounties.map((b) => {
    const t = TASKS[b.task]
    return {
      id: `${state.day}:${b.task}`,
      task: b.task,
      giver: t.giver,
      title: t.title,
      detail: t.detail,
      progress: Math.min(b.count, t.goal),
      goal: t.goal,
      done: b.count >= t.goal,
      claimed: b.claimed,
      reward: rewardOf(b),
    }
  })
}

/** Count something that happened; `what` says which one, for events where only different ones count. The very same state
 *  comes back when no job was waiting for it. */
export function countEvent(state: BountyState, event: BaseEvent, amount = 1, what = ''): BountyState {
  if (!(amount >= 1) || !Number.isFinite(amount)) return state
  let changed = false
  const bounties = state.bounties.map((b) => {
    const t = TASKS[b.task]
    if (t.event !== event || b.count >= t.goal) return b
    if (DISTINCT.has(event)) {
      if (!what || b.seen.includes(what)) return b
      changed = true
      return { ...b, seen: [...b.seen, what], count: b.count + 1 }
    }
    changed = true
    return { ...b, count: Math.min(t.goal, b.count + Math.floor(amount)) }
  })
  return changed ? { ...state, bounties } : state
}

export type ClaimError = 'unknown' | 'unfinished' | 'already-claimed' | 'not-stored'
export type ClaimPlan =
  | { ok: true; state: BountyState; reward: BountyReward; bounty: BaseBounty }
  | { ok: false; error: ClaimError }

/** What claiming would do. Nothing is paid here: the caller stores the state and the reward together, or neither. */
export function planClaim(state: BountyState, id: string): ClaimPlan {
  const i = listBounties(state).findIndex((b) => b.id === id)
  if (i < 0) return { ok: false, error: 'unknown' }
  const bounty = listBounties(state)[i]
  if (bounty.claimed) return { ok: false, error: 'already-claimed' }
  if (!bounty.done) return { ok: false, error: 'unfinished' }
  const next = { ...state, bounties: state.bounties.map((b, k) => (k === i ? { ...b, claimed: true } : b)) }
  return { ok: true, state: next, reward: bounty.reward, bounty: { ...bounty, claimed: true } }
}

const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const whole = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, most) : 0)

/** A stored value made safe: unknown jobs go, one per giver stays, counts are held to their goals. */
export function normalizeBounties(value: unknown): BountyState {
  const v = record(value)
  const day = whole(v.day, 1e6)
  if (!day) return newBounties()
  const bounties: StoredBounty[] = []
  let points: number = BOUNTY.skillPointsADay
  for (const item of Array.isArray(v.bounties) ? v.bounties.slice(0, 20) : []) {
    const b = record(item)
    if (typeof b.task !== 'string' || !Object.hasOwn(TASKS, b.task)) continue
    const id = b.task as BountyTaskId
    const t = TASKS[id]
    if (bounties.some((x) => TASKS[x.task].giver === t.giver)) continue
    const distinct = DISTINCT.has(t.event)
    const seen = distinct && Array.isArray(b.seen) ? [...new Set(b.seen.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length < 60))].slice(0, t.goal) : []
    const skillPoints = whole(b.skillPoints, points)
    points -= skillPoints
    bounties.push({ task: id, level: levelOf(b.level as number), skillPoints, count: distinct ? seen.length : whole(b.count, t.goal), seen, claimed: b.claimed === true })
  }
  // (a claimed job was a finished one)
  return { day, bounties: bounties.map((b) => (b.claimed ? { ...b, count: TASKS[b.task].goal } : b)) }
}

export const isBaseEvent = (v: unknown): v is BaseEvent => (EVENTS as readonly unknown[]).includes(v)
