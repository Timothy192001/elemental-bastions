// The three tactics and the three waves (pure: no page, no Three). Every number of this feature is here.
import type { FactionId } from '../../bases/core/index.ts'
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import type { LaneId } from '../../bases/siege/field/index.ts'
import type { InnerZoneId } from '../../bases/siege/inner/index.ts'
import type { StanceId } from '../../bases/war-gate/index.ts'

export type Tactic = 'charge' | 'hold' | 'flank'
export type Side = 'attack' | 'defend'
export const TACTICS: readonly Tactic[] = ['charge', 'hold', 'flank']

export const TACTIC_INFO: Readonly<Record<Tactic, { name: string; colour: string; does: Readonly<Record<Side, string>>; call: Readonly<Record<Side, string>> }>> = {
  charge: {
    name: 'All-Out Charge', colour: '#ff8a5c',
    does: { attack: 'One wedge, straight at the wall', defend: 'Out of the gate, meet them in the field' },
    call: { attack: 'Everyone at one point of the wall!', defend: 'Gate open. Meet them in the field!' },
  },
  hold: {
    name: 'Hold the Line', colour: '#8cc8f2',
    does: { attack: 'Close ranks, shields up, one road', defend: 'Crews at the cannons, bows on the wall' },
    call: { attack: 'Shields up. We go as one!', defend: 'To the wall. Nobody passes!' },
  },
  flank: {
    name: 'Flank Assault', colour: '#b9d982',
    does: { attack: 'Two halves, left and right at once', defend: 'Two ambushes beside the road, bows on the wall' },
    call: { attack: 'Split up. Both sides at once!', defend: 'Lie in wait, then strike their backs!' },
  },
}

/** What `localStorage` may say: anything else is no tactic. */
export const tacticOf = (v: unknown): Tactic | null => (TACTICS.includes(v as Tactic) ? (v as Tactic) : null)

// ---- the raid on the walkable base ("Defend") -------------------------------------------------------------------------

/** What is laid over `RAID` while this feature is on: three waves that each bring more than the one before. */
export const RAID_WAVES = {
  waves: 3,
  men: 14,
  more: 10,
  rams: [0, 1, 2] as readonly number[],
  muster: 10,
  rest: 15,
} as const

/** The order each tactic opens a raid with. */
export const RAID_ORDER: Readonly<Record<Tactic, SoldierOrder>> = { charge: 'forward-sally', hold: 'man-cannons', flank: 'focus-breachers' }

/** What the raid's countdown is set to once a tactic is chosen: the scouts' report, which would hold the raid to advise an
 *  order, sees that somebody has decided already and leaves (it goes when the clock jumps by more than a second). */
export const OPENING = RAID_WAVES.muster - 2

/** The two ambushes of a raid's flank: m from the middle of the gate road and ahead of the gate. */
export const AMBUSH = {
  /** out of sight: a raider turns on whoever is within 9 m, and their ranks are 18 m wide */
  aside: 21,
  ahead: 22,
  /** they spring once a raider is this near the gate, and strike there */
  spring: 9,
  near: 5,
  strike: 7,
  /** a spear with less health than `hurt` falls back through the gate and returns at `fit` (it mends behind the walls) */
  hurt: 38,
  fit: 85,
  /** seconds between two looks */
  every: 0.25,
} as const

/** Where one of an ambush stands: two files beside the road, facing it. `way` -1 / 1, `i` its place. */
export function ambushSpot(way: number, i: number, gate: number, sprung: boolean): { x: number; z: number; yaw: number } {
  const x = way * ((sprung ? AMBUSH.near : AMBUSH.aside) + (i % 2) * 1.5)
  const z = gate + (sprung ? AMBUSH.strike : AMBUSH.ahead) + (i >> 1) * 1.6
  return { x, z, yaw: (-way * Math.PI) / 2 }
}

// ---- the base siege ---------------------------------------------------------------------------------------------------

export interface Stand { x: number; z: number }

/** Where the squads of an attack stand as the walk-up begins. `front`: z of the camp's edge towards the wall. */
export function attackStand(t: Tactic, i: number, n: number, front: number): Stand {
  const mid = (n - 1) / 2
  const off = i - mid
  // a wedge: the middle ahead, the rest behind its shoulders
  if (t === 'charge') return { x: off * 7, z: front + 10 - Math.abs(off) * 4 }
  // a block two squads wide
  if (t === 'hold') return { x: (i % 2 ? 1 : -1) * (n === 1 ? 0 : 3.4), z: front + 6 - (i >> 1) * 6 }
  // two halves, as far apart as the camp is wide
  const way = i % 2 ? 1 : -1
  return { x: way * 27, z: front + 2 - (i >> 1) * 6 }
}

/** The weak roads: Stone's breach is for stone, and the gate is timber. */
const STONE_ROAD: LaneId = 'right'

/** What squad `i` is told outside the walls. The same for one that comes up from the reserve. */
export function attackOrder(t: Tactic, i: number, faction: FactionId, goals: Readonly<Record<LaneId, string>>): Omit<CommandRequest, 'squads'> {
  const road: LaneId = faction === 'stone' ? STONE_ROAD : 'center'
  if (t === 'charge') return { command: 'attack-wall', target: goals[road] }
  if (t === 'hold') return { command: 'shield-march', lane: road }
  return { command: i % 2 ? 'flank-right' : 'flank-left' }
}

/** Where a squad goes inside the walls. */
export function insideOrder(t: Tactic, i: number, taken: ReadonlySet<InnerZoneId>): InnerZoneId | 'auto' {
  if (t === 'charge') return 'auto'
  if (t === 'hold') return taken.has('gate-court') ? 'auto' : 'gate-court'
  // one half cuts off the relief on its way, the other goes on
  return i % 2 && !taken.has('barracks') ? 'barracks' : 'auto'
}

export const DEFEND_STANCE: Readonly<Record<Tactic, StanceId>> = { charge: 'sally', hold: 'lockdown', flank: 'lockdown' }

/** Where squad `i` of a defense waits, from the middle of the wall's back: shoulder to shoulder behind the gate for the
 *  sally, spread along the wall for the others. From there the stance itself sends them to where the enemy comes. */
export const defendStand = (t: Tactic, i: number, n: number): { x: number; back: number } =>
  t === 'charge' ? { x: (i - (n - 1) / 2) * 5, back: 9 } : { x: (i - (n - 1) / 2) * 13.6, back: 5 }

/** When one squad of a defense's flank goes out and falls on their backs: this share of the enemy's squads is this near the
 *  wall's foot (m), and no more than so many of its soldiers are left (share). */
export const ROUND = { near: 16, share: 0.5, left: 0.7 } as const

/** Soldiers that a siege's second and third wave bring on top: the enemy's relief of an attack. */
export const SIEGE_WAVES = { waves: 3, relief: [0, 2, 4] as readonly number[], close: 4 } as const

export interface SiegeNow { stage: 'outer' | 'inner' | 'closed'; plaza: boolean }
/** The wall, the Plaza, the Citadel: 1 to 3; 0 before the siege. A breach that is just being made is still the wall's. */
export const siegeWave = (s: SiegeNow, was: number): number => (s.stage === 'outer' ? 1 : s.stage === 'inner' ? (s.plaza ? 3 : 2) : was)

export const WAVE_NAMES: Readonly<Record<Side, readonly string[]>> = {
  attack: ['Break the wall', 'Take the Plaza', 'Storm the Citadel'],
  defend: ['Hold the wall', 'Hold the Plaza', 'Last stand at the Citadel'],
}

export type Verdict = 'victory' | 'defeat'
/** The line under the last word of a fight. */
export function verdictLine(v: Verdict, side: Side, wave: number, waves: number): string {
  const n = Math.max(1, Math.min(waves, wave))
  if (v === 'victory') return side === 'attack' || n === waves ? `All ${waves} waves won` : `Stopped in wave ${n} of ${waves}`
  return `Lost in wave ${n} of ${waves}`
}
