// How the four factions carry a blow: what the trunk, the hips and the wrists add to a move's own clip, from the coil before
// it lands to the upright guard after it. Tables of keys and nothing else: pure, no pose and no fighter in here.
//
// A move is measured by its phase: 0 the wind-up begins, 1 the blow lands, 2 the follow-through is spent, 3 back on guard.
import type { StyleId } from '../../character/terms.ts'
import { curve } from '../../game/motion-fallback.ts'
import { clamp } from '../../game/motion-math.ts'

const RAD = Math.PI / 180

/**
 * What a key says, for a blow of the left hand (the right one is its mirror picture). Degrees, and metres for a leg of 0.86 m:
 * - `coil` the chest turned so that the striking shoulder goes back, `hip` the pelvis the same way, `blade` that shoulder alone
 * - `bow` the back bent forward, `sway` the trunk tipped away from the striking side
 * - `sink` the hips down, `shift` toward the striking side, `drive` ahead
 * - `flex` / `turn` the striking wrist folded toward its palm and rolled palm down; `flex2` / `turn2` the other one
 */
export const CHANNELS = ['coil', 'hip', 'blade', 'bow', 'sway', 'sink', 'shift', 'drive', 'flex', 'turn', 'flex2', 'turn2'] as const
export type Channel = (typeof CHANNELS)[number]
type Key = readonly [phase: number, at: Partial<Record<Channel, number>>]

export interface Flourish {
  /** the longest wind-up it shows, the follow-through and the way back (s) */
  wind: number
  follow: number
  settle: number
  keys: readonly Key[]
}

export const FLOURISH: Record<StyleId, Flourish> = {
  // a sharp thrust: held back, let go all at once, a corkscrew of the fist, and off the line again
  flame: {
    wind: 0.3, follow: 0.15, settle: 0.3,
    keys: [
      [0, {}],
      [0.55, { coil: 16, hip: 10, blade: 8, bow: -3, sink: 0.015, drive: -0.025, flex: -8, turn: -28, turn2: -8 }],
      [0.8, { coil: 17, hip: 5, blade: 9, bow: -2, sink: 0.02, drive: -0.01, flex: -8, turn: -30, turn2: -8 }],
      [1, { coil: 0, hip: -2, blade: -3, bow: 5, sink: 0.02, drive: 0.025, turn: 12 }],
      [1.45, { coil: -13, hip: -6, blade: -8, bow: 7, sink: 0.018, drive: 0.03, flex: 4, turn: 24, turn2: 10 }],
      [2, { coil: -4, hip: -2, blade: -2, bow: 1, sink: 0.01, drive: 0.008, turn: 6, turn2: 4 }],
      [2.5, { coil: 1.5, hip: 0.5, bow: -1.8 }],
      [3, {}],
    ],
  },
  // a flowing arc: the weight goes over from one leg to the other and the hands trail behind it, one after the other
  tide: {
    wind: 0.45, follow: 0.3, settle: 0.38,
    keys: [
      [0, {}],
      [0.55, { coil: 14, hip: 8, blade: 5, bow: -2, sway: -5, sink: 0.012, shift: 0.03, drive: -0.012, flex: -26, turn: -18, flex2: -8 }],
      [0.8, { coil: 10, hip: 3, blade: 4, sway: -4, sink: 0.022, shift: 0.018, flex: -30, turn: -14, flex2: -16, turn2: -10 }],
      [1, { coil: 0, hip: -2, bow: 2, sink: 0.026, flex: -14, flex2: -20, turn2: -12 }],
      [1.5, { coil: -15, hip: -7, blade: -5, bow: 3, sway: 6, sink: 0.02, shift: -0.03, drive: 0.015, flex: 24, turn: 18, flex2: -4 }],
      [2, { coil: -9, hip: -4, blade: -2, bow: 1, sway: 4, sink: 0.01, shift: -0.018, drive: 0.006, flex: 12, turn: 10, flex2: 18, turn2: 12 }],
      [2.5, { coil: -1.5, bow: -1.2, sway: 0.8, shift: -0.003, flex: 1, flex2: 6, turn2: 4 }],
      [3, {}],
    ],
  },
  // a stomp that roots: up on the breath, then the whole weight down with the blow, and it stays down
  stone: {
    wind: 0.45, follow: 0.24, settle: 0.36,
    keys: [
      [0, {}],
      [0.55, { coil: 12, hip: 7, blade: 9, bow: -4, sink: -0.012, drive: -0.015, flex: -5, turn: -16, turn2: -12 }],
      [0.8, { coil: 11, hip: 3, blade: 8, bow: -3, sink: 0.004, drive: -0.008, flex: -5, turn: -16, turn2: -12 }],
      [1, { hip: -1, bow: 4, sink: 0.055, drive: 0.01, flex: 6, turn: 14, turn2: 12 }],
      [1.35, { coil: -7, hip: -3, blade: -5, bow: 6, sink: 0.07, drive: 0.012, flex: 8, turn: 18, turn2: 18 }],
      [2, { coil: -3, hip: -1, blade: -2, bow: 2, sink: 0.035, drive: 0.004, flex: 3, turn: 8, turn2: 8 }],
      [2.55, { bow: -1.5, sink: 0.004 }],
      [3, {}],
    ],
  },
  // a sweeping spiral: the turn never stops at the blow, the trunk goes round with it and the open hands draw the circle
  gale: {
    wind: 0.4, follow: 0.28, settle: 0.38,
    keys: [
      [0, {}],
      [0.3, { coil: 11, hip: 7, blade: 3, bow: -1, sway: 4, sink: 0.004, flex: 10, turn: -14, flex2: -8, turn2: 10 }],
      [0.65, { coil: 21, hip: 12, blade: 6, bow: -3, sink: 0.012, shift: 0.012, flex: -10, turn: -34, flex2: 8, turn2: 24 }],
      [1, { coil: 3, hip: -1, bow: 1, sway: -5, sink: 0.012, flex: -18, flex2: 14 }],
      [1.5, { coil: -20, hip: -11, blade: -6, bow: 2, sink: 0.006, shift: -0.012, flex: 6, turn: 34, flex2: -8, turn2: -24 }],
      [2, { coil: -14, hip: -7, blade: -3, sway: 4, flex: 16, turn: 20, flex2: -12, turn2: -14 }],
      [2.5, { coil: -3, hip: -1, bow: -1, sway: 1, flex: 5, turn: 4, flex2: -3, turn2: -3 }],
      [3, {}],
    ],
  },
}

const METRES: ReadonlySet<Channel> = new Set(['sink', 'shift', 'drive'])
const SIZE = CHANNELS.length
/** rows a phase: read once from the curves, so that a frame in a fight makes nothing new */
const ROWS = 40

const TABLE = Object.fromEntries((Object.keys(FLOURISH) as StyleId[]).map((id) => {
  const go = curve(...FLOURISH[id].keys.map(([p, at]) => [p, ...CHANNELS.map((c) => (at[c] ?? 0) * (METRES.has(c) ? 1 : RAD))]))
  const rows = new Float64Array((3 * ROWS + 1) * SIZE)
  for (let i = 0; i <= 3 * ROWS; i++) rows.set(go(i / ROWS), i * SIZE)
  return [id, rows]
})) as Record<StyleId, Float64Array>

/** The channels at a phase, in the order of CHANNELS (radians and metres), into `out`. Nothing before 0 and after 3. */
export function flourishAt(style: StyleId, phase: number, out: Float64Array): Float64Array {
  const x = clamp(phase, 0, 3) * ROWS
  const i = Math.min(3 * ROWS - 1, Math.floor(x))
  const u = x - i
  const rows = TABLE[style]
  for (let c = 0; c < SIZE; c++) out[c] = rows[i * SIZE + c] * (1 - u) + rows[(i + 1) * SIZE + c] * u
  return out
}

/** The phase `left` seconds before the blow (after it: below 0), for a wind-up of `wind` seconds. */
export function phaseOf(style: StyleId, left: number, wind: number): number {
  if (left > 0) return Math.max(0, 1 - left / wind)
  const { follow, settle } = FLOURISH[style]
  return -left <= follow ? 1 - left / follow : Math.min(3, 2 + (-left - follow) / settle)
}
