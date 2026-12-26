// The Championship Ladder at the Arena doors: Tide, Stone, Flame and Gale, each in 1v1, 2v2 and 3v3. See README.md.
import type { FeaturePlugin } from '../types.ts'
import { Ladder } from './ladder.ts'
import { addStyles } from './styles.ts'

let ladder: Ladder | null = null

const plugin: FeaturePlugin & { readonly ladder: Ladder | null } = {
  id: 'arena-tournament-ladder',
  label: 'Arena Championship Ladder',

  mount(ctx) {
    const css = addStyles()
    const mine = (ladder = new Ladder(ctx))
    // on the window from the start, so before the doors' own keys, which are only there while they are open
    window.addEventListener('keydown', mine.key, true)
    return () => {
      window.removeEventListener('keydown', mine.key, true)
      mine.dispose()
      css.remove()
      ladder = null
    }
  },

  update(_ctx, dt) {
    ladder?.update(dt)
  },

  /** For checks. */
  get ladder() {
    return ladder
  },
}

export default plugin
