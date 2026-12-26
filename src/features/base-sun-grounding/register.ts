// Sun shadows for a phone's walkable base, which has no shadow map (its Low quality): buildings, walls, stalls, lamps and
// people stand on the ground instead of floating over it. Nothing on the page. See README.md.
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { BaseWalker } from '../../bases/walker/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { SunGrounding } from './ground.ts'

let open: SunGrounding | null = null

/** Gives one city its shadows. Only this city hears of it. */
function ground(world: CityWorld): void {
  const mine = new SunGrounding(world)
  open = mine
  const { update, switchView, place, dispose } = world
  let fine = true
  world.update = (dt, player, camera, renderer) => {
    update.call(world, dt, player, camera, renderer)
    if (!fine) return
    try {
      mine.update(dt, player, renderer)
    } catch (e) {
      // (the yard is walked on without them)
      fine = false
      mine.dispose()
      console.warn("The yard's shadows:", e)
    }
  }
  world.switchView = (next, player) => {
    switchView.call(world, next, player)
    mine.touch()
  }
  world.place = (index, b, player) => {
    const said = place.call(world, index, b, player)
    mine.touch()
    return said
  }
  world.dispose = () => {
    if (open === mine) open = null
    mine.dispose()
    dispose.call(world)
  }
}

const plugin: FeaturePlugin & { readonly open: SunGrounding | null } = {
  id: 'base-sun-grounding',
  label: 'Base sun grounding',

  mount() {
    const proto = CityWorld.prototype
    const { build } = proto
    // before the city is built: its last step makes every shader ready behind the loading page, these two with them
    const grounded: CityWorld['build'] = function (this: CityWorld, rest) {
      if (!CITY_QUALITY[this.quality].shadows) ground(this)
      return build.call(this, rest)
    }
    proto.build = grounded
    const walker = BaseWalker.prototype
    const { setColliders } = walker
    const told: BaseWalker['setColliders'] = function (this: BaseWalker, all) {
      setColliders.call(this, all)
      open?.hear(all)
    }
    walker.setColliders = told
    return () => {
      if (walker.setColliders === told) walker.setColliders = setColliders
      if (proto.build === grounded) proto.build = build
      open?.dispose()
      open = null
    }
  },

  /** The open city's, for checks. */
  get open() {
    return open
  },
}

export default plugin
