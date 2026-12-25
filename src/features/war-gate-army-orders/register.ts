// War Gate and army orders: Attack or Defend in a small popup at the base's War Gate, and in the raid ("Defend") one
// switch between Send Out / Charge and Defensive Tactic / Hold & Fire. This file is all that runs until the player is in
// the walkable base; the orders come with the first raid. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { ArmyCommand } from './command.ts'
import type { GateLink } from './gate-link.ts'

type Command = Pick<ArmyCommand, 'raid' | 'key' | 'update' | 'dispose'>

export interface Parts {
  gate(): Promise<GateLink>
  command(raid: CityDefense, host: ConstructorParameters<typeof ArmyCommand>[1]): Promise<Command>
}

const parts: Parts = {
  gate: () => import('./gate-link.ts').then((m) => m.linkGate()),
  command: (raid, host) => import('./command.ts').then((m) => new m.ArmyCommand(raid, host)),
}

export function createArmyOrders(make: Parts = parts): FeaturePlugin {
  let gate: GateLink | null = null
  let linking = false
  let off = true
  let raid: CityDefense | null = null
  let now: Command | null = null

  const end = (): void => {
    now?.dispose()
    now = raid = null
  }
  const failed = (e: unknown): void => console.warn('war-gate-army-orders could not be loaded:', e)

  /** On the window from the start, so before the city's own. */
  const key = (e: KeyboardEvent): void => {
    if (gate?.key(e) || !now?.key(e)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  const link = (): void => {
    if (gate || linking) return
    linking = true
    make.gate().then((u) => (off ? u.dispose() : void (gate = u))).catch(failed).finally(() => (linking = false))
  }

  const begin = (ctx: FeatureContext, mine: CityDefense): void => {
    raid = mine
    make.command(mine, {
      muted: () => ctx.hook<{ muted: boolean }>('audioDebug').muted,
    }).then((c) => (raid === mine ? (now = c) : c.dispose())).catch(failed)
  }

  return {
    id: 'war-gate-army-orders',
    label: 'War Gate and army orders',

    mount() {
      off = false
      window.addEventListener('keydown', key, true)
      return () => {
        off = true
        window.removeEventListener('keydown', key, true)
        end()
        gate?.dispose()
        gate = null
      }
    },

    onModeChange(_ctx, mode) {
      if (mode === 'city') link()
      else end()
    },

    update(ctx, dt) {
      const found = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
      // (one without a page, or already taken down, has no place for the switch)
      const next = found?.walls.hud?.root.parentElement && found.group.parent ? found : null
      if (next !== raid) {
        end()
        if (next) begin(ctx, next)
      }
      now?.update(dt)
    },
  }
}

export default createArmyOrders()
