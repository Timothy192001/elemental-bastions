// A siege from its opening scene to its results: first the wall from outside, then the Citadel inside with whoever is left.
// Pure and without chance: `stepSiege` returns a new state and leaves the one it was given alone. A state is plain JSON.
// Time runs in whole ticks, so the same commands on the same ticks give the same siege at any frame rate.
import { clamp } from '../../core/index.ts'

export type SiegePhase =
  | 'intro_cutscene'
  | 'stage1_outer_siege'
  | 'breach_transition'
  | 'stage2_inner_citadel'
  | 'results'

/** Where each phase may go. A retreat leads straight to the results from anywhere. */
export const SIEGE_FLOW: Readonly<Record<SiegePhase, readonly SiegePhase[]>> = {
  intro_cutscene: ['stage1_outer_siege', 'results'],
  stage1_outer_siege: ['breach_transition', 'results'],
  breach_transition: ['stage2_inner_citadel', 'results'],
  stage2_inner_citadel: ['results'],
  results: [],
}

export type LaneId = 'left' | 'middle' | 'right'
export const LANE_IDS: readonly LaneId[] = ['left', 'middle', 'right']

/** Seconds in one tick; a power of two, so ticks add up without rounding. */
export const SIEGE_TICK = 1 / 16

/** Every tuning number of a siege. Times in seconds, distances in metres. */
export const SIEGE = {
  introTime: 6,
  breachTime: 4,
  stage1Limit: 240,
  stage2Limit: 180,
  /** One soldier: health, damage a second, and pace toward the wall. */
  soldier: { health: 100, damage: 6, speed: 3.5 },
  /**
   * Shield March: slower and no blows, but only `taken` of the turrets' fire lands. The shields last `lasts` seconds,
   * come back in `recovers`, and once broken go up again only from `raiseAt` of their strength.
   */
  shield: { speed: 0.6, taken: 0.25, lasts: 14, recovers: 20, raiseAt: 0.35 },
  /** A volley's damage and wait; at the foot of the wall only `underWall` of it lands. */
  turret: { range: 60, period: 2, damage: 28, underWall: 0.4 },
  /** One defender inside the base. */
  guard: { health: 100, damage: 4 },
  /** Seconds to capture the Citadel with at least `crew` soldiers; fewer take longer. */
  capture: { time: 15, crew: 4 },
} as const

export interface SquadSetup {
  id: string
  lane: LaneId
  soldiers: number
  /** Multipliers on a soldier's damage and health; 1 when left out. */
  power?: number
  toughness?: number
}

export interface LaneSetup {
  /** From where the squads start to the wall. */
  length: number
  wall: number
  /** One health value per turret over this lane. */
  turrets: readonly number[]
}

export interface GuardPostSetup {
  guards: number
  /** Seconds the attackers need to get there. */
  approach: number
}

/** The base under attack. */
export interface FortSetup {
  lanes: Readonly<Record<LaneId, LaneSetup>>
  /** Fought through in order; the last one stands before the Citadel. */
  posts: readonly GuardPostSetup[]
}

/** A first base. The middle lane is short but well covered; the right wall is weak but far away. */
export const STARTER_FORT: FortSetup = {
  lanes: {
    left: { length: 95, wall: 2200, turrets: [400, 400] },
    middle: { length: 80, wall: 2600, turrets: [400, 400, 400] },
    right: { length: 120, wall: 1800, turrets: [400, 400] },
  },
  posts: [
    { guards: 2, approach: 5 },
    { guards: 3, approach: 6 },
    { guards: 3, approach: 5 },
  ],
}

export interface Squad {
  id: string
  lane: LaneId
  deployed: number
  soldiers: number
  /** Everybody's health together; `soldiers` follows from it. */
  health: number
  power: number
  toughness: number
  /** Metres left to the wall. */
  distance: number
  /** In Shield March now. */
  shielded: boolean
  /** Strength of the shields, 0-1. */
  shield: number
  /** The shields broke and have not recovered enough yet. */
  shieldBroken: boolean
}

export interface Turret {
  health: number
  /** Ticks until it can fire. */
  wait: number
}

export interface Lane {
  length: number
  wall: number
  wallMax: number
  turrets: Turret[]
}

export interface GuardPost {
  health: number
  guards: number
  /** Ticks until the attackers are there. */
  approach: number
}

export type SiegeSide = 'attacker' | 'defender'
export type SiegeEndReason = 'citadel-captured' | 'troops-lost' | 'time-up' | 'retreat'

export interface SiegeResult {
  winner: SiegeSide
  reason: SiegeEndReason
  /** The phase the siege ended in. */
  endedIn: SiegePhase
  /** Seconds in each stage, without the scenes. */
  stage1Time: number
  stage2Time: number
  deployed: number
  survivors: number
  fallen: number
  squads: { id: string; deployed: number; survivors: number }[]
  turretsDestroyed: number
  guardsFelled: number
  breachedLane: LaneId | null
  /** How much of the Citadel was taken, 0-1. */
  captured: number
}

export interface SiegeState {
  phase: SiegePhase
  /** Ticks since the siege began, and since this phase did. */
  ticks: number
  phaseTicks: number
  /** Time not yet used up by a whole tick. */
  carry: number
  squads: Squad[]
  lanes: Record<LaneId, Lane>
  breachedLane: LaneId | null
  posts: GuardPost[]
  guardsTotal: number
  /** 0-1. */
  capture: number
  stage1Ticks: number
  stage2Ticks: number
  result: SiegeResult | null
}

export type StrikeTarget =
  | { kind: 'wall'; lane: LaneId }
  | { kind: 'turret'; lane: LaneId; turret: number }
  /** The guard post being fought for. */
  | { kind: 'guards' }

/** What the game tells the siege. A command that does not fit the phase does nothing. */
export type SiegeCommand =
  /** Ends the opening or the breach scene. */
  | { type: 'skip-scene' }
  | { type: 'shield-march'; squad: string; on: boolean }
  /** Damage from outside these rules: the attacking hero's blows, siege tools. */
  | { type: 'strike'; target: StrikeTarget; damage: number }
  /** The same against a squad: the defending hero, traps. Shields do not help. */
  | { type: 'hurt-squad'; squad: string; damage: number }
  | { type: 'retreat' }

/** What happened during a step, in order, for pictures and sound. */
export type SiegeEvent =
  | { type: 'phase'; from: SiegePhase; to: SiegePhase }
  | { type: 'volley'; lane: LaneId; turret: number; squad: string; damage: number }
  | { type: 'shield-up'; squad: string }
  | { type: 'shield-down'; squad: string; broken: boolean }
  | { type: 'at-wall'; squad: string; lane: LaneId }
  | { type: 'soldiers-fell'; squad: string; count: number }
  | { type: 'turret-down'; lane: LaneId; turret: number }
  | { type: 'breach'; lane: LaneId }
  | { type: 'post-cleared'; post: number }
  | { type: 'result'; result: SiegeResult }

/** Health this low is only rounding. */
const NOTHING = 1e-6

function positive(n: number): number {
  return Number.isFinite(n) ? Math.max(0, n) : 0
}

function whole(n: number): number {
  return Math.floor(positive(n))
}

function toTicks(seconds: number): number {
  return Math.round(positive(seconds) / SIEGE_TICK)
}

/** Health left after a blow. */
function after(health: number, damage: number): number {
  const left = health - positive(damage)
  return left > NOTHING ? left : 0
}

/** How many still stand when that much health is left between them. */
function standing(health: number, each: number): number {
  return health > 0 ? Math.ceil((health - NOTHING) / each) : 0
}

/** A siege about to begin. Squad ids must differ; empty squads stay at home. */
export function createSiege(squads: readonly SquadSetup[], fort: FortSetup = STARTER_FORT): SiegeState {
  if (new Set(squads.map((s) => s.id)).size !== squads.length) throw new Error('siege: two squads share an id')
  const lane = (id: LaneId): Lane => {
    const { length, wall, turrets } = fort.lanes[id]
    // every wall takes at least one blow, or a siege would be won by standing before it
    const wallMax = Math.max(1, positive(wall))
    return {
      length: positive(length),
      wall: wallMax,
      wallMax,
      // turrets of a lane fire one after another, not all at once
      turrets: turrets.map((health, i) => ({
        health: positive(health),
        wait: toTicks((SIEGE.turret.period * i) / turrets.length),
      })),
    }
  }
  const lanes = { left: lane('left'), middle: lane('middle'), right: lane('right') }
  const posts = fort.posts.map((p) => {
    const guards = whole(p.guards)
    return { guards, health: guards * SIEGE.guard.health, approach: toTicks(p.approach) }
  })
  return {
    phase: 'intro_cutscene',
    ticks: 0,
    phaseTicks: 0,
    carry: 0,
    squads: squads
      .filter((s) => whole(s.soldiers) > 0)
      .map((s) => {
        const soldiers = whole(s.soldiers)
        const toughness = positive(s.toughness ?? 1) || 1
        return {
          id: s.id,
          lane: s.lane,
          deployed: soldiers,
          soldiers,
          health: soldiers * SIEGE.soldier.health * toughness,
          power: positive(s.power ?? 1),
          toughness,
          distance: lanes[s.lane].length,
          shielded: false,
          shield: 1,
          shieldBroken: false,
        }
      }),
    lanes,
    breachedLane: null,
    posts,
    guardsTotal: posts.reduce((n, p) => n + p.guards, 0),
    capture: 0,
    stage1Ticks: 0,
    stage2Ticks: 0,
    result: null,
  }
}

/** The attacker's soldiers still standing. */
export function troopsLeft(s: SiegeState): number {
  return s.squads.reduce((n, q) => n + q.soldiers, 0)
}

/** The guard post being fought for; null once all are cleared. */
export function currentPost(s: SiegeState): number | null {
  const i = s.posts.findIndex((p) => p.guards > 0)
  return i < 0 ? null : i
}

const PHASE_TIME: Readonly<Record<SiegePhase, number | null>> = {
  intro_cutscene: SIEGE.introTime,
  stage1_outer_siege: SIEGE.stage1Limit,
  breach_transition: SIEGE.breachTime,
  stage2_inner_citadel: SIEGE.stage2Limit,
  results: null,
}

/** Seconds left in this phase; null in the results. */
export function phaseTimeLeft(s: SiegeState): number | null {
  const time = PHASE_TIME[s.phase]
  return time === null ? null : Math.max(0, time - s.phaseTicks * SIEGE_TICK)
}

/** The same result as each side sees it. */
export function outcomeFor(result: SiegeResult, side: SiegeSide): 'victory' | 'defeat' {
  return result.winner === side ? 'victory' : 'defeat'
}

// From here on `s` is the step's own copy and is changed in place.

function enter(s: SiegeState, to: SiegePhase, events: SiegeEvent[]): void {
  const from = s.phase
  if (!SIEGE_FLOW[from].includes(to)) throw new Error(`siege: no way from ${from} to ${to}`)
  s.phase = to
  s.phaseTicks = 0
  events.push({ type: 'phase', from, to })
}

function finish(s: SiegeState, reason: SiegeEndReason, events: SiegeEvent[]): void {
  const endedIn = s.phase
  const deployed = s.squads.reduce((n, q) => n + q.deployed, 0)
  const survivors = troopsLeft(s)
  const result: SiegeResult = {
    winner: reason === 'citadel-captured' ? 'attacker' : 'defender',
    reason,
    endedIn,
    stage1Time: s.stage1Ticks * SIEGE_TICK,
    stage2Time: s.stage2Ticks * SIEGE_TICK,
    deployed,
    survivors,
    fallen: deployed - survivors,
    squads: s.squads.map((q) => ({ id: q.id, deployed: q.deployed, survivors: q.soldiers })),
    turretsDestroyed: LANE_IDS.reduce((n, id) => n + s.lanes[id].turrets.filter((t) => t.health === 0).length, 0),
    guardsFelled: s.guardsTotal - s.posts.reduce((n, p) => n + p.guards, 0),
    breachedLane: s.breachedLane,
    captured: s.capture,
  }
  enter(s, 'results', events)
  s.result = result
  events.push({ type: 'result', result: structuredClone(result) })
}

function lowerShield(q: Squad, broken: boolean, events: SiegeEvent[]): void {
  q.shielded = false
  events.push({ type: 'shield-down', squad: q.id, broken })
}

function hurtSquad(q: Squad, damage: number, events: SiegeEvent[]): void {
  if (q.soldiers === 0) return
  q.health = after(q.health, damage)
  const left = standing(q.health, SIEGE.soldier.health * q.toughness)
  if (left < q.soldiers) events.push({ type: 'soldiers-fell', squad: q.id, count: q.soldiers - left })
  q.soldiers = left
  if (left === 0 && q.shielded) lowerShield(q, false, events)
}

function hurtPost(s: SiegeState, damage: number, events: SiegeEvent[]): void {
  const i = currentPost(s)
  if (i === null) return
  const post = s.posts[i]
  post.health = after(post.health, damage)
  post.guards = standing(post.health, SIEGE.guard.health)
  if (post.guards === 0) events.push({ type: 'post-cleared', post: i })
}

/** Moves on if this phase is decided. The goal counts before the clock; an army that is gone has lost either way. */
function judge(s: SiegeState, events: SiegeEvent[]): void {
  const timeUp = phaseTimeLeft(s) === 0
  switch (s.phase) {
    case 'intro_cutscene':
      if (timeUp) enter(s, 'stage1_outer_siege', events)
      return
    case 'stage1_outer_siege': {
      if (troopsLeft(s) === 0) return finish(s, 'troops-lost', events)
      const lane = LANE_IDS.find((id) => s.lanes[id].wall === 0)
      if (lane) {
        s.breachedLane = lane
        events.push({ type: 'breach', lane })
        for (const q of s.squads) if (q.shielded) lowerShield(q, false, events)
        return enter(s, 'breach_transition', events)
      }
      if (timeUp) finish(s, 'time-up', events)
      return
    }
    case 'breach_transition':
      if (timeUp) enter(s, 'stage2_inner_citadel', events)
      return
    case 'stage2_inner_citadel':
      if (troopsLeft(s) === 0) return finish(s, 'troops-lost', events)
      if (s.capture === 1) return finish(s, 'citadel-captured', events)
      if (timeUp) finish(s, 'time-up', events)
      return
    case 'results':
      return
  }
}

function strike(s: SiegeState, target: StrikeTarget, damage: number, events: SiegeEvent[]): void {
  if (target.kind === 'guards') {
    if (s.phase === 'stage2_inner_citadel') hurtPost(s, damage, events)
    return
  }
  if (s.phase !== 'stage1_outer_siege') return
  const lane = s.lanes[target.lane]
  if (target.kind === 'wall') {
    lane.wall = after(lane.wall, damage)
    return
  }
  const turret = lane.turrets[target.turret]
  if (!turret || turret.health === 0) return
  turret.health = after(turret.health, damage)
  if (turret.health === 0) events.push({ type: 'turret-down', lane: target.lane, turret: target.turret })
}

function obey(s: SiegeState, c: SiegeCommand, events: SiegeEvent[]): void {
  if (s.phase === 'results') return
  switch (c.type) {
    case 'skip-scene':
      if (s.phase === 'intro_cutscene') enter(s, 'stage1_outer_siege', events)
      else if (s.phase === 'breach_transition') enter(s, 'stage2_inner_citadel', events)
      return
    case 'retreat':
      return finish(s, 'retreat', events)
    case 'strike':
      return strike(s, c.target, c.damage, events)
    case 'hurt-squad': {
      const q = s.squads.find((x) => x.id === c.squad)
      if (q && (s.phase === 'stage1_outer_siege' || s.phase === 'stage2_inner_citadel')) hurtSquad(q, c.damage, events)
      return
    }
    case 'shield-march': {
      const q = s.squads.find((x) => x.id === c.squad)
      if (!q || q.soldiers === 0 || q.shielded === c.on || s.phase !== 'stage1_outer_siege') return
      if (!c.on) return lowerShield(q, false, events)
      if (q.shieldBroken) return
      q.shielded = true
      events.push({ type: 'shield-up', squad: q.id })
      return
    }
  }
}

function fireTurrets(s: SiegeState, id: LaneId, events: SiegeEvent[]): void {
  const T = SIEGE.turret
  s.lanes[id].turrets.forEach((t, turret) => {
    if (t.health === 0) return
    if (t.wait > 0) t.wait--
    if (t.wait > 0) return
    // the squad nearest the wall draws the fire; of two as near, the first
    let target: Squad | null = null
    for (const q of s.squads) {
      if (q.lane !== id || q.soldiers === 0 || q.distance > T.range) continue
      if (!target || q.distance < target.distance) target = q
    }
    if (!target) return
    t.wait = toTicks(T.period)
    const damage = T.damage * (target.shielded ? SIEGE.shield.taken : 1) * (target.distance === 0 ? T.underWall : 1)
    events.push({ type: 'volley', lane: id, turret, squad: target.id, damage })
    hurtSquad(target, damage, events)
  })
}

function moveSquad(s: SiegeState, q: Squad, events: SiegeEvent[]): void {
  const S = SIEGE.shield
  if (q.shielded) {
    q.shield = clamp(q.shield - SIEGE_TICK / S.lasts, 0, 1)
    if (q.shield < NOTHING) {
      q.shield = 0
      q.shieldBroken = true
      lowerShield(q, true, events)
    }
  } else {
    q.shield = clamp(q.shield + SIEGE_TICK / S.recovers, 0, 1)
    if (q.shield >= S.raiseAt) q.shieldBroken = false
  }
  if (q.distance > 0) {
    q.distance = Math.max(0, q.distance - SIEGE.soldier.speed * (q.shielded ? S.speed : 1) * SIEGE_TICK)
    if (q.distance > 0) return
    events.push({ type: 'at-wall', squad: q.id, lane: q.lane })
    // the march is over; raised again here, the shields shelter the squad but it strikes no blow
    if (q.shielded) lowerShield(q, false, events)
    return
  }
  if (q.shielded) return
  const lane = s.lanes[q.lane]
  lane.wall = after(lane.wall, q.soldiers * SIEGE.soldier.damage * q.power * SIEGE_TICK)
}

function tickOuter(s: SiegeState, events: SiegeEvent[]): void {
  s.stage1Ticks++
  for (const id of LANE_IDS) fireTurrets(s, id, events)
  for (const q of s.squads) if (q.soldiers > 0) moveSquad(s, q, events)
}

function tickInner(s: SiegeState, events: SiegeEvent[]): void {
  s.stage2Ticks++
  const troops = troopsLeft(s)
  const i = currentPost(s)
  if (i === null) {
    const { time, crew } = SIEGE.capture
    const next = s.capture + (Math.min(1, troops / crew) * SIEGE_TICK) / time
    s.capture = next > 1 - NOTHING ? 1 : next
    return
  }
  const post = s.posts[i]
  if (post.approach > 0) {
    post.approach--
    return
  }
  // both sides strike at once, each with those who stood as the tick began
  const blow = post.guards * SIEGE.guard.damage * SIEGE_TICK
  const answer = s.squads.reduce((n, q) => n + q.soldiers * SIEGE.soldier.damage * q.power, 0) * SIEGE_TICK
  hurtPost(s, answer, events)
  for (const q of s.squads) hurtSquad(q, (blow * q.soldiers) / troops, events)
}

/** Obeys the commands, then lets `seconds` pass. Phases that end on the way lead into the next within the same step. */
export function stepSiege(
  state: SiegeState,
  seconds: number,
  commands: readonly SiegeCommand[] = [],
): { state: SiegeState; events: SiegeEvent[] } {
  const events: SiegeEvent[] = []
  if (state.phase === 'results') return { state, events }
  const s = structuredClone(state)
  for (const c of commands) {
    obey(s, c, events)
    judge(s, events)
  }
  s.carry += positive(seconds)
  while (s.carry >= SIEGE_TICK - NOTHING && s.phase !== 'results') {
    s.carry -= SIEGE_TICK
    s.ticks++
    s.phaseTicks++
    if (s.phase === 'stage1_outer_siege') tickOuter(s, events)
    else if (s.phase === 'stage2_inner_citadel') tickInner(s, events)
    judge(s, events)
  }
  if (s.phase === 'results') s.carry = 0
  return { state: s, events }
}
