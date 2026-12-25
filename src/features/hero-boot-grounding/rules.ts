// How a boot is set down on the floor (pure). The pose is never touched: what is worked out here only moves the drawn
// sole, by millimetres, and only where it all but touches the floor already.

export const SETTLE = {
  /** a sole this near the floor is set right on it; one further off than `open` is on its way and left alone (m) */
  near: 0.0075,
  open: 0.022,
  /** what is left between sole and floor, so that the two never fight over a pixel (m) */
  rest: 0.0006,
  /** the whole sole goes down, and less and less of the boot up to here (m over the sole, as it was made) */
  whole: 0.03,
  none: 0.105,
} as const

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * How far down a part of the sole goes that is `gap` over the floor (m). What is left of the gap only ever grows with the
 * gap, so a boot that is lifted never sinks on its way; and no clock is in it, so no step comes sooner or later.
 */
export function settle(gap: number): number {
  if (!(gap > SETTLE.rest)) return 0
  return (gap - SETTLE.rest) * (1 - smooth(SETTLE.near, SETTLE.open, gap))
}

/** One place under a sole: how far along it lies (0 heel .. 1 toes) and how high over the floor it is now (m). */
export interface SolePlace {
  along: number
  gap: number
}

/** How far heel and toes go down; between them the sole goes down in a straight line, and no place of it into the floor. */
export function settleSole(places: readonly SolePlace[], out: [number, number] = [0, 0]): [number, number] {
  let heel = Infinity
  let toe = Infinity
  for (const p of places) {
    if (p.along < 0.4) heel = Math.min(heel, p.gap)
    if (p.along > 0.6) toe = Math.min(toe, p.gap)
  }
  out[0] = heel === Infinity ? 0 : settle(heel)
  out[1] = toe === Infinity ? 0 : settle(toe)
  let over = 0
  for (const p of places) {
    const down = out[0] + (out[1] - out[0]) * p.along
    if (down > 0) over = Math.max(over, Math.min(down, down - (p.gap - SETTLE.rest)))
  }
  out[0] = Math.max(0, out[0] - over)
  out[1] = Math.max(0, out[1] - over)
  return out
}
