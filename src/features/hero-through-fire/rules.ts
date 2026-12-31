// How far fire, smoke and dust make way for the hero: pure, and the same sum as the shader's in `sight.ts` (the test holds the
// two together by these numbers). Everything is seen from the camera: x to the right, y up, z towards the viewer, metres.

export const SIGHT = {
  /** what stays of a flame or billow right before the hero: some twenty lie over each other in a big fire, so it is little */
  keep: 0.05,
  /** half the width and height of what is kept clear (m at the hero's distance): shoulders and fists, soles to over the head */
  wide: 0.72,
  high: 1.12,
  /** from the chest, which is where the game looks, down to the middle of the body */
  drop: 0.32,
  /** all is there again at this many times that size: no edge to be seen */
  soft: 1.75,
  /** the way to the hero (0 the camera, 1 the hero): what burns nearer than `from` makes way, what burns behind `to` stays. A little
   *  behind them, for a blast that goes off at their feet would else stand as a white wall at their back */
  from: 1,
  to: 1.12,
} as const

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

/** What stays (`SIGHT.keep`..1) of a card at (x, y, z), the hero's chest at (hx, hy, hz), the world's up as the camera has it. */
export function stays(x: number, y: number, z: number, hx: number, hy: number, hz: number, ux: number, uy: number, on = 1): number {
  const S = SIGHT
  if (hz >= -0.3 || z >= -0.01) return 1
  // where the card's point is seen, at the hero's distance
  const k = hz / z
  const dx = x * k - hx + ux * S.drop
  const dy = y * k - hy + uy * S.drop
  const n = Math.sqrt(ux * ux + uy * uy) || 1
  // (along the body and across it, should the camera ever be tilted)
  const up = (dx * ux + dy * uy) / n
  const side = (dx * uy - dy * ux) / n
  const d = Math.sqrt((side / S.wide) ** 2 + (up / S.high) ** 2)
  const before = 1 - smooth(S.from, S.to, z / hz)
  return 1 - (1 - S.keep) * before * (1 - smooth(1, S.soft, d)) * on
}
