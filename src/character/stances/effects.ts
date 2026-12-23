// Where a stance's element is at each moment: the stones round a rooted fighter, the water round their forearms, the
// rings of wind, the embers. Only numbers (pure); visuals.ts draws them. `k`: how strong the element shows (0..1).

export const EFFECT = {
  stone: {
    count: 8,
    /** how far out, how high the ring of them hangs, how long they take one after the other (s) */
    out: [0.72, 1.02],
    high: [0.35, 1.35],
    apart: 0.055,
    /** they hang at its two sides, spread this far (radians) forward and back of straight left and right */
    spread: 0.95,
  },
  tide: { points: 26, turns: 1.75, radius: 0.088, width: 0.036, flow: 1.5 },
  gale: {
    points: 40,
    /** height over the feet (m), radius, tilt (radians), speed (rad/s), share of the circle it runs, width */
    rings: [
      { at: 'feet', y: 0.07, r: 0.52, tilt: 0.05, spin: 4.6, arc: 0.8, width: 0.05 },
      { at: 'feet', y: 0.22, r: 0.4, tilt: -0.12, spin: -5.8, arc: 0.6, width: 0.035 },
      { at: 'shoulders', y: 0.02, r: 0.46, tilt: 0.22, spin: 4, arc: 0.7, width: 0.04 },
      { at: 'shoulders', y: -0.1, r: 0.38, tilt: -0.26, spin: -5, arc: 0.55, width: 0.028 },
    ],
  },
} as const

const TAU = Math.PI * 2
const smooth = (u: number): number => {
  const k = u < 0 ? 0 : u > 1 ? 1 : u
  return k * k * (3 - 2 * k)
}
/** a number of its own for each thing, 0..1 */
export const own = (i: number, s: number): number => {
  const h = Math.sin(i * 127.1 + s * 311.7) * 43758.5453
  return h - Math.floor(h)
}

/** Stone `i`, round the fighter (its feet at 0): [x, y, z, size, turn]. Below the ground (size 0) until it is called. */
export function shardAt(i: number, t: number, k: number, out: number[]): void {
  const E = EFFECT.stone
  const late = i * E.apart
  // each one waits its turn on the way up, and they come down together
  const u = smooth((k * (1 + E.count * E.apart) - late) / 1)
  // left, right, left ...; the front stays clear, for the fighter to see and to be seen
  const step = (Math.floor(i / 2) + 0.5) / (E.count / 2)
  const a = ((i % 2 ? -1 : 1) * TAU) / 4 + ((step * 2 - 1) * 0.8 + (own(i, 1) - 0.5) * 0.4) * E.spread + Math.sin(t * 0.8 + i) * 0.06
  const r = E.out[0] + (E.out[1] - E.out[0]) * own(i, 2)
  const top = E.high[0] + (E.high[1] - E.high[0]) * own(i, 3)
  out[0] = Math.sin(a) * r
  out[1] = -0.2 + (top + 0.2) * u + Math.sin(t * 1.7 + i * 2.1) * 0.035 * u
  out[2] = Math.cos(a) * r
  out[3] = u <= 0.001 ? 0 : (0.07 + 0.075 * own(i, 4)) * Math.min(1, u * 4)
  out[4] = t * (0.35 + 0.5 * own(i, 5)) * (i % 2 ? -1 : 1) + i
}

/** A point of the water round a forearm: `u` 0..1 from the elbow to the fist: [turn round the arm, distance from it, how clear]. */
export function ribbonAt(u: number, t: number, k: number, out: number[]): void {
  const E = EFFECT.tide
  out[0] = u * E.turns * TAU - t * E.flow * TAU
  out[1] = E.radius * (0.75 + 0.35 * Math.sin(u * Math.PI)) * (1 + 0.12 * Math.sin(t * 5 + u * 9)) * (0.6 + 0.4 * k)
  // it runs out from the elbow as it gathers, thin at both ends
  out[2] = k * smooth(u / 0.18) * smooth((1 - u) / 0.14) * smooth((k * 1.4 - u) / 0.3)
}

/** A point of wind ring `i`, `u` 0..1 from its head to its tail: [x, y, z, how clear], round its own middle. */
export function ringAt(i: number, u: number, t: number, k: number, out: number[]): void {
  const R = EFFECT.gale.rings[i]
  const a = t * R.spin + i * 1.7 - Math.sign(R.spin) * u * R.arc * TAU
  // it opens as it gathers, and breathes
  const r = R.r * (0.55 + 0.45 * k) * (1 + 0.05 * Math.sin(t * 3 + i * 2 + u * 5))
  out[0] = Math.sin(a) * r
  out[2] = Math.cos(a) * r
  out[1] = R.y + Math.sin(a + i) * R.tilt * r + 0.02 * Math.sin(t * 4 + u * 11 + i)
  out[3] = k * smooth(u / 0.08) * (1 - u) ** 1.2
}
