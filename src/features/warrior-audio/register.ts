// The warrior score: a deep drum pulse on the game's own beat with each faction's voice in it, and the weight of a fight
// (a charge gathering, a heavy blow, a parry, a cannon, the horn and the win). All made on the device. See README.md.
import type { FeaturePlugin } from '../types.ts'
import { WarriorAudio, busOf } from './runtime.ts'

let on: WarriorAudio | null = null

const plugin: FeaturePlugin = {
  id: 'warrior-audio',
  label: 'Warrior score and fight sounds',

  mount(ctx) {
    const bus = busOf(ctx)
    if (!bus) return
    const mine = (on = new WarriorAudio(ctx, bus))
    const seen = (): void => mine.seen()
    document.addEventListener('visibilitychange', seen)
    return () => {
      document.removeEventListener('visibilitychange', seen)
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  onModeChange() {
    on?.onModeChange()
  },
}

/** What it is doing (for checks). */
export const warriorAudioInfo = () => on?.info() ?? null

export default plugin
