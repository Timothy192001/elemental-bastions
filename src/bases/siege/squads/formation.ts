// Who stands where (pure). The wedge and the line are src/game/squad.ts's; the column (for gates, breaches and narrow roads)
// is this folder's. A slot is metres right of and behind the leader.
import { formationSlot } from '../../../game/squad.ts'
import { SQUADS } from './config.ts'

export type Shape = 'wedge' | 'line' | 'column'

export interface Slot {
  right: number
  back: number
}
export interface Spot {
  x: number
  z: number
}

/** The slot of `rank` (0 = leader). `spread`: 0 wedge .. 1 line. `narrow`: 0 as that is .. 1 column. */
export function slotOf(rank: number, spread: number, narrow: number): Slot {
  const s = formationSlot(rank, spread)
  if (narrow <= 0 || rank <= 0) return s
  const side = rank % 2 === 1 ? 1 : -1
  // (a rank stands as far back as in a wedge)
  const back = formationSlot(rank, 0).back
  return { right: s.right + (side * SQUADS.formation.file - s.right) * narrow, back: s.back + (back - s.back) * narrow }
}

/** Where a slot is on the ground, for a formation at (x, z) facing along the unit vector (hx, hz). Same sides as `slotPoint`. */
export function slotSpot(x: number, z: number, hx: number, hz: number, slot: Slot, out: Spot): Spot {
  out.x = x - hx * slot.back + hz * slot.right
  out.z = z - hz * slot.back - hx * slot.right
  return out
}

/**
 * Which soldier takes which slot, so that they walk little and not into each other: swaps two of them as long as
 * that shortens the way. Returns, for each soldier, the index of their slot. There are as many slots as soldiers.
 */
export function assignSlots(soldiers: readonly Spot[], slots: readonly Spot[]): number[] {
  const n = soldiers.length
  const take = Array.from({ length: n }, (_, i) => i)
  // squared metres: of two ways to share out the same walk, the one where nobody goes very far
  const cost = (i: number, s: number): number => (soldiers[i].x - slots[s].x) ** 2 + (soldiers[i].z - slots[s].z) ** 2
  for (let better = true; better; ) {
    better = false
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const now = cost(i, take[i]) + cost(j, take[j])
        if (cost(i, take[j]) + cost(j, take[i]) >= now - 1e-9) continue
        const t = take[i]
        take[i] = take[j]
        take[j] = t
        better = true
      }
    }
  }
  return take
}
