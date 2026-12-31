// Whose legs a blow thrown on the move has, and how the hips turn into it over a stride that goes on (pure). README.md has the why.
import { springTo, wrap, type Spring } from '../../game/motion-math.ts'

export const WALK = {
  /** they went at least this fast (m/s) for so long before the blow (s): the game's own throw at a foe from a stand is shorter */
  going: 0.6,
  since: 0.2,
  /** ... and slower than this (m/s): faster is that throw, or a dash */
  thrown: 10,
  /** how far the pelvis turns on the legs that go on under it (radians): what hip joints give */
  joint: 0.6,
}

/** What is known of one body from tick to tick. */
export interface Gait {
  /** seconds it has been going */
  gone: number
  /** the blow it is in, to tell a new one */
  blow: object | null
  /** ... and it was begun on the move, with the arms alone: the legs are the stride's until it is over, or the stance's should
   *  they come to a stand in it */
  on: boolean
  /** the pelvis against the legs (radians to the left) */
  readonly turn: Spring
  /** how long ago the pose that is being made was (s) */
  back: number
}
export const makeGait = (): Gait => ({ gone: 0, blow: null, on: false, turn: { x: 0, v: 0 }, back: 0 })

/** One tick, before the blow is shown; `arms`: this blow leaves the legs alone. */
export function stepGait(g: Gait, blow: object | null, arms: boolean, speed: number, grounded: boolean, dt: number): void {
  if (blow !== g.blow) {
    g.blow = blow
    // (one blow after another: who walked through the last one walks through this one)
    g.on = blow !== null && arms && speed > WALK.going && speed < WALK.thrown && g.gone >= WALK.since
  }
  g.gone = grounded && speed > WALK.going ? g.gone + dt : 0
  if (!grounded || speed >= WALK.thrown) g.on = false
}

/** The hips' own law (`turnHips`, src/game/motion-graph.ts): the waist gives `twist` between hips and chest, and what is left takes
 *  the hips along. Here that is the pelvis alone, on legs that keep to their way. `hip`: how the legs are turned. */
export function turnPelvis(turn: Spring, on: boolean, hip: number, chest: number, twist: number, ease: number, dt: number): void {
  let to = 0
  if (on) {
    const now = hip + turn.x
    // (counted from where it is now: a chest that swings right round must not send it the other way about)
    const off = wrap(chest - now) + now - hip
    if (off > twist) to = Math.min(off - twist, WALK.joint)
    else if (off < -twist) to = Math.max(off + twist, -WALK.joint)
  }
  springTo(turn, to, ease, dt)
}
