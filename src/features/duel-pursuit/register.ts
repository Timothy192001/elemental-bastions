// The opponent of a duel comes after you, however far you go. They used to forget you at 13 m, run off and shuttle to and
// fro on one spot for the rest of the round. Nothing on the page, nothing drawn. README.md.
import { BRAIN } from '../../game/brain.ts'
import { DUEL } from '../../game/duel.ts'
import type { FeaturePlugin } from '../types.ts'

/** The game's bot brain reads these two at every thought: from how far (m) it takes somebody on, and loses them again. */
interface Sight { engageRange: number; leashRange: number }

/** From one side of the ring to the other: it lets nobody further out than 2 m past its edge. (`arena-team-modes` has 46 for
 *  its own fights; that the two differ is how each finds its own number again.) */
export const ACROSS = 2 * (DUEL.ring + 2)

/** The duels that are fought with that brain. The third, Trial 2, has a mind of its own. */
const DUELS: ReadonlySet<string> = new Set(['duel', 'trial'])

const sight = BRAIN as Sight
const own: Sight = { engageRange: BRAIN.engageRange, leashRange: BRAIN.leashRange }

/** Widens the sight in a duel and puts it back outside. Whoever else has set it (a team fight) is left alone. */
function look(mode: string): void {
  const duel = DUELS.has(mode)
  const from = duel ? own.engageRange : ACROSS
  if (sight.engageRange !== from) return
  sight.engageRange = duel ? ACROSS : own.engageRange
  sight.leashRange = duel ? ACROSS : own.leashRange
}

const plugin: FeaturePlugin = {
  id: 'duel-pursuit',
  label: 'Opponents who come after you',
  mount() {
    return () => look('')
  },
  // (both: a team fight that is over puts back what it found in its own `update`, before this one)
  onModeChange: (_ctx, mode) => look(mode),
  update: (ctx) => look(ctx.mode),
}

export default plugin
