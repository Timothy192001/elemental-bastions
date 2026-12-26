// Wall-archers: in the raid on the walkable base ("Defend") eight of the city's archers hold the gaps in the front
// battlement that the garrison leaves free, and loose volleys of their element by themselves, at the gate first. Volley Focus
// in the Orders drawer sends every arrow at one mark. Until the city is entered this file is all that is loaded. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { ArcherWatch } from './live.ts'

type Code = Pick<typeof import('./live.ts'), 'forget'> & { ArcherWatch: new (raid: CityDefense) => Pick<ArcherWatch, 'raid' | 'update' | 'dispose'> }

/** seconds until a load that failed is tried again */
const AGAIN = 5

export function createWallArchers(load: () => Promise<Code> = () => import('./live.ts')): FeaturePlugin & { readonly now: InstanceType<Code['ArcherWatch']> | null } {
  let code: Code | null = null
  let loading = false
  let wait = 0
  let now: InstanceType<Code['ArcherWatch']> | null = null

  const end = (): void => {
    now?.dispose()
    now = null
  }

  return {
    id: 'defend-wall-archers',
    label: 'Defend wall-archers',

    mount: () => () => {
      end()
      code?.forget()
    },

    onModeChange(_ctx, mode) {
      // (a base screen may lie over the raid for a while: it is still the same one)
      if (mode === 'city' || mode === 'base') return
      end()
      code?.forget()
    },

    update(ctx: FeatureContext, dt) {
      if (ctx.mode !== 'city' && ctx.mode !== 'base') return
      if (!code) {
        wait -= dt
        if (loading || wait > 0) return
        loading = true
        load().then((c) => void (code = c)).catch((e) => {
          wait = AGAIN
          console.warn('defend-wall-archers could not be loaded; it is tried again.', e)
        }).finally(() => (loading = false))
        return
      }
      const found = ctx.hook<CityDefense | null>('cityRaid')
      const raid = found?.group.parent ? found : null
      if (raid !== (now?.raid ?? null)) {
        end()
        if (raid) now = new code.ArcherWatch(raid)
      }
      now?.update(dt)
    },

    /** The archers of the raid being fought, for checks. */
    get now() {
      return now
    },
  }
}

export default createWallArchers()
