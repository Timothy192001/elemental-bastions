// Mountain Spikes and Frost Nova go into the ground with the hands, not with the face: the back stays up, the eyes stay on the
// foe. Every full fighter, in every mode. Looks only; no button, nothing on the page. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import type { FeaturePlugin } from '../types.ts'
import { layPosture } from './lay.ts'
import { LAY, SKILLS, type Posture } from './rules.ts'

/** One body: how much of the posture is on it (0..1), the seconds of the tick under way (0: laid already), and whose it is. */
interface Laid { k: number; dt: number; how: Posture | null }

const plugin: FeaturePlugin = {
  id: 'ground-skill-posture',
  label: 'Ground skills with the back up and the eyes on the foe',
  mount() {
    let live = true
    const bodies = new WeakMap<MotionBody, Laid>()
    const body = MotionBody.prototype
    const { update, write } = body
    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      let s = bodies.get(this)
      if (!s) bodies.set(this, (s = { k: 0, dt: 0, how: null }))
      s.dt = live ? dt : 0
      update.call(this, dt, input, place)
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      const s = live && pose === this.graph.pose ? bodies.get(this) : undefined
      // (others write the same pose again in the same tick)
      if (s && s.dt > 0) {
        const role = this.graph.shown.clip?.role
        const now = role ? SKILLS[role] : undefined
        if (now) s.how = now
        if (s.how) {
          const to = now ? 1 : 0
          s.k = to + (s.k - to) * Math.exp(-s.dt / LAY.ease)
          if (!now && s.k < 0.002) {
            s.k = 0
            s.how = null
          } else layPosture(pose, this.rest, s.how, s.k)
        }
        s.dt = 0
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
