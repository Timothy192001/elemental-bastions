// Grounded contact shadows under fighters, in every mode and in the walkable Base (README.md). On the field it reads the
// game's own contact pass as it passes (match.ts); in the Base it meets each city as it is built (city.ts). One instanced
// mesh and one program per scene, both made before anything is drawn; nothing is made in a frame; no page elements.
import { BaseHero } from '../../bases/hero/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'
import { Yard } from './city.ts'
import { Field } from './field.ts'
import { watchField } from './match.ts'

const ID = 'astra-fighter-ground-contact-shadow'

/** the field's shapes while mounted */
let live: Field | null = null

const plugin: FeaturePlugin = {
  id: ID,
  label: 'Grounded contact shadows under fighters',

  mount(ctx) {
    const field = (live = new Field(ctx.scene, ID))
    let quality: string = getSettings().quality
    /** the cities standing now (a visit builds its own) */
    const yards: Yard[] = []
    const drop = (y: Yard): void => {
      const i = yards.indexOf(y)
      if (i >= 0) yards.splice(i, 1)
      y.field.dispose()
    }
    const yardOf = (w: CityWorld): Yard | null => {
      for (let i = 0; i < yards.length; i++) if (yards[i].world === w) return yards[i]
      return null
    }

    const undo = [
      onSettingsChange((s) => {
        quality = s.quality
      }),
      watchField(ctx.scene, field, () => quality),

      // The walkable Base has its own renderer. The mesh goes into its scene before the city is built, so its program is
      // made ready behind the loading page with the rest; it goes when the scene is cleared (a city closed while loading too).
      around(CityWorld.prototype, 'build', (own, on) => function (this: CityWorld, rest) {
        if (on() && !yardOf(this)) {
          const yard = new Yard(this, ID)
          yards.push(yard)
          const mesh = yard.field.mesh
          const removed = (): void => {
            mesh.removeEventListener('removed', removed)
            drop(yard)
          }
          mesh.addEventListener('removed', removed)
        }
        return own.call(this, rest)
      }),
      around(BaseHero.prototype, 'update', (own, on) => function (this: BaseHero, dt, level) {
        own.call(this, dt, level)
        if (!on()) return
        // the hero walks in the scene of one of the cities (its root may hang from the city's own groups)
        for (let i = 0; i < yards.length; i++) {
          const y = yards[i]
          let top = this.root.parent
          while (top && top.parent) top = top.parent
          if (top === y.world.scene) y.hero = this
        }
      }),
      around(CityWorld.prototype, 'update', (own, on) => function (this: CityWorld, dt, player, camera, renderer) {
        own.call(this, dt, player, camera, renderer)
        if (!on()) return
        const y = yardOf(this)
        if (y) y.frame(player.x, player.z)
      }),
    ]

    return () => {
      for (let i = undo.length - 1; i >= 0; i--) undo[i]()
      while (yards.length) {
        const y = yards[0]
        y.field.mesh.removeFromParent()
        if (yards[0] === y) drop(y)
      }
      field.dispose()
      if (live === field) live = null
    }
  },

  onModeChange() {
    // nothing of the last match stays on the ground of the menu or of the next field before the game measures it again
    live?.clear()
  },
}

export default plugin
