import { BUTTON } from '../../game/gamepad.ts'
import { Input } from '../../game/input.ts'
import type { FeaturePlugin } from '../types.ts'

// Flight reads the Jump hold even without a new press. Remember where A
// went down, so a menu click can't spend flight meter during a fall.
const plugin: FeaturePlugin = {
  id: 'confirm-flight',
  label: 'Keep controller confirmations separate from flight',
  mount() {
    let live = true
    const pending = new WeakMap<Input, { index: number; id: string }>()
    function confirm(input: Input) {
      pending.set(input, { index: input['padIndex'], id: input.padName })
    }

    // Clicking Resume can switch to play inside this very call.
    const menu = Input.prototype['padMenu']
    const navigate = Input.prototype['padMenu'] = function (this: Input, down, prev, lx, ly, dt) {
      if (live && down[BUTTON.a] && !prev[BUTTON.a]) confirm(this)
      menu.call(this, down, prev, lx, ly, dt)
    }

    const poll = Input.prototype['pollPad']
    const sample = Input.prototype['pollPad'] = function (this: Input) {
      poll.call(this)
      if (!live) return
      if (this.wheelOpen && this.padWheel.confirm) confirm(this)
      const pad = pending.get(this)
      if (!pad) return
      if (!this['padPrev'][BUTTON.a] || this['padIndex'] !== pad.index || this.padName !== pad.id) {
        pending.delete(this)
        return
      }
      // Leave raw button history intact for menu edges. Input.sample
      // still combines keyboard and touch Jump after this poll.
      this['padHeld'].jump = false
    }

    return () => {
      live = false
      if (Input.prototype['pollPad'] === sample) Input.prototype['pollPad'] = poll
      if (Input.prototype['padMenu'] === navigate) Input.prototype['padMenu'] = menu
    }
  },
}

export default plugin
