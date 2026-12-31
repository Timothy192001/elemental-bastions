import { gettingUpSafely } from '../../combat/hit-reactions/machine.ts'
import { ChargeRunner } from '../../game/element-charge-run.ts'
import type { KitUnit } from '../../game/kit-run.ts'
import { isInvulnerable, type MoveState } from '../../game/move.ts'
import type { FeaturePlugin } from '../types.ts'

// Crowd units only supply height. Fighters also carry a protection timer
// (guard), separate from the held block that a charge can break.
type Fighter = KitUnit & { mv: MoveState; guard: number; downT: number }

function fighter(unit: KitUnit): unit is Fighter {
  return 'dodgeT' in unit.mv && 'guard' in unit && 'downT' in unit
}

const plugin: FeaturePlugin = {
  id: 'charge-evasion',
  label: 'Dodge the full impact of an Element Charge',
  mount() {
    let live = true
    const strike = ChargeRunner.prototype['strike']
    const contact: typeof strike = function (this: ChargeRunner, run, target) {
      // The runner already recorded this crossing. Consume it even on
      // a dodge so the tail cannot hit again when protection expires.
      // Waiting for the damage check would still stun, launch and disarm.
      if (live && fighter(target) && (target.guard > 0 || isInvulnerable(target.mv) || gettingUpSafely(target.downT))) return
      strike.call(this, run, target)
    }
    ChargeRunner.prototype['strike'] = contact
    return () => {
      live = false
      if (ChargeRunner.prototype['strike'] === contact) ChargeRunner.prototype['strike'] = strike
    }
  },
}

export default plugin
