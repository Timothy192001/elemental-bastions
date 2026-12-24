// The Training Yard's rules (pure): recruiting whole squads, the four drill programs, their price, clock and pay.
// Soldiers, their queue and their prices are the camp's own (`../../training`); XP and Skill Points are the hero's own
// (`../../progression/mastery`), so nothing is counted twice. Nothing passed in is changed.
import { clamp, type FactionId, type Resources } from '../../core/index.ts'
import { award, newMastery, type Mastery, type MasteryGain } from '../../progression/mastery/index.ts'
import {
  SOLDIERS, newTrainingGround, queueTraining, tickTraining, troopCount, soldiersOf,
  type SoldierId, type TrainBlock, type TrainingGround,
} from '../../training/index.ts'

export type DrillId = 'sparring' | 'shield-wall' | 'volley' | 'acrobatics'
export const DRILL_IDS: readonly DrillId[] = ['sparring', 'shield-wall', 'volley', 'acrobatics']

export interface DrillProgram {
  id: DrillId
  name: string
  blurb: string
  /** At the first rank; each rank above adds `YARD.costPerRank`. */
  cost: Readonly<Resources>
  /** Seconds one session takes. */
  seconds: number
  /** Fewest trained soldiers it can be held with, and how many make a full session. */
  min: number
  full: number
}

const program = (
  id: DrillId, name: string, blurb: string, gold: number, essence: number, seconds: number, min: number, full: number,
): DrillProgram => ({ id, name, blurb, cost: { gold, essence }, seconds, min, full })

export const DRILLS: Readonly<Record<DrillId, Readonly<DrillProgram>>> = {
  sparring: program('sparring', 'Weapon Sparring', 'Pairs trade cuts and parries with oak practice blades.', 30, 0, 40, 2, 8),
  'shield-wall': program('shield-wall', 'Shield Wall', 'Two ranks lock shields, hold, and shove forward as one.', 40, 0, 45, 4, 10),
  volley: program('volley', 'Elemental Volley', 'A firing line throws its element at the butts, rank by rank.', 30, 15, 40, 2, 8),
  acrobatics: program('acrobatics', 'Acrobatics', 'Flips, spins and flying kicks on the mats.', 35, 5, 35, 2, 8),
}

export const YARD = {
  /** Sessions of one program for each new rank, and the highest rank. A rank is the drill's difficulty for Mastery. */
  perRank: 3,
  ranks: 5,
  /** What each rank adds to the price. */
  costPerRank: 0.25,
  /** What a drill with the fewest soldiers is worth; a full one is worth 1. */
  leastScore: 0.5,
  /** Soldiers in a squad recruited at once. */
  squad: 4,
} as const

export interface ActiveDrill {
  program: DrillId
  /** 1-5, as it was when the drill began. */
  rank: number
  /** Trained soldiers who took part. */
  soldiers: number
  elapsed: number
  /** Given back in full while nobody has moved yet, never later. */
  paid: Resources
}

export interface DrillReport {
  program: DrillId
  score: number
  gain: MasteryGain
  /** The program's rank after this session, and whether this session raised it. */
  rank: number
  rankUp: boolean
}

/** What the yard itself keeps. Plain JSON, for a save. */
export interface YardState {
  /** Finished sessions by program. */
  sessions: Record<DrillId, number>
  drill: ActiveDrill | null
}

/** Everything the yard reads and changes. The camp, purse and hero belong to whoever owns the save. */
export interface YardBook {
  ground: TrainingGround
  resources: Resources
  mastery: Mastery
  yard: YardState
}

export function newYardState(): YardState {
  return { sessions: { sparring: 0, 'shield-wall': 0, volley: 0, acrobatics: 0 }, drill: null }
}

export function newYardBook(faction: FactionId, resources: Readonly<Resources> = { gold: 0, essence: 0 }): YardBook {
  return { ground: newTrainingGround(faction), resources: { ...resources }, mastery: newMastery(), yard: newYardState() }
}

const whole = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, most) : 0)

/** A stored value made safe, field by field. */
export function normalizeYardState(value: unknown): YardState {
  const rec = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
  const v = rec(value)
  const out = newYardState()
  const sessions = rec(v.sessions)
  for (const id of DRILL_IDS) out.sessions[id] = whole(sessions[id], 1e6)
  const d = rec(v.drill)
  if (DRILL_IDS.includes(d.program as DrillId)) {
    const id = d.program as DrillId
    const paid = rec(d.paid)
    const elapsed = typeof d.elapsed === 'number' && d.elapsed > 0 ? Math.min(d.elapsed, DRILLS[id].seconds) : 0
    out.drill = {
      program: id,
      rank: clamp(whole(d.rank, YARD.ranks), 1, YARD.ranks),
      soldiers: clamp(whole(d.soldiers, 999), DRILLS[id].min, 999),
      elapsed,
      paid: { gold: whole(paid.gold, 1e6), essence: whole(paid.essence, 1e6) },
    }
  }
  return out
}

/** Trained soldiers of the camp's own faction. */
export const troopsReady = (g: TrainingGround): number => soldiersOf(g.faction).reduce((n, s) => n + troopCount(g, s.id), 0)

/** A program's rank, 1-5. */
export const drillRank = (y: YardState, id: DrillId): number => Math.min(YARD.ranks, 1 + Math.floor(y.sessions[id] / YARD.perRank))

/** Sessions still to go to the next rank; 0 at the top one. */
export function toNextRank(y: YardState, id: DrillId): number {
  return drillRank(y, id) >= YARD.ranks ? 0 : YARD.perRank - (y.sessions[id] % YARD.perRank)
}

export function drillCost(y: YardState, id: DrillId): Resources {
  const k = 1 + YARD.costPerRank * (drillRank(y, id) - 1)
  const { gold, essence } = DRILLS[id].cost
  return { gold: Math.round(gold * k), essence: Math.round(essence * k) }
}

/** How well a drill goes with this many soldiers, 0.5-1. */
export function drillScore(id: DrillId, soldiers: number): number {
  const { min, full } = DRILLS[id]
  return YARD.leastScore + (1 - YARD.leastScore) * clamp((soldiers - min) / (full - min), 0, 1)
}

export type DrillBlock = 'busy' | 'soldiers' | 'gold' | 'essence'

/** Why this drill cannot begin now, or null if it can. */
export function drillBlock(b: YardBook, id: DrillId): DrillBlock | null {
  if (b.yard.drill) return 'busy'
  if (troopsReady(b.ground) < DRILLS[id].min) return 'soldiers'
  const cost = drillCost(b.yard, id)
  if (b.resources.gold < cost.gold) return 'gold'
  if (b.resources.essence < cost.essence) return 'essence'
  return null
}

export type DrillStart = { ok: true; book: YardBook } | { ok: false; reason: DrillBlock }

/** Pay for a session and begin it. */
export function startDrill(b: YardBook, id: DrillId): DrillStart {
  const reason = drillBlock(b, id)
  if (reason) return { ok: false, reason }
  const paid = drillCost(b.yard, id)
  return {
    ok: true,
    book: {
      ...b,
      resources: { gold: b.resources.gold - paid.gold, essence: b.resources.essence - paid.essence },
      yard: { ...b.yard, drill: { program: id, rank: drillRank(b.yard, id), soldiers: troopsReady(b.ground), elapsed: 0, paid } },
    },
  }
}

/** Call the drill off. What was paid comes back only if it had not begun; there is no XP. */
export function stopDrill(b: YardBook): YardBook {
  const d = b.yard.drill
  if (!d) return b
  const back = d.elapsed === 0 ? d.paid : { gold: 0, essence: 0 }
  return {
    ...b,
    resources: { gold: b.resources.gold + back.gold, essence: b.resources.essence + back.essence },
    yard: { ...b.yard, drill: null },
  }
}

/** How far through the drill is, 0-1. */
export const drillShare = (d: ActiveDrill | null): number => (d ? clamp(d.elapsed / DRILLS[d.program].seconds, 0, 1) : 0)
export const drillLeft = (d: ActiveDrill | null): number => (d ? Math.max(0, DRILLS[d.program].seconds - d.elapsed) : 0)

/** Let a drill run on for `seconds`; when it ends the hero is paid. `now` (ms) is for Mastery's guard against grinding. */
export function tickDrill(b: YardBook, seconds: number, now: number): { book: YardBook; report: DrillReport | null } {
  const d = b.yard.drill
  if (!d || !(seconds > 0)) return { book: b, report: null }
  const elapsed = d.elapsed + seconds
  if (elapsed < DRILLS[d.program].seconds) return { book: { ...b, yard: { ...b.yard, drill: { ...d, elapsed } } }, report: null }
  const score = drillScore(d.program, d.soldiers)
  const { mastery, gain } = award(b.mastery, { kind: 'training', difficulty: d.rank, score }, now)
  const yard: YardState = { drill: null, sessions: { ...b.yard.sessions, [d.program]: b.yard.sessions[d.program] + 1 } }
  const rank = drillRank(yard, d.program)
  return { book: { ...b, mastery, yard }, report: { program: d.program, score, gain, rank, rankUp: rank > drillRank(b.yard, d.program) } }
}

/** What a session would pay now, without holding it. */
export function drillPay(b: YardBook, id: DrillId, now: number): MasteryGain {
  const score = drillScore(id, Math.max(DRILLS[id].min, troopsReady(b.ground)))
  return award(b.mastery, { kind: 'training', difficulty: drillRank(b.yard, id), score }, now).gain
}

export type RecruitResult = { ok: true; book: YardBook } | { ok: false; reason: TrainBlock }

/** Order `size` soldiers of one kind: all of them, or none and the reason. They are paid for now and train one by one. */
export function recruitSquad(b: YardBook, id: SoldierId, size: number = YARD.squad): RecruitResult {
  let { ground, resources } = b
  for (let i = 0; i < Math.max(1, Math.floor(size)); i++) {
    const r = queueTraining(ground, id, resources)
    if (!r.ok) return { ok: false, reason: r.reason }
    ground = r.ground
    resources = r.resources
  }
  return { ok: true, book: { ...b, ground, resources } }
}

export function squadCost(id: SoldierId, size: number = YARD.squad): Resources {
  const { gold, essence } = SOLDIERS[id].cost
  return { gold: gold * size, essence: essence * size }
}

/** Let the camp's queue train on. */
export function tickCamp(b: YardBook, seconds: number): { book: YardBook; trained: SoldierId[] } {
  const { ground, trained } = tickTraining(b.ground, seconds)
  return ground === b.ground ? { book: b, trained } : { book: { ...b, ground }, trained }
}
