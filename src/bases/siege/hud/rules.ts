// The siege HUD's rules (EB 3.22): what the buttons mean, for both sides. Pure: no DOM, no Three.
// The siege's own modules are not imported: `SiegeView` is plain numbers the match fills in, and an order comes out in
// the words of the attack commands (EB 3.10).
import type { StanceId } from '../../war-gate/index.ts'
import type { FactionId } from '../../core/index.ts'
import { clamp } from '../../core/index.ts'
import { worldToRadar } from '../../../game/minimap.ts'
import type { WheelItem } from '../../../game/move-wheel.ts'

export type HudSide = 'attack' | 'defend'
/** `outer`: before the walls. `inner`: through them. `closed`: scenes and results, when no button does anything. */
export type HudStage = 'outer' | 'inner' | 'closed'

export type OrderId =
  | 'flank-left' | 'shield-march' | 'attack-wall' | 'flank-right'
  | 'focus-turrets' | 'scatter' | 'regroup' | 'follow-hero'

export interface OrderInfo {
  name: string
  /** Two short lines on its button. */
  short: string
  /** Can be given inside the walls too. */
  inside: boolean
  /** What a chosen road does to it. */
  road: 'lane' | 'section' | 'turret' | null
}

export const ORDERS: Readonly<Record<OrderId, Readonly<OrderInfo>>> = {
  'flank-left': { name: 'Flank Left', short: 'Left', inside: false, road: null },
  'shield-march': { name: 'Shield March', short: 'Shields', inside: false, road: 'lane' },
  'attack-wall': { name: 'Attack Wall', short: 'Wall', inside: false, road: 'section' },
  'flank-right': { name: 'Flank Right', short: 'Right', inside: false, road: null },
  'focus-turrets': { name: 'Focus Turrets', short: 'Turrets', inside: false, road: 'turret' },
  scatter: { name: 'Scatter', short: 'Scatter', inside: false, road: null },
  regroup: { name: 'Regroup', short: 'Regroup', inside: true, road: null },
  'follow-hero': { name: 'Follow Hero', short: 'Follow', inside: true, road: null },
}

/** Clockwise from the left, so Flank Left lies on the left of the ring and Flank Right on the right. */
export const ORDER_RING = Object.keys(ORDERS) as readonly OrderId[]

/** The ring in the words of the game's move wheel, which finds the item under a drag (four above, four below). */
export const RING_ITEMS: readonly WheelItem[] = ORDER_RING.map((id, i) => ({
  key: id, button: i < 4 ? 'attack' : 'skill', name: ORDERS[id].name, on: false,
}))

export type TrapId = 'sinkpit' | 'bramble-snare' | 'cinder-cache'
export const TRAPS: Readonly<Record<TrapId, { name: string; short: string }>> = {
  sinkpit: { name: 'Sinkpit', short: 'Pit' },
  'bramble-snare': { name: 'Bramble Snare', short: 'Snare' },
  'cinder-cache': { name: 'Cinder Cache', short: 'Cinder' },
}
export const TRAP_IDS = Object.keys(TRAPS) as readonly TrapId[]

export interface Spot {
  x: number
  z: number
}

export interface SquadView extends Spot {
  id: string
  name: string
  faction: FactionId
  soldiers: number
  /** How many it set out with. */
  size: number
  /** Everybody's health together, 0-1. */
  health: number
  /** The road it is on; null while it waits in reserve (or is inside). */
  lane: string | null
  /** What it is doing, in a word or two; its road is shown when left out. */
  task?: string
  shield?: boolean
  /** About to run, or running. */
  shaken?: boolean
}

export interface LaneView {
  /** As the match calls it; comes back unchanged in orders. */
  id: string
  name: string
  /** The road's middle, from the attackers' camp to the wall. */
  line: readonly Spot[]
  /** The wall section it ends at, and that section's health, 0-1 (0 = broken through). */
  section: string
  wall: number
  /** Traps that still fit on it. */
  trapRoom?: number
}

export interface TurretView extends Spot {
  id: string
  lane: string | null
  up: boolean
}

/** The siege as the HUD shows it. Keep one and change it in place. */
export interface SiegeView {
  side: HudSide
  stage: HudStage
  /** Seconds left of this stage. */
  timeLeft: number
  /** Your soldiers still standing or in reserve, and how many you came with. */
  troops: { left: number; total: number }
  /** Your squads, in the order of their cards. */
  squads: readonly SquadView[]
  /** The other side's squads that you can see; only for the map. */
  foes: readonly (Spot & { soldiers: number })[]
  /** Three, from the ATTACKERS' left to their right, whichever side you are on. */
  lanes: readonly LaneView[]
  turrets: readonly TurretView[]
  /** Traps lying ready; only a defender should be given them. */
  traps: readonly Spot[]
  hero: (Spot & { yaw: number; up: boolean }) | null
  /** What the map shows, in metres. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  /** How much of the Citadel is taken, 0-1; shown in the inner stage. */
  captured: number
  /** One more countdown under the troops: reserves, a shield, a repair. Null for none. */
  timer: { label: string; left: number } | null
  /** Defender only. */
  trapStock?: Readonly<Record<TrapId, number>>
  stance?: StanceId
}

/** Fits `issueCommand` of the attack commands (EB 3.10) as it is. */
export interface OrderRequest {
  command: OrderId
  /** Everybody when left out. */
  squads?: string[]
  lane?: string
  target?: string
}

export type HudAction =
  | { type: 'order'; request: OrderRequest }
  | { type: 'deploy'; squad: string; lane: string }
  | { type: 'trap'; trap: TrapId; lane: string }
  | { type: 'stance'; stance: StanceId }

/** What a press comes to: something to do, words for the player, or only a changed choice. */
export type Press = { action: HudAction } | { say: string } | null

/** What is chosen now. An attacker may choose any number of squads (none = all of them); a defender one squad or one trap. */
export interface Picks {
  squads: string[]
  lane: string | null
  trap: TrapId | null
}

export const newPicks = (): Picks => ({ squads: [], lane: null, trap: null })

export const isUp = (s: SquadView): boolean => s.soldiers > 0

const laneById = (v: SiegeView, id: string | null): LaneView | undefined => v.lanes.find((l) => l.id === id)

export function clearPicks(p: Picks): void {
  p.squads.length = 0
  p.lane = null
  p.trap = null
}

/** Lets go of squads that have fallen, traps that are used up and roads that lead nowhere any more. */
export function prunePicks(p: Picks, v: SiegeView): void {
  for (let i = p.squads.length - 1; i >= 0; i--) {
    let up = false
    for (const s of v.squads) if (s.id === p.squads[i] && isUp(s)) up = true
    if (!up) p.squads.splice(i, 1)
  }
  if (v.stage !== 'outer') p.lane = p.trap = null
  if (p.trap && !(v.trapStock && v.trapStock[p.trap] > 0)) p.trap = null
}

export function tapSquad(p: Picks, v: SiegeView, id: string): Press {
  const s = v.squads.find((q) => q.id === id)
  if (v.stage === 'closed' || !s || !isUp(s)) return null
  const at = p.squads.indexOf(id)
  if (v.side === 'defend') {
    p.trap = null
    p.squads.length = 0
    if (at < 0) p.squads.push(id)
  } else if (at < 0) p.squads.push(id)
  else p.squads.splice(at, 1)
  return null
}

export function tapTrap(p: Picks, v: SiegeView, trap: TrapId): Press {
  if (v.side !== 'defend' || v.stage !== 'outer') return { say: 'Traps go on the roads outside the walls.' }
  if (!((v.trapStock?.[trap] ?? 0) > 0)) return { say: `No ${TRAPS[trap].name} left.` }
  p.squads.length = 0
  p.trap = p.trap === trap ? null : trap
  return p.trap ? { say: `${TRAPS[trap].name}: tap a road.` } : null
}

/** Attackers choose a road for the next order; defenders send what they have chosen there at once. */
export function tapLane(p: Picks, v: SiegeView, id: string): Press {
  const lane = laneById(v, id)
  if (v.stage !== 'outer' || !lane) return null
  if (v.side === 'attack') {
    p.lane = p.lane === id ? null : id
    return null
  }
  if (p.trap) {
    if ((lane.trapRoom ?? 0) <= 0) return { say: `No room for a trap on ${lane.name}.` }
    const { trap } = p
    p.trap = null
    return { action: { type: 'trap', trap, lane: id } }
  }
  // nothing chosen: the first squad still in reserve goes
  const s = v.squads.find((q) => isUp(q) && (p.squads.length ? q.id === p.squads[0] : q.lane === null))
  if (!s) return { say: 'All squads are out. Choose one to move it.' }
  if (s.lane === id) return { say: `${s.name} already holds ${lane.name}.` }
  p.squads.length = 0
  return { action: { type: 'deploy', squad: s.id, lane: id } }
}

export function tapStance(v: SiegeView): Press {
  if (v.side !== 'defend' || v.stage === 'closed') return null
  return { action: { type: 'stance', stance: v.stance === 'sally' ? 'lockdown' : 'sally' } }
}

/** The order in the words of EB 3.10, or why it makes no sense from here. Changes nothing. */
export function orderRequest(p: Picks, v: SiegeView, command: OrderId): OrderRequest | { say: string } {
  const info = ORDERS[command]
  if (v.side !== 'attack' || v.stage === 'closed') return { say: 'Not now.' }
  if (v.stage === 'inner' && !info.inside) return { say: 'Only outside the walls.' }
  if (!v.squads.some(isUp)) return { say: 'No squad left to order.' }
  const request: OrderRequest = { command }
  if (p.squads.length) request.squads = [...p.squads]
  const lane = info.road ? laneById(v, p.lane) : undefined
  if (!lane) return request
  if (info.road === 'lane') request.lane = lane.id
  else if (info.road === 'section') {
    if (lane.wall <= 0) return { say: `${lane.name} is open already.` }
    request.target = lane.section
  } else {
    const t = v.turrets.find((q) => q.up && q.lane === lane.id)
    if (!t) return { say: `No turret left on ${lane.name}.` }
    request.target = t.id
  }
  return request
}

/** Gives the order. The squads stay chosen; the road was for this order only. */
export function giveOrder(p: Picks, v: SiegeView, command: OrderId): Press {
  const r = orderRequest(p, v, command)
  if ('say' in r) return r
  if (ORDERS[command].road) p.lane = null
  return { action: { type: 'order', request: r } }
}

/** One key for all squads: each in turn (a defender's traps after them), then none. */
export function stepPick(p: Picks, v: SiegeView): Press {
  if (v.stage === 'closed') return null
  const list: string[] = v.squads.filter(isUp).map((s) => s.id)
  const squads = list.length
  if (v.side === 'defend' && v.stage === 'outer') for (const t of TRAP_IDS) if ((v.trapStock?.[t] ?? 0) > 0) list.push(t)
  const at = p.trap ? list.indexOf(p.trap, squads) : p.squads.length ? list.indexOf(p.squads[p.squads.length - 1]) : -1
  p.trap = null
  p.squads.length = 0
  const next = at + 1
  if (next >= list.length) return null
  if (next >= squads) return tapTrap(p, v, list[next] as TrapId)
  p.squads.push(list[next])
  return null
}

/** The lanes as they lie on the screen: a defender looks the other way, so the attackers' left is on their right. */
export function screenLane(side: HudSide, i: number, count = 3): number {
  return side === 'attack' ? i : count - 1 - i
}

export function headline(v: SiegeView): string {
  if (v.stage === 'closed') return 'Stand by'
  if (v.side === 'attack') return v.stage === 'outer' ? 'Break the wall' : 'Take the Citadel'
  return v.stage === 'outer' ? 'Hold the wall' : 'Hold the Citadel'
}

/** 0-1, whatever comes in. */
export const share = (n: number): number => (n > 0 ? clamp(n, 0, 1) : 0)

/** How a wall stands: `low` from here down. */
export const WALL_LOW = 0.35
export type WallLook = 'whole' | 'low' | 'open'
export const wallLook = (wall: number): WallLook => (wall > WALL_LOW ? 'whole' : wall > 0 ? 'low' : 'open')

/** World to map pixels: `px = ax * x + az * z + a0`, `py = bx * x + bz * z + b0`. */
export interface MapFit {
  ax: number
  az: number
  a0: number
  bx: number
  bz: number
  b0: number
  /** Pixels a metre. */
  scale: number
}

/** Fits the bounds into the map with your own side at the bottom, turned as the game's radar turns. */
export function fitMap(b: SiegeView['bounds'], side: HudSide, w: number, h: number, pad = 3): MapFit {
  const scale = Math.min((w - pad * 2) / Math.max(1, b.maxX - b.minX), (h - pad * 2) / Math.max(1, b.maxZ - b.minZ))
  const yaw = side === 'attack' ? 0 : Math.PI
  const at = (x: number, z: number) => worldToRadar((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, yaw, x, z, 1e9, 1e9 * scale, true)
  const o = at(0, 0)
  const x = at(1, 0)
  const z = at(0, 1)
  return {
    ax: x.sx - o.sx, az: z.sx - o.sx, a0: o.sx + w / 2,
    bx: x.sy - o.sy, bz: z.sy - o.sy, b0: o.sy + h / 2,
    scale,
  }
}

/** Thumbs: the hand holds the side of the phone this share of the way down; `reach` px from there is easy to press. */
export const THUMB = { down: 0.62, reach: 290 } as const

/** Whether the left or the right thumb gets to a point of the screen (CSS px) without a new grip. */
export function inReach(x: number, y: number, w: number, h: number): boolean {
  const dy = y - h * THUMB.down
  return Math.min(Math.hypot(x, dy), Math.hypot(w - x, dy)) <= THUMB.reach
}
