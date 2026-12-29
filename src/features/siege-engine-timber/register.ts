// The rams and trebuchets of a siege (Attack and Defend, and the raid on the walkable city) are hewn oak, forged iron, rope and
// dyed cloth: they were plain brown blocks on wheels that did not turn. Looks only: nothing on the page, nothing to press, and
// how the engines roll, strike, throw and break is their own feature's (`siege-ram-catapult`). README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { joinSieges } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { over, type Looks } from './dress.ts'

let undo: (() => void)[] = []
let mounted = false
let asked = false
/** whose rams the next engines are; a raid's are the trebuchets' own side's */
let rams: FactionId | null = null

/** The engines' looks are only fetched with the first fight, and so are these. */
function dress(ctx: FeatureContext): void {
  if (asked) return
  asked = true
  import('../siege-ram-catapult/looks.ts').then(({ EngineLooks }) => {
    if (!mounted) return
    undo.push(over(EngineLooks.prototype as unknown as Looks, (l) => [rams ?? l.faction, ctx.hook<{ tier?: string } | null>('perfInfo')?.tier === 'low' ? 1 : 0]).undo)
  }).catch((e) => {
    asked = false // (asked for again with the next fight)
    console.warn('siege-engine-timber: the engines stay as they were.', e)
  })
}

const plugin: FeaturePlugin = {
  id: 'siege-engine-timber',
  label: 'Siege engine timber',

  mount(ctx) {
    mounted = true
    undo.push(joinSieges((m) => {
      rams = m.o.attacker
      dress(ctx)
      return null
    }))
    return () => {
      mounted = asked = false
      for (const f of undo.reverse()) f()
      undo = []
    }
  },

  onModeChange(ctx, mode) {
    // (a raid is met in the walkable city)
    if (mode !== 'city') return
    rams = null
    dress(ctx)
  },
}

export default plugin
