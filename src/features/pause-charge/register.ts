import { Input } from '../../game/input.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'pause-charge',
  label: 'Drop pending combat taps and unfinished charges on pause',
  mount(ctx) {
    let live = true
    let match: MoveRunner | null = null

    // Capture the match before its first simulation step. A press can
    // arrive and the game can pause between two samples.
    const moves = MoveRunner.prototype
    const { begin, beginOpen, leave } = moves
    const duel = moves.begin = function (this: MoveRunner, options) {
      begin.call(this, options)
      if (live) match = this
    }
    const field = moves.beginOpen = function (this: MoveRunner, options, host) {
      beginOpen.call(this, options, host)
      if (live) match = this
    }
    const end = moves.leave = function (this: MoveRunner) {
      if (match === this) match = null
      leave.call(this)
    }

    // The pause menu clears input edges synchronously, even if a hidden
    // tab never paints a paused frame. Holds have a separate queue and
    // the controller only reports its release when play resumes.
    const clear = Input.prototype.clearEdges
    const reset = Input.prototype.clearEdges = function (this: Input) {
      clear.call(this)
      if (!match || !ctx.paused) return
      const input = match.input
      // Punch, Jump and Dodge can still be waiting for the next simulation
      // step. Drain those presses even on a runner with charging disabled.
      input.take()
      if (!input.charges) return

      // A late release must never complete a fresh press of the same
      // move on another device. Each phone button stores its own move
      // until it sees a release or cancellation.
      if (input['keysDown'].size) input['keysDown'].clear()
      if (input['padDown'].size) input['padDown'].clear()
      if (!match['held'].id && !input['holds'].length) return
      const down = document.querySelectorAll('#ebe-touch .ebe-mv.down:not(.ebe-dodge, .ebe-block)')
      for (const button of down) button.dispatchEvent(new Event('pointercancel'))
      input.takeHolds()
      match['dropCharge']()
    }

    return () => {
      live = false
      match = null
      if (Input.prototype.clearEdges === reset) Input.prototype.clearEdges = clear
      if (moves.begin === duel) moves.begin = begin
      if (moves.beginOpen === field) moves.beginOpen = beginOpen
      if (moves.leave === end) moves.leave = leave
    }
  },
}

export default plugin
