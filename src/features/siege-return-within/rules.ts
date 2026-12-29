// Where a defender who fell inside their own walls comes back to: beside their own guards, out of the enemy's reach. Pure, and
// every number of it. Metres, in whatever frame the grid of the streets is in (the base's own).
import { isClear, type Field, type InnerNav } from '../../bases/siege/inner/index.ts'

export interface Spot { x: number; z: number }
export interface Solid extends Spot { r: number }

export const WITHIN = {
  /** No enemy soldier or champion nearer than this: time to look round before the first blow. */
  foes: 12,
  /** From the middle of the squad: near enough to be with them, and not in their ranks. */
  near: 3.5,
  far: 14,
  /** Room round the hero. */
  room: 0.9,
  /** What a metre away from where they fell weighs beside a metre away from the squad. */
  fell: 0.4,
  /** Nowhere is safe: what a metre of street to the Citadel weighs beside a metre away from the nearest enemy, and how near
   *  an enemy may be at all for the place to be better than the siege's own. */
  home: 0.25,
  least: 4,
} as const

export interface Place extends Spot {
  /** The squad they came back to (its index); null: nobody near, the quietest place there is. */
  squad: number | null
}

export interface Yard {
  nav: InnerNav
  /** Walking distance to the Citadel. */
  home: Field
  foes: readonly Spot[]
  squads: readonly Spot[]
  solids: readonly Solid[]
}

function nearest(x: number, z: number, of: readonly Spot[]): number {
  let best = Infinity
  for (const o of of) best = Math.min(best, (o.x - x) ** 2 + (o.z - z) ** 2)
  return Math.sqrt(best)
}

const roomAt = (x: number, z: number, solids: readonly Solid[]): boolean => solids.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 >= (WITHIN.room + s.r) ** 2)

/**
 * The best place to get up again. Every open metre of the base is looked at once: near a squad of one's own, in its sight, with
 * the squad between it and the enemy, and of those the one nearest to where the hero fell. With no such place, the quietest near
 * the Citadel. Null: even that is no better than what the siege has.
 */
export function placeWithin(fell: Spot, y: Yard): Place | null {
  const { nav, home, foes, squads, solids } = y
  const front = squads.map((s) => nearest(s.x, s.z, foes))
  let best: Place | null = null
  let cost = Infinity
  let quiet: Place | null = null
  let calm = -Infinity
  for (let i = 0; i < nav.cost.length; i++) {
    if (nav.cost[i] === 0 || !Number.isFinite(home[i])) continue
    const x = nav.minX + (i % nav.cols) + 0.5
    const z = nav.minZ + Math.floor(i / nav.cols) + 0.5
    const foe = nearest(x, z, foes)
    if (foe < WITHIN.least) continue
    const still = Math.min(foe, 2 * WITHIN.foes) - WITHIN.home * home[i]
    if (still > calm && roomAt(x, z, solids)) {
      calm = still
      quiet = { x, z, squad: null }
    }
    if (foe < WITHIN.foes) continue
    const back = WITHIN.fell * Math.hypot(x - fell.x, z - fell.z)
    if (back >= cost) continue
    for (let k = 0; k < squads.length; k++) {
      const d = Math.hypot(squads[k].x - x, squads[k].z - z)
      if (d < WITHIN.near || d > WITHIN.far || foe < front[k] || d + back >= cost) continue
      if (!roomAt(x, z, solids) || !isClear(nav, x, z, squads[k].x, squads[k].z)) continue
      cost = d + back
      best = { x, z, squad: k }
    }
  }
  return best ?? quiet
}

export const WORDS = {
  guards: (place: string): string => `Back with your guards at the ${place}.`,
  quiet: 'Back inside your walls.',
} as const
