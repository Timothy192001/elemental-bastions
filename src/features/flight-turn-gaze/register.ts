import type { CaptainState } from '../../game/captain.ts'
import { bankFor, FLIGHT_FEEL, takeoffShare } from '../../game/flight-feel.ts'
import { GLIDE, glideBank } from '../../game/glide-pose.ts'
import { clamp, ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'flight-turn-gaze',
  label: 'Look into banked flight turns',
  mount(ctx) {
    let live = true
    // The animator shares a pose input across fighters. Each face keeps
    // its own turn response, created only on the first bank.
    const eyes = new WeakMap<Performance, { yaw: number }>()
    const step = Performance.prototype.step
    const look = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      const s = state as CaptainState
      let eye = eyes.get(this)
      // A stationary storm borrows the spout pose without a flight clock.
      if (!s.flying || !(s.flightT >= 0) || s.grounded || s.tumble >= 0 || s.dodging || s.pounding
        || casting || s.cast || s.charging || s.comboStep >= 0 || !s.alive || (mood !== 'calm' && mood !== 'focus')
        || quiet || ctx.paused || ctx.phase !== 'play') {
        if (eye) eye.yaw = 0
        return
      }

      // Use the same demand as the body, before the slower roll eases in.
      // A right bank is positive, while the eye morph turns left for +yaw.
      const bank = s.flying === 'glide'
        ? glideBank(s.turnRate, s.speed) / GLIDE.bankMax
        : bankFor(s.turnRate, s.speed) / FLIGHT_FEEL.bankMax
      const target = -0.12 * bank * takeoffShare(s.flightT) * ramp(s.speed, 0, FLIGHT_FEEL.bankSpeed * 0.5)
      if (!target && !eye?.yaw) return
      if (!eye) eyes.set(this, eye = { yaw: 0 })
      const tau = target ? 0.045 : 0.09
      eye.yaw += (target - eye.yaw) * (1 - Math.exp(-dt / tau))
      if (!target && Math.abs(eye.yaw) < 0.0001) eye.yaw = 0
      // Keep the seeded glance and the same iris limit as combat tracking.
      this.weights.yaw = clamp(this.weights.yaw + eye.yaw, -0.17, 0.17)
    }
    return () => {
      live = false
      if (Performance.prototype.step === look) Performance.prototype.step = step
    }
  },
}

export default plugin
