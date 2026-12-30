// Where the works stand and how they are built: pure, no three.js. World metres; the field is toward -z, the garrison's
// soldiers stand toward +z. The places are those of the old breastworks and are never moved.
import { makeRng } from '../../bases/core/index.ts'

export const WORKS = {
  /** from one old breastwork to the next in a row; a wider step starts a new run */
  bay: 1.34,
  gap: 1.6,
  /** two baskets to a bay */
  basket: { radius: 0.345, height: 0.76, sunk: 0.1 },
  /** nothing stands higher than this over the ground: the men behind are seen as before */
  top: 1.05,
  /** nothing reaches further than this toward the field, or back toward the men (who stand 1.03 m behind) */
  front: 0.98,
  back: 0.62,
  /** of all baskets, how many have slumped */
  slumped: 0.12,
} as const

export interface Spot { x: number; y: number; z: number }
export interface Basket extends Spot { yaw: number; leanX: number; leanZ: number; wide: number; high: number; tone: number }
/** A piece of the line without a gap. */
export interface Run { x0: number; x1: number; z: number; bays: number }
export interface Line { runs: Run[]; baskets: Basket[] }

/** The places of the old breastworks, from their matrices. */
export function spotsOf(matrices: ArrayLike<number>, count: number): Spot[] {
  return Array.from({ length: count }, (_, i) => ({ x: matrices[i * 16 + 12], y: matrices[i * 16 + 13], z: matrices[i * 16 + 14] }))
}

/** Splits the places into lines across the field (one draw each), and each line into runs. */
export function lines(spots: readonly Spot[], seed: number): Line[] {
  const rows: Spot[][] = []
  for (const s of [...spots].sort((a, b) => a.z - b.z)) {
    const row = rows.at(-1)
    if (row && s.z - row[0].z < 6) row.push(s)
    else rows.push([s])
  }
  const rng = makeRng(seed ^ 0x51c7e2)
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x)
    const runs: Run[] = []
    const half = WORKS.bay / 2
    for (const s of row) {
      const run = runs.at(-1)
      if (run && Math.abs(run.z - s.z) < 0.05 && s.x - (run.x1 - half) < WORKS.gap) {
        run.x1 = s.x + half
        run.bays++
      } else runs.push({ x0: s.x - half, x1: s.x + half, z: s.z, bays: 1 })
    }
    const baskets: Basket[] = []
    for (const s of row) for (const side of [-1, 1]) {
      const slump = rng() < WORKS.slumped
      baskets.push({
        x: s.x + side * WORKS.bay / 4 + (rng() - 0.5) * 0.05, y: s.y, z: s.z + (rng() - 0.5) * 0.07,
        yaw: rng() * Math.PI * 2,
        // (a slumped one leans out over the bank)
        leanX: slump ? -0.13 - rng() * 0.1 : (rng() - 0.5) * 0.07,
        leanZ: (rng() - 0.5) * (slump ? 0.2 : 0.08),
        wide: 0.96 + rng() * 0.09, high: slump ? 0.84 + rng() * 0.08 : 0.94 + rng() * 0.12, tone: 0.78 + rng() * 0.34,
      })
    }
    return { runs, baskets }
  })
}

/** The earth across the line: z toward the men, y over the ground, and how light it is there. From behind to the field. */
export const BANK: readonly (readonly [z: number, y: number, light: number])[] = [
  [0.4, 0.56, 0.7], [0.12, 0.62, 0.85], [-0.2, 0.42, 0.4], [-0.33, 0.24, 0.5], [-0.48, 0.17, 0.85], [-0.66, 0.09, 1], [-0.9, -0.09, 0.8],
]

/** Brushwood, tied in bundles: three in a stack behind the baskets, one along their tops. */
export const BUNDLES: readonly (readonly [z: number, y: number, r: number])[] = [
  [0.47, 0.1, 0.125], [0.46, 0.33, 0.12], [0.44, 0.55, 0.115], [0.17, 0.83, 0.1],
]
