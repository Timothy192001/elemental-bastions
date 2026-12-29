import { Input } from '../../game/input.ts'
import { usesDepth, type ModeId } from '../../game/modes.ts'
import type { FeaturePlugin } from '../types.ts'

const KEY = 'KeyB'
const MAX_AGE_MS = 100

const plugin: FeaturePlugin = {
  id: 'quick-surge-key',
  label: 'Catch quick Surge key taps',
  mount(ctx) {
    if (typeof window === 'undefined') return
    const listeners = new AbortController()
    const { signal } = listeners
    let player: Input | undefined
    let mode = ''
    let until = 0
    const clear = () => { until = 0 }
    const playing = (input: Input) => ctx.phase === 'play' && !ctx.paused && !document.hidden
      && usesDepth(ctx.mode as ModeId) && !input.script && !input.wheelOpen && input['padMode']() === 'play'

    // Input sees the event first. A sampled hold already has a release
    // coming, so never extend it or start a second Surge on its behalf.
    window.addEventListener('keydown', e => {
      if (e.code !== KEY || e.repeat || e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
      if (!player || player.surge || !player['keys'].has(KEY) || !playing(player)) return
      if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      mode = ctx.mode
      until = performance.now() + MAX_AGE_MS
    }, { signal })

    // A later move must not spend a segment as an empowered attack just
    // because both presses landed between samples. Keep movement free.
    window.addEventListener('keydown', e => {
      if (until && !e.repeat && e.code !== KEY && !/^(Key[WASD]|Arrow.*|ShiftLeft|ShiftRight)$/.test(e.code)) clear()
    }, { capture: true, signal })
    window.addEventListener('pointerdown', clear, { capture: true, signal })
    window.addEventListener('blur', clear, { signal })
    document.addEventListener('visibilitychange', clear, { signal })

    const sample = Input.prototype.sample
    const read = Input.prototype.sample = function (this: Input) {
      if (signal.aborted) return sample.call(this)
      if (player !== this) {
        clear()
        player = this
      }
      const expires = until
      clear()
      if (!expires || this['keys'].has(KEY) || ctx.mode !== mode || performance.now() > expires || !playing(this)) {
        return sample.call(this)
      }
      // Let the active control layout interpret B. In the classic layout
      // it switches targets, so forcing the Surge flag would be wrong.
      const keys = this['keys']
      keys.add(KEY)
      try {
        sample.call(this)
      } finally {
        keys.delete(KEY)
      }
    }
    return () => {
      listeners.abort()
      player = undefined
      if (Input.prototype.sample === read) Input.prototype.sample = sample
    }
  },
}

export default plugin
