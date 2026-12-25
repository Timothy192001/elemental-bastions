// Siege wave pacing: in the raid on the walkable city ("Defend") each wave marches in a formation of its own, squad by squad,
// with a horn and a line on the page before it and a breather after it, sooner or later by how hard pressed the city is.
// Found through the hook `cityRaid`; until there is a raid this file is all that runs. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { PacingShow, ShowHost } from './show.ts'

type Show = Pick<PacingShow, 'update' | 'dispose'>
type Open = (raid: CityDefense, city: HTMLElement | null, host: ShowHost) => Promise<Show>

export function createSiegeWavePacing(open: Open = (...a) => import('./show.ts').then((m) => m.openShow(...a))): FeaturePlugin {
  let raid: CityDefense | null = null
  let show: Show | null = null

  const end = (): void => {
    show?.dispose()
    show = raid = null
  }

  const begin = (ctx: FeatureContext, mine: CityDefense): void => {
    raid = mine
    const city = mine.walls.hud?.root.closest<HTMLElement>('.ebct-root') ?? null
    const host: ShowHost = {
      volumes: getSettings,
      muted: () => ctx.hook<{ muted: boolean }>('audioDebug').muted,
      still: () => getSettings().reduceMotion,
    }
    open(mine, city, host).then((s) => (raid === mine ? (show = s) : s.dispose())).catch((e) => console.warn('siege-wave-pacing could not be loaded:', e))
  }

  return {
    id: 'siege-wave-pacing',
    label: 'Siege wave pacing',

    mount: () => end,

    update(ctx, dt) {
      const now = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
      if (now !== raid) {
        end()
        if (now) begin(ctx, now)
      }
      show?.update(dt)
    },
  }
}

export default createSiegeWavePacing()
