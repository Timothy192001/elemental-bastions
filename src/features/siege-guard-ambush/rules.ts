// Ambush: the outer guard's fourth order (`siege-outer-guard`). Where its squads hide beside a road, when they break cover and
// what the surprise is worth. Pure, and every number of it. World metres: the wall's face at `face`, attackers come from -z.
import { isOpen, type SiegeField } from '../../bases/siege/field/index.ts'
import { acrossAt, roadAt, type RoadId, type Roads, type Spot } from '../siege-field-army/rules.ts'

export const AMBUSH = {
  /** They hide this far before the wall (m): behind the lower end of the ridges that part the roads. */
  before: 25,
  /** How far beside the middle of the road (m): the first that is free ground. Soldiers notice foes within 9 m and throw 15. */
  beside: [18, 19.5, 21, 16.5],
  /** Squads on one side stand this far apart, one nearer to the wall than the other (m). */
  apart: 7,
  /** Room a squad needs in its place (m). */
  room: 1.6,
  /** They break cover once the foremost squad is this far past them (m), or as soon as a foe comes this near to one of them. */
  past: 6,
  found: 9.5,
  /** The way to hide is long: with the attackers nearer to the place than this (m), there is no time for it. */
  early: 16,
  /** The strike: how long (s), how far from their place they look for foes (m), squads against one foe, their pace. */
  strike: 16,
  reach: 24,
  each: 2,
  pace: 1.4,
  /** Pace on the way into hiding. */
  steal: 1.4,
  /** The surprise: how long from the first contact on (s; squads are in contact at `contact` m from middle to middle), what
   *  their blows do in it, what they take, and how much heart (of 1) each squad they fall upon loses. */
  surprise: { time: 7, contact: 5, damage: 2.5, taken: 0.5, shock: 0.4 },
  /** After a strike: seconds until they can hide again. */
  wait: 25,
  /** Room between a squad's way and a ridge (m). */
  skirt: 3,
} as const

/** Where so many squads hide beside this road: left and right of it in turn, the next pair nearer to the wall. A place with no
 *  free ground is left out, so there may be fewer than asked for. */
export function hides(field: SiegeField, road: RoadId, squads: number, face: number): Spot[] {
  const out: Spot[] = []
  for (let row = 0; out.length < squads && row < 3; row++) for (const side of [1, -1]) {
    if (out.length >= squads) break
    const z = face - AMBUSH.before + row * AMBUSH.apart
    const mid = acrossAt(field.lanes[road].line, z)
    const d = AMBUSH.beside.find((q) => isOpen(field, mid + side * q, z, AMBUSH.room))
    if (d !== undefined) out.push({ x: mid + side * d, z })
  }
  return out
}

/** A squad walks straight at its place and would stand against a ridge on the way for good: this is where it goes first, round
 *  the end that makes the shorter way. `to` itself where nothing is in between. */
export function wayTo(field: SiegeField, from: Spot, to: Spot, out: Spot): Spot {
  out.x = to.x
  out.z = to.z
  for (const o of field.obstacles) {
    if (o.kind !== 'ridge') continue
    const room = o.radius + AMBUSH.skirt
    if (!crosses(from, to, o.a, o.b, room - 1)) continue
    const top = o.a.z < o.b.z ? o.a : o.b
    const low = top === o.a ? o.b : o.a
    const up = Math.abs(from.z - top.z) + Math.abs(to.z - top.z)
    const down = Math.abs(from.z - low.z) + Math.abs(to.z - low.z)
    const end = up < down ? top : low
    out.x = end.x
    out.z = end.z + (end === top ? -room : room)
    // (beside the ridge still: first along it, then round its end)
    if (end === low ? from.z < low.z - 1 : from.z > top.z + 1) out.x = end.x + Math.sign(from.x - end.x || 1) * room
    return out
  }
  return out
}

/** Does the way from `a` to `b` come nearer than `room` to the stretch from `c` to `d`? */
function crosses(a: Spot, b: Spot, c: Spot, d: Spot, room: number): boolean {
  for (let i = 0; i <= 12; i++) {
    const x = a.x + ((b.x - a.x) * i) / 12
    const z = a.z + ((b.z - a.z) * i) / 12
    const ex = d.x - c.x
    const ez = d.z - c.z
    const u = Math.min(1, Math.max(0, ((x - c.x) * ex + (z - c.z) * ez) / (ex * ex + ez * ez || 1)))
    const px = x - c.x - ex * u
    const pz = z - c.z - ez * u
    if (px * px + pz * pz < room * room) return true
  }
  return false
}

/** The road most of these soldiers are on; before the roads part, the gate's. */
export function busiest(foes: readonly { x: number; z: number; n: number }[], roads: Roads): RoadId {
  const on = { center: 0, left: 0, right: 0 }
  for (const f of foes) if (f.z > roads.center.line[0].z + 6) on[roadAt(f.x, f.z, roads)] += f.n
  return on.left > on.center && on.left >= on.right ? 'left' : on.right > on.center ? 'right' : 'center'
}

/** Is it time? `front`: how far the foremost foe on this road has come; `near`: how near any foe is to a hidden squad. */
export const springs = (front: number, near: number, face: number): boolean => front > face - AMBUSH.before + AMBUSH.past || near < AMBUSH.found
