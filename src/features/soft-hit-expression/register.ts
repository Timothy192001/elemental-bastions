import { TIME } from '../../combat/hit-reactions/config.ts'
import { reactionOf } from '../../combat/hit-reactions/index.ts'
import { swell } from '../../combat/hit-reactions/pose.ts'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { clamp01, mix } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'soft-hit-expression',
  label: 'Wince with the head snap on light hits',
  mount(ctx) {
    let live = true
    // Light blows are removed from the hit count during the pose. Both
    // player and opponent faces run inside this call, on reused input.
    // Borrow the body's reaction clock only for its own draw.
    let actor: CaptainAnimator | undefined
    let input: CaptainState | undefined
    const update = CaptainAnimator.prototype.update
    const draw = CaptainAnimator.prototype.update = function (this: CaptainAnimator, dt, s) {
      if (!live) return update.call(this, dt, s)
      const outer = actor, previous = input
      actor = this
      input = s
      try {
        update.call(this, dt, s)
      } finally {
        actor = outer
        input = previous
      }
    }

    const step = Performance.prototype.step
    const wince = Performance.prototype.step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!live || !actor || input !== s || !(dt > 0) || quiet || !s.alive
        || (mood !== 'focus' && mood !== 'calm') || ctx.phase !== 'play' || ctx.paused) return
      const reaction = reactionOf(actor)
      if (reaction?.blow?.tier !== 'light') return

      // The neck trails the chest by 15 ms and peaks 50 ms later.
      // Squeeze only the remaining opening, leaving gaze and the
      // directional pull at the corner of the mouth alone.
      const k = swell(reaction.t, 0.065, TIME.light) * (0.58 + 0.42 * clamp01(s.hitWeight ?? 0))
      const out = this.weights
      const close = 0.62 * k
      out.lid += (1 - out.lid) * close
      out.lower = mix(out.lower * (1 - close), 1 - out.lid, k)
      out.inner += 0.42 * k
      this.cheek = Math.max(this.cheek, 0.65 * k)
    }
    return () => {
      live = false
      if (Performance.prototype.step === wince) Performance.prototype.step = step
      if (CaptainAnimator.prototype.update === draw) CaptainAnimator.prototype.update = update
    }
  },
}

export default plugin
