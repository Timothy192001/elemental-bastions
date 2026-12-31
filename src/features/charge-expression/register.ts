import type { Captain } from '../../game/captain.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { mix } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import { STANCE } from '../hold-charge/stance.ts'
import type { FeaturePlugin } from '../types.ts'

type Actor = Parameters<MoveRunner['drive']>[0] & { figure?: { anim?: Captain } }

const plugin: FeaturePlugin = {
  id: 'charge-expression',
  label: 'Brace the face as a held move charges',
  mount(ctx) {
    let live = true
    const charge = chargeNow.match
    const braces = new WeakMap<Performance, { weight: number }>()
    let owner: object | undefined

    // The match shares pose input between fighters. Only the player's
    // drive receives a stick and publishes a charge for the stance.
    const drive = MoveRunner.prototype.drive
    const follow = MoveRunner.prototype.drive = function (this: MoveRunner, actor, stick, active, dt) {
      const result = drive.call(this, actor, stick, active, dt)
      if (live && stick) {
        owner = active && actor.alive && charge.on
          ? (actor as Actor).figure?.anim?.animator.motion?.body.graph : undefined
      }
      return result
    }

    const step = Performance.prototype.step
    const pose = Performance.prototype.step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      const held = charge.on && !!graph && graph === owner
      let brace = braces.get(this)
      if (!held && !brace?.weight) return
      if (quiet || ctx.paused || ctx.phase !== 'play' || !s.alive || s.stunned || s.staggered
        || s.downT >= 0 || s.blocking || s.comboStep >= 0 || (mood !== 'calm' && mood !== 'focus')) {
        if (brace) brace.weight = 0
        return
      }

      // Start with the planted stance, then build tension with the meter.
      // A tap never enters the stance. Cancellation eases out without a cry.
      if (!brace) braces.set(this, brace = { weight: 0 })
      const target = held ? 0.42 + 0.58 * charge.level : 0
      const rate = held ? STANCE.into : STANCE.out
      brace.weight += (target - brace.weight) * (1 - Math.exp(-rate * dt))
      const k = brace.weight
      if (!held && k < 0.004) {
        brace.weight = 0
        return
      }
      const out = this.weights
      out.knit = mix(out.knit, 1.18, k)
      out.inner = mix(out.inner, -0.32, k)
      out.lid += (1 - out.lid) * 0.16 * k
      out.lower = mix(out.lower * (1 - 0.16 * k), 0.88 * (1 - out.lid), k)
      this.cheek = Math.max(this.cheek, 0.5 * k)
      // Leave release and impact mouth shapes to the active move.
      if (casting || s.cast || s.charging) return
      out.smileL *= 1 - k
      out.smileR *= 1 - k
      out.press = mix(out.press, 0.96, k)
      out.jaw = mix(out.jaw, 1, k)
      this.open *= 1 - k
    }
    return () => {
      live = false
      owner = undefined
      if (Performance.prototype.step === pose) Performance.prototype.step = step
      if (MoveRunner.prototype.drive === follow) MoveRunner.prototype.drive = drive
    }
  },
}

export default plugin
