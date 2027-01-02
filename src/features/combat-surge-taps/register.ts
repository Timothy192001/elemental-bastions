import { Input } from '../../game/input.ts'
import { usesDepth, type ModeId } from '../../game/modes.ts'
import type { FeaturePlugin } from '../types.ts'

// A Surge tap needs a sampled press followed by a release. On a slow
// frame the phone button can see both before combat reads either.
const MAX_AGE_MS = 100

const plugin: FeaturePlugin = {
  id: 'combat-surge-taps',
  label: 'Catch quick taps on Surge',

  mount(ctx) {
    if (typeof document === 'undefined') return
    const button = document.getElementById('ebb-surge-btn')
    if (!button) return
    const listeners = new AbortController()
    const { signal } = listeners
    let input: Input | undefined
    let pointer = -1
    let mode = ''
    let until = 0
    const live = () => ctx.phase === 'play' && !ctx.paused && usesDepth(ctx.mode as ModeId)
      && button.classList.contains('ebb-show')
    const clear = () => {
      pointer = -1
      until = 0
    }

    button.addEventListener('pointerdown', e => {
      clear()
      if (e.button !== 0 || !input || input.script || input.surge || !live() || !input.surgeTouch?.()) return
      pointer = e.pointerId
      mode = ctx.mode
    }, { signal })
    button.addEventListener('pointerup', e => {
      if (pointer !== e.pointerId) return
      pointer = -1
      if (live() && mode === ctx.mode) until = performance.now() + MAX_AGE_MS
    }, { signal })
    // Normal pointer release also loses capture. Only cancel unfinished taps.
    const cancel = (e: PointerEvent) => {
      if (pointer === e.pointerId) clear()
    }
    button.addEventListener('lostpointercapture', cancel, { signal })
    button.addEventListener('pointercancel', cancel, { signal })
    window.addEventListener('blur', clear, { signal })
    document.addEventListener('visibilitychange', clear, { signal })

    const sample = Input.prototype.sample
    const read = Input.prototype.sample = function (this: Input) {
      sample.call(this)
      if (signal.aborted) return
      if (input !== this) {
        clear()
        input = this
      }
      // A press sampled while down is already a normal hold. Only supply
      // one missed sample, leaving release, meter and move choice to combat.
      pointer = -1
      if (!until) return
      if (!this.surge && !this.script && mode === ctx.mode && live() && performance.now() <= until) {
        this.surge = true
      }
      until = 0
    }
    return () => {
      listeners.abort()
      input = undefined
      if (Input.prototype.sample === read) Input.prototype.sample = sample
    }
  },
}

export default plugin
