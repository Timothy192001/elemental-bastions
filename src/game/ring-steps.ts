// How a cool-down's ring runs down on a move's button (pure).

/**
 * In how many steps the ring runs down over a cool-down of `seconds`: eight a second, for finer cannot be seen and every
 * step writes to the page; never so few that a short one jumps, never more than 60.
 */
export function ringSteps(seconds: number): number {
  return Math.max(10, Math.min(60, Math.round(seconds * 8)))
}
