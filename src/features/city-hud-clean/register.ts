// Clean city HUD organizer: collapses secondary city buttons into a single Menu drawer while keeping essentials visible.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityHudOrganizer } from './organizer.ts'

let organizer: CityHudOrganizer | null = null
let elapsed = 0

function isCityMode(mode: string): boolean {
  return mode === 'city' || mode === 'visit'
}

const plugin: FeaturePlugin = {
  id: 'city-hud-clean',
  label: 'Clean city HUD drawer',

  mount(ctx: FeatureContext) {
    if (typeof document === 'undefined') return
    const mine = (organizer = new CityHudOrganizer(document))
    elapsed = 0
    mine.sync(isCityMode(ctx.mode))
    return () => {
      mine.dispose()
      if (organizer === mine) organizer = null
    }
  },

  onModeChange(_ctx: FeatureContext, mode: string) {
    organizer?.sync(isCityMode(mode))
  },

  update(ctx: FeatureContext, dt: number) {
    if (!organizer) return
    elapsed += dt
    if (elapsed >= 0.75) {
      elapsed = 0
      organizer.sync(isCityMode(ctx.mode))
    }
  },
}

export default plugin
