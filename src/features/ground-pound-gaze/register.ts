import type { CaptainState } from '../../game/captain.ts'
import { KIT } from '../../game/kit.ts'
import { smooth } from '../../game/motion-math.ts'
import { POUND } from '../../game/pound-pose.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'ground-pound-gaze',
  label: 'Sight the ground before a Ground Pound',
  mount(ctx) {
    let live = true
    // The animator reuses the same state for different fighters.
    const looks = new WeakMap<Performance, { weight: number }>()
    const step = Performance.prototype.step
    const aim = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      const s = state as CaptainState
      const diving = s.pounding && !s.grounded
      let look = looks.get(this)
      if (!diving && !look?.weight) return
      if (quiet || ctx.phase !== 'play' || ctx.paused || !s.alive || s.flying || s.dodging
        || (mood !== 'focus' && mood !== 'calm')
        || (!diving && (!s.grounded || s.landKind !== 'heavy' || s.comboStep >= 0 || s.blocking || s.cast))) {
        if (look) look.weight = 0
        return
      }

      // Lead the fists during the coil. Keep looking down through the
      // dive, then return to the live target as the impact pose settles.
      if (!look) looks.set(this, look = { weight: 0 })
      look.weight = diving ? Math.min(1, look.weight + dt / (POUND.coil * 0.5))
        : Math.max(0, look.weight - dt / KIT.pound.settle)
      const k = smooth(look.weight)
      const out = this.weights
      const down = Math.max(0, out.pitch + 0.12) * k
      out.pitch -= down
      out.yaw *= 1 - k
      // Only close the remaining aperture, even during a partial blink.
      out.lid += (1 - out.lid) * 1.5 * down
      out.lower *= 1 - 1.5 * down
    }
    return () => {
      live = false
      if (Performance.prototype.step === aim) Performance.prototype.step = step
    }
  },
}

export default plugin
