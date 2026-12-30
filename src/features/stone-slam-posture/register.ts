// Stone's heavy blow goes into the ground with the fist, not with the face: the back stays up, the eyes stay on the foe. Every
// full fighter, in every mode. Looks only; no button, nothing on the page. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import type { FeaturePlugin } from '../types.ts'
import { laySlam } from './lay.ts'
import { SLAM } from './rules.ts'

/** One body: `[0]` how much of the posture is on it (0..1), `[1]` the seconds of the tick under way (0: laid already). */
type Slam = Float64Array

const plugin: FeaturePlugin = {
  id: 'stone-slam-posture',
  label: 'Stone slams with the fist, not the face',
  mount() {
    let live = true
    const slam = new WeakMap<MotionBody, Slam>()
    const body = MotionBody.prototype
    const { update, write } = body
    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      let s = slam.get(this)
      if (!s) slam.set(this, (s = new Float64Array(2)))
      s[1] = live ? dt : 0
      update.call(this, dt, input, place)
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      const s = live && pose === this.graph.pose ? slam.get(this) : undefined
      // (others write the same pose again in the same tick)
      if (s && s[1] > 0) {
        const on = this.graph.shown.clip?.role === SLAM.role
        if (on || s[0] > 0) {
          s[0] = (on ? 1 : 0) + (s[0] - (on ? 1 : 0)) * Math.exp(-s[1] / SLAM.ease)
          if (!on && s[0] < 0.002) s[0] = 0
          laySlam(pose, this.rest, s[0])
        }
        s[1] = 0
      }
      write.call(this, pose, loose)
    }
    body.update = moved
    body.write = posed
    return () => {
      live = false
      if (body.update === moved) body.update = update
      if (body.write === posed) body.write = write
    }
  },
}

export default plugin
