// Large attack armies: when the player attacks an enemy base, 20 more soldiers than the squads that fight march over the
// whole width of the field, and up to 60 as army, base and battle grow. No button, no mesh of its own. README.md.
import { joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { LargeArmy } from './army.ts'

/** Only the player's own attack: who defends has the siege as it was. */
export const muster: Muster = (m) => (m.o.player === 'attacker' ? new LargeArmy(m) : null)

const plugin: FeaturePlugin = {
  id: 'large-attack-armies',
  label: 'Large attack armies',
  mount: () => joinSieges(muster),
}

export default plugin
