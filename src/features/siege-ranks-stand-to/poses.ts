// The figures of rules.ts as poses (pure): between the two stances the body has already, its element's guard and how it stands at
// home, with one hand or both on what it carries. Boots that are set down stay where they are.
//
// Space: x = the soldier's left, y = up, z = the way they face; metres for a leg of 0.86 m, scaled to the body's.
import { curve } from '../../game/motion-fallback.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { clamp01, mix, quatCopy, quatMix, smooth } from '../../game/motion-math.ts'
import { makeJoints, makePose, mixPose, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { feetOf, lay, type Over, type Stances } from '../siege-ranks-at-ease/poses.ts'
import { FIGURES, type FigureId } from './rules.ts'

type Feet = ReturnType<typeof feetOf>
const J = makeJoints()
/** left, right */
const HANDS = [BONE.handL, BONE.handR] as const
const wave = (u: number, times = 1, at = 0): number => Math.sin((u * times + at) * Math.PI * 2)

/** Boots part of the way from one stance to another, flat on the ground. */
function apart(a: Feet, b: Feet, k: number): Feet {
  return {
    at: a.at.map((p, s) => p.map((v, i) => mix(v, b.at[s][i], k))),
    turn: a.turn.map((q, s) => {
      const o = q.slice()
      quatMix(o, 0, q, 0, b.turn[s], 0, k)
      return o
    }),
  }
}

/** How much of the way from the guard to standing at home: the trunk, and the boots. */
const TALL = { one: [0.9, 0.5], two: [0.84, 0.3] } as const
/** Where they look, degrees to their left: at the enemy, and now and then at whoever is beside them. */
const LOOK = {
  one: curve([0, 0], [0.16, 2], [0.25, 34], [0.35, 31], [0.45, 0], [0.5, 0], [0.7, -3], [0.78, -19], [0.85, -17], [0.94, 0], [1, 0]),
  two: curve([0, 0], [0.2, -2], [0.29, -36], [0.38, -33], [0.47, 0], [0.5, 0], [0.66, 14], [0.8, 11], [0.9, 0], [1, 0]),
} as const

/** At `u` 0 and a half they stand alike, so that a soldier can begin with either. `hand`: the one that strikes and carries, 0 the right, 1 the left (`strikingHand`). */
function over(id: 'one' | 'two', u: number, hand: 0 | 1): Over {
  const breath = wave(u, 3)
  const out = hand ? 1 : -1
  const two = id === 'two'
  const w: Over = {
    side: (two ? -0.03 * out : 0) + 0.024 * wave(u),
    up: -0.012 - 0.004 * wave(u, 2),
    ahead: two ? -0.02 : 0,
    back: (two ? 2 : 3) - 1.3 * breath,
    lift: 1.3 * breath,
    turn: (two ? -5 : 4) * out + 2 * wave(u, 2, 0.1),
    nod: (two ? 2 : -1) + 1.3 * wave(u, 2, 0.3),
    look: LOOK[id](u)[0],
    elbow: two ? [0.8, -0.75, -0.1] : [0.55, -0.7, -0.55],
  }
  // (what they carry hangs from this fist: it gives a little with the weight)
  const bob = 0.006 * breath
  const main = two ? [0.13 * out, 1.14 + bob, 0.3] : [0.29 * out, 0.98 + bob, 0.24]
  const other = two ? [0.07 * out, 0.93 + bob, 0.27] : undefined
  w[hand ? 'left' : 'right'] = main
  if (other) w[hand ? 'right' : 'left'] = other
  return w
}

/** From one stance to another: the trunk goes ahead, and the boots walk over one after the other. */
function between(o: Pose, a: Pose, b: Pose, u: number, rest: RigRest): Pose {
  const from = feetOf(a, rest)
  const to = feetOf(b, rest)
  mixPose(o, a, b, smooth(clamp01(u * 1.15)))
  for (const s of [0, 1] as const) {
    const w = smooth(clamp01((u - (s ? 0.42 : 0.04)) / 0.5))
    const far = Math.hypot(to.at[s][0] - from.at[s][0], to.at[s][2] - from.at[s][2])
    for (let i = 0; i < 3; i++) from.at[s][i] = mix(from.at[s][i], to.at[s][i], w)
    from.at[s][1] += Math.sin(w * Math.PI) * Math.min(0.06, far * 0.35)
    quatMix(from.turn[s], 0, from.turn[s], 0, to.turn[s], 0, w)
  }
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) solveLeg(o, J, rest, s, from.at[s], null, from.turn[s])
  return o
}

/** Picture `i` of a figure. */
export function figurePose(o: Pose, id: FigureId, i: number, st: Stances, hand: 0 | 1): Pose {
  const { guard, calm, rest, fist } = st
  const { pictures, loop } = FIGURES[id]
  const u = i / (loop ? pictures : pictures - 1)
  if (id === 'riseOne' || id === 'riseTwo') return between(o, guard, figurePose(makePose(), id === 'riseOne' ? 'one' : 'two', 0, st, hand), u, rest)
  const [tall, near] = TALL[id]
  const base = mixPose(makePose(), guard, calm, tall)
  lay(o, base, over(id, u, hand), rest, apart(feetOf(guard, rest), feetOf(calm, rest), near))
  // (a fist sits straight on its forearm, and round a shaft the fingers are closed)
  for (const s of [0, 1] as const) if (id === 'two' || s === (hand ? 0 : 1)) quatCopy(o.rot, HANDS[s] * 4, rest.turn, HANDS[s] * 4)
  o.rot.set(fist, FINGER_START * 4)
  return o
}
