import type { CaptainState } from '../../game/captain.ts'
import { FLIP, FLIP_TURN, type FlipDir } from '../../game/flip-arc.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'flip-gaze-lead',
  label: 'Look into the third jump’s turn',
  mount(ctx) {
    // The pose input is shared between fighters. Remember the direction
    // of the third press on each face, independent of later stick changes.
    const turns = new WeakMap<Performance, { elapsed: number; dir: FlipDir }>()
    let live = true
    const step = Performance.prototype.step
    const lead = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      const s = state as CaptainState
      let turn = turns.get(this)
      if (!s.flipped && (!turn || turn.elapsed < 0)) return
      if (quiet || ctx.paused || ctx.phase !== 'play' || !s.alive || s.grounded || s.dodging || s.dashT >= 0
        || s.jumped || s.doubleJumped || s.flying || s.pounding || s.blocking || s.charging || s.cast || casting || s.comboStep >= 0
        || s.stunned || s.staggered || s.downT >= 0 || (mood !== 'calm' && mood !== 'focus')) {
        if (turn) turn.elapsed = -1
        return
      }

      if (!turn) turns.set(this, turn = { elapsed: 0, dir: s.flipDir })
      else if (s.flipped) {
        turn.elapsed = 0
        turn.dir = s.flipDir
      }
      // The eyes arrive as the body finishes loading. Return to the
      // moving target by peak spin. Keep tracking at melee distance.
      const dir = turn.dir
      const arc = FLIP_TURN[dir]
      turn.elapsed += dt
      const u = turn.elapsed / FLIP.time
      const spin = (u - arc.load) / (1 - arc.load)
      if (spin >= arc.whip) {
        turn.elapsed = -1
        return
      }
      const k = ramp(u, 0, arc.load) * (1 - ramp(spin, arc.whip * 0.35, arc.whip)) * ramp(s.foeDist, 2.5, 6)
      if (!(k > 0)) return
      const out = this.weights
      if (dir === 'left' || dir === 'right') {
        out.yaw = mix(out.yaw, dir === 'left' ? 0.15 : -0.15, k)
        return
      }

      // Carry the lids with the vertical glance without opening a blink.
      const pitch = mix(out.pitch, dir === 'front' ? -0.11 : 0.09, k)
      const open = 1 - out.lid
      if (open > 0) {
        const next = Math.min(1, open * (1 + 1.5 * (pitch - out.pitch)))
        out.lid = 1 - next
        out.lower *= next / open
      }
      out.pitch = pitch
    }
    return () => {
      live = false
      if (Performance.prototype.step === lead) Performance.prototype.step = step
    }
  },
}

export default plugin
