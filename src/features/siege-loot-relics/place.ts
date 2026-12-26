// Where the eight pedestals stand (pure): at the foot of the gate wall, four on either side of the War Gate, off the way
// in and in sight of whoever walks up to it. What Attack brings home is on the one side, what Defend brings on the other.
// The test holds the places against everything solid in the four starter bases.
import type { PolyCollider } from '../../bases/walker/index.ts'
import { RELICS, type Deed, type Relic } from './rules.ts'

export interface Place { readonly relic: Relic; readonly x: number; readonly z: number }

/** Metres. `z`: before the wall (its foot is at 39.5) and before what the army camp stacks against it. */
export const ROW = { first: 13.6, step: 2, z: 36.5 } as const
const SIDE: Readonly<Record<Deed, 1 | -1>> = { attack: 1, defend: -1 }

/** Half a pedestal's foot, and what is solid with a relic on it (m). */
export const FOOT = 0.52
export const HEIGHT = 2.1
/** The top of the pedestal: a relic's own ground. */
export const TOP = 1.3

const seen: Record<Deed, number> = { attack: 0, defend: 0 }
export const PLACES: readonly Place[] = RELICS.map((relic) => ({ relic, x: SIDE[relic.deed] * (ROW.first + ROW.step * seen[relic.deed]++), z: ROW.z }))

export const solids = (): PolyCollider[] => PLACES.map(({ x, z }) => ({
  kind: 'poly', height: HEIGHT,
  points: Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    return [x + Math.sin(a) * FOOT, z + Math.cos(a) * FOOT] as const
  }),
}))
