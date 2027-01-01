import { Input } from '../../game/input.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'look-handoff',
  label: 'Keep aiming when switching fingers',

  mount(ctx) {
    if (typeof document === 'undefined') return
    const pad = document.getElementById('lookpad')
    if (!pad) return

    // Input checks ownership at the start of a stick or camera touch.
    // Remember the input reading this pad without changing its choice.
    let camera: Input | null = null
    const held = Input.prototype['held']
    const observe = function (this: Input, e: TouchEvent, id: number | null, first: Touch): boolean {
      const busy = held.call(this, e, id, first)
      if (e.currentTarget === pad && !busy) {
        camera = ctx.phase === 'play' && !ctx.paused ? this : null
      }
      return busy
    }
    Input.prototype['held'] = observe

    // Transfer before Input ends the drag. Only a finger that started
    // on the same pad can take over, never the stick or a combat button.
    const lift = (e: TouchEvent) => {
      if (!camera) return
      for (const finger of e.changedTouches) {
        if (finger.identifier !== camera['lookId']) continue
        const next = e.targetTouches[0]
        if (e.type !== 'touchend' || !next || ctx.paused || ctx.phase !== 'play') {
          camera = null
          return
        }

        // The gap between fingers is not camera motion. Start the normal
        // speed curve here, keeping any unsampled movement from the first.
        camera['lookId'] = next.identifier
        camera['lastLook'].x = next.clientX
        camera['lastLook'].y = next.clientY
        camera['lookMoveAt'] = performance.now()
        // A continuous drag is past both the tap and target-flick windows.
        camera['lookStart'].t = -Infinity
        return
      }
    }
    pad.addEventListener('touchend', lift, true)
    pad.addEventListener('touchcancel', lift, true)
    return () => {
      pad.removeEventListener('touchend', lift, true)
      pad.removeEventListener('touchcancel', lift, true)
      if (Input.prototype['held'] === observe) Input.prototype['held'] = held
      camera = null
    }
  },
}

export default plugin
