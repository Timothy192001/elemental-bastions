// What the attacker can order the squads to do outside an enemy base, and how each squad carries it out.
// Pure: no DOM, no Three, no random numbers.
//
// `issueCommand` checks an order and either plans it for every squad or changes nothing and says why not.
// `stepCommands` then keeps one `SquadOrder` per squad up to date: where to walk now, how fast, shields up or not,
// and what to strike. The siege moves the squads, spends the shields and deals the damage.
// Inside the walls there are no roads here: squads are sent in straight lines, and getting round houses is the mover's.
// Metres, seconds. Yaw is the game's: 0 looks along +z, `atan2(x, z)`. Left and right are the attackers' own.
import { leaderPace, wedgeSlot } from '../../../game/squad.ts'

export type CommandId =
  | 'shield-march' | 'scatter' | 'flank-left' | 'flank-right'
  | 'focus-turrets' | 'attack-wall' | 'regroup' | 'follow-hero'

export interface CommandInfo {
  name: string
  text: string
  /** Seconds before the same squad takes the same order again. */
  cooldown: number
  /** Also makes sense inside the walls. */
  inside: boolean
}

export const COMMANDS: Readonly<Record<CommandId, Readonly<CommandInfo>>> = {
  'shield-march': { name: 'Shield March', text: 'Come together, raise shields and march on one section as one.', cooldown: 20, inside: false },
  scatter: { name: 'Scatter', text: 'Spread out and strike different sections at once.', cooldown: 8, inside: false },
  'flank-left': { name: 'Flank Left', text: 'Take the left road round to its section.', cooldown: 8, inside: false },
  'flank-right': { name: 'Flank Right', text: 'Take the right road round to its section.', cooldown: 8, inside: false },
  'focus-turrets': { name: 'Focus Turrets', text: 'Everyone on one turret, then the next.', cooldown: 5, inside: false },
  'attack-wall': { name: 'Attack Wall', text: 'Strike the nearest section still standing.', cooldown: 3, inside: false },
  regroup: { name: 'Regroup', text: 'Break off and gather in one place.', cooldown: 4, inside: true },
  'follow-hero': { name: 'Follow Hero', text: 'Stay close behind your hero.', cooldown: 1.5, inside: true },
}

export const COMMAND_IDS = Object.keys(COMMANDS) as readonly CommandId[]

export const COMMAND_RULES = {
  /** A road point counts as reached this near, a standing place this near; a squad pushed `leave` off it walks back. */
  near: 3,
  arrive: 1.5,
  leave: 6,
  /** Room between two squads. */
  gap: 5,
  /** How far in front of a section or a turret a squad stands to strike it. */
  reach: { wall: 3, turret: 6 },
  /** Squads side by side before a target; more stand behind them. */
  abreast: 3,
  /** Shield March: the most seconds the first squad there waits for the rest, to set off and to strike. */
  gatherWait: 15,
  strikeWait: 6,
  /** A flank would rather walk this many metres of its own road than one of another. */
  flankBias: 3,
  /** Nearer than this a squad walks straight to the hero; farther off it looks for a road this often. */
  heroNear: 14,
  heroReplan: 0.5,
} as const

export interface Point {
  x: number
  z: number
}

export interface GroundNode extends Point {
  id: string
  /** Null for a place that belongs to all lanes. */
  lane: string | null
}

export interface GroundEdge {
  id: string
  a: string
  b: string
  length: number
  traps?: readonly string[]
}

export interface GroundLane {
  id: string
  /** The section its road ends at. */
  goal: string
}

/** The roads before the walls, which stay the same all siege. The siege field's waypoints and edges fit as they are. */
export interface CommandGround {
  nodes: readonly GroundNode[]
  edges: readonly GroundEdge[]
  /** From the attackers' left to their right. */
  lanes: readonly GroundLane[]
  /** The nodes squads may regroup at; all of them when left out. */
  rally?: readonly string[]
  /** The way between two nodes (both in `points`) without the shut edges, or null: the siege field's `findRoute`. */
  route(from: string, to: string, closed: readonly string[]): { points: readonly string[]; length: number } | null
}

export interface CommandSquad extends Point {
  id: string
  soldiers: number
}

/** A turret or a wall section that can be broken. */
export interface CommandTarget extends Point {
  id: string
  /** Which way is out, toward the attackers (length 1). */
  outX: number
  outZ: number
  /** Still standing. */
  up: boolean
}

/** The siege as it is now. Keep one and change it in place; nothing here writes to it. */
export interface CommandScene {
  /** `outer`: before the walls. `inner`: through them. `closed`: scenes and results, when no order is taken. */
  stage: 'outer' | 'inner' | 'closed'
  squads: readonly CommandSquad[]
  /** The sections that can be broken, from the attackers' left to their right. */
  sections: readonly CommandTarget[]
  turrets: readonly CommandTarget[]
  hero: (Point & { yaw: number; up: boolean }) | null
}

export interface CommandRequest {
  command: CommandId
  /** Everybody when left out. */
  squads?: readonly string[]
  /** Shield March only: the lane to march down. */
  lane?: string
  /** Attack Wall and Focus Turrets only: which section or turret. */
  target?: string
}

export type CommandProblem =
  | 'bad-request' | 'not-now' | 'no-squads' | 'unknown-squad' | 'needs-two' | 'cooldown'
  | 'unknown-lane' | 'unknown-target' | 'target-down' | 'no-target' | 'no-hero' | 'no-way'

export const PROBLEM_TEXT: Readonly<Record<CommandProblem, string>> = {
  'bad-request': 'That is not an order.',
  'not-now': 'Not now.',
  'no-squads': 'No squad left to order.',
  'unknown-squad': 'No such squad.',
  'needs-two': 'It takes two squads to scatter.',
  cooldown: 'Not ready yet.',
  'unknown-lane': 'No such road.',
  'unknown-target': 'No such target.',
  'target-down': 'That is down already.',
  'no-target': 'Nothing left to strike.',
  'no-hero': 'Your hero is down.',
  'no-way': 'No way through.',
}

/** `wait`: seconds until the order can be given, for a cooldown. */
export type CommandResult =
  | { ok: true; squads: string[] }
  | { ok: false; reason: CommandProblem; wait: number }

/** `gather` and `march` are the two halves of a Shield March; `advance` is any other walk. */
export type SquadTask = 'hold' | 'gather' | 'march' | 'advance' | 'attack' | 'follow'

export interface SquadOrder {
  readonly squad: string
  /** Null once it is carried out. */
  command: CommandId | null
  task: SquadTask
  /** Where to walk now, in a straight line. */
  x: number
  z: number
  /** Share of the squad's own speed. */
  pace: number
  /** Where to look. */
  yaw: number
  /** Shields up. What that does to speed and damage is the siege's to say. */
  shield: boolean
  /** What it is after; strike it only while the task is `attack`. */
  target: { kind: 'section' | 'turret'; id: string } | null
}

export type CommandEvent =
  /** A Shield March has come together and sets off. */
  | { type: 'march'; squads: string[] }
  | { type: 'arrived'; squad: string; command: CommandId }
  /** Focus Turrets goes on to the next one. */
  | { type: 'retarget'; squad: string; target: string }
  /** Carried out: the squad holds where it stands and waits for its next order. */
  | { type: 'done'; squad: string; command: CommandId }
  /** Cut short: by the next stage, or with no way left to go. */
  | { type: 'stopped'; squad: string; command: CommandId }
  | { type: 'lost'; squad: string }

/** Squads given one order together. */
interface Group {
  members: Plan[]
  marching: boolean
  striking: boolean
  /** Seconds since the first of them got where they are waiting for the rest. */
  waited: number
}

interface Plan {
  order: SquadOrder
  group: Group | null
  /** The road still to walk, from where the squad stood, then `end`. */
  road: Point[]
  at: number
  end: Point
  target: CommandTarget | null
  /** Its place among the squads with the same aim. */
  rank: number
  arrived: boolean
  /** Metres still to walk. */
  left: number
  replan: number
  readyAt: Partial<Record<CommandId, number>>
  lost: boolean
}

export interface Commander {
  readonly ground: CommandGround
  readonly orders: ReadonlyMap<string, SquadOrder>
  readonly plans: Map<string, Plan>
  readonly nodes: ReadonlyMap<string, GroundNode>
  clock: number
  /** What the last step brought; used again by the next one. */
  readonly events: CommandEvent[]
}

export function makeCommander(ground: CommandGround): Commander {
  return { ground, orders: new Map(), plans: new Map(), nodes: new Map(ground.nodes.map((n) => [n.id, n])), clock: 0, events: [] }
}

const alive = (s: CommandSquad): boolean => s.soldiers > 0 && Number.isFinite(s.x) && Number.isFinite(s.z)
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z)
const standing = (list: readonly CommandTarget[]): CommandTarget[] => list.filter((t) => t.up)

/** The one with the lowest score, the first of equals. */
function lowest<T>(list: readonly T[], score: (item: T) => number): T | null {
  let best: T | null = null
  let bestScore = Infinity
  for (const item of list) {
    const s = score(item)
    if (s < bestScore) {
      best = item
      bestScore = s
    }
  }
  return best
}

const farFrom = (squads: readonly Point[]) => (p: Point): number => squads.reduce((sum, s) => sum + dist(s, p), 0)

// ---- finding the way ----

interface Way {
  road: Point[]
  length: number
}

function edgeDistance(c: Commander, e: GroundEdge, p: Point): number {
  const a = c.nodes.get(e.a)
  const b = c.nodes.get(e.b)
  if (!a || !b) return Infinity
  const dx = b.x - a.x
  const dz = b.z - a.z
  const len2 = dx * dx + dz * dz
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** The walk nearest to a point. Its ends are where to join the roads: the nearest node may lie behind a ridge. */
const edgeAt = (c: Commander, p: Point): GroundEdge | null => lowest(c.ground.edges, (e) => edgeDistance(c, e, p))

/** By road from one point to another; straight there if both are on the same walk. */
function findWay(c: Commander, from: Point, to: Point, closed: readonly string[] = []): Way | null {
  const start = edgeAt(c, from)
  const goal = edgeAt(c, to)
  if (!start || !goal) return null
  const here = { x: from.x, z: from.z }
  if (start === goal && !start.traps?.length) return { road: [here], length: dist(from, to) }
  let best: Way | null = null
  for (const a of [start.a, start.b]) {
    for (const b of [goal.a, goal.b]) {
      const way = c.ground.route(a, b, closed)
      const first = c.nodes.get(a)
      const last = c.nodes.get(b)
      if (!way || !first || !last) continue
      const length = dist(from, first) + way.length + dist(last, to)
      if (best && length >= best.length) continue
      best = { road: [here, ...way.points.flatMap((id) => c.nodes.get(id) ?? [])], length }
    }
  }
  return best
}

/** Over to a lane as soon as it can be reached, then along that lane alone. */
function flankWay(c: Commander, from: Point, lane: string, to: Point): Way | null {
  const own = c.ground.nodes.filter((n) => n.lane === lane)
  const end = lowest(own, (n) => dist(n, to))
  if (!end) return null
  const ids = new Set(own.map((n) => n.id))
  const others = c.ground.edges.filter((e) => !ids.has(e.a) || !ids.has(e.b)).map((e) => e.id)
  let best: Way | null = null
  let bestCost = Infinity
  for (const join of own) {
    const along = c.ground.route(join.id, end.id, others)
    const over = along && findWay(c, from, join)
    if (!along || !over) continue
    const cost = over.length * COMMAND_RULES.flankBias + along.length
    if (cost >= bestCost) continue
    bestCost = cost
    best = {
      road: [...over.road, ...along.points.flatMap((id) => c.nodes.get(id) ?? [])],
      length: over.length + along.length + dist(end, to),
    }
  }
  return best
}

// ---- where to stand ----

/** The lowest place nobody else with the same aim has taken. */
function freeRank(taken: Set<number>): number {
  let rank = 0
  while (taken.has(rank)) rank++
  taken.add(rank)
  return rank
}

/** Places before a target already taken by squads that are not getting this order. */
function ranksBefore(c: Commander, id: string, leaving: readonly CommandSquad[]): Set<number> {
  const taken = new Set<number>()
  for (const p of c.plans.values()) {
    if (!p.lost && p.target?.id === id && !leaving.some((s) => s.id === p.order.squad)) taken.add(p.rank)
  }
  return taken
}

/** The middle first, then to either side, then a row farther back. */
function standBefore(t: CommandTarget, reach: number, rank: number): Point {
  const { abreast, gap } = COMMAND_RULES
  const col = rank % abreast
  const side = col === 0 ? 0 : Math.ceil(col / 2) * (col % 2 ? gap : -gap)
  const out = reach + Math.floor(rank / abreast) * gap
  return { x: t.x + t.outX * out + t.outZ * side, z: t.z + t.outZ * out - t.outX * side }
}

/** Places in a file along the road from a node, on the walk with the fewest traps. */
function fileAt(c: Commander, node: GroundNode, count: number): Point[] {
  const e = lowest(
    c.ground.edges.filter((w) => w.a === node.id || w.b === node.id),
    (w) => (w.traps?.length ?? 0) * 1000 - w.length + (c.nodes.get(w.a)?.lane === c.nodes.get(w.b)?.lane ? 0 : 500),
  )
  const other = e && c.nodes.get(e.a === node.id ? e.b : e.a)
  const len = other ? dist(node, other) : 0
  const step = len > 0 ? Math.min(COMMAND_RULES.gap, len / count) / len : 0
  return Array.from({ length: count }, (_, i) => ({
    x: node.x + ((other?.x ?? 0) - node.x) * step * i,
    z: node.z + ((other?.z ?? 0) - node.z) * step * i,
  }))
}

/** Who stands where in a file: the nearest squad takes the first place. */
const byDistance = (squads: readonly CommandSquad[], p: Point): CommandSquad[] =>
  [...squads].sort((a, b) => dist(a, p) - dist(b, p))

// ---- giving an order ----

interface Checked {
  command: CommandId
  squads: CommandSquad[]
  target: CommandTarget | null
  lane: GroundLane | null
}

const refuse = (reason: CommandProblem, wait = 0): { ok: false; reason: CommandProblem; wait: number } => ({ ok: false, reason, wait })

/** Seconds until these squads can all take this order again. */
export function cooldownLeft(c: Commander, command: CommandId, squads: readonly string[]): number {
  let left = 0
  for (const id of squads) left = Math.max(left, (c.plans.get(id)?.readyAt[command] ?? 0) - c.clock)
  return left
}

function check(c: Commander, scene: CommandScene, request: CommandRequest): Checked | ReturnType<typeof refuse> {
  // the request may come from a button, a saved plan or the computer's side: trust none of it
  const r = request as Partial<Record<keyof CommandRequest, unknown>> | null
  if (typeof r !== 'object' || r === null) return refuse('bad-request')
  const command = COMMAND_IDS.find((id) => id === r.command)
  if (!command) return refuse('bad-request')
  if (r.squads !== undefined && !Array.isArray(r.squads)) return refuse('bad-request')
  if (scene.stage === 'closed' || (scene.stage === 'inner' && !COMMANDS[command].inside)) return refuse('not-now')

  let squads = scene.squads.filter(alive)
  if (r.squads !== undefined) {
    const ids = r.squads as unknown[]
    if (ids.some((id) => !scene.squads.some((s) => s.id === id))) return refuse('unknown-squad')
    squads = squads.filter((s) => ids.includes(s.id))
  }
  if (!squads.length) return refuse('no-squads')
  if (command === 'scatter' && squads.length < 2) return refuse('needs-two')

  const done: Checked = { command, squads, target: null, lane: null }
  switch (command) {
    case 'shield-march': {
      const goalUp = (l: GroundLane): boolean => scene.sections.some((s) => s.id === l.goal && s.up)
      if (r.lane !== undefined) {
        done.lane = c.ground.lanes.find((l) => l.id === r.lane) ?? null
        if (!done.lane) return refuse('unknown-lane')
        if (!goalUp(done.lane)) return refuse('target-down')
      } else {
        const far = farFrom(squads)
        done.lane = lowest(c.ground.lanes.filter(goalUp), (l) =>
          Math.min(...c.ground.nodes.filter((n) => n.lane === l.id).map(far)))
        if (!done.lane) return refuse('no-target')
      }
      break
    }
    case 'flank-left':
    case 'flank-right': {
      if (c.ground.lanes.length < 2) return refuse('unknown-lane')
      done.lane = c.ground.lanes[command === 'flank-left' ? 0 : c.ground.lanes.length - 1]
      break
    }
    case 'scatter':
      if (standing(scene.sections).length < 2) return refuse('no-target')
      break
    case 'focus-turrets':
    case 'attack-wall': {
      const list = command === 'attack-wall' ? scene.sections : scene.turrets
      if (r.target !== undefined) {
        done.target = list.find((t) => t.id === r.target) ?? null
        if (!done.target) return refuse('unknown-target')
        if (!done.target.up) return refuse('target-down')
      } else if (!standing(list).length) return refuse('no-target')
      break
    }
    case 'follow-hero':
      if (!scene.hero?.up) return refuse('no-hero')
      break
    case 'regroup':
      break
  }
  if (done.lane) {
    done.target = scene.sections.find((s) => s.id === done.lane?.goal) ?? null
    if (!done.target) return refuse('no-target')
    if (!done.target.up) return refuse('target-down')
  }
  const wait = cooldownLeft(c, command, squads.map((s) => s.id))
  return wait > 0 ? refuse('cooldown', wait) : done
}

/** Why an order would be refused now, or null: for greying out its button. A road may still turn out to be shut. */
export function commandProblem(c: Commander, scene: CommandScene, request: CommandRequest): CommandProblem | null {
  const r = check(c, scene, request)
  return 'reason' in r ? r.reason : null
}

interface Draft {
  squad: CommandSquad
  way: Way | null
  end: Point
  rank: number
  target: CommandTarget | null
}

/** Each squad to its own place before its target. */
function draftStrikes(
  c: Commander, squads: readonly CommandSquad[], reach: number,
  targetOf: (s: CommandSquad) => CommandTarget, wayOf = (s: CommandSquad, end: Point): Way | null => findWay(c, s, end),
): Draft[] {
  const taken = new Map<string, Set<number>>()
  return squads.map((squad) => {
    const target = targetOf(squad)
    let ranks = taken.get(target.id)
    if (!ranks) taken.set(target.id, (ranks = ranksBefore(c, target.id, squads)))
    const rank = freeRank(ranks)
    const end = standBefore(target, reach, rank)
    return { squad, target, rank, end, way: wayOf(squad, end) }
  })
}

function draftGathering(c: Commander, squads: readonly CommandSquad[], node: GroundNode, target: CommandTarget | null): Draft[] {
  const places = fileAt(c, node, squads.length)
  return byDistance(squads, node).map((squad, rank) => ({
    squad, target, rank, end: places[rank], way: findWay(c, squad, places[rank]),
  }))
}

/** The roads end at the wall: inside, squads close up straight on the one in the middle. */
function draftInside(squads: readonly CommandSquad[]): Draft[] {
  const middle = lowest(squads, farFrom(squads)) ?? squads[0]
  return byDistance(squads, middle).map((squad, rank) => {
    const slot = wedgeSlot(rank, COMMAND_RULES.gap)
    const end = { x: middle.x + slot.right, z: middle.z - slot.back }
    return { squad, target: null, rank, end, way: { road: [{ x: squad.x, z: squad.z }], length: dist(squad, end) } }
  })
}

function draft(c: Commander, scene: CommandScene, o: Checked): Draft[] | null {
  const { squads, target, lane } = o
  const { reach } = COMMAND_RULES
  switch (o.command) {
    case 'shield-march': {
      const node = lowest(c.ground.nodes.filter((n) => n.lane === lane?.id), farFrom(squads))
      return node && draftGathering(c, squads, node, target)
    }
    case 'scatter': {
      // squads and sections both from left to right, so nobody crosses anybody else's road
      const all = standing(scene.sections)
      const ax = all[all.length - 1].x - all[0].x
      const az = all[all.length - 1].z - all[0].z
      const inLine = [...squads].sort((a, b) => a.x * ax + a.z * az - b.x * ax - b.z * az)
      return draftStrikes(c, inLine, reach.wall, (s) => all[Math.floor(((inLine.indexOf(s) + 0.5) * all.length) / inLine.length)])
    }
    case 'flank-left':
    case 'flank-right':
      return target && lane && draftStrikes(c, squads, reach.wall, () => target, (s, end) => flankWay(c, s, lane.id, end))
    case 'attack-wall': {
      const all = standing(scene.sections)
      return draftStrikes(c, squads, reach.wall, (s) => target ?? lowest(all, (t) => dist(t, s)) ?? all[0])
    }
    case 'focus-turrets': {
      const one = target ?? lowest(standing(scene.turrets), farFrom(squads))
      return one && draftStrikes(c, squads, reach.turret, () => one)
    }
    case 'regroup': {
      if (scene.stage === 'inner') return draftInside(squads)
      const { nodes, rally } = c.ground
      const node = lowest(rally ? nodes.filter((n) => rally.includes(n.id)) : nodes, farFrom(squads))
      return node && draftGathering(c, squads, node, null)
    }
    case 'follow-hero': {
      const taken = new Set<number>()
      for (const p of c.plans.values()) {
        if (!p.lost && p.order.command === 'follow-hero' && !squads.some((s) => s.id === p.order.squad)) taken.add(p.rank)
      }
      // the road to the hero is looked up on the next step, and again as the hero moves
      return squads.map((squad) => {
        const at = { x: squad.x, z: squad.z }
        return { squad, target: null, rank: freeRank(taken), end: at, way: { road: [at], length: 0 } }
      })
    }
  }
}

/** Give an order. Refused, it changes nothing: the squads go on with what they were doing. */
export function issueCommand(c: Commander, scene: CommandScene, request: CommandRequest): CommandResult {
  const o = check(c, scene, request)
  if ('reason' in o) return o
  const drafts = draft(c, scene, o)
  if (!drafts || drafts.some((d) => !d.way)) return refuse('no-way')
  const group: Group = { members: [], marching: false, striking: false, waited: 0 }
  for (const d of drafts) {
    const p = planOf(c, d.squad)
    leave(p)
    p.group = group
    group.members.push(p)
    p.readyAt[o.command] = c.clock + COMMANDS[o.command].cooldown
    p.order.command = o.command
    p.replan = 0
    send(p, d)
    aim(p, d.squad)
  }
  return { ok: true, squads: drafts.map((d) => d.squad.id) }
}

// ---- carrying it out ----

const TASK: Readonly<Record<CommandId, SquadTask>> = {
  'shield-march': 'gather', scatter: 'advance', 'flank-left': 'advance', 'flank-right': 'advance',
  'focus-turrets': 'advance', 'attack-wall': 'advance', regroup: 'advance', 'follow-hero': 'follow',
}

function planOf(c: Commander, s: CommandSquad): Plan {
  let p = c.plans.get(s.id)
  if (!p) {
    const order: SquadOrder = { squad: s.id, command: null, task: 'hold', x: s.x, z: s.z, pace: 1, yaw: 0, shield: false, target: null }
    p = {
      order, group: null, road: [], at: 0, end: { x: s.x, z: s.z }, target: null, rank: 0, arrived: true, left: 0,
      replan: 0, readyAt: {}, lost: false,
    }
    c.plans.set(s.id, p)
    ;(c.orders as Map<string, SquadOrder>).set(s.id, order)
  }
  return p
}

function leave(p: Plan): void {
  if (p.group) p.group.members = p.group.members.filter((m) => m !== p)
  p.group = null
}

function send(p: Plan, d: Omit<Draft, 'squad'>): void {
  const { command } = p.order
  p.road = d.way?.road ?? []
  p.at = Math.min(1, p.road.length)
  p.end = d.end
  p.rank = d.rank
  p.target = d.target
  p.arrived = false
  p.left = d.way?.length ?? 0
  p.order.task = command ? TASK[command] : 'hold'
  p.order.pace = 1
  p.order.shield = false
  p.order.target = d.target && { kind: command === 'focus-turrets' ? 'turret' : 'section', id: d.target.id }
}

/** Stand where it is and wait for the next order. */
function halt(p: Plan, s: CommandSquad): void {
  leave(p)
  p.road = []
  p.at = 0
  p.end = { x: s.x, z: s.z }
  p.target = null
  p.arrived = true
  p.left = 0
  const o = p.order
  o.command = null
  o.task = 'hold'
  o.x = s.x
  o.z = s.z
  o.pace = 1
  o.shield = false
  o.target = null
}

function finish(c: Commander, p: Plan, s: CommandSquad, type: 'done' | 'stopped'): void {
  const command = p.order.command
  halt(p, s)
  if (command) c.events.push({ type, squad: s.id, command })
}

/** Point the order at the next bit of road, or at the squad's place. */
function aim(p: Plan, s: Point): void {
  const next = p.at < p.road.length ? p.road[p.at] : p.end
  p.order.x = next.x
  p.order.z = next.z
  const look = p.arrived && p.target ? p.target : next
  if (dist(look, s) > 0.5) p.order.yaw = Math.atan2(look.x - s.x, look.z - s.z)
}

/** Past the road points already reached; true in the step the squad gets to its place. */
function walk(p: Plan, s: Point): boolean {
  const { near, arrive, leave: off, gap } = COMMAND_RULES
  while (p.at < p.road.length) {
    const to = p.road[p.at]
    const from = p.road[Math.max(0, p.at - 1)]
    const d = dist(s, to)
    const beyond = (s.x - to.x) * (to.x - from.x) + (s.z - to.z) * (to.z - from.z) > 0
    if (d > near && !(beyond && d < near + gap)) break
    p.at++
  }
  p.left = 0
  let x = s.x
  let z = s.z
  for (let i = p.at; i <= p.road.length; i++) {
    const to = i < p.road.length ? p.road[i] : p.end
    p.left += Math.hypot(to.x - x, to.z - z)
    x = to.x
    z = to.z
  }
  const was = p.arrived
  p.arrived = p.at >= p.road.length && p.left <= (was ? off : arrive)
  aim(p, s)
  return p.arrived && !was
}

/** Move a group on once all of it is there, or the first has waited long enough. */
function together(g: Group, dt: number, most: number): boolean {
  let here = 0
  for (const m of g.members) if (m.arrived) here++
  if (here === 0) return false
  if (here === g.members.length) return true
  g.waited += dt
  return g.waited >= most
}

const squadOf = (scene: CommandScene, p: Plan): CommandSquad | undefined => scene.squads.find((s) => s.id === p.order.squad)

/** The gathering is over: shields up, and down the lane in a file. */
function setOff(c: Commander, scene: CommandScene, g: Group): void {
  g.marching = true
  g.waited = 0
  const members = [...g.members]
  // whoever is nearest the wall leads and takes the middle place before it
  const ready: { p: Plan; s: CommandSquad; way: Way }[] = []
  for (const p of members) {
    const s = squadOf(scene, p)
    const t = p.target
    const lane = c.ground.lanes.find((l) => l.goal === t?.id)
    const way = s && t && lane && flankWay(c, s, lane.id, standBefore(t, COMMAND_RULES.reach.wall, 0))
    if (s && way) ready.push({ p, s, way })
    else if (s) finish(c, p, s, 'stopped')
  }
  if (!ready.length) return
  ready.sort((a, b) => a.way.length - b.way.length)
  const first = ready[0].p.target
  const taken = ranksBefore(c, first?.id ?? '', ready.map((r) => r.s))
  for (const { p, way } of ready) {
    const { target } = p
    if (!target) continue
    const rank = freeRank(taken)
    send(p, { way, rank, target, end: standBefore(target, COMMAND_RULES.reach.wall, rank) })
    p.order.task = 'march'
    p.order.shield = true
  }
  c.events.push({ type: 'march', squads: ready.map((r) => r.s.id) })
}

function stepGroup(c: Commander, scene: CommandScene, g: Group, command: CommandId | null, dt: number): void {
  if (command === 'shield-march') {
    if (!g.marching) {
      if (together(g, dt, COMMAND_RULES.gatherWait)) setOff(c, scene, g)
    } else if (!g.striking) g.striking = together(g, dt, COMMAND_RULES.strikeWait)
  } else if (command === 'regroup' && together(g, 0, Infinity)) {
    for (const m of [...g.members]) {
      const s = squadOf(scene, m)
      if (s) finish(c, m, s, 'done')
    }
  }
}

/** The file keeps together: a squad slows for the one behind it, and rather than run into the one ahead. */
function marchPace(p: Plan, g: Group): number {
  const { gap } = COMMAND_RULES
  let behind = Infinity
  let ahead = Infinity
  for (const m of g.members) {
    if (m === p || m.arrived) continue
    const d = m.left - p.left
    if (d > 0 || (d === 0 && m.rank > p.rank)) behind = Math.min(behind, d)
    else ahead = Math.min(ahead, -d)
  }
  const wait = behind === Infinity ? 1 : leaderPace(behind - gap)
  return ahead < gap ? Math.min(wait, 0.4 + (0.6 * ahead) / gap) : wait
}

function stepMarch(c: Commander, p: Plan, s: CommandSquad, g: Group): void {
  if (walk(p, s) && g.marching) c.events.push({ type: 'arrived', squad: s.id, command: 'shield-march' })
  if (!g.marching) return
  if (g.striking && p.arrived) {
    p.order.shield = false
    p.order.task = 'attack'
  } else {
    p.order.shield = true
    p.order.task = 'march'
  }
  p.order.pace = p.arrived ? 1 : marchPace(p, g)
}

/** Everyone who was on a fallen turret goes to the next one together. */
function nextTurret(c: Commander, scene: CommandScene, g: Group): void {
  const members = [...g.members]
  const squads = members.flatMap((m) => squadOf(scene, m) ?? [])
  const next = lowest(standing(scene.turrets), farFrom(squads))
  const drafts = next ? draftStrikes(c, squads, COMMAND_RULES.reach.turret, () => next) : []
  for (const s of squads) {
    const p = planOf(c, s)
    const d = drafts.find((e) => e.squad === s)
    if (d?.way && next) {
      send(p, d)
      aim(p, s)
      c.events.push({ type: 'retarget', squad: s.id, target: next.id })
    } else finish(c, p, s, next ? 'stopped' : 'done')
  }
}

function stepFollow(c: Commander, scene: CommandScene, p: Plan, s: CommandSquad, dt: number): void {
  const h = scene.hero
  // a fallen hero: stay by the last place they led to
  if (h?.up) {
    const slot = wedgeSlot(p.rank + 1, COMMAND_RULES.gap)
    const sin = Math.sin(h.yaw)
    const cos = Math.cos(h.yaw)
    p.end.x = h.x - sin * slot.back - cos * slot.right
    p.end.z = h.z - cos * slot.back + sin * slot.right
    p.replan -= dt
    if (scene.stage === 'inner' || Math.hypot(h.x - s.x, h.z - s.z) < COMMAND_RULES.heroNear) {
      p.road.length = 0
      p.at = 0
    } else if (p.replan <= 0) {
      p.replan = COMMAND_RULES.heroReplan
      p.road = findWay(c, s, h)?.road ?? []
      p.at = Math.min(1, p.road.length)
    }
  }
  if (walk(p, s)) c.events.push({ type: 'arrived', squad: s.id, command: 'follow-hero' })
  // the place moves with the hero, so being near it is no reason to stop
  p.arrived = p.arrived && p.left <= COMMAND_RULES.arrive * 2
}

/** One tick. Read `orders` afterwards; the list of events returned is used again by the next call. */
export function stepCommands(c: Commander, scene: CommandScene, dt: number): readonly CommandEvent[] {
  const time = Number.isFinite(dt) ? Math.max(0, dt) : 0
  c.clock += time
  c.events.length = 0

  for (const s of scene.squads) {
    const p = planOf(c, s)
    if (alive(s)) {
      p.lost = false
      const { command } = p.order
      if (command && (scene.stage === 'closed' || (scene.stage === 'inner' && !COMMANDS[command].inside))) finish(c, p, s, 'stopped')
    } else if (!p.lost) {
      halt(p, s)
      p.lost = true
      c.events.push({ type: 'lost', squad: s.id })
    }
  }

  // what a group does together, before any of its squads moves on: the first member speaks for all
  for (const s of scene.squads) {
    const p = planOf(c, s)
    if (p.group && p.group.members[0] === p) stepGroup(c, scene, p.group, p.order.command, time)
  }

  for (const s of scene.squads) {
    const p = planOf(c, s)
    const { command } = p.order
    const g = p.group
    if (p.lost || !command || !g) continue
    // the scene may hand over new target objects each tick
    if (p.target) {
      const id = p.target.id
      const list = command === 'focus-turrets' ? scene.turrets : scene.sections
      let now: CommandTarget | null = null
      for (const t of list) if (t.id === id) now = t
      if (!now?.up) {
        if (command === 'focus-turrets') nextTurret(c, scene, g)
        else finish(c, p, s, 'done')
        continue
      }
      p.target = now
    }
    switch (command) {
      case 'shield-march':
        stepMarch(c, p, s, g)
        break
      case 'follow-hero':
        stepFollow(c, scene, p, s, time)
        break
      case 'regroup':
        if (walk(p, s)) c.events.push({ type: 'arrived', squad: s.id, command })
        break
      default:
        if (walk(p, s)) c.events.push({ type: 'arrived', squad: s.id, command })
        p.order.task = p.arrived ? 'attack' : 'advance'
    }
  }
  return c.events
}
