import { BaseWalker, type Locomotion, type WalkerState } from '../../bases/walker/walker.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { CitySignal } from './signal.ts'

const plugin: FeaturePlugin = {
  id: 'astra-city-run-polish-v8',
  label: 'City stride and turn timing',
  mount(ctx) {
    const fill = BaseWalker.prototype.locomotion
    const update = MotionDrive.prototype.update
    // Key by the exact state filled for this frame. A preview or merchant
    // cannot consume the player's intent, even if its drive runs first.
    const signals = new WeakMap<Locomotion, { signal: CitySignal; pending: WalkerState | null }>()
    let live = true
    const read = BaseWalker.prototype.locomotion = function (this: BaseWalker, out: Locomotion) {
      fill.call(this, out)
      if (live && ctx.mode === 'city') {
        const entry = signals.get(out)
        if (entry) entry.pending = this.state
        else signals.set(out, { signal: new CitySignal(), pending: this.state })
      }
    }
    const drive = MotionDrive.prototype.update = function (this: MotionDrive, dt, state) {
      const entry = live && dt > 0 && state.calm && ctx.mode === 'city' && signals.get(state)
      if (entry && entry.pending && this.body.root.parent?.name.startsWith('base-hero-')) {
        entry.signal.step(dt, entry.pending, this.place)
        state.speed = entry.signal.speed
        entry.pending = null
      }
      update.call(this, dt, state)
    }
    return () => {
      live = false
      if (BaseWalker.prototype.locomotion === read) BaseWalker.prototype.locomotion = fill
      if (MotionDrive.prototype.update === drive) MotionDrive.prototype.update = update
    }
  },
}
export default plugin
