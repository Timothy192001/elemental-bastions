import { Input } from '../../game/input.ts'
import { usesDepth, type ModeId } from '../../game/modes.ts'
import type { FeaturePlugin } from '../types.ts'

// Punch queues its press immediately. Heavy is sampled as a hold, so a
// swipe completed between frames would otherwise leave only the light hit.
const MAX_AGE_MS = 100

const plugin: FeaturePlugin = {
  id: 'combat-brief-heavy',
  label: 'Catch quick Heavy swipes on Punch',
  mount(ctx) {
    if (typeof document === 'undefined') return
    const punch = document.getElementById('btn-attack')
    if (!punch) return
    const listeners = new AbortController()
    const { signal } = listeners
    let input: Input | undefined
    let pointer = -1
    let until = 0
    let mode = ''
    const playing = () => ctx.phase === 'play' && !ctx.paused && usesDepth(ctx.mode as ModeId)
    const clear = () => {
      pointer = -1
      until = 0
    }

    punch.addEventListener('pointerdown', e => {
      clear()
      if (e.button !== 0 || !playing() || !input || input.script || input.heavy || input.heavyTouch?.()) return
      pointer = e.pointerId
      mode = ctx.mode
    }, { signal })

    // Read the game's own swipe decision just before its window listener
    // releases the hold. A second thumb lifting must not spend the swipe.
    window.addEventListener('pointerup', e => {
      if (pointer < 0 || e.pointerId !== pointer) return
      pointer = -1
      if (input?.heavyTouch?.() && playing() && mode === ctx.mode) until = performance.now() + MAX_AGE_MS
    }, { capture: true, signal })
    window.addEventListener('pointercancel', e => {
      if (e.pointerId === pointer) clear()
    }, { capture: true, signal })
    window.addEventListener('blur', clear, { signal })
    document.addEventListener('visibilitychange', clear, { signal })

    const sample = Input.prototype.sample
    const read = Input.prototype.sample = function (this: Input) {
      sample.call(this)
      if (signal.aborted) return
      if (this !== input) {
        clear()
        input = this
      }
      if (pointer < 0 && !until) return
      // A held swipe already reached combat. Never extend its charge or
      // bypass the normal timing, stamina and recovery checks.
      if (!this.heavy && !this.script && playing() && mode === ctx.mode) {
        if (!until) return
        if (performance.now() <= until) this.heavy = true
      }
      clear()
    }
    return () => {
      listeners.abort()
      input = undefined
      if (Input.prototype.sample === read) Input.prototype.sample = sample
    }
  },
}

export default plugin
