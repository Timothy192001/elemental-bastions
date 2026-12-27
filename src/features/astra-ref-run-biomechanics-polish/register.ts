import { MotionBody } from '../../game/motion-body.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { refineSprint } from './sprint.ts'

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-ref-run-biomechanics-polish',
  label: 'Sprint weight transfer',
  onModeChange() { forget?.() },
  mount(ctx) {
    let hero: MotionBody | null = null
    let weight = 0
    let live = true
    let reduced = false
    let low = false
    function settings(s: Settings) {
      reduced = s.reduceMotion
      low = s.quality === 'low'
    }
    settings(getSettings())
    const unsubscribe = onSettingsChange(settings)
    function clear() {
      hero = null
      weight = 0
    }
    forget = clear

    function player(body: MotionBody): boolean {
      const holder = body.root.parent
      if (!holder) return false
      if (ctx.mode === 'city') return holder.name.startsWith('base-hero-')
      if (ctx.mode === 'base' || ctx.mode === 'visit' || ctx.mode === 'menu') return false
      if (hero === body) return true
      const owner = hero?.root.parent?.parent
      if (owner === ctx.scene || owner?.parent === ctx.scene) return false
      if (holder.parent !== ctx.scene && holder.parent?.children[1]?.name !== 'ring') return false
      const at = ctx.player()
      const e = holder.matrixWorld.elements
      return !!at && Math.abs(at.x - e[12]) < 0.06 && Math.abs(at.z - e[14]) < 0.06
    }

    const proto = MotionBody.prototype
    const { update, write } = proto
    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      if (!live || reduced || dt <= 0 || input.vz <= 3.95 || !input.grounded || input.move ||
          input.guard || input.crouch || !player(this)) return update.call(this, dt, input, place)
      hero = this
      const speed = Math.sqrt(input.vx * input.vx + input.vz * input.vz)
      weight = ramp(speed, 3.95, 5.1) * ramp(input.vz / speed, 0.8, 0.98)
      try { update.call(this, dt, input, place) }
      finally { weight = 0 }
    }
    // The flight layer calls through here after shaping the free leg. Consume
    // the weight once, before arm easing, even if combat rewrites this pose.
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (weight > 0 && this === hero && pose === this.graph.pose && this.graph.state === 'loco') {
        const role = this.graph.shown.clip?.role
        if (role === 'sprint' || role === 'jog.f') refineSprint(this, weight, low)
        weight = 0
      }
      write.call(this, pose, loose)
    }
    proto.update = moved
    proto.write = posed
    return () => {
      live = false
      clear()
      unsubscribe()
      if (forget === clear) forget = undefined
      if (proto.update === moved) proto.update = update
      if (proto.write === posed) proto.write = write
    }
  },
}

export default plugin
