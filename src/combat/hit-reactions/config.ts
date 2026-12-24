// Hit reactions: every number in one place. Pure: no DOM, no three.js.
//
// Four tiers, the way a struck body really answers: the harder the blow, the further down the body it is taken up.
//   light    the chest and the head only (a jab: the head snaps, the guard comes back)
//   medium   the hips go too, a foot has to slide back to stay under them, the arms go out for balance
//   launch   no foot can save it: off the ground arched, down again, a bounce and a skid
//   down     off the feet and onto the back, then a kip-up or a roll over the shoulder back to the feet
import { REACT, downTime } from '../../game/react.ts'

export type Tier = 'light' | 'medium' | 'launch' | 'down'
/** What the blow was made of. The game's own fire / water / earth / air, by the names this system uses. */
export type Essence = 'flame' | 'tide' | 'stone' | 'gale'
export type GetUp = 'kipup' | 'roll'

export const ESSENCE_OF = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' } as const satisfies Record<string, Essence>

/** Seconds each reaction takes. A knockdown keeps the game's own clock (react.ts), so the body is never up before the
 *  fighter is, or after. */
export const TIME: Record<Tier, number> = { light: 0.18, medium: 0.35, launch: 0.75, down: downTime() }
export const RANK: Record<Tier, number> = { light: 0, medium: 1, launch: 2, down: 3 }

export const REACTION = {
  /** hurt.ts `hitWeight` (1 = the stagger line) from which a blow moves the feet, and from which it takes them away */
  weight: { medium: 1, launch: 1.6 },
  /** a new blow takes over from what is under way within this (s), so nothing jumps */
  takeOver: 0.05,
  /** a lighter blow than the one being answered only counts once this share of it is over */
  hold: 0.7,
  /** how fast the reaction lets go when the fighter acts again, and what is left of a flinch under a move (a share) */
  release: 0.07,
  underMove: 0.35,
  launch: { air: 0.42, bounce: 0.12, height: 0.34, hop: 0.05 },
  down: { air: 0.32, impact: 0.4, bounce: 0.14, height: 0.16, hop: 0.045 },
  /** the get-up starts here (s after the blow) and cannot be hit for `safe` s: while the feet are over the head */
  rise: { from: REACT.down.fall + REACT.down.lie, safe: 0.4 },
  /** the roll: where in the recorded back-roll the body lies on its shoulders, where the feet are under it again, where it
   *  stands (s in the clip), and the share of the get-up in which the feet are found */
  roll: { clip: 'knockback', from: 0.4, feet: 0.82, to: 1.26, share: 0.58 },
} as const

/** How each element is felt, as shares of the plain reaction. */
export interface Accent {
  lift: number
  /** the second, smaller hop off the ground */
  bounce: number
  skid: number
  /** how far the hips sink */
  sink: number
  /** whole turns about the body's own length while it is off the ground */
  spin: number
  /** the shoulders jerk away from the burn (radians), shaking `rate` times a second */
  shiver: number
  rate: number
  /** the arms are pulled in over the body (radians at the elbow) */
  guard: number
  /** the shoulders are blown round (radians) */
  turn: number
}
const PLAIN: Accent = { lift: 1, bounce: 1, skid: 1, sink: 1, spin: 0, shiver: 0, rate: 0, guard: 0, turn: 0 }
export const ACCENT: Record<Essence | 'plain', Accent> = {
  plain: PLAIN,
  // scorched: jerks away from the heat, the arms over it
  flame: { ...PLAIN, shiver: 0.07, rate: 13, guard: 0.4, turn: 0.12 },
  // pushed, not struck: a long slide, low in the hips
  tide: { ...PLAIN, lift: 0.85, skid: 1.7, sink: 1.35 },
  // a weight: hardly any height, and the ground throws it back
  stone: { ...PLAIN, lift: 0.75, bounce: 2.6, sink: 1.5, skid: 0.8 },
  // carried: high, and turned once round on the way
  gale: { ...PLAIN, lift: 1.4, bounce: 0.7, spin: 1, turn: 0.3 },
}

const DEG = Math.PI / 180
/** What a joint may do, radians. Flex: 0 = the limb dead straight. Elbows and knees never lock and never fold flat; the
 *  others limit what a reaction may ADD to the pose under it. */
export const LIMIT = {
  elbow: [8 * DEG, 142 * DEG],
  knee: [5 * DEG, 138 * DEG],
  spine: [-32 * DEG, 32 * DEG],
  side: [-22 * DEG, 22 * DEG],
  twist: [-32 * DEG, 32 * DEG],
  neck: [-30 * DEG, 30 * DEG],
  shoulder: [-55 * DEG, 55 * DEG],
} as const satisfies Record<string, readonly [number, number]>
