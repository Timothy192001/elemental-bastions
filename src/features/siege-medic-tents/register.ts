// Field medic tents: two behind the walls that are defended and two by the camp that attacks, in the War Gate's sieges, and
// two behind the gate in the raid on the walkable city. Wounded soldiers of their own side who stand in a tent's ring slowly
// recover. Nothing is added to the page: the orders that are there already bring squads back. See README.md.
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeaturePlugin } from '../types.ts'
import type { TentLooks } from './looks.ts'
import type { RaidTents } from './raid.ts'
import { SiegeTents } from './siege.ts'

let siege: SiegeTents | null = null
let raid: RaidTents | null = null
let looks: TentLooks | null = null
/** the raid that has been looked at, so that one they cannot join is not tried every frame */
let seen: CityDefense | null = null

function end(): void {
  siege?.dispose()
  raid?.dispose()
  looks?.dispose()
  siege = raid = looks = null
}

const failed = (e: unknown): void => console.warn('siege-medic-tents: no tents in this fight.', e)

/** A tent is solid for the player's fighter, as the base's walls are. Returns what takes it back. */
function makeSolid(): () => void {
  const was = Stage3.prototype.circles
  const mine = function (this: Stage3): ReturnType<typeof was> {
    const out = was.call(this)
    if (siege?.match === this.match) siege.solids(out)
    return out
  }
  Stage3.prototype.circles = mine
  return () => {
    if (Stage3.prototype.circles === mine) Stage3.prototype.circles = was
  }
}

function joinRaid(on: CityDefense): void {
  Promise.all([import('./raid.ts'), import('./looks.ts')]).then(([{ RaidTents }, { TentLooks }]) => {
    if (seen !== on || !on.group.parent) return
    const { faction, space } = on.walls
    raid = new RaidTents(on)
    looks = new TentLooks(raid, { attacker: faction, defender: faction }, space.ground)
    on.group.add(looks.group)
  }).catch((e) => {
    if (seen === on) end()
    failed(e)
  })
}

const plugin: FeaturePlugin = {
  id: 'siege-medic-tents',
  label: 'Field medic tents',

  mount(ctx) {
    const leave = joinSieges((m) => {
      end()
      const mine = (siege = new SiegeTents(m))
      // (help that comes out of nowhere would be a riddle: without their picture they do not stand there)
      import('./looks.ts').then(({ TentLooks }) => {
        if (siege !== mine) return
        looks = new TentLooks(mine, m.o, surfaceAt)
        ctx.scene.add(looks.group)
      }).catch((e) => {
        if (siege === mine) end()
        failed(e)
      })
      return mine
    })
    const soften = makeSolid()
    return () => {
      leave()
      soften()
      end()
      seen = null
    }
  },

  update(ctx, dt) {
    if (siege && ctx.hook('siegeMatch') !== siege.match) end()
    // (a base screen may lie over the raid for a while: it is still the same one)
    const found = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
    const now = found?.group.parent ? found : null
    if (now !== seen) {
      if (raid) end()
      seen = now
      if (now) joinRaid(now)
    }
    raid?.update()
    looks?.update(ctx.paused ? 0 : dt)
  },
}

export default plugin
