import { Input } from '../../game/input.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'look-handoff',
  label: 'Keep aiming when switching fingers',

  mount(ctx) {
    if (typeof document === 'undefined') return
    const pad = document.getElementById('lookpad')
    if (!pad) return

    // A touch can outlive the pause menu. Only fingers that started
    // during this drag may take it over, even on the same pad.
    let live = true
    let camera: Input | null = null
    const active = new Set<number>()
    const held = Input.prototype['held']
    const observe = function (this: Input, e: TouchEvent, id: number | null, first: Touch): boolean {
      const busy = held.call(this, e, id, first)
      if (!live || e.currentTarget !== pad) return busy
      if (ctx.paused) return true
      if (!busy) {
        active.clear()
        camera = ctx.phase === 'play' ? this : null
      }
      if (camera === this) {
        for (const finger of e.changedTouches) active.add(finger.identifier)
      }
      return busy
    }
    Input.prototype['held'] = observe

    // Transfer before Input ends the drag. Only a finger that started
    // on the same pad can take over, never the stick or a combat button.
    const lift = (e: TouchEvent) => {
      if (!camera) return
      let released = false
      for (const finger of e.changedTouches) {
        active.delete(finger.identifier)
        if (finger.identifier === camera['lookId']) released = true
      }
      if (!released) return
      if (e.type === 'touchend' && !ctx.paused && ctx.phase === 'play') {
        for (const next of e.targetTouches) {
          if (!active.has(next.identifier)) continue
          // Restart the speed curve without counting the gap as a flick.
          camera['lookId'] = next.identifier
          camera['lastLook'].x = next.clientX
          camera['lastLook'].y = next.clientY
          camera['lookMoveAt'] = performance.now()
          camera['lookStart'].t = -Infinity
          return
        }
      }
      camera = null
      active.clear()
    }
    pad.addEventListener('touchend', lift, true)
    pad.addEventListener('touchcancel', lift, true)

    // Pause clears edges synchronously, even between two rendered frames.
    // Discard the pending drag without turning a late lift into a lock tap.
    const clear = Input.prototype.clearEdges
    const reset = Input.prototype.clearEdges = function (this: Input) {
      clear.call(this)
      if (!live || !this.lookTouching || !ctx.paused) return
      if (this === camera) {
        camera = null
        active.clear()
      }
      this['lookId'] = null
      this.lookDx = this.lookDy = 0
    }

    return () => {
      live = false
      active.clear()
      pad.removeEventListener('touchend', lift, true)
      pad.removeEventListener('touchcancel', lift, true)
      if (Input.prototype.clearEdges === reset) Input.prototype.clearEdges = clear
      if (Input.prototype['held'] === observe) Input.prototype['held'] = held
      camera = null
    }
  },
}

export default plugin
