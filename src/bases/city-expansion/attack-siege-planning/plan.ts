// The attack plan: which squad and engine goes down which road, what each road breaks, and what comes first inside.
// Pure: every change returns a new plan, or the old one with the reason why not. A plan is plain JSON.
import { ROSTER, TROOP_ROLES, type TroopRole, type TroopStack } from '../../army/roster/index.ts'
import { SIEGE } from '../../siege/core/index.ts'
import type { SquadSetup } from '../../siege/defense/lanes/index.ts'
import {
  LANE_IDS, TARGET_NAMES, ZONES, along, fireAt, wayTo,
  type EngineKind, type LaneId, type PlanningSite, type TargetId,
} from './deploymentZones.ts'

export const PLAN = {
  /** Squads that fight at once; the rest are the reserve and come up as others fall (`TROOPS.squads` of the match). */
  field: 4,
  /** An attack marches with at least this many: the match fills up with levies, who are nobody's loss. */
  least: 30,
  /** A breacher's blows on walls. */
  breacher: 1.8,
  /**
   * An engine's damage a second to the wall, and squads to work one. The siege has no engines yet: first guesses, set
   * against a squad's 36. They only feed `assessLane`.
   */
  engines: { ram: { siege: 40 }, catapult: { siege: 16 } } as Readonly<Record<EngineKind, { siege: number }>>,
  /** One catapult, and one more for every so many breachers, up to `most`. */
  train: { rams: 1, breachersPerCatapult: 3, most: 3 },
  /**
   * How a road's odds come from its seconds: time to form up and find places at the wall, more under fire (a share for
   * each turret), more with fewer than `field` squads, and the shares of Stage 1's time that count as strong and fair.
   * Set against matches the computer played without a hero.
   */
  odds: { settle: 28, perTurret: 0.25, strong: 0.45, fair: 0.8 },
  /** Turrets on a squad, averaged over its road: from here fire counts as steady, and as heavy. */
  fire: { steady: 0.6, heavy: 1.2 },
} as const

export type March = 'shields' | 'rush'
export const MARCH_NAMES: Readonly<Record<March, string>> = { shields: 'Shields', rush: 'Rush' }

/** What the squads take first inside: the inner stage's own orders. */
export type InnerGoal = 'auto' | 'barracks' | 'forge'
export const INNER_GOALS: readonly InnerGoal[] = ['auto', 'barracks', 'forge']
export const INNER_GOAL_TEXT: Readonly<Record<InnerGoal, { name: string; text: string }>> = {
  auto: { name: 'Citadel', text: 'Plaza, then the Citadel: the shortest way to win.' },
  barracks: { name: 'Barracks', text: 'Training Ground first: no more relief for the defenders.' },
  forge: { name: 'Workshop', text: 'Workshop first: the inner turrets fire far slower.' },
}

export interface PlanSquad {
  id: string
  name: string
  /** The squad's id in the match. */
  band: string
  troops: readonly TroopStack[]
  /** Of its soldiers, those who are levies. */
  levies: number
  soldiers: number
}

export interface PlanEngine {
  id: string
  name: string
  kind: EngineKind
}

export interface PlanArmy {
  squads: readonly PlanSquad[]
  engines: readonly PlanEngine[]
}

export interface LanePlan {
  target: TargetId
  march: March
}

export interface AttackPlan {
  lanes: Record<LaneId, LanePlan>
  /** Squad and engine ids to their road; whoever is not here stays in camp. */
  posts: Record<string, LaneId>
  inner: InnerGoal
}

export type PlanProblem = 'unknown' | 'field-full' | 'no-pad' | 'ram-needs-gate' | 'out-of-reach' | 'nobody' | 'no-crew'
export const PLAN_PROBLEM_TEXT: Readonly<Record<PlanProblem, string>> = {
  unknown: 'No such squad or engine.',
  'field-full': 'Four squads fight at once. The rest wait in camp and come up as others fall.',
  'no-pad': 'Two engines are all this road has room for.',
  'ram-needs-gate': 'A ram is for the War Gate. Aim this road at the gate first.',
  'out-of-reach': 'This road does not lead there.',
  nobody: 'Send at least one squad down a road.',
  'no-crew': 'An engine stands on a road without a squad.',
}

export interface Changed {
  plan: AttackPlan
  problem: PlanProblem | null
  /** Engines sent back to camp by the change. */
  returned?: string[]
}

// ---- the army ----

const ORDER: readonly TroopRole[] = ['shieldbearer', 'vanguard', 'breacher', 'ranged']

/** Squads of six at most, the front rank first: just as the match would split them. */
function split(squads: readonly SquadSetup[]): TroopStack[][] {
  const out: TroopStack[][] = []
  for (const q of squads) {
    const men = q.troops.flatMap((t) => Array.from({ length: Math.max(0, Math.floor(t.count) || 0) }, () => t))
    men.sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role))
    for (let i = 0; i < men.length; i += ROSTER.squadSize) {
      const stacks: TroopStack[] = []
      for (const m of men.slice(i, i + ROSTER.squadSize)) {
        const s = stacks.find((x) => x.role === m.role && x.tier === m.tier)
        if (s) s.count++
        else stacks.push({ role: m.role, tier: m.tier, count: 1 })
      }
      out.push(stacks)
    }
  }
  return out
}

const men = (troops: readonly TroopStack[], role?: TroopRole): number =>
  troops.reduce((n, t) => n + (!role || t.role === role ? t.count : 0), 0)

/** What an army brings when nobody says otherwise. */
export function engineTrain(squads: readonly SquadSetup[]): Record<EngineKind, number> {
  const { rams, breachersPerCatapult, most } = PLAN.train
  const breachers = squads.reduce((n, q) => n + men(q.troops, 'breacher'), 0)
  return { ram: rams, catapult: Math.min(most, 1 + Math.floor(breachers / breachersPerCatapult)) }
}

/** The attackers of a siege as pieces for the map, with the levies the match will add to a thin army. */
export function planArmy(attackers: readonly SquadSetup[], engines: Readonly<Record<EngineKind, number>> = engineTrain(attackers)): PlanArmy {
  const own = split(attackers)
  let short = PLAN.least - own.reduce((n, t) => n + men(t), 0)
  const squads: PlanSquad[] = []
  const add = (troops: TroopStack[]): void => {
    const n = squads.length + 1
    const levies = Math.min(Math.max(0, short), ROSTER.squadSize - men(troops))
    short -= levies
    squads.push({ id: `squad-${n}`, name: `Squad ${n}`, band: `a${n}`, troops, levies, soldiers: men(troops) + levies })
  }
  own.forEach(add)
  while (short > 0) add([])
  const train: PlanEngine[] = []
  for (const kind of ['ram', 'catapult'] as const) {
    const count = Math.max(0, Math.floor(engines[kind]) || 0)
    for (let i = 1; i <= count; i++) {
      const name = kind === 'ram' ? 'Ram' : 'Catapult'
      train.push({ id: `${kind}-${i}`, kind, name: count > 1 ? `${name} ${i}` : name })
    }
  }
  return { squads, engines: train }
}

// ---- changing the plan ----

export const emptyPlan = (site: PlanningSite): AttackPlan => {
  const lane = (id: LaneId): LanePlan => ({ target: site.zones[id].targets[0], march: 'shields' })
  return { lanes: { left: lane('left'), center: lane('center'), right: lane('right') }, posts: {}, inner: 'auto' }
}

export const squadsOn = (army: PlanArmy, plan: AttackPlan, lane: LaneId | null): PlanSquad[] =>
  army.squads.filter((s) => (plan.posts[s.id] ?? null) === lane)
export const enginesOn = (army: PlanArmy, plan: AttackPlan, lane: LaneId | null): PlanEngine[] =>
  army.engines.filter((e) => (plan.posts[e.id] ?? null) === lane)

const refused = (plan: AttackPlan, problem: PlanProblem): Changed => ({ plan, problem })

/** Sends a squad or an engine to a road, or with null back to camp. */
export function assign(site: PlanningSite, army: PlanArmy, plan: AttackPlan, id: string, lane: LaneId | null): Changed {
  const engine = army.engines.find((e) => e.id === id)
  if (!engine && !army.squads.some((s) => s.id === id)) return refused(plan, 'unknown')
  const { [id]: was, ...posts } = plan.posts
  if (lane === null) return { plan: { ...plan, posts }, problem: null }
  if (was === lane) return { plan, problem: null }
  if (engine) {
    if (engine.kind === 'ram' && plan.lanes[lane].target !== 'gate') return refused(plan, 'ram-needs-gate')
    if (enginesOn(army, plan, lane).length >= site.zones[lane].engines.length) return refused(plan, 'no-pad')
  } else if (army.squads.filter((s) => s.id in posts).length >= PLAN.field) return refused(plan, 'field-full')
  return { plan: { ...plan, posts: { ...posts, [id]: lane } }, problem: null }
}

/** Aims a road at a part of the wall. Rams go back to camp when it is not the gate. */
export function aimLane(site: PlanningSite, army: PlanArmy, plan: AttackPlan, lane: LaneId, target: TargetId): Changed {
  if (!site.zones[lane].targets.includes(target)) return refused(plan, 'out-of-reach')
  const returned = target === 'gate' ? [] : enginesOn(army, plan, lane).filter((e) => e.kind === 'ram').map((e) => e.id)
  const posts = Object.fromEntries(Object.entries(plan.posts).filter(([id]) => !returned.includes(id)))
  return { plan: { ...plan, posts, lanes: { ...plan.lanes, [lane]: { ...plan.lanes[lane], target } } }, problem: null, returned }
}

export const setMarch = (plan: AttackPlan, lane: LaneId, march: March): AttackPlan =>
  ({ ...plan, lanes: { ...plan.lanes, [lane]: { ...plan.lanes[lane], march } } })

export const setInner = (plan: AttackPlan, inner: InnerGoal): AttackPlan => ({ ...plan, inner })

/** Why the attack cannot start like this, or null. */
export function planProblem(army: PlanArmy, plan: AttackPlan): PlanProblem | null {
  const on = LANE_IDS.map((l) => ({ squads: squadsOn(army, plan, l).length, engines: enginesOn(army, plan, l).length }))
  if (on.every((l) => l.squads === 0)) return 'nobody'
  return on.some((l) => l.engines > 0 && l.squads === 0) ? 'no-crew' : null
}

/** A plan from a save or from another siege, made to fit this one: whatever does not fit is left out. */
export function normalizePlan(site: PlanningSite, army: PlanArmy, saved: unknown): AttackPlan {
  let plan = emptyPlan(site)
  if (typeof saved !== 'object' || saved === null) return plan
  const s = saved as { lanes?: Record<string, Partial<LanePlan> | null> | null; posts?: Record<string, unknown> | null; inner?: unknown }
  for (const lane of LANE_IDS) {
    const l = s.lanes?.[lane]
    if (l?.target) plan = aimLane(site, army, plan, lane, l.target).plan
    if (l?.march === 'rush') plan = setMarch(plan, lane, 'rush')
  }
  for (const { id } of [...army.squads, ...army.engines]) {
    const lane = LANE_IDS.find((l) => l === s.posts?.[id])
    if (lane) plan = assign(site, army, plan, id, lane).plan
  }
  const inner = INNER_GOALS.find((g) => g === s.inner)
  return inner ? setInner(plan, inner) : plan
}

// ---- what a road promises ----

export type Odds = 'strong' | 'fair' | 'thin'
export type Fire = 'light' | 'steady' | 'heavy'

export interface LaneOutlook {
  /** Metres from the camp to the target, and turrets on a squad averaged over them. */
  length: number
  exposure: number
  fire: Fire
  /** Trap places on the way. */
  traps: number
  /** Rough seconds until the target falls if nobody falls: Infinity with no squad. A guide between roads, no promise. */
  seconds: number
  /** `seconds` made longer by fire and by few squads: what roads are compared by. */
  risk: number
  odds: Odds | null
}

const siegePower = (site: PlanningSite, s: PlanSquad, target: TargetId): number => {
  const own = s.troops.reduce((n, t) => {
    const tier = ROSTER.tierPower[t.tier] / ROSTER.tierPower[1]
    return n + t.count * tier * (t.role === 'breacher' ? PLAN.breacher : 1)
  }, 0)
  return (own + s.levies) * SIEGE.soldier.damage * site.targets[target].effect
}

const outlooks = new WeakMap<PlanningSite, Map<string, { length: number; exposure: number; traps: number }>>()

function road(site: PlanningSite, lane: LaneId, target: TargetId): { length: number; exposure: number; traps: number } {
  let of = outlooks.get(site)
  if (!of) outlooks.set(site, (of = new Map()))
  const key = `${lane}>${target}`
  let r = of.get(key)
  if (!r) {
    const way = along(wayTo(site, lane, target))
    const length = way.reduce((n, p, i) => n + (i ? Math.hypot(p.x - way[i - 1].x, p.z - way[i - 1].z) : 0), 0)
    const traps = site.field.traps.filter((t) => way.some((p) => Math.hypot(p.x - t.x, p.z - t.z) <= t.radius + ZONES.sample)).length
    of.set(key, (r = { length, exposure: way.reduce((n, p) => n + fireAt(site, p.x, p.z), 0) / way.length, traps }))
  }
  return r
}

export function assessLane(site: PlanningSite, army: PlanArmy, plan: AttackPlan, lane: LaneId): LaneOutlook {
  const { target, march } = plan.lanes[lane]
  const r = road(site, lane, target)
  const fire = r.exposure >= PLAN.fire.heavy ? 'heavy' : r.exposure >= PLAN.fire.steady ? 'steady' : 'light'
  const squads = squadsOn(army, plan, lane)
  if (!squads.length) return { ...r, fire, seconds: Infinity, risk: Infinity, odds: null }
  const power = squads.reduce((n, s) => n + siegePower(site, s, target), 0)
    + enginesOn(army, plan, lane).reduce((n, e) => n + PLAN.engines[e.kind].siege, 0)
  const walk = r.length / (SIEGE.soldier.speed * (march === 'shields' ? SIEGE.shield.speed : 1))
  const O = PLAN.odds
  const seconds = O.settle + walk + site.targets[target].hp / power
  const risk = seconds * (1 + O.perTurret * r.exposure) * Math.sqrt(PLAN.field / squads.length)
  const share = risk / SIEGE.stage1Limit
  return { ...r, fire, seconds, risk, odds: share <= PLAN.odds.strong ? 'strong' : share <= PLAN.odds.fair ? 'fair' : 'thin' }
}

/** A sound plan to start from: everybody who fits, together, down the road that promises most. */
export function suggestPlan(site: PlanningSite, army: PlanArmy, inner: InnerGoal = 'auto'): AttackPlan {
  let best: AttackPlan | null = null
  let bestScore = Infinity
  for (const lane of LANE_IDS) {
    // (a road round to a neighbour's target is for the player's own ideas)
    let plan = setInner(emptyPlan(site), inner)
    for (const s of army.squads.slice(0, PLAN.field)) plan = assign(site, army, plan, s.id, lane).plan
    if (army.squads.length) for (const e of army.engines) plan = assign(site, army, plan, e.id, lane).plan
    const score = assessLane(site, army, plan, lane).risk
    if (!best || score < bestScore) {
      best = plan
      bestScore = score
    }
  }
  return best ?? emptyPlan(site)
}

/** "2 Vanguard, 1 Breacher, 3 levies". */
export function squadText(s: PlanSquad): string {
  const names: Readonly<Record<TroopRole, string>> = { vanguard: 'Vanguard', ranged: 'Ranged', shieldbearer: 'Shieldbearer', breacher: 'Breacher' }
  const parts = TROOP_ROLES.filter((r) => men(s.troops, r) > 0).map((r) => `${men(s.troops, r)} ${names[r]}`)
  if (s.levies) parts.push(`${s.levies} ${s.levies === 1 ? 'levy' : 'levies'}`)
  return parts.join(', ')
}

export const laneText = (site: PlanningSite, plan: AttackPlan, lane: LaneId): string =>
  `${site.zones[lane].name} to the ${TARGET_NAMES[plan.lanes[lane].target]}`
