import { Input } from '../../game/input.ts'
import { usesDepth, type ModeId } from '../../game/modes.ts'
import type { FeaturePlugin } from '../types.ts'

const MAX_AGE_MS = 100

const plugin: FeaturePlugin = {
  id: 'combat-buffered-heavy-keys',
  label: 'Catch quick Heavy key taps',
  mount(ctx) {
    if (typeof window === 'undefined') return
    const listeners = new AbortController()
    const { signal } = listeners
    let input: Input | undefined
    let until = 0
    let mode = ''
    const clear = () => { until = 0 }
    const playing = (keys: Input) => ctx.phase === 'play' && !ctx.paused && !document.hidden
      && usesDepth(ctx.mode as ModeId) && !keys.script && !keys.wheelOpen && keys['padMode']() === 'play'

    // Input registers first. Only remember a press that reached its key set.
    // Shift is allowed so a sprinting fighter can still start a Heavy.
    window.addEventListener('keydown', e => {
      if ((e.code !== 'KeyL' && e.code !== 'KeyU') || e.repeat || e.defaultPrevented
        || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
      if (!input || input.heavy || !input['keys'].has(e.code) || !playing(input)) return
      if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      mode = ctx.mode
      until = performance.now() + MAX_AGE_MS
    }, { signal })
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
      if (!until) return
      // Spend the press on the very next sample, including a normal hold.
      // Combat still owns the combo window, charge duration and release.
      if (!this.heavy && ctx.mode === mode && performance.now() <= until && playing(this)) this.heavy = true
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
