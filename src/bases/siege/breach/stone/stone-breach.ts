// The Stone Wall-Breach: a gathered Stone squad slams the ground at a wall's foot, cracks spread over the wall with
// every slam, and once little enough of it is left it shatters. Pure: no DOM, no Three.
// The walls are reached through `BreachWalls`, so this knows nothing of how they are kept.
import { clamp } from '../../../core/index.ts'

export const STONE_BREACH = {
  /** Soldiers that must be gathered to begin and to keep going, and the most whose strength counts. */
  minSquad: 6,
  maxSquad: 10,
  /** Metres: how near the wall a soldier must stand, and how near the middle of those who do. */
  range: 6,
  gather: 4.5,
  /** Seconds: raising the arms before the first slam, then between slams. */
  windup: 0.9,
  every: 1.2,
  /** Damage of one soldier in one slam, before the wall's own multipliers and resistance. Kept low enough that the
   *  weakest wall takes two slams, so the cracks are seen. */
  damage: 60,
  /** The slam that leaves this share of the wall's health or less shatters it. */
  shatterAt: 0.25,
  /** Seconds a squad may be too few or too far before the breach is broken off. */
  grace: 0.6,
  /** Slams in a row that leave no mark before the squad gives up. */
  deadSlams: 3,
  /** Seconds until the next breach: after a wall came down, and after one that was broken off. */
  cooldown: 20,
  brokenOff: 6,
} as const

export interface BreachPoint {
  x: number
  z: number
}

/** The part of a wall a breach reads. A `WallPart` of `siege/walls` fits as it is. */
export interface BreachWall {
  readonly id: string
  readonly kind: 'wall' | 'gate'
  readonly box: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>
  /** Which way is out, toward the attackers. */
  readonly outX: number
  readonly outZ: number
  readonly maxHp: number
  readonly hp: number
}

/** The base's walls. */
export interface BreachWalls {
  wall(id: string): BreachWall | undefined
  /** One Stone blow on a wall; gives the damage really taken. */
  hit(id: string, damage: number): number
}

/** Why a breach cannot begin. */
export type BreachBlock = 'busy' | 'cooldown' | 'no-wall' | 'not-stone-work' | 'too-few' | 'too-far' | 'scattered'

export type BreachEnd =
  | 'squad' // too few soldiers left, or they walked off
  | 'called-off'
  | 'no-mark' // the wall takes no damage from it
  | 'fell' // something else brought the wall down first

export type StoneBreachEvent =
  | { type: 'start'; wall: BreachWall; x: number; z: number; crack: number }
  /** The slam at (x, z), the wall's foot nearest the squad; `crack` is how far the cracks have now spread, 0-1. */
  | { type: 'slam'; wall: BreachWall; x: number; z: number; crack: number; dealt: number; soldiers: number }
  /** The wall is down. */
  | { type: 'shatter'; wall: BreachWall; x: number; z: number }
  | { type: 'end'; wall: BreachWall; why: BreachEnd }

/** One squad's breach. Keep one per squad; it also remembers the cooldown. */
export interface StoneBreach {
  /** The wall being broken, or null. */
  wallId: string | null
  /** Seconds to the next slam while breaking a wall (for the soldiers' stomp). */
  slamIn: number
  slams: number
  /** How far the cracks have spread, 0-1. */
  crack: number
  cooldown: number
  /** Seconds the squad has been out of shape. */
  lapse: number
  dead: number
}

export const makeStoneBreach = (): StoneBreach => ({ wallId: null, slamIn: 0, slams: 0, crack: 0, cooldown: 0, lapse: 0, dead: 0 })

export interface Gathering {
  /** Soldiers near enough to the wall, and those of them who stand together. */
  near: number
  soldiers: number
  /** The wall's outer foot nearest to the ones near it. */
  x: number
  z: number
}

const distance = (w: BreachWall, p: BreachPoint): number =>
  Math.hypot(p.x - clamp(p.x, w.box.minX, w.box.maxX), p.z - clamp(p.z, w.box.minZ, w.box.maxZ))

/** Who of a squad (living soldiers only) can slam this wall now. Writes into `out` when given. */
export function gatheredAt(squad: readonly BreachPoint[], w: BreachWall, out: Gathering = { near: 0, soldiers: 0, x: 0, z: 0 }): Gathering {
  const { range, gather } = STONE_BREACH
  let mx = 0
  let mz = 0
  out.near = out.soldiers = 0
  for (const p of squad) {
    if (distance(w, p) > range) continue
    out.near++
    mx += p.x
    mz += p.z
  }
  if (out.near) {
    mx /= out.near
    mz /= out.near
    for (const p of squad) if (distance(w, p) <= range && Math.hypot(p.x - mx, p.z - mz) <= gather) out.soldiers++
  } else {
    mx = (w.box.minX + w.box.maxX) / 2
    mz = (w.box.minZ + w.box.maxZ) / 2
  }
  out.x = w.outX ? (w.outX > 0 ? w.box.maxX : w.box.minX) : clamp(mx, w.box.minX, w.box.maxX)
  out.z = w.outX ? clamp(mz, w.box.minZ, w.box.maxZ) : w.outZ > 0 ? w.box.maxZ : w.box.minZ
  return out
}

/** What stands in the way of this squad breaching this wall now, or null when it can. */
export function breachBlock(b: StoneBreach, squad: readonly BreachPoint[], walls: BreachWalls, wallId: string): BreachBlock | null {
  if (b.wallId !== null) return 'busy'
  if (b.cooldown > 0) return 'cooldown'
  const w = walls.wall(wallId)
  if (!w || w.hp <= 0) return 'no-wall'
  // a gate is timber
  if (w.kind !== 'wall') return 'not-stone-work'
  if (squad.length < STONE_BREACH.minSquad) return 'too-few'
  const g = gatheredAt(squad, w)
  if (g.near < STONE_BREACH.minSquad) return 'too-far'
  return g.soldiers < STONE_BREACH.minSquad ? 'scattered' : null
}

/** How far the cracks have spread over a wall with this much health left: 1 when the next blow shatters it. */
export const crackShare = (hp: number, maxHp: number): number => clamp((1 - hp / maxHp) / (1 - STONE_BREACH.shatterAt), 0, 1)

/** One slam's damage from this many soldiers. */
export const slamDamage = (soldiers: number): number => STONE_BREACH.damage * Math.min(STONE_BREACH.maxSquad, soldiers)

/** Begins a breach. An empty list means it could not (`breachBlock` says why). */
export function startStoneBreach(b: StoneBreach, squad: readonly BreachPoint[], walls: BreachWalls, wallId: string): StoneBreachEvent[] {
  const wall = walls.wall(wallId)
  if (!wall || breachBlock(b, squad, walls, wallId)) return []
  b.wallId = wallId
  b.slamIn = STONE_BREACH.windup
  b.slams = b.lapse = b.dead = 0
  b.crack = crackShare(wall.hp, wall.maxHp)
  const at = gatheredAt(squad, wall)
  return [{ type: 'start', wall, x: at.x, z: at.z, crack: b.crack }]
}

function finish(b: StoneBreach, cooldown: number): void {
  b.wallId = null
  b.slamIn = b.lapse = 0
  b.cooldown = cooldown
}

/** Breaks a breach off: the squad was ordered away or thrown off its feet. The wall keeps its damage. */
export function stopStoneBreach(b: StoneBreach, walls: BreachWalls, why: BreachEnd = 'called-off'): StoneBreachEvent[] {
  if (b.wallId === null) return []
  const wall = walls.wall(b.wallId)
  finish(b, STONE_BREACH.brokenOff)
  return wall ? [{ type: 'end', wall, why }] : []
}

const NONE: readonly StoneBreachEvent[] = []
const at: Gathering = { near: 0, soldiers: 0, x: 0, z: 0 }

/** One tick: `squad` is where its living soldiers stand now. */
export function stepStoneBreach(b: StoneBreach, squad: readonly BreachPoint[], walls: BreachWalls, dt: number): readonly StoneBreachEvent[] {
  if (!(dt > 0)) return NONE
  if (b.wallId === null) {
    b.cooldown = Math.max(0, b.cooldown - dt)
    return NONE
  }
  const wall = walls.wall(b.wallId)
  if (!wall || wall.hp <= 0) return stopStoneBreach(b, walls, 'fell')
  gatheredAt(squad, wall, at)
  if (at.soldiers < STONE_BREACH.minSquad) {
    // the arms stay up while the squad closes ranks
    b.lapse += dt
    return b.lapse > STONE_BREACH.grace ? stopStoneBreach(b, walls, 'squad') : NONE
  }
  b.lapse = 0
  b.slamIn -= dt
  if (b.slamIn > 0) return NONE
  const events: StoneBreachEvent[] = []
  // a long tick may hold several slams; the small slack keeps the count the same at any frame rate
  while (b.slamIn <= 1e-9) {
    b.slamIn += STONE_BREACH.every
    b.slams++
    const dealt = walls.hit(wall.id, slamDamage(at.soldiers))
    const { hp, maxHp } = walls.wall(wall.id) ?? { hp: 0, maxHp: 1 }
    b.crack = crackShare(hp, maxHp)
    b.dead = dealt > 0 ? 0 : b.dead + 1
    events.push({ type: 'slam', wall, x: at.x, z: at.z, crack: b.crack, dealt, soldiers: at.soldiers })
    // far more than any wall has left, whatever its multipliers and resistance make of it
    if (dealt > 0 && hp > 0 && b.crack >= 1) walls.hit(wall.id, maxHp * 1000)
    if ((walls.wall(wall.id)?.hp ?? 0) <= 0) {
      events.push({ type: 'shatter', wall, x: at.x, z: at.z })
      finish(b, STONE_BREACH.cooldown)
      return events
    }
    if (b.dead >= STONE_BREACH.deadSlams) {
      events.push(...stopStoneBreach(b, walls, 'no-mark'))
      return events
    }
  }
  return events
}
