// The popup in the running game. The gate's prompt opens the base's War Gate through `stage2.open`; while the hero stands
// at that gate in the walkable base this answers it instead. Everything it starts is the game's own: Attack is the big
// button of the full screen (practice first for a new player, then the search, with its rewards), Defend is the raid.
import type { FactionId } from '../../bases/core/index.ts'
import { gateStatusOf } from '../../bases/hub/index.ts'
import { city } from '../../bases/integration/city-details/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { gateStatus, toHub } from '../../bases/integration/stage2/rules.ts'
import { attackReadiness } from '../../bases/war-gate/index.ts'
import { GatePopup, type GateChoice, type GateWays } from './gate.ts'

function waysOf(f: FactionId): GateWays {
  const p = stage2.load()
  const { attack } = gateStatus(p, gateStatusOf(toHub(p, f), f))
  const { level, title } = attackReadiness(attack)
  return { blocked: level === 'blocked' ? title : null, attack: `${attack.squadReady} of ${attack.squadSize} soldiers ready`, defend: 'Five waves, your garrison' }
}

export interface GateLink {
  /** True: a popup is open and has dealt with it. */
  key(e: KeyboardEvent): boolean
  dispose(): void
}

/** Puts the popup in front of the gate, until it is disposed of. */
export function linkGate(): GateLink {
  let popup: GatePopup | null = null
  const theirs = stage2.open
  const full = (): boolean => theirs.call(stage2, 'war-gate')

  const choose = (c: GateChoice): void => {
    popup = null
    city.hold(false)
    if (c === 'defend') void city.defend(true)
    else if (c === 'train') theirs.call(stage2, 'army')
    else if (c) {
      full()
      // (no such button, or it is shut: the full screen stays open and says why)
      if (c === 'attack') document.querySelector<HTMLButtonElement>('.ebwg-root:not([hidden]) .ebwg-attack .ebwg-go')?.click()
    }
  }

  const mine: typeof theirs = (place) => {
    const root = document.querySelector<HTMLElement>('.ebct-root:not(.ebct-defend)')
    const info = city.isOpen ? city.info() : null
    if (place !== 'war-gate' || !root || !info?.ready || info.defense) return theirs.call(stage2, place)
    if (popup) return true
    let ways: GateWays
    try {
      ways = waysOf(info.faction)
    } catch (e) {
      console.warn('war-gate-army-orders: the full screen instead.', e)
      return full()
    }
    city.hold(true)
    popup = new GatePopup(root, info.faction, ways, choose)
    return true
  }
  stage2.open = mine
  return {
    key(e) {
      popup?.key(e)
      return !!popup
    },
    dispose() {
      if (stage2.open === mine) stage2.open = theirs
      if (popup) city.hold(false)
      popup?.dispose()
      popup = null
    },
  }
}
