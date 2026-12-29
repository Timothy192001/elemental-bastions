// What a siege's traps are made of on the ground (pure): the stones and shards round each, how they come up and go down
// again, and how much fire a pit lets go. When a trap goes off, whom it hurts and how far it reaches is the siege's own
// (`src/bases/siege/defense/traps/`), and nothing here is ever read by it.
import { makeRng } from '../../bases/core/index.ts'
import { TRAPS, TRAP_KINDS, type TrapKind } from '../../bases/siege/defense/traps/index.ts'

export const LOOK = {
  /** Traps drawn at once: as many as the siege draws itself. */
  slots: 12,
  /** The ground's own mesh under one trap: rings and spokes, and how far past the trap's reach it goes. */
  rings: 7,
  spokes: 28,
  over: 1.3,
  /** m over the drawn ground */
  lift: 0.045,
  /** Seconds a stone takes to come up, how far it overshoots, and the longest one waits for the first. */
  rise: 0.16,
  past: 0.14,
  late: 0.1,
  /** Tongues of flame a second over an open pit, and rolls of smoke. */
  flames: 17,
  smoke: 2.2,
  /** Ribbons of air a second over a mine that went off, and for how long. */
  coils: 26,
  whirls: 1.6,
  /** Of its speed, what the ground's own movement keeps with Reduce motion. */
  calm: 0.25,
} as const

/** A stone or a shard: where it stands (m from the middle), how it leans outward (rad), its turn, how wide and high. */
export interface Piece {
  x: number
  z: number
  lean: number
  out: number
  turn: number
  wide: number
  high: number
  /** seconds after the first */
  late: number
}

const TAU = Math.PI * 2
/** Per ring: how many, how far out (of the reach), how high, how wide, how far they lean. Two numbers: from, to. */
interface Ring { n: number; at: readonly [number, number]; high: readonly [number, number]; wide: readonly [number, number]; lean: readonly [number, number] }

const RINGS: Readonly<Record<TrapKind, readonly Ring[]>> = {
  // broken paving heaved up round the edge of the pit
  'lava-pit': [{ n: 15, at: [0.97, 1.1], high: [0.22, 0.46], wide: [0.24, 0.42], lean: [0.5, 1.0] }],
  // a clump of tall ones, a ring that leans out, rubble at the foot
  'stone-spikes': [
    { n: 3, at: [0.05, 0.2], high: [1.5, 1.95], wide: [0.3, 0.42], lean: [0.02, 0.16] },
    { n: 7, at: [0.42, 0.66], high: [0.85, 1.35], wide: [0.24, 0.36], lean: [0.28, 0.5] },
    { n: 10, at: [0.78, 1.04], high: [0.2, 0.42], wide: [0.16, 0.3], lean: [0.6, 1.15] },
  ],
  // shards as they stand on a frozen pool: low, in bunches, open in the middle, where whoever is caught stands
  'frost-snare': [
    { n: 7, at: [0.3, 0.46], high: [0.4, 0.8], wide: [0.12, 0.19], lean: [0.25, 0.6] },
    { n: 15, at: [0.62, 0.98], high: [0.5, 1.2], wide: [0.15, 0.27], lean: [0.3, 0.7] },
  ],
  'wind-mine': [],
}

/** The most pieces of one trap. */
export const PIECES = Math.max(...TRAP_KINDS.map((k) => RINGS[k].reduce((n, r) => n + r.n, 0)))
/** Which of them are ice; the rest is rock. */
export const isIce = (kind: TrapKind): boolean => kind === 'frost-snare'

/** The same trap always gets the same stones. */
export function layPieces(kind: TrapKind, seed: number): Piece[] {
  const rng = makeRng(Math.round(seed) >>> 0)
  const reach = TRAPS[kind].radius
  const pick = ([a, b]: readonly [number, number]): number => a + (b - a) * rng()
  const out: Piece[] = []
  for (const r of RINGS[kind]) {
    const first = rng() * TAU
    for (let i = 0; i < r.n; i++) {
      const a = first + ((i + (rng() - 0.5) * 0.7) / r.n) * TAU
      const d = pick(r.at) * reach
      out.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, lean: pick(r.lean), out: a + (rng() - 0.5) * 0.6, turn: rng() * TAU, wide: pick(r.wide), high: pick(r.high), late: Math.min(1, d / reach) * LOOK.late * (0.5 + 0.5 * rng()) })
    }
  }
  return out
}

/** How far up a piece is, `t` seconds after the trap went off: 0 under the ground, a little past 1, then 1. */
export function riseAt(t: number, late: number): number {
  const u = (t - late) / LOOK.rise
  if (u <= 0) return 0
  if (u >= 2) return 1
  if (u < 1) return (1 + LOOK.past) * (1 - (1 - u) * (1 - u))
  const v = u - 1
  return 1 + LOOK.past * (1 - v * v * (3 - 2 * v))
}

/** Seconds after which nothing of a trap's pieces moves any more. */
export const RISEN = LOOK.late + LOOK.rise * 2

/** Whole ones due now; what is left over waits in the caller's number. */
export function due(owed: number): number {
  return owed >= 1 ? Math.floor(owed) : 0
}
