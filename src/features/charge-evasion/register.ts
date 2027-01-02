import { gettingUpSafely } from '../../combat/hit-reactions/machine.ts'
import { ChargeRunner } from '../../game/element-charge-run.ts'
import type { KitUnit } from '../../game/kit-run.ts'
import { isInvulnerable, type MoveState } from '../../game/move.ts'
import { follow } from '../arena-combat-balance/listen.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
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
    let player: object | undefined
    let moves: MoveRunner | undefined
    const stop = follow(MoveRunner.prototype, 'beginOpen', (runner, [match]) => {
      if (!live) return
      player = match.player
      moves = runner
    })
    const strike = ChargeRunner.prototype['strike']
    const contact: typeof strike = function (this: ChargeRunner, run, target) {
      // The runner already recorded this crossing. Consume it even on
      // a dodge so the tail cannot hit again when protection expires.
      // Waiting for the damage check would still stun, launch and disarm.
      if (live && fighter(target) && (target.guard > 0 || isInvulnerable(target.mv) || gettingUpSafely(target.downT))) return
      // The player's Dodge uses animation markers instead of the roll
      // timer. Read the live getter at contact so a slip still counts
      // toward a timed counter even though we skip the damage callback.
      if (live && target === player && moves?.untouched) return
      strike.call(this, run, target)
    }
    ChargeRunner.prototype['strike'] = contact
    return () => {
      live = false
      player = undefined
      moves = undefined
      stop()
      if (ChargeRunner.prototype['strike'] === contact) ChargeRunner.prototype['strike'] = strike
    }
  },
}

export default plugin
