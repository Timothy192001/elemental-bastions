import { BUTTON, isDown } from '../../game/gamepad.ts'
import { Input } from '../../game/input.ts'
import type { FeaturePlugin } from '../types.ts'

const LEFT = 1
const DOWN = 2
const released = { pressed: false, value: 0 }
type Pad = NonNullable<ReturnType<Input['readPad']>> & { vibrationActuator?: Gamepad['vibrationActuator'] }
interface MenuPress {
  index: number
  mask: number
  view: Pad & { buttons: Pad['buttons'][number][] }
}

// Left and Down are menu directions but Heavy and Surge read them as
// holds. The normal previous-button check only protects one-shot actions.
const plugin: FeaturePlugin = {
  id: 'menu-dpad-release',
  label: 'Release menu directions before charging Heavy or Surge',
  mount() {
    let live = true
    const pending = new WeakMap<Input, MenuPress>()
    const read = Input.prototype['readPad']
    const filter = Input.prototype['readPad'] = function (this: Input) {
      const pad: Pad | null = read.call(this)
      if (!live) return pad
      let state = pending.get(this)
      const index = this['padIndex']
      if (state && (!pad || state.index !== index || state.view.id !== pad.id)) {
        pending.delete(this)
        state = undefined
      }
      if (!pad) return null
      const buttons = pad.buttons
      const held = (isDown(buttons[BUTTON.left], BUTTON.left) ? LEFT : 0)
        | (isDown(buttons[BUTTON.down], BUTTON.down) ? DOWN : 0)
      if (state) state.mask &= held
      if (!held) return pad
      if (this['padMode']() === 'menu') {
        if (!state) {
          state = { index, mask: 0, view: { id: pad.id, axes: pad.axes, buttons: [] } }
          pending.set(this, state)
        }
        state.mask = held
        return pad
      }
      if (!state?.mask) return pad

      // Browser button arrays are read-only. Reuse a filtered view, leaving
      // other buttons, steering, rumble and non-controller inputs intact.
      const view = state.view
      view.axes = pad.axes
      view.vibrationActuator = pad.vibrationActuator
      view.buttons.length = buttons.length
      for (let i = 0; i < buttons.length; i++) view.buttons[i] = buttons[i]
      if (state.mask & LEFT) view.buttons[BUTTON.left] = released
      if (state.mask & DOWN) view.buttons[BUTTON.down] = released
      return view
    }
    return () => {
      live = false
      if (Input.prototype['readPad'] === filter) Input.prototype['readPad'] = read
    }
  },
}

export default plugin
