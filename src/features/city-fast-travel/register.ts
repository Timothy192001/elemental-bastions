// Fast travel in the walkable city: the signposts, a button and the minimap's signs take the player to the War Gate, the
// Blacksmith, the Marketplace, the Training Yard and up on the Ramparts, through a short fade. See README.md.
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { addTravelStyles } from './styles.ts'
import { CityTravel } from './travel.ts'

/** The city's compass, asked by its path: where its folder is gone, the map has no signs to keep clear of. */
const compass: Readonly<Record<string, unknown>> = import.meta.env ? import.meta.glob('../city-minimap-compass/register.ts', { eager: true, import: 'default' }) : {}
interface Compass { hud?: { info(): { signs?: readonly { x: number; y: number }[] } } | null }

let travel: CityTravel | null = null

const plugin: FeaturePlugin & { readonly travel: CityTravel | null } = {
  id: 'city-fast-travel',
  label: 'City fast travel',

  mount(ctx) {
    const undress = addTravelStyles()
    const mine = (travel = new CityTravel({
      here: () => ctx.mode === 'city',
      reduceMotion: () => getSettings().reduceMotion,
      warp: (x, z, yaw) => ctx.hook('cityWarp', x, z, yaw),
      signs: () => (Object.values(compass)[0] as Compass | undefined)?.hud?.info().signs ?? [],
    }))
    return () => {
      mine.dispose()
      undress()
      if (travel === mine) travel = null
    }
  },

  update(ctx, dt) {
    if (ctx.mode === 'city') travel?.update(dt)
  },

  /** What runs now, for checks. */
  get travel() {
    return travel
  },
}

export default plugin
