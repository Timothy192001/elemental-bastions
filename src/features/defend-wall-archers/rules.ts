// The wall-archers' numbers, where they stand and whom they shoot at (pure: no page, no Three).
import type { ShotSpec } from '../../bases/city-expansion/wall-defense/siegeShots.ts'
import type { RampartPlan } from '../../bases/city-expansion/wall-defense/rampartWalkway.ts'
import type { FactionId } from '../../bases/core/index.ts'

export const ARCHERS = {
  most: 8,
  /** s between two volleys, and between two archers of one */
  every: 6.5,
  ripple: 0.09,
  /** s after the first raider has come into range */
  first: 0.8,
  /** m over the ground, m/s, m/s2 */
  range: 46,
  speed: 34,
  gravity: 10,
  /** a raider this near the gate's front (m) is at the gate, and shot at first */
  gate: 12,
  /** who stands nearer the gate's middle than this (m) guards it; the others keep to the road while anybody is on it */
  inner: 10,
  /** nobody shoots with a raider on the wall this near (m) */
  pressed: 4,
  /** somebody of the garrison posted this near (m) has the gap: step aside by so much, at this pace (m/s) */
  room: 0.8,
  aside: 1.1,
  pace: 1.6,
} as const

/** Drawn, flown and struck by the raid's own shots; small beside a caster's (24 damage over 2.2 m). */
const SHOT = { source: 'troop', damage: 12, radius: 0.9, gravity: ARCHERS.gravity, size: 0.2 } as const
export const VOLLEY: Readonly<Record<FactionId, ShotSpec>> = {
  flame: { ...SHOT, faction: 'flame', look: 'ember', burn: 1.2 },
  tide: { ...SHOT, faction: 'tide', look: 'ice', slow: 1.2 },
  stone: { ...SHOT, faction: 'stone', look: 'rock', stagger: 0.2 },
  gale: { ...SHOT, faction: 'gale', look: 'crescent', knock: 2 },
}

export interface Spot { x: number; y: number; z: number; yaw: number }

/** The gaps over the gate road that the garrison's own bows leave free (`planOrder` takes two, and leaves two), nearest the
 *  gate first. */
export function postsOf(plan: Pick<RampartPlan, 'embrasures'>, most: number = ARCHERS.most): Spot[] {
  const front = plan.embrasures.filter((e) => e.side === 'front').sort((a, b) => Math.abs(a.x) - Math.abs(b.x))
  return front.filter((_, i) => i % 4 >= 2).slice(0, most).map(({ x, y, z, yaw }) => ({ x, y, z, yaw }))
}

/** What is read of a raider. */
export interface Foe { id: number; x: number; y: number; z: number; hp: number; breacher?: boolean }

/** On the ground, alive and in range. (Who has climbed the wall is the garrison's.) */
export const canReach = (a: { x: number; z: number }, f: Foe): boolean =>
  f.hp > 0 && f.y < 2.5 && Math.hypot(f.x - a.x, f.z - a.z) <= ARCHERS.range

/** The one everybody shoots at: a ram before all others, then whoever is nearest the gate, and the last one again until
 *  they fall or a ram comes. `within`: m ahead of the gate's front. */
export function markOf<F extends Foe>(foes: readonly F[], gateZ: number, within: number, last: number): F | null {
  let best: F | null = null
  let least = Infinity
  for (const f of foes) {
    const ahead = f.z - gateZ
    if (f.hp <= 0 || f.y >= 2.5 || ahead > within) continue
    const score = Math.hypot(f.x, ahead) - (f.breacher ? 1000 : 0) - (f.id === last ? 6 : 0)
    if (score < least) {
      least = score
      best = f
    }
  }
  return best
}

/** One archer's own target on the road past `beyond` (z): the nearest nobody else of this volley has, or else the nearest. */
export function pickOf<F extends Foe>(a: { x: number; z: number }, foes: readonly F[], beyond: number, taken: readonly number[]): F | null {
  let best: F | null = null
  let least = Infinity
  for (const f of foes) {
    if (f.z <= beyond || !canReach(a, f)) continue
    const score = Math.hypot(f.x - a.x, f.z - a.z) + (taken.includes(f.id) ? 1000 : 0)
    if (score < least) {
      least = score
      best = f
    }
  }
  return best
}
