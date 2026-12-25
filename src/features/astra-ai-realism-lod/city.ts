import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_COLORS, FACTION_IDS } from '../../bases/core/index.ts'
import { rgb } from '../../bases/city-expansion/wall-defense/masonry.ts'
import type { Finishes } from './finish.ts'

export function city(finish: Finishes) {
  const worlds = CityWorld.prototype, guards = GarrisonVisuals.prototype
  const update = worlds.update, march = guards.update
  const seen = new WeakSet<object>()
  let live = true
  const step = worlds.update = function (this: CityWorld, dt, player, camera, renderer) {
    update.call(this, dt, player, camera, renderer)
    if (!live || seen.has(this)) return
    seen.add(this)
    this.scene.traverse(o => {
      if (o.parent?.name === 'living-citizens' && o.name.startsWith('citizens-')) {
        finish.apply(o, this['o'].faction, 'town')
      }
    })
  }
  // Raiders use the same class as defenders, with their own palette.
  const move = guards.update = function (this: GarrisonVisuals, soldiers, dt, time) {
    march.call(this, soldiers, dt, time)
    if (!live || seen.has(this)) return
    seen.add(this)
    const body = this['body']
    const c = body.geometry.getAttribute('color')
    for (const f of FACTION_IDS) {
      const [r,g,b] = rgb(FACTION_COLORS[f].main, .55)
      if (Math.abs(c.getX(0)-r) + Math.abs(c.getY(0)-g) + Math.abs(c.getZ(0)-b) < .002) {
        finish.apply(body, f, 'watch')
        break
      }
    }
  }
  return () => {
    live = false
    if (worlds.update === step) worlds.update = update
    if (guards.update === move) guards.update = march
  }
}
