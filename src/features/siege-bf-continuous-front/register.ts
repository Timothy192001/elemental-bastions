// One continuous front: an attack on a base at the War Gate is one battle from the camp to the Citadel, with no waves. Both
// armies are on the field from the start, reserves walk up from the camp (and in through the breach) as they are needed,
// and nothing on the page or from the announcer counts waves. Defend and the city's raids are as they were. README.md.
//
// Later steps read the front through `currentFront()` (or `plugin.front`): per road, where the armies meet and who holds
// each stretch. Nothing on the page and nothing to press.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Continuity } from './continuous.ts'
import type { FrontView } from './front.ts'

let flow: Continuity | null = null

/** The front of the attack being fought now (the same object all along; read it, never keep what it says), or null. */
export function currentFront(): FrontView | null {
  return flow?.front ?? null
}

const plugin: FeaturePlugin & { readonly front: FrontView | null } = {
  id: 'siege-bf-continuous-front',
  label: 'Siege: one continuous front',
  modes: ['siege'],

  get front(): FrontView | null {
    return currentFront()
  },

  mount() {
    const mine = (flow = new Continuity())
    return () => {
      mine.dispose()
      if (flow === mine) flow = null
    }
  },

  update(ctx: FeatureContext) {
    // (a siege that was left without its stage being put away: nothing of it stays laid over)
    const now = flow?.now
    if (now && ctx.phase !== 'menu' && ctx.hook<unknown>('siegeMatch') !== now.match) flow!.close(now.match)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'siege') flow?.close()
  },
}

export default plugin
