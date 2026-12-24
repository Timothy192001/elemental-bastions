// Where each soldier of a body stands (pure). Slots are metres from the body's middle: `z` ahead, `x` to its left hand.

export interface Slot {
  x: number
  z: number
  /** 0 is the front rank */
  rank: number
}

export type FormationId = 'parade' | 'march' | 'wedge' | 'phalanx' | 'column'

export const SPACING: Readonly<Record<FormationId, readonly [across: number, deep: number]>> = {
  parade: [1.0, 1.25], march: [0.86, 1.15], wedge: [1.0, 1.0], phalanx: [0.66, 1.3], column: [0.95, 1.25],
}

/** Ranks filled from the front, the last one centred behind the others. */
function block(n: number, files: number, [across, deep]: readonly [number, number]): Slot[] {
  const ranks = Math.ceil(n / files)
  return Array.from({ length: n }, (_, i) => {
    const rank = Math.floor(i / files), here = Math.min(files, n - rank * files)
    return { x: (i - rank * files - (here - 1) / 2) * across, z: ((ranks - 1) / 2 - rank) * deep, rank }
  })
}

export function formation(id: FormationId, n: number): Slot[] {
  if (n <= 0) return []
  const s = SPACING[id]
  if (id === 'parade') return block(n, Math.max(1, Math.min(8, Math.ceil(n / 3))), s)
  if (id === 'march') return block(n, Math.max(1, Math.min(6, Math.ceil(Math.sqrt(n * 1.3)))), s)
  if (id === 'column') return block(n, Math.max(1, Math.min(6, Math.ceil(n / 3))), s)
  if (id === 'phalanx') return block(n, Math.max(1, Math.min(9, Math.ceil(n / 2))), s)
  // The wedge: one at the point, one more in every rank behind.
  const out: Slot[] = []
  for (let rank = 0; out.length < n; rank++) {
    const here = Math.min(rank + 1, n - out.length)
    for (let i = 0; i < here; i++) out.push({ x: (i - (here - 1) / 2) * s[0], z: -rank * s[1], rank })
  }
  const mid = (out[0].z + out[n - 1].z) / 2
  for (const q of out) q.z -= mid
  return out
}

export interface Place {
  x: number
  z: number
}

/** A slot on the ground, for a body at `x, z` looking along `yaw`. */
export function placeSlot(at: Place & { yaw: number }, s: Place): Place {
  const sin = Math.sin(at.yaw), cos = Math.cos(at.yaw)
  return { x: at.x + s.x * cos + s.z * sin, z: at.z - s.x * sin + s.z * cos }
}

/** Who takes which place: nearest pairs first, so few paths cross. Gives a place's index for each of `from`. */
export function assignSlots(from: readonly Place[], to: readonly Place[]): number[] {
  const pairs: [number, number, number][] = []
  from.forEach((a, i) => to.forEach((b, j) => pairs.push([(a.x - b.x) ** 2 + (a.z - b.z) ** 2, i, j])))
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  const out = new Array<number>(from.length).fill(-1), taken = new Set<number>()
  for (const [, i, j] of pairs) {
    if (out[i] >= 0 || taken.has(j)) continue
    out[i] = j
    taken.add(j)
  }
  // Two whose paths would cross do better swapped.
  const d = (i: number, j: number): number => Math.hypot(from[i].x - to[j].x, from[i].z - to[j].z)
  for (let pass = 0; pass < 3; pass++) for (let a = 0; a < out.length; a++) for (let b = a + 1; b < out.length; b++) {
    if (out[a] < 0 || out[b] < 0) continue
    if (d(a, out[b]) + d(b, out[a]) < d(a, out[a]) + d(b, out[b]) - 1e-9) [out[a], out[b]] = [out[b], out[a]]
  }
  return out
}
