// Day and night in the walkable city: its hours turn slowly by themselves, and at dusk torches, braziers and windows take
// over. A switch in Settings. See README.md.
import type { TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityDay, meetWorld } from './city-day.ts'
import { DaySetting, showSetting } from './setting.ts'

let setting: DaySetting | null = null
let day: CityDay | null = null

function end(): void {
  day?.dispose()
  day = null
}

function begin(ctx: FeatureContext): void {
  end()
  const hour = ctx.hook<{ time: TimeOfDay } | null>('cityInfo')?.time
  if (!setting || !hour) return
  const setHour = (t: TimeOfDay): void => ctx.hook('cityTime', t)
  const world = meetWorld(() => setHour(hour))
  if (world) day = new CityDay(world, { hour, on: setting.on, calm: getSettings().reduceMotion, setHour })
}

const plugin: FeaturePlugin & { readonly day: CityDay | null } = {
  id: 'day-night-cycle',
  label: 'Day and night in the city',

  mount() {
    setting = new DaySetting((on) => day?.setOn(on))
    const hide = showSetting(setting)
    return () => {
      hide()
      end()
      setting = null
    }
  },

  update(ctx, dt) {
    if (!day) return
    // (closed and opened again within one frame: another city, and no other mode)
    if (day.over) begin(ctx)
    day?.update(dt)
  },

  onModeChange(ctx, mode) {
    if (mode === 'city') begin(ctx)
    else end()
  },

  /** The visit's day now, for checks. */
  get day() {
    return day
  },
}

export default plugin
