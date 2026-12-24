// City crowds: citizens and soldiers who stroll, stand about, talk in small rings and march in file through the walkable
// city, and who notice the player. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { BaseWalker } from '../../bases/walker/index.ts'
import type { FeaturePlugin } from '../types.ts'
import type { CrowdQuality } from './bodies.ts'
import { Town } from './town.ts'

let town: Town | null = null
let walker: BaseWalker | null = null
/** a city whose crowd failed is left without one */
let failed: CityWorld | null = null

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

function end(): void {
  town?.dispose()
  town = null
  walker = null
  failed = null
}

const plugin: FeaturePlugin & { readonly town: Town | null } = {
  id: 'city-npc-crowds',
  label: 'City crowds',

  mount(ctx) {
    end()
    let live = true
    const here = (): boolean => live && (ctx.mode === 'city' || ctx.mode === 'visit')
    // The city hands out neither itself nor its walker: both are met where they take their steps, as `faction-monuments`
    // does. The walker comes first in a frame; its shapes have everything that other features made solid in them too.
    const { update: walk } = BaseWalker.prototype
    const { update: turn } = CityWorld.prototype
    const walks = (BaseWalker.prototype.update = function (this: BaseWalker, dt, input): void {
      walk.call(this, dt, input)
      if (live) walker = this
    })
    const turns = (CityWorld.prototype.update = function (this: CityWorld, dt, player, camera, renderer): void {
      turn.call(this, dt, player, camera, renderer)
      if (!here() || failed === this || !walker || (this.view !== 'defend' && walker.state !== player)) return
      // (this runs inside the city's own frame: it must never stop it)
      try {
        if (town?.world !== this) {
          town?.dispose()
          town = null
          town = new Town(this, phone() ? 'low' : (this.quality as CrowdQuality))
        }
        town.update(dt, player, camera, walker['shapes'])
      } catch (e) {
        console.error('city crowds', e)
        town?.dispose()
        town = null
        failed = this
      }
    })
    return () => {
      live = false
      end()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (BaseWalker.prototype.update === walks) BaseWalker.prototype.update = walk
      if (CityWorld.prototype.update === turns) CityWorld.prototype.update = turn
    }
  },

  update() {
    // (a visit ends in the list of bases, which is no change of mode: its scene has been emptied)
    if (town && !town.bodies.group.parent) end()
  },

  onModeChange() {
    end()
  },

  /** What is shown now, for checks. */
  get town() {
    return town
  },
}

export default plugin
