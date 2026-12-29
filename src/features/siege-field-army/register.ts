// The enemy base's army stands outside its walls when the player attacks it at the War Gate, in two lines across the roads,
// and the player marches with more squads in reserve. Nothing on the page and nothing to press. README.md.
import { Stage3, joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { FieldArmy } from './siege.ts'

/** The siege being fought. */
let field: FieldArmy | null = null

/** Only the player's own attack: a base they defend is besieged as it was. */
export const muster: Muster = (m) => (field = m.o.player === 'attacker' ? new FieldArmy(m) : null)

/** The announcer belongs to the siege's stage (private there), which is known from the moment the walk-up ends. */
function listen(): () => void {
  const was = Stage3.prototype.go
  const mine = function (this: Stage3): void {
    was.call(this)
    if (field?.match !== this.match) return
    const { h } = this as unknown as { h?: { announce?(text: string): void } }
    field.say = (text) => h?.announce?.(text)
  }
  Stage3.prototype.go = mine
  return () => {
    if (Stage3.prototype.go === mine) Stage3.prototype.go = was
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-field-army',
  label: 'Garrison army outside the walls',

  mount() {
    const leave = joinSieges(muster)
    const deaf = listen()
    return () => {
      leave()
      deaf()
      field = null
    }
  },

  onModeChange(_ctx, mode) {
    // (a siege that was left is not kept in memory)
    if (mode !== 'siege') field = null
  },
}

export default plugin
