import { gettingUpSafely } from '../../combat/hit-reactions/machine.ts'
import { isInvulnerable, type MoveState } from '../../game/move.ts'
import { TechniqueRunner, type TechHost, type TechUnit } from '../../game/techniques-run.ts'
import { follow, swap } from '../arena-combat-balance/listen.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'

// Capture the pure immunity check before plugins mount. Reading the live
// getter signals a timed counter, even on a column with no new hit.
const immune = Object.getOwnPropertyDescriptor(MoveRunner.prototype, 'untouched')!.get!

type Fighter = TechUnit & { mv: MoveState; guard: number; downT: number }

function fighter(unit: TechUnit): unit is Fighter {
  return 'dodgeT' in unit.mv && 'guard' in unit && 'downT' in unit
}

const plugin: FeaturePlugin = {
  id: 'technique-evasion',
  label: 'Dodge the lift from Earth Wave, Geyser and Air Cannon',
  mount() {
    let live = true
    let moves: MoveRunner | undefined
    let player: object | undefined
    const hosts = new Map<TechHost, () => void>()
    const stopMoves = follow(MoveRunner.prototype, 'beginOpen', (runner, [match]) => {
      if (!live) return
      moves = runner
      player = match.player
    })

    // The game clears techniques before each match. Guard only the separate
    // launch callback so damage, counters and one-hit tracking run as usual.
    const stopTech = follow(TechniqueRunner.prototype, 'clear', runner => {
      const host = runner['host']
      if (!live || hosts.has(host)) return
      hosts.set(host, swap(host, 'launch', launch => function (this: TechHost, unit, speed) {
        if (live && fighter(unit)) {
          if (unit.guard > 0 || isInvulnerable(unit.mv) || gettingUpSafely(unit.downT)) return
          if (unit === player && moves?.isOpen && immune.call(moves)) return
        }
        launch.call(this, unit, speed)
      }))
    })

    return () => {
      live = false
      player = undefined
      moves = undefined
      stopTech()
      stopMoves()
      for (const restore of hosts.values()) restore()
      hosts.clear()
    }
  },
}

export default plugin
