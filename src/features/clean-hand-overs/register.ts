// A boot that is in the air as one move gives way to the next (or to the stance) goes on from where it is (README.md). Looks
// only: nothing on the page, no speed, reach, damage or timing is touched.
import { MotionBody } from '../../game/motion-body.ts'
import { Legs, STAND, type FootPath } from '../../game/motion-legs.ts'
import type { FeaturePlugin } from '../types.ts'
import { handsOver, makeAim, type Aim } from './rules.ts'

/** What is private in the library (the test says so if it changes). */
interface Feet {
  /** the feet went where a clip has them, last tick */
  home: boolean
  /** put somewhere else: nothing to go on from */
  readonly fresh: boolean
  /** `p`: how far along a step of the library's own is (-1: none) */
  readonly feet: readonly { p: number }[]
}
interface Aimer {
  readonly legs: Legs
  /** tells the legs where a clip has its feet; the last one told in a tick counts */
  aimAt: (path: FootPath, t: number) => void
}

const plugin: FeaturePlugin = {
  id: 'clean-hand-overs',
  label: 'Boots carry on from one move into the next',
  mount() {
    let live = true
    const aims = new WeakMap<Legs, Aim>()
    const body = MotionBody.prototype
    const legs = Legs.prototype
    const { update } = body
    const { update: step } = legs

    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      const g = this.graph as unknown as Aimer
      if (live && !aims.has(g.legs)) {
        const aim = makeAim()
        aims.set(g.legs, aim)
        const { aimAt } = g
        g.aimAt = function (this: Aimer, path, t) {
          aim.path = path
          aim.t = t
          aimAt.call(this, path, t)
        }
      }
      update.call(this, dt, input, place)
    }
    const stepped: Legs['update'] = function (this: Legs, pose, dt, place, w) {
      const aim = live ? aims.get(this) : undefined
      const s = this as unknown as Feet
      if (aim && handsOver(aim, w.kind >= STAND, w.goal) && s.home && !s.fresh) {
        // As the library does it out of a stride: each foot is measured anew from where it is wanted now, with the speed it
        // has, and flows there. A foot that stands stays; one on a step of its own takes the new way from where it is.
        s.home = false
        s.feet[0].p = s.feet[1].p = -1
      }
      step.call(this, pose, dt, place, w)
    }
    body.update = moved
    legs.update = stepped
    return () => {
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (body.update === moved) body.update = update
      if (legs.update === stepped) legs.update = step
    }
  },
}

export default plugin
