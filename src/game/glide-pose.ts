// Air's glide (Tim, 23 Dec: "glides flat in the air"): the body lies on the wind, chest a little up into it, arms swept
// out and back like wings, knees softly bent. Pure: no DOM, no three.js.
//
// captain.ts poses the limbs (GLIDE.limbs, in the figure's own upright space) and then turns the whole body forward about
// the hips by `glidePitch`, so "up" along the body becomes "ahead", its front faces the ground and its back the sky.
// How it flies is move.ts FLIGHT.air; the streams of air round it are wind-lines.ts WING.

export const GLIDE = {
  /** how far forward the body turns (radians; a quarter turn would be dead level): hanging still, and at `fast` m/s */
  hover: 1.2,
  flat: 1.42,
  fast: 9,
  /** climbing raises the chest, sinking lowers it: radians per m/s, at most so much */
  perVy: 0.035,
  mostVy: 0.24,
  /** seconds (about) the body takes to lie down, to stand up again in the air, and to stand up on the ground */
  enter: 0.34,
  leave: 0.18,
  touch: 0.12,
  /** nearing the ground it stands up by itself: from `from` m over it, upright at `to` m */
  flare: { from: 1.7, to: 0.35 },
  /** the roll into a turn: radians per rad/s of turning at full speed, at most so much (17 degrees) */
  bankPer: 0.16,
  bankMax: 0.3,
  /** the arm on the inside of a turn dips, the other rises (radians at full roll) */
  wing: 0.16,
  /** the head tips back on the neck so the eyes look where they fly (radians) */
  head: 0.5,
  /** the limbs give in the wind: how much (as a share of their length), how often a second */
  flutter: 0.035,
  flutterHz: 1.7,
} as const

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x)
const smooth = (x: number): number => {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}

/** The back from the hips to the head: the joints, where each ends, and which way it points (as the limbs do): a long line,
 *  the chest lifting a little off it and the neck more. Set outright, for the clip under it stoops. */
export const GLIDE_BACK = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01'] as const
export const GLIDE_BACK_ENDS = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'] as const
export const GLIDE_BACK_WAYS = new Float64Array([0, 1, 0.02, 0, 0.999, -0.045, 0, 0.99, -0.14, 0, 0.971, -0.24, 0, 0.84, -0.543])

/** The limbs the glide sets (the feet stay the clip's), and where each ends. */
export const GLIDE_LIMBS = ['upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r'] as const
export const GLIDE_ENDS = ['lowerarm_l', 'hand_l', 'lowerarm_r', 'hand_r', 'calf_l', 'foot_l', 'calf_r', 'foot_r'] as const

/** Which way each of GLIDE_LIMBS points from its joint (left +X, toward the head +Y, out of the chest +Z). */
const LIMBS: readonly (readonly [number, number, number])[] = [
  [0.86, -0.46, -0.06], [0.74, -0.66, 0.02],
  [-0.86, -0.46, -0.06], [-0.74, -0.66, 0.02],
  [0.15, -0.97, 0.16], [0.09, -0.88, -0.46],
  [-0.17, -0.98, 0.04], [-0.1, -0.93, -0.34],
]

/** The limbs at second `t`, rolled by `bank` (as `glideBank`): a unit vector for each, x y z after one another. */
export function glideLimbs(t: number, bank: number, out: Float64Array): Float64Array {
  for (let i = 0; i < GLIDE_LIMBS.length; i++) {
    let [x, y, z] = LIMBS[i]
    const arm = i < 4
    const left = i % 4 < 2
    const w = Math.sin(t * Math.PI * 2 * GLIDE.flutterHz + i * 1.9) * GLIDE.flutter
    // (out of the chest is down: a wing that dips goes +Z)
    z += w + (arm ? (left ? -1 : 1) * GLIDE.wing * (bank / GLIDE.bankMax) : 0)
    if (arm) y += w * 0.5
    const l = Math.hypot(x, y, z)
    out[i * 3] = x / l
    out[i * 3 + 1] = y / l
    out[i * 3 + 2] = z / l
  }
  return out
}

/** How much of the flat body there is this near the ground (0 upright .. 1 flat): it stands up before it lands. */
export function glideFlare(height: number, vy: number): number {
  // (on the way up off the ground there is nothing to land on)
  if (vy > 0.5) return 1
  return smooth((height - GLIDE.flare.to) / (GLIDE.flare.from - GLIDE.flare.to))
}

/** How far forward a body with all of the glide's pose is turned (radians). */
export function glidePitch(speed: number, vy: number): number {
  return GLIDE.hover + (GLIDE.flat - GLIDE.hover) * smooth(speed / GLIDE.fast) - clamp(vy * GLIDE.perVy, -GLIDE.mostVy / 3, GLIDE.mostVy)
}

/** The roll (radians, + = right side down) for a turning rate (rad/s, + = to the right). */
export function glideBank(turnRate: number, speed: number): number {
  return clamp(turnRate * GLIDE.bankPer * Math.min(1, Math.max(0, speed) / GLIDE.fast), -GLIDE.bankMax, GLIDE.bankMax)
}
