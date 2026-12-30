import type { CaptainState } from '../../game/captain.ts'
import { trailLevel } from '../../game/flight-feel.ts'
import { mix } from '../../game/motion-math.ts'
import { FLIGHT, type FlightKind } from '../../game/move.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const topSpeed: Record<FlightKind, number> = {
  jet: FLIGHT.fire.speed,
  glide: FLIGHT.air.speed,
  surf: FLIGHT.earth.speed,
  spout: FLIGHT.water.speed,
}

const plugin: FeaturePlugin = {
  id: 'flight-wind-squint',
  label: 'Narrow the eyes in fast flight',
  mount() {
    const wind = new WeakMap<Performance, { strength: number }>()
    const step = Performance.prototype.step
    let live = true
    const pose = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      const s = state as CaptainState
      let face = wind.get(this)
      if (quiet || !s.alive || s.grounded || s.stunned || s.dodging || (mood !== 'calm' && mood !== 'focus')) {
        if (face) face.strength = 0
        return
      }

      // Follow the same speed streaks as the ride. A stationary storm
      // shares the spout pose but has no flight clock.
      const target = s.flying && s.flightT >= 0 ? trailLevel(s.speed, topSpeed[s.flying]) : 0
      if (!target && !face?.strength) return
      if (!face) wind.set(this, face = { strength: 0 })
      const time = target > face.strength ? 0.075 : 0.14
      const k = face.strength = mix(face.strength, target, 1 - Math.exp(-dt / time))
      if (!target && k < 0.001) {
        face.strength = 0
        return
      }

      // Lift the lower lid only into the remaining opening. A blink
      // still seals completely, and the eyes keep tracking their target.
      const out = this.weights
      const close = 0.24 * k
      out.lid += (1 - out.lid) * close
      out.lower = mix(out.lower * (1 - close), 0.88 * (1 - out.lid), k)
      out.knit += Math.max(0, 0.85 - out.knit) * 0.6 * k
    }
    return () => {
      live = false
      if (Performance.prototype.step === pose) Performance.prototype.step = step
    }
  },
}

export default plugin
