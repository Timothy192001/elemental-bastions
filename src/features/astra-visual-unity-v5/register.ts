import { toFaction } from '../../bases/core/types.ts'
import { RIM } from '../../game/captain.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import type { FeaturePlugin } from '../types.ts'
import { accents } from './materials.ts'

// Whose edge light a fighter wears. The field's sun and sky are world-realism-v2's
// alone: two features leaning the same two lights pulled their colours apart.
const plugin: FeaturePlugin = {
  id: 'astra-visual-unity-v5',
  label: 'Fighter finishes',
  mount() {
    const { player, playerK, flashTime } = RIM
    RIM.player = [...player]
    RIM.flashTime = 0.17
    return () => {
      RIM.player = player
      RIM.playerK = playerK
      RIM.flashTime = flashTime
    }
  },
  update(ctx) {
    const charge = chargeNow.match
    const held = ctx.phase === 'play' && charge.on
    const tint = accents[held ? charge.el : toFaction(ctx.element)]
    const k = held ? charge.level : 0
    // The existing hit flash takes priority at normal strike weight.
    RIM.playerK = 0.16 + 0.26 * k
    RIM.player[0] = tint[0]
    RIM.player[1] = tint[1]
    RIM.player[2] = tint[2]
  },
}
export default plugin
