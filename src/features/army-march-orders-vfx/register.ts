// Army march orders: when Charge or Hold & Fire is given in the raid at the War Gate ("Defend"), the army is seen and heard
// to answer: drums and the squads' horns, standards that wave, and each squad's formation marked on the ground until it
// stands. Found through the hook `cityRaid`; until there is a raid this file is all that runs. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { OrderShow, ShowHost } from './show.ts'

type Show = Pick<OrderShow, 'update' | 'dispose'>
type Open = (raid: CityDefense, host: ShowHost) => Promise<Show>

export function createArmyMarch(open: Open = (raid, host) => import('./show.ts').then((m) => new m.OrderShow(raid, host))): FeaturePlugin {
  let raid: CityDefense | null = null
  let show: Show | null = null

  const end = (): void => {
    show?.dispose()
    show = raid = null
  }

  const begin = (ctx: FeatureContext, mine: CityDefense): void => {
    raid = mine
    const host: ShowHost = {
      volumes: getSettings,
      muted: () => ctx.hook<{ muted: boolean }>('audioDebug').muted,
      still: () => getSettings().reduceMotion,
    }
    open(mine, host).then((s) => (raid === mine ? (show = s) : s.dispose())).catch((e) => console.warn('army-march-orders-vfx could not be loaded:', e))
  }

  return {
    id: 'army-march-orders-vfx',
    label: 'Army march orders',

    mount: () => end,

    update(ctx, dt) {
      const found = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
      // (one that is taken down already has no place for it)
      const now = found?.group.parent ? found : null
      if (now !== raid) {
        end()
        if (now) begin(ctx, now)
      }
      show?.update(dt)
    },
  }
}

export default createArmyMarch()
