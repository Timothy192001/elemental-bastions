// The numbers and pure rules of what a thrown move leaves behind it. No page, no three.js. Tests: tests/thrown-wakes.vitest.ts.

/** The things of the move field that are streams: they reach from the hand to where they strike and are no throw. */
const STREAMS: ReadonlySet<string> = new Set(['jet', 'stream'])
/** Rock does not shine: a thrown one has no glow, no light and no bright line behind it. */
export const shines = (stone: boolean, kind: string): boolean => !stone || STREAMS.has(kind)

/** So many times as wide as the ribbon was, the dust behind a rock. */
export const DUST = 1.7

export const CLOSE = {
  /** seconds after whatever flew is gone until the trail's front has closed to a point */
  time: 0.05,
  /** the share of its length over which it does */
  reach: 0.45,
} as const

/** How much of a trail's width and strength is left `along` its length (0: where the thrown thing was last, 1: its oldest end),
 *  `gone` seconds after the thing itself has gone. While it still flies the trail is whole right up to it. */
export function closing(along: number, gone: number): number {
  if (gone <= 0 || along >= CLOSE.reach) return 1
  const k = along / CLOSE.reach
  return 1 - Math.min(1, gone / CLOSE.time) * (1 - k * (2 - k))
}
