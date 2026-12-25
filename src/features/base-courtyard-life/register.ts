// Life in the starter base's four corners: recruits sparring in the training yard, a handcart going round between the
// small market and the store by the gate wall, scouts at the watchtower, and a supplier at the forge. It adds nothing to
// the page. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { BaseWalker } from '../../bases/walker/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { CourtyardLife, reserve } from './life.ts'

let life: CourtyardLife | null = null
let walker: BaseWalker | null = null
/** a city whose life failed is left without it */
let failed: CityWorld | null = null

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

function end(): void {
  life?.dispose()
  life = null
  walker = null
  failed = null
}

const plugin: FeaturePlugin & { readonly life: CourtyardLife | null } = {
  id: 'base-courtyard-life',
  label: 'Courtyard life',

  mount(ctx) {
    end()
    let live = true
    const here = (): boolean => live && (ctx.mode === 'city' || ctx.mode === 'visit')
    // The city hands out neither itself nor its walker: both are met where they take their steps, as `city-npc-crowds`
    // does. The walker's shapes have everything that other features made solid in them too.
    const { update: walk } = BaseWalker.prototype
    const { update: turn, build } = CityWorld.prototype
    const walks = (BaseWalker.prototype.update = function (this: BaseWalker, dt, input): void {
      walk.call(this, dt, input)
      if (live) walker = this
    })
    // our places are spoken for as soon as the city stands: the crowd and others look for theirs after that
    const builds = (CityWorld.prototype.build = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (whole && live) {
        try {
          reserve(this)
        } catch (e) {
          console.error('courtyard life', e)
        }
      }
      return whole
    })
    const turns = (CityWorld.prototype.update = function (this: CityWorld, dt, player, camera, renderer): void {
      turn.call(this, dt, player, camera, renderer)
      if (!here() || failed === this || !walker || (this.view !== 'defend' && walker.state !== player)) return
      // (this runs inside the city's own frame: it must never stop it)
      try {
        if (life?.world !== this) {
          life?.dispose()
          life = null
          life = new CourtyardLife(this, phone() ? 'low' : this.quality, walker['shapes'], getSettings().reduceMotion)
        }
        life.update(dt, player, walker['shapes'])
      } catch (e) {
        console.error('courtyard life', e)
        life?.dispose()
        life = null
        failed = this
      }
    })
    return () => {
      live = false
      end()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (BaseWalker.prototype.update === walks) BaseWalker.prototype.update = walk
      if (CityWorld.prototype.build === builds) CityWorld.prototype.build = build
      if (CityWorld.prototype.update === turns) CityWorld.prototype.update = turn
    }
  },

  update() {
    // (a visit ends in the list of bases, which is no change of mode: its scene has been emptied)
    if (life && !life.inScene) end()
  },

  onModeChange() {
    end()
  },

  /** What is shown now, for checks. */
  get life() {
    return life
  },
}

export default plugin
