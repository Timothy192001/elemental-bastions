// The Army Training Ground's rules: orders, their timers and costs, the troop cap, and what the soldiers in the yard
// are doing. Pure: no DOM, no Three, and nothing passed in is changed.
import { clamp, type FactionId, type Resources } from '../core/index.ts'

/** A guard fights up close; a caller bends from the back row. */
export type SoldierRole = 'guard' | 'caller'

export type SoldierId = `${FactionId}-${SoldierRole}`

export interface SoldierDef {
  id: SoldierId
  faction: FactionId
  role: SoldierRole
  name: string
  blurb: string
  cost: Readonly<Resources>
  /** Seconds to train one. */
  time: number
  /** Places it takes in the camp, counted against the cap. */
  room: number
}

function def(
  faction: FactionId, role: SoldierRole, name: string, blurb: string, gold: number, essence: number, time: number,
): SoldierDef {
  return { id: `${faction}-${role}`, faction, role, name, blurb, cost: { gold, essence }, time, room: role === 'guard' ? 1 : 2 }
}

export const SOLDIERS: Readonly<Record<SoldierId, Readonly<SoldierDef>>> = {
  'stone-guard': def('stone', 'guard', 'Cragguard', 'Holds the line behind a slab of rock.', 45, 0, 18),
  'stone-caller': def('stone', 'caller', 'Faultcaller', 'Splits the ground under a charge.', 65, 20, 32),
  'tide-guard': def('tide', 'guard', 'Reefguard', 'Wears a foe down like surf on a shore.', 40, 0, 16),
  'tide-caller': def('tide', 'caller', 'Brinecaller', 'Drags foes about with ropes of water.', 60, 25, 30),
  'flame-guard': def('flame', 'guard', 'Cinderguard', 'First through the gate, fists alight.', 40, 0, 15),
  'flame-caller': def('flame', 'caller', 'Kilncaller', 'Lobs slow, heavy balls of fire.', 65, 25, 30),
  'gale-guard': def('gale', 'guard', 'Driftguard', 'Light on its feet and hard to pin down.', 35, 0, 13),
  'gale-caller': def('gale', 'caller', 'Gustcaller', 'Knocks whole ranks back with one breath.', 60, 20, 27),
}

export const SOLDIER_IDS = Object.keys(SOLDIERS) as readonly SoldierId[]

/** The two soldiers a faction trains, its guard first. */
export function soldiersOf(faction: FactionId): readonly [Readonly<SoldierDef>, Readonly<SoldierDef>] {
  return [SOLDIERS[`${faction}-guard`], SOLDIERS[`${faction}-caller`]]
}

export const TRAINING = {
  /** Places in a new camp. */
  cap: 20,
  /** Most orders waiting at once, the one in training included. */
  queue: 6,
} as const

export interface TrainingOrder {
  /** Never used twice in one camp. */
  id: number
  soldier: SoldierId
  /** What was paid: a cancelled order gives back this, whatever the price is by then. */
  paid: Resources
}

/** One camp. Plain JSON, so it can go into a save as it is. */
export interface TrainingGround {
  faction: FactionId
  /** Places for soldiers; a bigger camp is the same ground with a higher cap. */
  cap: number
  /** Trained soldiers by kind; a missing kind is none. */
  troops: Partial<Record<SoldierId, number>>
  /** First in, first out: only the first is in training. */
  queue: readonly TrainingOrder[]
  /** Seconds of training the first order has had. */
  progress: number
  nextId: number
}

export function newTrainingGround(faction: FactionId, cap: number = TRAINING.cap): TrainingGround {
  return { faction, cap, troops: {}, queue: [], progress: 0, nextId: 1 }
}

export const troopCount = (g: TrainingGround, id: SoldierId): number => g.troops[id] ?? 0

/** Places taken by trained soldiers. */
export function roomUsed(g: TrainingGround): number {
  return SOLDIER_IDS.reduce((sum, id) => sum + troopCount(g, id) * SOLDIERS[id].room, 0)
}

/** Places kept for the soldiers in the queue. */
export function roomQueued(g: TrainingGround): number {
  return g.queue.reduce((sum, o) => sum + SOLDIERS[o.soldier].room, 0)
}

export type TrainBlock = 'faction' | 'queue' | 'cap' | 'gold' | 'essence'

/** Why this soldier cannot be queued now, or null if it can. */
export function trainBlock(g: TrainingGround, id: SoldierId, have: Readonly<Resources>): TrainBlock | null {
  const s = SOLDIERS[id]
  if (s.faction !== g.faction) return 'faction'
  if (g.queue.length >= TRAINING.queue) return 'queue'
  if (roomUsed(g) + roomQueued(g) + s.room > g.cap) return 'cap'
  if (have.gold < s.cost.gold) return 'gold'
  if (have.essence < s.cost.essence) return 'essence'
  return null
}

export type QueueResult =
  | { ok: true; ground: TrainingGround; resources: Resources }
  | { ok: false; reason: TrainBlock }

/** Pay for one soldier and put it at the end of the queue. */
export function queueTraining(g: TrainingGround, id: SoldierId, have: Readonly<Resources>): QueueResult {
  const reason = trainBlock(g, id, have)
  if (reason) return { ok: false, reason }
  const { gold, essence } = SOLDIERS[id].cost
  return {
    ok: true,
    ground: { ...g, queue: [...g.queue, { id: g.nextId, soldier: id, paid: { gold, essence } }], nextId: g.nextId + 1 },
    resources: { gold: have.gold - gold, essence: have.essence - essence },
  }
}

/** Take an order out and give back all that was paid. Null if there is no such order (it may have just finished). */
export function cancelTraining(
  g: TrainingGround, orderId: number, have: Readonly<Resources>,
): { ground: TrainingGround; resources: Resources } | null {
  const at = g.queue.findIndex((o) => o.id === orderId)
  if (at < 0) return null
  const { paid } = g.queue[at]
  return {
    // the next in line starts from nothing: the time went into the soldier who left
    ground: { ...g, queue: g.queue.filter((o) => o.id !== orderId), progress: at === 0 ? 0 : g.progress },
    resources: { gold: have.gold + paid.gold, essence: have.essence + paid.essence },
  }
}

/** Let time pass; time left over from one soldier goes to the next, so one long tick equals many short ones. */
export function tickTraining(g: TrainingGround, seconds: number): { ground: TrainingGround; trained: SoldierId[] } {
  const trained: SoldierId[] = []
  if (!(seconds > 0) || g.queue.length === 0) return { ground: g, trained }
  let progress = g.progress + seconds
  const troops = { ...g.troops }
  while (trained.length < g.queue.length) {
    const id = g.queue[trained.length].soldier
    if (progress < SOLDIERS[id].time) break
    progress -= SOLDIERS[id].time
    troops[id] = (troops[id] ?? 0) + 1
    trained.push(id)
  }
  const queue = g.queue.slice(trained.length)
  return { ground: { ...g, troops, queue, progress: queue.length ? progress : 0 }, trained }
}

/** How far along the soldier in training is, 0..1. */
export function trainShare(g: TrainingGround): number {
  return g.queue.length ? clamp(g.progress / SOLDIERS[g.queue[0].soldier].time, 0, 1) : 0
}

/** Seconds until each order is done, in queue order. */
export function timesLeft(g: TrainingGround): number[] {
  let sum = -g.progress
  return g.queue.map((o) => (sum += SOLDIERS[o.soldier].time))
}

// ---- Drills: what the trained soldiers do in the yard ----

export type DrillActivity = 'idle' | 'sparring' | 'channeling'

/** What a sparring guard does in this exchange; the pair swaps every time. */
export type SparTurn = 'strike' | 'block'

export const DRILL = {
  /** Most soldiers in the yard at once; the rest are off duty. */
  shown: 12,
  /** Seconds a pair spars, then rests. */
  spar: 8,
  sparRest: 3,
  /** Seconds one strike and its block take; `spar` is a whole number of these. */
  exchange: 1,
  /** Seconds a caller channels, then rests. */
  channel: 5,
  channelRest: 2.5,
  /** Seconds an idle breath takes. */
  breath: 3.2,
  /** Each pair or caller starts this much after the one before, so the yard never moves as one. */
  stagger: 1.7,
  /** Metres: between the two of a pair, between neighbours in a row, and the rows' distance from the middle. */
  pairGap: 1.5,
  spacing: 3.4,
  row: 2.2,
} as const

/** One soldier in the yard at one moment: all a renderer needs to pose it. */
export interface DrillPose {
  /** The same soldier keeps its key from one moment to the next. */
  key: string
  soldier: SoldierId
  activity: DrillActivity
  /** 0..1 through this strike, this channel or this breath. */
  phase: number
  /** Only while sparring. */
  turn: SparTurn | null
  /** The sparring partner's key, only while sparring. */
  partner: string | null
  /** The element's strength in the hands, 0..1: swells and fades over a channel. */
  glow: number
  /** Metres from the yard's middle. */
  x: number
  z: number
  /** Which way it faces, as in the game: 0 is +z, atan2(x, z). */
  yaw: number
}

const frac = (v: number): number => v - Math.floor(v)
/** The middle of place `i` in a row of `n`. */
const along = (i: number, n: number): number => (i - (n - 1) / 2) * DRILL.spacing

/** Everyone in the yard at `time` (seconds on any clock that only runs forward). The same moment is always the same. */
export function drillsAt(g: TrainingGround, time: number): DrillPose[] {
  const [guard, caller] = soldiersOf(g.faction)
  const allGuards = troopCount(g, guard.id)
  const allCallers = troopCount(g, caller.id)
  // half the yard each; places one kind leaves empty go to the other
  const half = DRILL.shown / 2
  const guards = Math.min(allGuards, DRILL.shown - Math.min(allCallers, half))
  const callers = Math.min(allCallers, DRILL.shown - guards)
  const out: DrillPose[] = []

  const breath = (i: number): number => frac((time + i * DRILL.stagger) / DRILL.breath)
  const keyOf = (id: SoldierId, i: number): string => `${id}-${i}`

  const pairs = Math.ceil(guards / 2)
  for (let i = 0; i < guards; i++) {
    const pair = Math.floor(i / 2)
    const second = i % 2 === 1
    const mate = second ? i - 1 : i + 1
    const cycle = DRILL.spar + DRILL.sparRest
    const t = frac((time + pair * DRILL.stagger) / cycle) * cycle
    const paired = mate < guards
    const sparring = paired && t < DRILL.spar
    const strikes = (Math.floor(t / DRILL.exchange) % 2 === 1) === second
    out.push({
      key: keyOf(guard.id, i),
      soldier: guard.id,
      activity: sparring ? 'sparring' : 'idle',
      phase: sparring ? frac(t / DRILL.exchange) : breath(i),
      turn: sparring ? (strikes ? 'strike' : 'block') : null,
      partner: sparring ? keyOf(guard.id, mate) : null,
      glow: 0,
      x: along(pair, pairs) + (paired ? (second ? 1 : -1) * (DRILL.pairGap / 2) : 0),
      z: DRILL.row,
      yaw: paired ? (second ? -1 : 1) * (Math.PI / 2) : 0,
    })
  }

  for (let i = 0; i < callers; i++) {
    const cycle = DRILL.channel + DRILL.channelRest
    const t = frac((time + i * DRILL.stagger) / cycle) * cycle
    const channeling = t < DRILL.channel
    const phase = channeling ? t / DRILL.channel : breath(i)
    out.push({
      key: keyOf(caller.id, i),
      soldier: caller.id,
      activity: channeling ? 'channeling' : 'idle',
      phase,
      turn: null,
      partner: null,
      glow: channeling ? Math.sin(Math.PI * phase) : 0,
      x: along(i, callers) * 0.6,
      z: -DRILL.row,
      yaw: 0,
    })
  }
  return out
}

export function drillCounts(poses: readonly DrillPose[]): Record<DrillActivity, number> {
  const n: Record<DrillActivity, number> = { idle: 0, sparring: 0, channeling: 0 }
  for (const p of poses) n[p.activity]++
  return n
}
