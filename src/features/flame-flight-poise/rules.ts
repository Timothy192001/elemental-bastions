// Pure: how a fighter who flies on jets holds their body, by how fast they go and how hard they pick up speed or brake.
// No three.js, no DOM.

export const POISE = {
  /** m/s ahead from which the flight's own clip, a body stretched out at some 42 degrees, has the whole body */
  cruise: 9,
  /** picking up speed throws them this much further into it, braking this much back out of it, at `full` m/s2 and more
   *  (shares of the way from hanging still to the clip) */
  push: 0.22,
  brake: 0.78,
  full: 26,
  /** how quickly the pace they pick up is felt (1/s): the game's speeds go up and down in straight lines, a body does not */
  feel: 14,
  /** the body goes after what it should do like a weight on a spring, the legs hang from it and come later:
   *  how often a second they would swing by themselves, and how soon that dies down (1 = without swinging over) */
  body: { hz: 2.3, damp: 0.7 },
  legs: { hz: 1.7, damp: 0.55 },
  /** never further than this out of the clip, back or on */
  least: -0.7,
  most: 1.3,
  /** seconds in which the body is theirs as the jets light, and given back as they go out */
  into: 0.14,
  out: 0.26,
  /** hanging still is never quite still: the trunk and the legs (degrees), how often a second */
  sway: 1.4,
  drift: 4,
  swayHz: 0.42,
  driftHz: 0.31,
  /** of what the trunk comes up, the neck takes this share out again and the head the rest: the eyes stay on the fight */
  neck: 0.45,
} as const

/** The body of somebody who hangs still on their jets, degrees: the trunk's lean ahead, and how each limb hangs, + ahead.
 *  One knee a little up, the other leg long: a stance in the air, not a soldier on parade. The arms open to the sides by
 *  `arms`: the hands press down beside the coat instead of into it. */
export const HOVER = { trunk: 5, thighs: [20, 3], shins: [-20, -26], arms: 15 } as const

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
const smooth = (v: number): number => {
  const u = clamp(v, 0, 1)
  return u * u * (3 - 2 * u)
}

/** Where between hanging still (0) and the stretched-out clip (1) the body belongs. Below 0: thrown back against its own way,
 *  feet first. `ahead`: m/s the way they face, `gain`: m/s2 the same way. */
export function wanted(ahead: number, gain: number): number {
  const a = clamp(gain / POISE.full, -1, 1)
  // (somebody who only drifts backward has nothing ahead of them to brake for)
  return smooth(ahead / POISE.cruise) + a * (a > 0 ? POISE.push : POISE.brake * smooth(Math.abs(ahead) / 2))
}

/** One step of a weight on a spring, in place: `n[at]` where it is, `n[at + 1]` how fast it goes. Cut small, so that thirty frames
 *  a second show the same as a hundred and twenty. */
export function swing(n: Float64Array, at: number, to: number, hz: number, damp: number, dt: number): void {
  const w = hz * Math.PI * 2
  const cuts = Math.ceil(dt * 240)
  const h = dt / cuts
  for (let i = 0; i < cuts; i++) {
    n[at + 1] += (w * w * (to - n[at]) - 2 * damp * w * n[at + 1]) * h
    n[at] = clamp(n[at] + n[at + 1] * h, POISE.least, POISE.most)
  }
}

/** 0..1: eased share of the body that is theirs, of a straight line `x` from 0 to 1. */
export const ease = smooth
