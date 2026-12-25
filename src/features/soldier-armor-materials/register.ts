// Leather, cloth and metal that look like what they are on the soldiers of the city and of "Defend": worn a little, with
// their faction's trim. Nothing on the page, nothing to press. See README.md. The running part comes in by itself.
import type { FeaturePlugin } from '../types.ts'
import type { Armoury } from './live.ts'

let live: Armoury | null = null

const plugin: FeaturePlugin = {
  id: 'soldier-armor-materials',
  label: 'Soldier armour materials',

  mount() {
    let mounted = true
    import('./live.ts').then((m) => {
      if (mounted) live = m.startArmoury()
    }).catch((e) => console.error('Soldier armour materials could not be loaded:', e))
    return () => {
      mounted = false
      live?.dispose()
      live = null
    }
  },
}

export default plugin

/** How many materials are dressed now, for checks (lab/check.cjs). */
export const armourInfo = (): ReturnType<Armoury['info']> | null => live?.info() ?? null
/** The layers' strength (0: as if they were not there), for pictures with and without. */
export const armourStrength = (k: number): void => live?.strength(k)
