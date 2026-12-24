// The walkable city's compass strip and minimap, in place of its dial. No hook hands out the city's navigation, so it is
// met where the city steps it: `CityNavigation.update` and `dispose` are wrapped while this feature is on. See README.md.
import { CityNavigation } from '../../bases/city-expansion/city-navigation/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { CompassHud } from './hud.ts'

type Hud = Pick<CompassHud, 'update' | 'dispose' | 'info'>
type Load = () => Promise<(nav: CityNavigation, layer: HTMLElement, city: HTMLElement) => Hud>

const fetchHud: Load = async () => {
  const { CompassHud } = await import('./hud.ts')
  return (nav, layer, city) => new CompassHud(nav, layer, city, () => getSettings().reduceMotion)
}

/** `load`: where the page's part comes from (the tests bring their own). */
export function createCityCompass(load: Load = fetchHud): FeaturePlugin & { readonly hud: Hud | null } {
  let create: Awaited<ReturnType<Load>> | null = null
  let loading = false
  let mounted = false
  /** The navigation of the walk that is on, and what we put on it. */
  let nav: CityNavigation | null = null
  let hud: Hud | null = null

  const leave = (): void => {
    const was = hud
    nav = hud = null
    was?.dispose()
  }

  return {
    id: 'city-minimap-compass',
    label: 'City minimap and compass',

    mount() {
      mounted = true
      const proto = CityNavigation.prototype
      const { update, dispose } = proto
      const stepped = (proto.update = function (this: CityNavigation, dt: number): void {
        update.call(this, dt)
        // (only noted here: the work is done in this feature's own `update`, where a fault cannot stop the city)
        if (mounted) nav = this
      })
      const ended = (proto.dispose = function (this: CityNavigation): void {
        if (this === nav) leave()
        dispose.call(this)
      })
      return () => {
        mounted = false
        leave()
        // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
        if (proto.update === stepped) proto.update = update
        if (proto.dispose === ended) proto.dispose = dispose
      }
    },

    update(ctx, dt) {
      if (!nav || !create || ctx.mode !== 'city') return
      if (!hud) {
        const layer = nav.hud?.root
        const city = layer?.closest<HTMLElement>('.ebct-root')
        if (!layer || !city) return
        hud = create(nav, layer, city)
      }
      hud.update(dt)
    },

    onModeChange(_ctx, mode) {
      if (mode !== 'city' || create || loading) return
      loading = true
      load().then((c) => { create = c })
        .catch((e) => console.warn('The city compass did not come:', e)) // (the dial stays; asked for again with the next walk)
        .finally(() => { loading = false })
    },

    /** What is on the page, for checks. */
    get hud() {
      return hud
    },
  }
}

export default createCityCompass()
