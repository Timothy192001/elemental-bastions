// The sun's day in the walkable city and on its defended walls: one path from a crisp morning through the golden hour to a
// dusk lit by lanterns and braziers. No controls of its own. See README.md.
import type { TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import { SunArc } from './sun-arc.ts'

/** Where "Day and night in your city" (Settings, Display) is kept: off means the hours stand still. */
const SWITCH = 'elemental-bases-day-cycle-v1'
/** Seconds between two looks at it. */
const ASK = 1

let arc: SunArc | null = null
let ask = 0
/** Sets the city's hour as its own button does; made once, for it is handed over every frame. */
let setHour: (hour: TimeOfDay) => void = () => {}

function end(): void {
  arc?.dispose()
  arc = null
}

function passing(): boolean {
  try {
    return localStorage.getItem(SWITCH) !== 'off'
  } catch {
    return true
  }
}

const plugin: FeaturePlugin & { readonly arc: SunArc | null } = {
  id: 'dynamic-day-dusk-lighting',
  label: 'The sun from morning to dusk in the city',

  mount(ctx) {
    setHour = (hour) => ctx.hook('cityTime', hour)
    // met as it is finished, before the first frame: sky, shadows and the light that metal mirrors begin on the sun's path
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const met: CityWorld['build'] = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (whole && live && ctx.mode === 'city') {
        end()
        try {
          arc = new SunArc(this)
          arc.on = passing()
        } catch (e) {
          // (a city in its own light is better than none)
          console.warn('sun arc unavailable', e)
        }
      }
      return whole
    }
    proto.build = met
    return () => {
      live = false
      if (proto.build === met) proto.build = build
      end()
    }
  },

  update(_ctx, dt) {
    if (!arc) return
    if ((ask -= dt) <= 0) {
      ask = ASK
      arc.on = passing()
    }
    arc.raid(setHour)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') end()
  },

  /** The open city's, for checks. */
  get arc() {
    return arc
  },
}

export default plugin
