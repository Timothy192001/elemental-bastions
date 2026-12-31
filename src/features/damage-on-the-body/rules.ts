// Whose a damage number is, and where it stands over them. Pure. README.md says why.

export const NUMBER = {
  /** a body this near to where a blow landed is the one it hit (m): it may be drawn a frame behind the game's own count */
  reach: 0.6,
  /** the player is known by name, so theirs may be further off */
  mine: 1.5,
  /** over the soles, at the head's height: no lower, and no higher over a giant (m) */
  low: 1.8,
  high: 2.6,
  /** a body that goes further than this in one frame was put there, or belongs to somebody else now (m) */
  jump: 3,
  /** two numbers within this time over one body stand beside each other (s), so far from the middle (px) */
  beside: 0.45,
  side: 20,
} as const

/** Where a body stands in the world, as last drawn. The same object all its life. */
export interface Spot {
  x: number
  y: number
  z: number
  /** the frame it was last seen in */
  seen: number
}

/** The body nearest to a place, no further off than `reach` and seen in this frame or the last few; `not` is left out. */
export function nearestSpot(spots: readonly Spot[], x: number, z: number, reach: number, frame: number, not: Spot | null = null): Spot | null {
  let best: Spot | null = null
  let near = reach * reach
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i]
    if (s === not || frame - s.seen > 2) continue
    const dx = s.x - x
    const dz = s.z - z
    const d = dx * dx + dz * dz
    if (d > near) continue
    near = d
    best = s
  }
  return best
}

/** How far over the soles a number stands that was put at the height `y`. */
export function heightOver(y: number, soles: number): number {
  const h = y - soles
  return h > NUMBER.low ? (h < NUMBER.high ? h : NUMBER.high) : NUMBER.low
}

/** How far aside of the middle a number goes (px) when the one before it stands at `other`. */
export function beside(other: number): number {
  return other >= 0 ? -NUMBER.side : NUMBER.side
}
