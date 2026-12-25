// A hero's outfit that has been worn: rubbed edges and fine scratches on metal, creases in leather, and the dust of their
// faction's city on the hems. Looks only: nothing on the page, no bone and no clip. See README.md.
import { BaseHero } from '../../bases/hero/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Wearers } from './wearers.ts'

let on: Wearers<BaseHero> | null = null

const plugin: FeaturePlugin & { readonly wearers: Wearers<BaseHero> | null } = {
  id: 'hero-gear-weathering',
  label: 'Hero gear weathering',

  mount() {
    // No hook hands out a hero, so each is met where it is posed: first behind the loading screen, before the city
    // compiles its shaders.
    const mine = (on = new Wearers<BaseHero>())
    const proto = BaseHero.prototype
    const { update, dispose } = proto
    const posed = (proto.update = function (this: BaseHero, dt: number, level = 0): void {
      update.call(this, dt, level)
      if (on === mine && dt > 0) mine.meet(this, dt)
    })
    const gone = (proto.dispose = function (this: BaseHero): void {
      mine.leave(this)
      dispose.call(this)
    })
    return () => {
      if (on === mine) on = null
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (proto.update === posed) proto.update = update
      if (proto.dispose === gone) proto.dispose = dispose
      mine.dispose()
    }
  },

  /** Who wears it, for checks. */
  get wearers() {
    return on
  },
}

export default plugin
