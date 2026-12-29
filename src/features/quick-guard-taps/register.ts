// Block is sampled as a hold. A quick press and release between two player
// steps would otherwise never reach the guard and parry rules.
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'

const MAX_AGE_MS = 100

const plugin: FeaturePlugin = {
  id: 'quick-guard-taps',
  label: 'Catch brief keyboard and mouse guards',

  mount(ctx) {
    if (typeof window === 'undefined') return
    let player: MoveRunner['input'] | null = null
    let until = 0
    let accepted = false
    const cancel = () => { until = 0 }
    const listeners = new AbortController()
    const { signal } = listeners

    // The game listens on window in capture. A key sent to window itself
    // can reach us before the game. In that case the capture listener for
    // release sees the accepted hold just before the game clears it.
    const remember = () => {
      if (!player || ctx.phase !== 'play' || ctx.paused) return
      until = performance.now() + MAX_AGE_MS
      accepted = player.blocking
    }
    const released = () => {
      if (until && player?.blocking) accepted = true
    }
    window.addEventListener('keydown', e => {
      if (e.repeat) return
      if (e.code === 'KeyK' && !e.ctrlKey && !e.metaKey && !e.altKey) remember()
      else if (until && !/^(Key[WASD]|Arrow.*|ShiftLeft|ShiftRight)$/.test(e.code)) cancel()
    }, { capture: true, signal })
    window.addEventListener('keyup', e => {
      if (e.code === 'KeyK') released()
    }, { capture: true, signal })
    window.addEventListener('mousedown', e => {
      if (e.button === 2 && document.pointerLockElement) remember()
      else cancel()
    }, { capture: true, signal })
    window.addEventListener('mouseup', e => {
      if (e.button === 2) released()
    }, { capture: true, signal })
    window.addEventListener('pointerdown', cancel, { capture: true, signal })
    window.addEventListener('blur', cancel, { signal })
    document.addEventListener('visibilitychange', cancel, { signal })
    document.addEventListener('pointerlockchange', cancel, { signal })

    const proto = MoveRunner.prototype
    const drive = proto.drive
    const step = proto.drive = function (this: MoveRunner, actor, stick, live, dt) {
      if (!signal.aborted && stick) {
        const previous = player
        const input = this.input
        player = live && actor.alive ? input : null
        if (until) {
          const fresh = accepted && performance.now() <= until
          cancel()
          if (fresh && player && player === previous && !input.blocking && !stick.jump &&
              ctx.phase === 'play' && !ctx.paused) {
            // One normal input sample. A real hold already took this path
            // on its own. Never carry a refused guard into a later tick.
            const held = input.blockHeld
            input.blockHeld = true
            try {
              return drive.call(this, actor, stick, live, dt)
            } finally {
              input.blockHeld = held
            }
          }
        }
      }
      return drive.call(this, actor, stick, live, dt)
    }
    return () => {
      listeners.abort()
      player = null
      if (proto.drive === step) proto.drive = drive
    }
  },
}

export default plugin
