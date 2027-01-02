// The hero on the main menu stands there like a person: they look at you and now and then at something else, eyes first and the
// head after them, shift from one leg to the other on boots that stay put, and breathe with their shoulders. They stood as one
// frozen pose. Looks only; nothing on the page. README.md.
import type { Object3D } from 'three'
import { clamp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { Standing } from '../../hub/standing.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'
import { MenuBody, inside } from './body.ts'
import { WAIT, Waiting, breath } from './rules.ts'

/** The hero on the stage. */
export interface Alive {
  readonly waiting: Waiting
  readonly body: MenuBody
  /** the pose is not the menu's own */
  laid: boolean
  /** how much of them stands there, and does not show a tapped move */
  share: number
}

const plugin: FeaturePlugin & { of(s: Standing): Alive | null | undefined } = {
  id: 'menu-hero-alive',
  label: 'Living hero on the main menu',
  of: () => undefined,
  mount() {
    let live = true
    let still = getSettings().reduceMotion
    let seed = 41
    const off = onSettingsChange((s) => { still = s.reduceMotion })
    const all = new WeakMap<Standing, Alive | null>()
    plugin.of = (s) => all.get(s)
    /** the last one, whose pose is given back when this is switched off */
    let last: Alive | null = null

    // The menu's face is found before its body stands (`astra-face-realism`), and it moves after this.
    const clocks = new WeakMap<Object3D, FaceClock>()
    const eyes = new WeakMap<FaceClock, Alive>()
    const find = HeroFace.find
    const fit: typeof find = HeroFace.find = (root, id) => {
      const face = find(root, id)
      if (live && face) clocks.set(root, face.clock)
      return face
    }
    const step = FaceClock.prototype.step
    const look = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      const a = live && dt > 0 ? eyes.get(this) : undefined
      if (!a?.laid) return w
      const { eyeYaw, eyeUp } = a.waiting
      // (some of the face's own small movements stay: no eye is ever quite still)
      w.yaw = clamp(w.yaw * (1 - 0.6 * a.share) + eyeYaw * a.share, -0.17, 0.17)
      w.pitch = clamp(w.pitch * (1 - 0.6 * a.share) + eyeUp * a.share, -WAIT.eyeUp, WAIT.eyeUp)
      return w
    }

    const update = Standing.prototype.update
    const stand = Standing.prototype.update = function (this: Standing, t, dt) {
      if (live) {
        let a = all.get(this)
        const { cap, weight } = inside(this)
        if (a === undefined) {
          const body = MenuBody.of(this)
          all.set(this, (a = body && { waiting: new Waiting(seed++), body, laid: false, share: 1 }))
          const clock = clocks.get(cap.root)
          if (a && clock) eyes.set(clock, a)
        }
        if (a) {
          // (the menu's clock stands still for whoever asked their device for less motion)
          if (still || !(t > 0)) {
            if (a.laid) a.body.reset()
            a.laid = false
          } else if (dt > 0) {
            a.waiting.step(dt, -(cap.root.parent?.rotation.y ?? 0))
            a.body.lay(a.waiting, breath(t))
            a.laid = true
            a.share = 1 - clamp(weight, 0, 1)
            const clock = a.waiting.blinks && a.share === 1 ? clocks.get(cap.root) : undefined
            if (clock) (clock as unknown as { nextBlink: number }).nextBlink = 0
          }
          last = a
        }
      }
      update.call(this, t, dt)
    }
    return () => {
      live = false
      off()
      last?.body.reset()
      plugin.of = () => undefined
      if (HeroFace.find === fit) HeroFace.find = find
      if (FaceClock.prototype.step === look) FaceClock.prototype.step = step
      if (Standing.prototype.update === stand) Standing.prototype.update = update
    }
  },
}

export default plugin
