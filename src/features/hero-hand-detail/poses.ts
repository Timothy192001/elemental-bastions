// What the hero's hands do (pure): resting fingers at ease and on the walk, a tight fist for blows and Block, open fingers
// while an element is worked. `HandMind` picks the state and eases the joints; hands.ts puts them on the bones through the
// game's own `HandRig`. Curls are radians, as in src/game/hand-pose.ts.
import type { FactionId } from '../../bases/core/index.ts'
import { FINGERS, SHAPES, blendCurls, copyCurls, type FingerCurl, type HandCurls, type ThumbCurl } from '../../game/hand-pose.ts'

/** 'game': whatever the game does with them (gliding, floored, tumbling) */
export type HandState = 'rest' | 'walk' | 'run' | 'ready' | 'fist' | 'cast' | 'game'

/** What is known of the hero at one moment (`CaptainState`, read by hands.ts). */
export interface HandMoment {
  alive: boolean
  /** m/s over the ground */
  speed: number
  blocking: boolean
  /** a blow of the combo is on its way */
  striking: boolean
  /** gathering a charge */
  charging: boolean
  /** the clip of the move under way, '' = none */
  move: string
  /** in the air on an element, rolling, floored, stunned: the game's own hands */
  carried: boolean
  /** m to the nearest foe */
  foe: number
}

const f = (c1: number, c2: number, c3: number, spread = 0): FingerCurl => ({ c1, c2, c3, spread })
const shape = (index: FingerCurl, middle: FingerCurl, ring: FingerCurl, pinky: FingerCurl, thumb: ThumbCurl): HandCurls =>
  ({ fingers: { index, middle, ring, pinky }, thumb })

/** The little finger always hangs a little further in than the first: that cascade is what makes a hand look at rest. */
export const POSES: Readonly<Record<'rest' | 'walk' | 'run' | 'ready', HandCurls>> = {
  rest: shape(f(0.2, 0.36, 0.2, 0.05), f(0.3, 0.45, 0.25, 0.01), f(0.38, 0.52, 0.29, -0.02), f(0.44, 0.58, 0.32, -0.06), { c1: -0.12, c2: 0.3, c3: 0.22, oppose: 0.16 }),
  walk: shape(f(0.3, 0.46, 0.26, 0.03), f(0.4, 0.56, 0.31), f(0.48, 0.63, 0.35, -0.02), f(0.54, 0.69, 0.38, -0.05), { c1: -0.15, c2: 0.36, c3: 0.27, oppose: 0.14 }),
  run: shape(f(0.68, 0.88, 0.48), f(0.78, 0.98, 0.54), f(0.86, 1.04, 0.58), f(0.94, 1.08, 0.62, -0.03), { c1: -0.33, c2: 0.66, c3: 0.48, oppose: 0.06 }),
  ready: shape(f(0.48, 0.66, 0.36, 0.03), f(0.6, 0.76, 0.42), f(0.7, 0.84, 0.46, -0.02), f(0.78, 0.9, 0.5, -0.04), { c1: -0.24, c2: 0.48, c3: 0.35, oppose: 0.1 }),
}

/** Open hands, each faction in its own way. */
export const CASTS: Readonly<Record<FactionId, HandCurls>> = {
  // taut and hooked at the tips, as if round something hot
  flame: shape(f(-0.06, 0.34, 0.26, 0.17), f(0.0, 0.4, 0.3, 0.05), f(0.04, 0.44, 0.32, -0.08), f(0.02, 0.46, 0.34, -0.21), { c1: 0.08, c2: 0.2, c3: 0.22, oppose: 0.02 }),
  // a soft cascade: the first finger leads, the others trail
  tide: shape(f(-0.12, 0.08, 0.05, 0.1), f(0.02, 0.18, 0.1, 0.03), f(0.14, 0.28, 0.15, -0.04), f(0.2, 0.34, 0.18, -0.12), { c1: 0.02, c2: 0.14, c3: 0.1, oppose: 0.12 }),
  // broad and braced, every finger apart
  stone: shape(f(0.06, 0.2, 0.14, 0.2), f(0.08, 0.24, 0.16, 0.06), f(0.1, 0.26, 0.17, -0.09), f(0.1, 0.28, 0.18, -0.24), { c1: 0.12, c2: 0.16, c3: 0.14, oppose: -0.04 }),
  // long and light, bent back a little at the knuckles
  gale: shape(f(-0.16, 0.05, 0.03, 0.12), f(-0.13, 0.07, 0.04, 0.03), f(-0.07, 0.11, 0.06, -0.05), f(-0.02, 0.15, 0.08, -0.15), { c1: 0.08, c2: 0.06, c3: 0.05, oppose: 0.05 }),
}

export const HAND = {
  /** m/s: from here on it is a walk, and a run */
  walk: 0.3,
  run: 4.2,
  /** m: with a foe this near the hands are not at ease */
  near: 9,
  /** s a fist, and an open hand, stays after what asked for it */
  hold: { fist: 0.28, cast: 0.22 },
  /** how fast the fingers get there (1/s): a fist snaps shut, a hand at rest takes its time */
  ease: { rest: 6, walk: 7, run: 9, ready: 9, fist: 26, cast: 17, game: 12 } satisfies Record<HandState, number>,
  /** rad the fingers drift at rest, and play while an element is worked */
  drift: { rest: 0.035, cast: 0.07 },
} as const

// Blows that land with the knuckles, or with a foot while the fists are up: opened fingers would break on them.
const KNUCKLES = /jab|gauntlet|kick|punch|cross|hook|hammer|uppercut|knock|break.?free|roundhouse|crescent|axe|heel|\bsnap|double/i
// The hands only keep the balance.
const BALANCE = /ride|surf|dodge|dash|roll|flip|leap/i

/** The hands of a move, by its clip. */
export const moveHand = (clip: string): 'fist' | 'cast' | 'ready' => (KNUCKLES.test(clip) ? 'fist' : BALANCE.test(clip) ? 'ready' : 'cast')

/** What the hands should do now. */
export function pickHand(m: HandMoment): HandState {
  if (!m.alive) return 'game'
  if (m.striking || m.blocking) return 'fist'
  if (m.move) return moveHand(m.move)
  if (m.carried) return 'game'
  if (m.charging) return 'cast'
  if (m.speed > HAND.run) return 'run'
  if (m.foe < HAND.near) return 'ready'
  return m.speed > HAND.walk ? 'walk' : 'rest'
}

/** One hero's hands over time. `cur` is what the bones get, by `weight` over the game's own. */
export class HandMind {
  state: HandState = 'rest'
  /** 0 = open, 1 = clenched: the skin over the knuckles pales with it (skin.ts) */
  clench = 0
  weight = 0
  readonly cur: readonly [left: HandCurls, right: HandCurls] = [copyCurls(POSES.rest), copyCurls(POSES.rest)]
  private readonly want = copyCurls(POSES.rest)
  private held = 0
  private t = 0

  /** `fists`: the closed hand as it was fitted to this body, left and right. */
  step(dt: number, m: HandMoment, faction: FactionId, fists: readonly [HandCurls, HandCurls]): void {
    if (!(dt > 0)) return
    this.t += dt
    this.held -= dt
    const next = pickHand(m)
    const urgent = next === 'fist' || next === 'cast' || next === 'game'
    if (urgent || this.held <= 0) this.state = next
    if (next === 'fist' || next === 'cast') this.held = HAND.hold[next]
    const { state } = this
    const k = 1 - Math.exp(-HAND.ease[state] * dt)
    this.weight += ((state === 'game' ? 0 : 1) - this.weight) * k
    this.clench += ((state === 'fist' ? 1 : 0) - this.clench) * k
    if (state === 'game') return
    for (let side = 0; side < 2; side++) {
      const to = state === 'fist' ? fists[side] : state === 'cast' ? CASTS[faction] : POSES[state]
      blendCurls(this.want, to, 1)
      if (state !== 'fist') this.stir(side, state === 'cast' ? HAND.drift.cast : HAND.drift.rest)
      blendCurls(this.cur[side], this.want, k)
    }
  }

  /** No hand is ever quite still, and no two are alike. */
  private stir(side: number, by: number): void {
    const pace = by === HAND.drift.cast ? 5.2 : 0.9
    for (let i = 0; i < FINGERS.length; i++) {
      const c = this.want.fingers[FINGERS[i]]
      const w = by * Math.sin(this.t * pace * (side ? 1 : 0.87) - i * 0.75 + side * 2.1)
      c.c1 += w
      c.c2 += w * 0.6
    }
    this.want.thumb.c2 += by * 0.5 * Math.sin(this.t * pace * 0.7 + side)
  }
}

/** The game's fist, for a body whose own was not fitted. */
export const FIST: HandCurls = SHAPES.fist
