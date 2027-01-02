// Three PRs that were green on their own, brought onto main in one folder (README.md):
//   #698 blow-rubble        the stones off Stone's blows are broken rock, not dice (`rubble.ts`)
//   #699 fighting-reversals backing off, then going in, is a planted cut, not a skate (`reversals.ts`, over main's plugin)
//   #711 duel-pursuit       get away from your opponent and they come after you (`pursuit.ts`)
// Each part does what its PR did; they are mounted in the order their folders would have had, and taken off the other way.
// Nothing on the page, no button. `update` makes nothing: one look into a Set and one compare of strings a frame.
import type { FeaturePlugin } from '../types.ts'
import { look, TICKS } from './pursuit.ts'
import { reversals } from './reversals.ts'
import { rubble } from './rubble.ts'

/** The mode of the last frame `update` saw; on the frame of a change duel-pursuit had its `update` in any mode. */
let seen = ''

const plugin: FeaturePlugin = {
  id: 'resolve-conflicts-698-699-711',
  label: 'Broken rock, planted cuts and opponents who come after you',
  mount() {
    const offs: Array<() => void> = []
    const off = (): void => {
      for (let i = offs.length - 1; i >= 0; i--) offs[i]()
      offs.length = 0
    }
    try {
      offs.push(rubble.mount())
      // (duel-pursuit took nothing on mount, and on the way out put the brain back)
      offs.push(() => look(''))
      offs.push(reversals.mount())
    } catch (e) {
      off()
      throw e
    }
    seen = ''
    return off
  },
  // (both: a team fight that is over puts back what it found in its own `update`, before this one)
  onModeChange: (_ctx, mode) => look(mode),
  update: (ctx) => {
    const mode = ctx.mode
    if (mode === seen && !TICKS.has(mode)) return
    seen = mode
    look(mode)
  },
}

export default plugin
