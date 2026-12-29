// Which pieces a base siege's gate is made of, and where a mark on it is while the doors are drawn up. Pure; every number.

/** Of `SiegeWorld.gate` (src/bases/integration/stage3/siege-world.ts), in metres; the test holds them to what it builds.
 *  `out`: how far the middle of a piece is from the wall's own middle, toward the road. `deep`: half its thickness. */
export const GATE = {
  boards: { out: 0.5, deep: 0.25, from: -0.2 },
  bands: { out: 0.52, deep: 0.34, half: 0.17, at: [1.2, 3, 4.8] },
  /** The span over the doors: from so far under the wall's top to so far over it. */
  span: { under: 1.7, over: 0.2 },
} as const

export const MARKS = {
  /** Timber splits along its boards: a star of cracks is so many times narrower there than in stone. */
  grain: 2.4,
  /** Ice that stood before the wall's face stands so far before the doors instead (m nearer). */
  ice: 0.75,
  /** The ice on the doors has broken off by the time they are up this far, 0-1. */
  iceGone: 0.35,
  /** This share of the flames comes out of the yard's side. */
  yard: 0.45,
} as const

export interface Piece {
  /** Metres up the gate as it stands shut. */
  from: number
  to: number
  out: number
  deep: number
  /** It goes up with the doors. */
  hung: boolean
  grain: number
}

/** The gate of a wall `high` and `thick`: boards, the three bands across them, and the span, which is stone. */
export function piecesOf(high: number, thick: number): Piece[] {
  const { boards, bands, span } = GATE
  return [
    { from: boards.from, to: high - span.under, out: boards.out, deep: boards.deep, hung: true, grain: MARKS.grain },
    ...bands.at.map((y) => ({ from: y - bands.half, to: y + bands.half, out: bands.out, deep: bands.deep, hung: true, grain: MARKS.grain })),
    { from: high - span.under, to: high + span.over, out: 0, deep: thick / 2, hung: false, grain: 1 },
  ]
}

/** How much of the ice on the doors is left while they are `open` 0-1. */
export function iceLeft(open: number): number {
  return Math.max(0, Math.min(1, 1 - open / MARKS.iceGone))
}
