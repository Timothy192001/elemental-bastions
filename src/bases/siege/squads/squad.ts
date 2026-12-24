// A siege squad: members, a leader, slots, morale and orders (pure). `SiegeSquads` (siege-squads.ts) moves them.
import type { FactionId } from '../../core/index.ts'
import { clamp } from '../../core/index.ts'
import { SQUADS } from './config.ts'
import { assignSlots, slotOf, slotSpot, type Shape, type Slot, type Spot } from './formation.ts'
import type { Soldier } from './soldier.ts'

export type Side = 'attack' | 'defend'
export type Mood = 'steady' | 'shaken' | 'broken'

/** A point to walk through. `width`: metres of room there; a tight one is passed in a column. */
export interface RoutePoint extends Spot {
  width?: number
}

export interface Squad {
  readonly id: number
  readonly side: Side
  readonly faction: FactionId
  /** the living, in slot order: [0] is the leader */
  members: Soldier[]
  /** bodies still lying on the field */
  readonly fallen: Soldier[]
  /** how many it set out with */
  readonly size: number
  speed: number
  morale: number
  /** seconds since anyone was hit */
  calmT: number
  /** falling back until morale is up again */
  broken: boolean
  /** where it falls back to */
  home: Spot
  route: readonly RoutePoint[]
  /** the route point it walks to now; -1 = home */
  leg: number
  /** standing at the end of its way */
  arrived: boolean
  shape: Shape
  /** the way it faces at the end (null: the way it came) */
  endYaw: number | null
  /** the formation: which way it faces, how wide and how narrow it is now, and its slots by rank */
  hx: number
  hz: number
  spread: number
  narrow: number
  slots: Slot[]
  laidSpread: number
  laidNarrow: number
  /** how far the last of those who can walk is from their slot (m) */
  lag: number
  /** how far out the outermost slot is (m) */
  reach: number
  /** the leader's last footsteps as x, z pairs in a ring; `steps` counts all since the trail began */
  readonly trail: Float64Array
  steps: number
}

export const leaderOf = (q: Squad): Soldier | null => q.members[0] ?? null

export function moodOf(q: Squad): Mood {
  return q.broken ? 'broken' : q.morale < SQUADS.morale.shaken ? 'shaken' : 'steady'
}

/** The most morale a squad can have with those it has left. */
export function moraleCap(q: Squad): number {
  const { lone } = SQUADS.morale
  return q.size <= 1 ? 1 : lone + ((1 - lone) * Math.max(0, q.members.length - 1)) / (q.size - 1)
}

export function loseMorale(q: Squad, by: number): void {
  q.calmT = 0
  q.morale = clamp(q.morale - by, 0, moraleCap(q))
}

/** Lays the slots out for the shape it has now. */
export function layOut(q: Squad): void {
  q.slots = q.members.map((_, rank) => slotOf(rank, q.spread, q.narrow))
  q.laidSpread = q.spread
  q.laidNarrow = q.narrow
  q.reach = q.slots.reduce((far, s) => Math.max(far, Math.hypot(s.right, s.back)), 0)
}

/** Notes where the leader walks. */
export function leaveTrail(q: Squad, lead: Spot): void {
  const { crumb, crumbs } = SQUADS.formation
  if (q.steps > 0) {
    const i = ((q.steps - 1) % crumbs) * 2
    if (Math.hypot(lead.x - q.trail[i], lead.z - q.trail[i + 1]) < crumb) return
  }
  const i = (q.steps++ % crumbs) * 2
  q.trail[i] = lead.x
  q.trail[i + 1] = lead.z
}

/** A place in the squad, and which way the formation goes there (a unit vector). */
export interface Place extends Spot {
  hx: number
  hz: number
}

/** `slot` measured back along the leader's footsteps; before the first of them, straight on back. */
export function trailSpot(q: Squad, lead: Spot, slot: Slot, out: Place): Place {
  const { crumbs } = SQUADS.formation
  let x = lead.x
  let z = lead.z
  let left = slot.back
  out.hx = q.hx
  out.hz = q.hz
  for (let k = 1; k <= Math.min(q.steps, crumbs); k++) {
    const i = ((q.steps - k) % crumbs) * 2
    const dx = x - q.trail[i]
    const dz = z - q.trail[i + 1]
    const d = Math.hypot(dx, dz)
    if (d < 1e-3) continue
    out.hx = dx / d
    out.hz = dz / d
    if (d >= left) break
    left -= d
    x = q.trail[i]
    z = q.trail[i + 1]
    out.hx = q.hx
    out.hz = q.hz
  }
  out.x = x - out.hx * left + out.hz * slot.right
  out.z = z - out.hz * left - out.hx * slot.right
  return out
}

/** Where a slot is now: on the turning formation, or in a column on the leader's trail. */
export function placeOf(q: Squad, lead: Spot, slot: Slot, out: Place): Place {
  trailSpot(q, lead, slot, out)
  const { x, z, hx, hz } = out
  slotSpot(lead.x, lead.z, q.hx, q.hz, slot, out)
  const k = q.narrow
  out.x += (x - out.x) * k
  out.z += (z - out.z) * k
  out.hx = q.hx + (hx - q.hx) * k
  out.hz = q.hz + (hz - q.hz) * k
  return out
}

/** Gives everyone behind the leader the slot that suits them best; the leader stays the leader. */
export function fallIn(q: Squad): void {
  layOut(q)
  const [lead, ...rest] = q.members
  if (!lead) return
  const spots = rest.map((_, i) => slotSpot(lead.x, lead.z, q.hx, q.hz, q.slots[i + 1], { x: 0, z: 0 }))
  const take = assignSlots(rest, spots)
  rest.forEach((s, i) => (q.members[take[i] + 1] = s))
  q.members.forEach((s, rank) => (s.rank = rank))
}

/** Hands the lead to the member nearest (x, z). */
export function leadFrom(q: Squad, x: number, z: number): void {
  const far = (s: Soldier): number => (s.x - x) ** 2 + (s.z - z) ** 2
  let best = 0
  for (let i = 1; i < q.members.length; i++) if (far(q.members[i]) < far(q.members[best])) best = i
  const [lead] = q.members.splice(best, 1)
  if (!lead) return
  q.members.unshift(lead)
  if (best > 0) q.steps = 0
}

/** Where it is walking to now. */
export const goalOf = (q: Squad): RoutePoint => (q.leg < 0 ? q.home : q.route[q.leg])
/** Nothing comes after that. */
export const onLastLeg = (q: Squad): boolean => (q.broken ? q.leg < 0 : q.leg >= q.route.length - 1)

/** Faces its next goal and, if that means turning about, does so on the spot with whoever is nearest leading. */
export function turnToGoal(q: Squad): void {
  const lead = leaderOf(q)
  if (!lead) return
  const g = goalOf(q)
  const dx = g.x - lead.x
  const dz = g.z - lead.z
  const d = Math.hypot(dx, dz)
  if (d < SQUADS.march.pass) return
  if ((dx * q.hx + dz * q.hz) / d > Math.cos(SQUADS.formation.about)) return
  leadFrom(q, g.x, g.z)
  q.steps = 0
  const l = q.members[0]
  const n = Math.hypot(g.x - l.x, g.z - l.z)
  if (n > 0.01) {
    q.hx = (g.x - l.x) / n
    q.hz = (g.z - l.z) / n
  }
  fallIn(q)
}
