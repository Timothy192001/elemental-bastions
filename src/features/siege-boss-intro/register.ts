// Siege boss intro: in the raid on the walkable city ("Defend") the attackers' champion comes with a banner and its
// faction's horn, and has a health bar that calls its phases. Until there is a raid this file is all that runs. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { championOf } from './champion.ts'
import type { Show, ShowHost } from './show.ts'

type Open = (city: HTMLElement, host: ShowHost) => Promise<Pick<Show, 'update' | 'dispose'>>

const open: Open = (city, host) => import('./show.ts').then((m) => m.openShow(city, host, () => getSettings().reduceMotion))

export function createSiegeBossIntro(make: Open = open, find: typeof championOf = championOf): FeaturePlugin {
  let raid: CityDefense | null = null
  let show: Pick<Show, 'update' | 'dispose'> | null = null

  const end = (): void => {
    show?.dispose()
    show = raid = null
  }

  const begin = (ctx: FeatureContext, mine: CityDefense): void => {
    raid = mine
    // (one without a page has nobody to read it)
    const city = mine.walls.hud?.root.closest<HTMLElement>('.ebct-root')
    if (!city) return
    const host: ShowHost = {
      champion: () => find(mine),
      over: () => mine.raid.over,
      volumes: getSettings,
      muted: () => ctx.hook<{ muted: boolean }>('audioDebug').muted,
    }
    make(city, host).then((s) => (raid === mine ? (show = s) : s.dispose())).catch((e) => console.warn('siege-boss-intro could not be loaded:', e))
  }

  return {
    id: 'siege-boss-intro',
    label: 'Siege boss intro',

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

export default createSiegeBossIntro()
