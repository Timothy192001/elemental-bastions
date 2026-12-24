// What an elbow or a knee can do (pure). A limb is two bones: its flex is how far the second turns from the line of the
// first, 0 = dead straight. Both bones keep their length, so a flex is the same thing as a distance from the root of the
// limb to its end: keeping that distance in range keeps the joint in range, and the hand or foot all but where it was.

export type Range = readonly [min: number, max: number]
export const clamp = (v: number, [min, max]: Range): number => (v < min ? min : v > max ? max : v)

/** The flex of a limb with bones `a` and `b` whose ends are `d` apart. */
export function flexOf(a: number, b: number, d: number): number {
  const c = (d * d - a * a - b * b) / (2 * a * b)
  return Math.acos(clamp(c, [-1, 1]))
}

/** How far apart the ends are at that flex. */
export function reachOf(a: number, b: number, flex: number): number {
  return Math.sqrt(Math.max(0, a * a + b * b + 2 * a * b * Math.cos(flex)))
}

/** The nearest distance to `d` that the joint allows. */
export function limitReach(a: number, b: number, d: number, range: Range): number {
  return clamp(d, [reachOf(a, b, range[1]), reachOf(a, b, range[0])])
}

/** Where the middle joint is with the ends `d` apart: this far along the line, this far out from it. */
export function middle(a: number, b: number, d: number): [along: number, out: number] {
  const x = (a * a - b * b + d * d) / (2 * d)
  return [x, Math.sqrt(Math.max(0, a * a - x * x))]
}
