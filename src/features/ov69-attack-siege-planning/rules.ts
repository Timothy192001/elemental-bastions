// The plan of an attack before it starts: one of three roads in, one of three formations. Pure: no page, no Three. Every
// number and every word of this feature is here.
import type { FactionId } from '../../bases/core/index.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import type { LaneId } from '../../bases/siege/field/index.ts'

export type { LaneId } from '../../bases/siege/field/index.ts'
export type Formation = 'wall' | 'wedge' | 'split'

/** From the attackers' left to their right, as the panel shows them. */
export const LANES: readonly LaneId[] = ['left', 'center', 'right']
export const FORMATIONS: readonly Formation[] = ['wall', 'wedge', 'split']

export interface Staging {
  lane: LaneId
  formation: Formation
}

/**
 * What the scouts say of each road. True of every base there is: the roads and the towers' places never change, only which
 * towers stand (the test holds `fire` and `traps` against the field's own numbers).
 */
export const LANE_INFO: Readonly<Record<LaneId, { name: string; target: string; fire: 'less' | 'most'; traps: number }>> = {
  left: { name: 'High Road', target: 'Left Wall', fire: 'less', traps: 1 },
  center: { name: 'Gate Road', target: 'War Gate', fire: 'most', traps: 2 },
  right: { name: 'Low Gully', target: 'Right Wall', fire: 'less', traps: 1 },
}
export const FIRE_TEXT: Readonly<Record<'less' | 'most', string>> = { less: 'Less tower fire', most: 'Most tower fire' }

export const FORMATION_INFO: Readonly<Record<Formation, { name: string; text: string }>> = {
  wall: { name: 'Shield Wall', text: 'Close ranks, shields up to the foot of the wall. Slow and guarded.' },
  wedge: { name: 'Wedge', text: 'One squad leads, the rest at its shoulders. First to the wall.' },
  split: { name: 'Split Column', text: 'Two halves on two roads. The defenders must watch both.' },
}

/** The road a Split Column's other half takes: the neighbour, and beside the Gate Road the Gully, which a base
 *  covers last. */
export const OTHER: Readonly<Record<LaneId, LaneId>> = { left: 'center', center: 'right', right: 'center' }

export const START: Staging = { lane: 'right', formation: 'wedge' }

export const OPENING = {
  /** Seconds between two looks at the squads. */
  look: 0.3,
  /** A Shield Wall drops its shields and strikes once a squad is this near the wall (m), or this long after the start (s):
   *  before the gate a march can stand with its shields up until the time is over. */
  storm: 12,
  latest: 75,
} as const

// ---- what is chosen ----

const pick = <T extends string>(all: readonly T[], v: unknown): T | null => all.find((x) => x === v) ?? null

/** The formation that goes with the tactic just chosen at the War Gate (war-gate-tactics' ids). */
export const formationFor = (tactic: unknown): Formation | null =>
  tactic === 'charge' ? 'wedge' : tactic === 'hold' ? 'wall' : tactic === 'flank' ? 'split' : null

/** What the panel opens with: the road of the time before, and the formation the tactic asks for. `saved` may be anything. */
export function startWith(saved: unknown, tactic: unknown): Staging {
  const s = (typeof saved === 'object' && saved !== null ? saved : {}) as Partial<Record<keyof Staging, unknown>>
  return {
    lane: pick(LANES, s.lane) ?? START.lane,
    formation: formationFor(tactic) ?? pick(FORMATIONS, s.formation) ?? START.formation,
  }
}

/** The roads a plan uses, the chosen one first. */
export const roadsOf = (s: Staging): readonly LaneId[] => (s.formation === 'split' ? [s.lane, OTHER[s.lane]] : [s.lane])

/** The plan in one sentence. `warn`: something speaks against it. */
export function summary(s: Staging, faction: FactionId | null): { text: string; warn: boolean } {
  // (a gate is timber, and Stone's breach is for stone: the siege says so as well, but only once it is on)
  if (faction === 'stone' && s.lane === 'center') return { text: 'Stone cracks walls, not the timber gate. A side road is quicker.', warn: true }
  const { name, target } = LANE_INFO[s.lane]
  if (s.formation === 'split') return { text: `Half by the ${name}, half by the ${LANE_INFO[OTHER[s.lane]].name}.`, warn: false }
  return { text: `Everyone by the ${name} to the ${target}.`, warn: false }
}

// ---- in the siege ----

export interface Stand { x: number; z: number }

/** The road of squad `i`, in the order they come. */
export const laneOf = (s: Staging, i: number): LaneId => (s.formation === 'split' && i % 2 ? OTHER[s.lane] : s.lane)

const WEDGE: readonly (readonly [number, number])[] = [[0, 12], [-7, 6], [7, 6], [0, 0]]

/** Where squad `i` stands as the walk-up begins. `mouths`: x of each road at the camp; `front`: z of the camp's edge. */
export function standOf(s: Staging, i: number, mouths: Readonly<Record<LaneId, number>>, front: number): Stand {
  const x = mouths[laneOf(s, i)]
  if (s.formation === 'split') return { x, z: front + 8 - (i >> 1) * 7 }
  if (s.formation === 'wall') return { x: x + (i % 2 ? 3.6 : -3.6), z: front + 8 - (i >> 1) * 6 }
  const [aside, ahead] = WEDGE[i % WEDGE.length]
  return { x: x + aside, z: front + ahead }
}

/** What squad `i` is told, also one that comes up from the reserve. `storming`: the shields are down for good. */
export function orderOf(s: Staging, i: number, goals: Readonly<Record<LaneId, string>>, storming: boolean): Omit<CommandRequest, 'squads'> {
  const lane = laneOf(s, i)
  return s.formation === 'wall' && !storming ? { command: 'shield-march', lane } : { command: 'attack-wall', target: goals[lane] }
}
