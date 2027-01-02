import type { CaptainState } from '../../game/captain.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { MOVE } from '../../game/move.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

type Push = { crouch: number; speed: number }

const plugin: FeaturePlugin = {
  id: 'jump-exhale',
  label: 'Brace and exhale at jump takeoff',
  mount(ctx) {
    let live = true
    // The animator shares its state between bodies. Keep the last crouch
    // and the kind of push with the face that actually made them.
    const pushes = new WeakMap<Performance, Push>()
    const step = Performance.prototype.step
    const jump = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      const s = state as CaptainState
      let push = pushes.get(this)
      if (!s.crouching && !s.jumped && !s.doubleJumped && !push?.crouch && !push?.speed) return
      if (quiet || ctx.phase !== 'play' || ctx.paused || !s.alive || (mood !== 'focus' && mood !== 'calm')
        || casting || s.cast || s.comboStep >= 0 || s.charging || s.blocking || s.dodging || s.dashT >= 0
        || s.flying || s.pounding || s.flipped || (!s.crouching && (s.grounded || s.vy <= 0))) {
        if (push) push.speed = push.crouch = 0
        return
      }

      if (!push) pushes.set(this, push = { crouch: 0, speed: 0 })
      let brace = 0, breath = 0
      if (s.crouching) {
        push.speed = 0
        push.crouch += dt
        brace = ramp(push.crouch, 0, MOVE.jumpCrouch)
      } else {
        // A render can miss the one-tick launch flag. A rising body just
        // out of its crouch still pushed off. A knock-up alone never did.
        if (s.doubleJumped) push.speed = MOVE.doubleJumpSpeed
        else if (s.jumped || push.crouch) push.speed = MOVE.jumpSpeed
        push.crouch = 0

        // Follow the rise itself, releasing before the apex hang. This also
        // keeps repeated samples of one simulation tick on the same pose.
        const rise = 1 - s.vy / push.speed
        const boost = push.speed === MOVE.doubleJumpSpeed
        if (!boost) brace = 1 - ramp(rise, 0, 0.23)
        breath = (boost ? 1 : 0.7) * ramp(rise, 0, 0.21) * (1 - ramp(rise, 0.32, 0.75))
      }

      const out = this.weights
      const effort = Math.max(brace, breath)
      out.press = mix(out.press, 1, brace) * (1 - breath)
      out.jaw = mix(out.jaw, 1, brace) * (1 - 0.85 * breath)
      out.stretch = mix(out.stretch, 0.78, breath)
      out.knit = mix(out.knit, 1.15, effort)
      out.inner = mix(out.inner, -0.28, effort)
      const close = 0.14 * effort
      out.lid += (1 - out.lid) * close
      out.lower *= 1 - close
      this.cheek = Math.max(this.cheek, 0.6 * effort)
      this.open = Math.max(this.open, 0.54 * breath)
    }
    return () => {
      live = false
      if (Performance.prototype.step === jump) Performance.prototype.step = step
    }
  },
}

export default plugin
