// Army morale: in Attack and Defend each of the player's squads takes heart from victories nearby and from the War Horn and
// loses it with losses nearby. High squads go a little faster and keep their formation, low ones falter. It is shown in one
// row of the Orders drawer and nowhere else. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { HornEar, type HornSaid } from './horn.ts'
import { RaidMorale } from './raid.ts'
import { CSS, MoraleRow } from './row.ts'
import { SiegeMorale } from './siege.ts'

/** `seen`: the game has shown it (a siege is told of while it is still being built). */
let siege: { morale: SiegeMorale; row: MoraleRow; ear: HornEar; seen: boolean } | null = null
let raid: { of: CityDefense; morale: RaidMorale; row: MoraleRow; ear: HornEar } | null = null

function endSiege(): void {
  siege?.morale.dispose()
  siege?.row.dispose()
  siege = null
}

function endRaid(): void {
  raid?.morale.dispose()
  raid?.row.dispose()
  raid = null
}

function followSiege(ctx: FeatureContext, dt: number): void {
  if (!siege) return
  const now = ctx.mode === 'siege' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
  if (now !== siege.morale.match) {
    if (siege.seen) endSiege()
    return
  }
  siege.seen = true
  const said = siege.ear.listen(dt)
  if (said) siege.morale.horn(said.squads ?? [])
  siege.row.update(dt, siege.morale)
}

function followRaid(ctx: FeatureContext, dt: number): void {
  // (a base screen may lie over the raid for a while: it is still the same one)
  const found = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  const now = found?.group.parent ? found : null
  if (raid && raid.of !== now) endRaid()
  if (!now) return
  if (!raid) {
    const ear = new HornEar(() => (now.group.getObjectByName('war-gate-rally-horn')?.userData.info as (() => HornSaid) | undefined)?.())
    raid = { of: now, morale: new RaidMorale(now), row: new MoraleRow('.ebod-raid'), ear }
  }
  if (raid.ear.listen(dt)) raid.morale.horn()
  raid.row.update(dt, raid.morale)
}

const plugin: FeaturePlugin = {
  id: 'army-morale-waves',
  label: 'Army morale',

  mount(ctx) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    const leave = joinSieges((m) => {
      endSiege()
      if (!m.o.player) return null
      const ear = new HornEar(() => ctx.hook<{ followers: HornSaid[] } | null>('siegeInfo')?.followers.find((f) => f.id === 'war-gate-rally-horn'))
      siege = { morale: new SiegeMorale(m), row: new MoraleRow('.ebod-siege'), ear, seen: false }
      return siege.morale
    })
    return () => {
      leave()
      endSiege()
      endRaid()
      style.remove()
    }
  },

  update(ctx, dt) {
    if (siege) followSiege(ctx, dt)
    if (raid || ctx.mode === 'city') followRaid(ctx, dt)
  },
}

export default plugin
