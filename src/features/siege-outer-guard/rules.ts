// The guard a player keeps outside the wall when their base is besieged: how many, what the three orders mean, and where each
// squad stands. Pure, and every number of it. World metres: the wall's face at `face`, the attackers come from -z. Roads,
// posts and the first line's giving ground are the field army's (`siege-field-army/rules.ts`): one kind of army on both sides.
import { clamp } from '../../bases/core/index.ts'
import { isOpen, type SiegeField } from '../../bases/siege/field/index.ts'
import { acrossAt, placeOf, postsFor, type Post, type RoadId, type Roads, type Spot } from '../siege-field-army/rules.ts'

export const GUARD = {
  /** Soldiers in a squad, and their health against a tier 1 soldier's: they are levies, and nobody's loss at the payout. */
  size: 6,
  health: 0.55,
  /** Squads more that the attackers bring for it, by the squads out there: they come up as others fall. Levies as well. */
  relief: 0.2,
  /** The wall's foot, where they gather when called back: how far before it the front rank and the one behind stand, how many
   *  squads side by side, and how far apart (m). */
  foot: { front: 21, back: 15, abreast: 3, beside: 7 },
  /** The second line, and a guard called back, close on the road the attackers use once they are this near to it (m). */
  shown: 38,
  /** A sortie: how long (s), how far from the wall at most (m), how many squads go for the same foe, their pace, and how
   *  long until the next (s, from its end). */
  charge: { time: 14, reach: 88, each: 2, pace: 1.25, wait: 20 },
  /** Their pace on the way back to the wall. */
  back: 1.15,
  /** Forward again: only squads with more than this share left stand in the first line. */
  fit: 0.5,
  /** Seconds between two looks at the field; a place that moved less than this (m) is no new order. */
  look: 0.25,
  same: 1.6,
  /** Room a squad's leader needs in its place (m). */
  room: 1.2,
  /** So near its place, a squad is there (m). */
  there: 2.5,
} as const

export type OrderId = 'hold' | 'charge' | 'back'

export interface GuardOrder {
  id: OrderId
  name: string
  does: string
  /** pressed while the tray is open; the tray's own orders have 1 to 5 */
  key: string
  /** what the announcer says as it is given */
  said: string
  /** the row's own word for it */
  now: string
}

export const ORDERS: readonly GuardOrder[] = [
  { id: 'hold', name: 'Hold Roads', does: 'Far from the wall', key: 'Digit7', said: 'Outer guard, hold the roads!', now: 'holding the roads' },
  { id: 'charge', name: 'Sortie', does: 'Go for them now', key: 'Digit8', said: 'Outer guard, at them!', now: 'charging' },
  { id: 'back', name: 'Fall Back', does: 'Under your turrets', key: 'Digit9', said: 'Outer guard, back to the wall!', now: 'before the wall' },
]
export const orderOf = (id: OrderId): GuardOrder => ORDERS.find((o) => o.id === id)!

/** The squads of a base of this level, in the order they fill the field. */
export const guardPosts = (level: number): readonly Post[] => postsFor(level)

/** The `k`-th of the squads that stand in the second line on this road, `n` of them side by side. */
export function secondLine(road: RoadId, k: number, n: number, roads: Roads, face: number): Spot {
  const { z } = placeOf({ road, line: 'second' }, roads, face)
  return { x: acrossAt(roads[road].line, z) + (k - (n - 1) / 2) * 8, z }
}

/** The `k`-th of `n` squads called back: a front rank across the foot of this road, and the rest close behind its gaps. */
export function footOf(road: RoadId, k: number, n: number, roads: Roads, face: number): Spot {
  const { front, back, abreast, beside } = GUARD.foot
  const row = Math.floor(k / abreast)
  const wide = Math.min(abreast, n - row * abreast)
  const z = face - (row ? back : front)
  return { x: acrossAt(roads[road].line, z) + ((k % abreast) - (wide - 1) / 2) * beside, z }
}

/** This place, or if something solid stands there the next free one toward the middle of its road (`x`) and past it. */
export function clearOf(field: SiegeField, at: Spot, x: number): Spot {
  const step = at.x > x ? -1 : 1
  for (let i = 0; i <= 14; i++) {
    const px = at.x + i * step
    if (isOpen(field, px, at.z, GUARD.room)) return i ? { x: px, z: at.z } : at
  }
  return at
}

/** Which foe each squad goes for: the nearest that not enough others go for yet; -1 for nobody in reach. */
export function targetsOf(squads: readonly Spot[], foes: readonly Spot[], out: number[]): number[] {
  out.length = 0
  for (const s of squads) {
    let best = -1
    let near = Infinity
    let spare = -1
    let spareNear = Infinity
    for (let f = 0; f < foes.length; f++) {
      const d = (foes[f].x - s.x) * (foes[f].x - s.x) + (foes[f].z - s.z) * (foes[f].z - s.z)
      if (d < spareNear) [spareNear, spare] = [d, f]
      let n = 0
      for (const o of out) if (o === f) n++
      if (n < GUARD.charge.each && d < near) [near, best] = [d, f]
    }
    out.push(best >= 0 ? best : spare)
  }
  return out
}

/** Is this squad fit for the first line? */
export const fitFor = (left: number, size: number): boolean => left > size * GUARD.fit

/** How many squads more the attackers bring for so many of the guard's. */
export const reliefFor = (squads: number): number => Math.round(clamp(squads, 0, 12) * GUARD.relief)
