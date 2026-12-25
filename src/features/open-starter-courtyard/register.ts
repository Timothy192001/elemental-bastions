// The starter base's yard as an open fortress courtyard: trodden earth, a workplace in each corner, and the outer city
// over its walls. It adds nothing to the page. See README.md.
import { CityWorld, type BaseView } from '../../bases/integration/city-details/city.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { OpenCourtyard } from './courtyard.ts'
import { neighbours } from './neighbours.ts'
import { redirect } from './wayfinding.ts'

let yard: OpenCourtyard | null = null

/** The Citadel's level, 1 to 10: a base that cannot be read is a starter's. */
function levelOf(ctx: FeatureContext): number {
  try {
    const { profile } = ctx.hook<{ profile?: { levels?: Record<string, number> } }>('baseInfo')
    return Math.max(1, Math.min(10, Math.floor(profile?.levels?.['citadel-vault'] ?? 1)))
  } catch {
    return 1
  }
}

const plugin: FeaturePlugin & { readonly yard: OpenCourtyard | null } = {
  id: 'open-starter-courtyard',
  label: 'Open starter courtyard',

  mount(ctx) {
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const isOpen = (): CityWorld | null => (yard && yard.world.view !== 'city' ? yard.world : null)
    const undo = [redirect(isOpen)]
    let asked = false

    const opened: CityWorld['build'] = async function (this: CityWorld, rest) {
      try {
        if (!asked) {
          asked = true
          const off = await neighbours(isOpen)
          if (live) undo.push(off)
          else off()
        }
        const [{ OpenCourtyard }, { loadEarth }] = await Promise.all([import('./courtyard.ts'), import('./ground.ts')])
        const scan = await loadEarth(this.quality)
        if (live) prepare(this, (world) => new OpenCourtyard(world, levelOf(ctx), scan))
      } catch (e) {
        // (the base opens with the yard it had)
        console.warn('open courtyard', e)
      }
      const whole = await build.call(this, rest)
      if (whole && yard?.world === this) yard.lay()
      return whole
    }
    proto.build = opened
    return () => {
      live = false
      if (proto.build === opened) proto.build = build
      for (const off of undo.reverse()) off()
      yard?.dispose()
      yard = null
    }
  },

  update() {
    yard?.update()
  },

  onModeChange(ctx, mode) {
    // back from the base's own screens, where the Citadel may have grown
    if (mode === 'city') yard?.lay(levelOf(ctx))
  },

  /** What is open now, for checks. */
  get yard() {
    return yard
  },
}

/** Has one city put its outpost together our way. Only this city hears of it. */
function prepare(world: CityWorld, make: (world: CityWorld) => OpenCourtyard): void {
  const { switchView, place, dispose } = world
  const district = world['makeDistrict']
  let mine: OpenCourtyard | null = null
  world['makeDistrict'] = (view: BaseView) => {
    const d = district.call(world, view)
    if (view === 'city') return d
    try {
      if (!mine) {
        yard?.dispose()
        yard = mine = make(world)
      }
      return mine.open(d, view)
    } catch (e) {
      console.warn('open courtyard', e)
      return d
    }
  }
  world.switchView = (next, player) => {
    switchView.call(world, next, player)
    mine?.show()
    mine?.lay()
  }
  world.place = (index, b, player) => {
    const said = place.call(world, index, b, player)
    mine?.lay()
    return said
  }
  world.dispose = () => {
    mine?.dispose()
    if (yard === mine) yard = null
    dispose.call(world)
  }
}

export default plugin
