import { Input } from '../../game/input.ts'
import { LOOK_TOUCH } from '../../game/touch-gesture.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'touch-target-release',
  label: 'Keep target lock accurate on short camera gestures',

  mount() {
    if (typeof document === 'undefined') return
    const pad = document.getElementById('lookpad')
    if (!pad) return

    // Observe the game's choice of camera finger. A second touch on
    // the pad must neither replace it nor finish its gesture.
    let owner: Input | null = null
    const held = Input.prototype['held']
    const observe = function (this: Input, e: TouchEvent, id: number | null, first: Touch): boolean {
      const busy = held.call(this, e, id, first)
      if (!busy && e.currentTarget === pad) owner = this
      return busy
    }
    Input.prototype['held'] = observe

    // Run before Input classifies the release. Leave the event available
    // to other listeners and preserve any earlier tap or switch this frame.
    const finish = (e: TouchEvent): void => {
      if (!owner) return
      for (const t of e.changedTouches) {
        if (t.identifier !== owner['lookId']) continue
        if (e.type === 'touchcancel') {
          owner['lookId'] = null
        } else {
          // A quick swipe can finish between move samples. Count just
          // the missing segment for tap rejection, without turning the
          // camera again or changing the game's flick thresholds.
          const start = owner['lookStart']
          if (start.travel < LOOK_TOUCH.tap) {
            const last = owner['lastLook']
            const dx = t.clientX - last.x
            const dy = t.clientY - last.y
            start.travel += Math.sqrt(dx * dx + dy * dy)
          }
        }
        owner = null
        return
      }
    }
    pad.addEventListener('touchcancel', finish, true)
    pad.addEventListener('touchend', finish, true)
    return () => {
      pad.removeEventListener('touchend', finish, true)
      pad.removeEventListener('touchcancel', finish, true)
      if (Input.prototype['held'] === observe) Input.prototype['held'] = held
      owner = null
    }
  },
}

export default plugin
