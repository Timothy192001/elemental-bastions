// A second finger can already be steering when the first lifts. Keep its
// own starting point so a resting finger takes over at neutral.
import { Input } from '../../game/input.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'stick-handoff',
  label: 'Keep steering when changing fingers',

  mount(ctx) {
    if (typeof document === 'undefined') return
    const stick = document.getElementById('stick')
    if (!stick) return

    let live = true
    let owner: Input | null = null
    const starts = new Map<number, { x: number; y: number }>()
    // Input checks ownership on each stick or camera press. Observe only
    // the stick, leaving its first finger in charge until a normal lift.
    const held = Input.prototype['held']
    const remember = function (this: Input, e: TouchEvent, id: number | null, first: Touch): boolean {
      const busy = held.call(this, e, id, first)
      if (live && e.currentTarget === stick) {
        if (!busy) starts.clear()
        owner = this
        for (const t of e.changedTouches) {
          if (busy || t.identifier !== first.identifier) starts.set(t.identifier, { x: t.clientX, y: t.clientY })
        }
      }
      return busy
    }
    Input.prototype['held'] = remember

    const lift = (e: TouchEvent): void => {
      if (!owner) return
      let released = false
      for (const t of e.changedTouches) {
        starts.delete(t.identifier)
        if (t.identifier === owner['stickId']) released = true
      }
      if (!released) return
      if (e.type === 'touchend' && ctx.phase === 'play' && !ctx.paused) {
        for (const t of e.targetTouches) {
          const origin = starts.get(t.identifier)
          if (!origin) continue
          starts.delete(t.identifier)
          owner['stickId'] = t.identifier
          owner['stickOrigin'] = origin
          // Use the normal edge limits, floating centre and movement curve.
          owner['onStickMove'](e)
          return
        }
      }
      owner = null
      starts.clear()
    }
    // Transfer before Input clears the old push. Cancellation always
    // follows the game's normal release path, including focus loss.
    stick.addEventListener('touchend', lift, true)
    stick.addEventListener('touchcancel', lift, true)

    // The browser keeps sending a drag to the stick under the pause
    // menu. End it and discard any waiting thumbs before play resumes,
    // even when the pause opens and closes between two frames.
    const clear = Input.prototype.clearEdges
    const reset = Input.prototype.clearEdges = function (this: Input) {
      clear.call(this)
      if (this !== owner || !ctx.paused) return
      owner = null
      starts.clear()
      if (this['stickId'] === null) return
      this['stickId'] = null
      this['stickVec'].x = 0
      this['stickVec'].y = 0
      this['placeStick'](0, 0)
    }

    return () => {
      live = false
      owner = null
      starts.clear()
      stick.removeEventListener('touchend', lift, true)
      stick.removeEventListener('touchcancel', lift, true)
      if (Input.prototype.clearEdges === reset) Input.prototype.clearEdges = clear
      if (Input.prototype['held'] === remember) Input.prototype['held'] = held
    }
  },
}

export default plugin
