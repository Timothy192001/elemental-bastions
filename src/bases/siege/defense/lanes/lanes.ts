// The defender's side of a siege: which squad goes out on which lane, or up on the wall, and what the troop budget
// allows. Pure. It decides and gives marching orders; whoever moves the squads (EB 3.7) carries them out and tells it
// what became of them (`syncSquad`).
import { clamp } from '../../../core/index.ts'
import {
  POSTS, YARD, gapPlace, layPlaces, roadPlace, slotsOn, stretchAt, wallPlace, wayBetween,
  type LaneGround, type LaneId, type LineId, type Place, type Places, type RoutePoint, type Spot,
} from './ground.ts'

export type TroopRole = 'vanguard' | 'ranged' | 'shieldbearer' | 'breacher'
export type TroopTier = 1 | 2 | 3

/** A few soldiers of one kind; the army roster's `TroopStack` (EB 2.7) and an AI base's `GarrisonStack` (EB 2.11). */
export interface TroopStack {
  role: TroopRole
  tier: TroopTier
  count: number
}

/** A squad as it is handed in; an AI base's `AiSquad` fits as it is. */
export interface SquadSetup {
  id: string
  troops: readonly Readonly<TroopStack>[]
  /** Where it would rather fight: out on the road, or on the wall. Only the AI reads this. */
  order?: 'sally' | 'hold'
}

export const DEFENSE = {
  /** What one soldier takes out of the budget, by tier. */
  cost: { 1: 1, 2: 2, 3: 3 } as Readonly<Record<TroopTier, number>>,
  /** The budget at barracks level 1, what each level adds, and the highest level. */
  budget: { base: 16, perLevel: 6, maxLevel: 10 },
} as const

export type SquadPhase = 'reserve' | 'marching' | 'holding' | 'returning' | 'fallen'

export interface Post {
  lane: LaneId
  line: LineId
  /** Which of the line's places, from 0. */
  slot: number
}

export interface DefenseSquad {
  readonly id: string
  readonly order: 'sally' | 'hold' | null
  /** The living, and those who fell. */
  troops: TroopStack[]
  readonly fallen: TroopStack[]
  phase: SquadPhase
  /** The post it holds or is on its way to; null in reserve and on the way back. */
  post: Post | null
  /** Where it stands in the yard. */
  readonly muster: Readonly<Spot>
  /** The way it walks now, and where it was last seen. */
  way: readonly Place[]
  x: number
  z: number
}

/** Walk this way and hold at its end. `SiegeSquads.march(q, route, { yaw, shape })` takes it as it is. */
export interface MarchOrder {
  squad: string
  route: RoutePoint[]
  yaw: number
  shape: 'line'
  /** The post at the end, or null for the yard. */
  post: Post | null
}

export interface LaneDefense {
  readonly squads: readonly DefenseSquad[]
  readonly places: Places
  readonly budget: number
  /** Lanes whose stretch of wall (or gate) has fallen. */
  readonly breached: Set<LaneId>
  /** Orders not carried out yet; `takeOrders` empties it. */
  orders: MarchOrder[]
}

export type DeployProblem = 'unknown-squad' | 'fallen' | 'already-there' | 'lane-full' | 'over-budget'

export const DEPLOY_PROBLEM_TEXT: Readonly<Record<DeployProblem, string>> = {
  'unknown-squad': 'No such squad.',
  fallen: 'That squad has fallen.',
  'already-there': 'They are already there.',
  'lane-full': 'No room left there.',
  'over-budget': 'Not enough troop points left.',
}

const whole = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0)

export function defenseBudget(barracksLevel: number): number {
  const { base, perLevel, maxLevel } = DEFENSE.budget
  return base + perLevel * (clamp(whole(barracksLevel), 1, maxLevel) - 1)
}

/** The roster's counts (`TroopCounts`, EB 2.7) as stacks. */
export function stacksOf(counts: Readonly<Record<TroopRole, Readonly<Record<TroopTier, number>>>>): TroopStack[] {
  const out: TroopStack[] = []
  for (const role of Object.keys(counts) as TroopRole[]) {
    for (const tier of [1, 2, 3] as const) if (whole(counts[role][tier]) > 0) out.push({ role, tier, count: whole(counts[role][tier]) })
  }
  return out
}

export const headCount = (troops: readonly Readonly<TroopStack>[]): number => troops.reduce((n, s) => n + s.count, 0)
export const troopCost = (troops: readonly Readonly<TroopStack>[]): number => troops.reduce((n, s) => n + s.count * DEFENSE.cost[s.tier], 0)

export function makeLaneDefense(ground: LaneGround, squads: readonly SquadSetup[], budget: number): LaneDefense {
  const places = layPlaces(ground)
  const yard = placeOf(places, YARD)
  return {
    places,
    budget: whole(budget),
    breached: new Set(),
    orders: [],
    squads: squads.map((s, i): DefenseSquad => {
      const muster = { x: yard.x + (i - (squads.length - 1) / 2) * POSTS.musterGap, z: yard.z }
      const troops = s.troops.map((t) => ({ ...t, count: whole(t.count) })).filter((t) => t.count > 0)
      return {
        id: s.id, order: s.order ?? null, troops, fallen: [], phase: troops.length ? 'reserve' : 'fallen',
        post: null, muster, way: [yard], x: muster.x, z: muster.z,
      }
    }),
  }
}

function placeOf(places: Places, id: string): Place {
  const p = places.get(id)
  if (!p) throw new Error(`no place ${id}`)
  return p
}

export const squadOf = (d: LaneDefense, id: string): DefenseSquad | undefined => d.squads.find((s) => s.id === id)

/** Where a post is now: a fallen stretch of wall is held from behind the gap. */
export function postPlace(d: LaneDefense, post: Readonly<Post>): Place {
  const { lane, line, slot } = post
  return placeOf(d.places, line === 'road' ? roadPlace(lane, slot) : d.breached.has(lane) ? gapPlace(lane) : wallPlace(lane))
}

/** Points still to spend. Everyone outside the yard counts, and so do the fallen; who comes home gives theirs back. */
export function budgetLeft(d: LaneDefense): number {
  let left = d.budget
  for (const s of d.squads) left -= troopCost(s.fallen) + (s.phase === 'reserve' ? 0 : troopCost(s.troops))
  return left
}

/** The squads at, or on their way to, a lane (or one line of it). */
export function squadsOn(d: LaneDefense, lane: LaneId, line?: LineId): DefenseSquad[] {
  return d.squads.filter((s) => s.post?.lane === lane && (!line || s.post.line === line))
}

function freeSlot(d: LaneDefense, lane: LaneId, line: LineId): number {
  const taken = squadsOn(d, lane, line).map((s) => s.post?.slot)
  for (let slot = 0; slot < slotsOn(line); slot++) if (!taken.includes(slot)) return slot
  return -1
}

/** Why this squad cannot go there now, or null if it can. */
export function deployProblem(d: LaneDefense, id: string, lane: LaneId, line: LineId = 'road'): DeployProblem | null {
  const s = squadOf(d, id)
  if (!s) return 'unknown-squad'
  if (s.phase === 'fallen') return 'fallen'
  if (s.post?.lane === lane && s.post.line === line) return 'already-there'
  if (freeSlot(d, lane, line) < 0) return 'lane-full'
  // a squad that is out already is paid for
  if (s.phase === 'reserve' && troopCost(s.troops) > budgetLeft(d)) return 'over-budget'
  return null
}

/** Sends a squad out, from the yard or from wherever it is now. Null when it goes, else why not. */
export function deploySquad(d: LaneDefense, id: string, lane: LaneId, line: LineId = 'road'): DeployProblem | null {
  const problem = deployProblem(d, id, lane, line)
  const s = squadOf(d, id)
  if (problem || !s) return problem
  s.post = { lane, line, slot: freeSlot(d, lane, line) }
  send(d, s, postPlace(d, s.post), 'marching')
  return null
}

/** Calls a squad back to the yard; its points are free again when it is there. False if it is not out. */
export function recallSquad(d: LaneDefense, id: string): boolean {
  const s = squadOf(d, id)
  if (!s?.post) return false
  s.post = null
  send(d, s, placeOf(d.places, YARD), 'returning')
  return true
}

function send(d: LaneDefense, s: DefenseSquad, to: Place, phase: 'marching' | 'returning'): void {
  const standing = s.phase === 'reserve' || s.phase === 'holding'
  let walk: Place[]
  if (standing) {
    s.way = wayBetween(s.way[s.way.length - 1], to)
    walk = s.way.slice(1)
  } else {
    // on its way: it goes on, or turns back, to whichever end of this stretch is nearer the goal
    const [a, b] = stretchAt(s.way, s.x, s.z)
    const fromA = wayBetween(a, to)
    const fromB = wayBetween(b, to)
    walk = fromA.length < fromB.length ? fromA : fromB
    s.way = a === b ? walk : [walk === fromA ? b : a, ...walk]
  }
  s.phase = phase
  const route = walk.map((p): RoutePoint => ({ x: p.x, y: p.y, z: p.z, ...(p.width !== undefined && { width: p.width }) }))
  const end = route[route.length - 1]
  if (to.id === YARD) Object.assign(end, s.muster)
  delete end.width // room to form up
  dropOrder(d, s.id)
  d.orders.push({ squad: s.id, route, yaw: to.yaw, shape: 'line', post: s.post && { ...s.post } })
}

function dropOrder(d: LaneDefense, id: string): void {
  d.orders = d.orders.filter((o) => o.squad !== id)
}

/** The marching orders given since the last call, one a squad at most. */
export function takeOrders(d: LaneDefense): MarchOrder[] {
  if (!d.orders.length) return d.orders
  const out = d.orders
  d.orders = []
  return out
}

/** What the squad's mover saw. */
export interface SquadReport extends Spot {
  /** How many still stand. */
  alive: number
  /** It stands at the end of its way. */
  arrived: boolean
}

/** Tells what became of a squad; every tick, after its orders were taken. */
export function syncSquad(d: LaneDefense, id: string, seen: Readonly<SquadReport>): void {
  const s = squadOf(d, id)
  if (!s || s.phase === 'reserve' || s.phase === 'fallen') return
  s.x = seen.x
  s.z = seen.z
  for (let lost = headCount(s.troops) - whole(seen.alive); lost > 0; lost--) loseOne(s)
  if (!s.troops.length) {
    s.phase = 'fallen'
    s.post = null
    dropOrder(d, id)
  } else if (seen.arrived && !d.orders.some((o) => o.squad === id)) {
    if (s.phase === 'marching') s.phase = 'holding'
    else if (s.phase === 'returning') s.phase = 'reserve'
  }
}

/** Nobody knows which soldier fell: the greenest go first. */
function loseOne(s: DefenseSquad): void {
  const from = s.troops.reduce((a, b) => (b.tier < a.tier ? b : a))
  const into = s.fallen.find((t) => t.role === from.role && t.tier === from.tier)
  if (into) into.count++
  else s.fallen.push({ ...from, count: 1 })
  if (--from.count === 0) s.troops.splice(s.troops.indexOf(from), 1)
}

/** The lane's stretch of wall (or the gate) fell: whoever holds it drops back to stand behind the gap. */
export function loseWall(d: LaneDefense, lane: LaneId): void {
  if (d.breached.has(lane)) return
  d.breached.add(lane)
  for (const s of squadsOn(d, lane, 'wall')) if (s.post) send(d, s, postPlace(d, s.post), 'marching')
}

export interface LaneStrength {
  soldiers: number
  /** In troop points. */
  strength: number
}

/** Who is at, or on their way to, each lane: for the defender's map. */
export function laneStrengths(d: LaneDefense): Record<LaneId, LaneStrength> {
  const of = (lane: LaneId): LaneStrength => {
    const troops = squadsOn(d, lane).flatMap((s) => s.troops)
    return { soldiers: headCount(troops), strength: troopCost(troops) }
  }
  return { left: of('left'), center: of('center'), right: of('right') }
}
