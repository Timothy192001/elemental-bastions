// Siege engines: wooden battering rams and trebuchets that stand on the field, in the War Gate's sieges (Attack and Defend)
// and in the raid on the walkable city. A trebuchet's glowing shot marks the ground it will strike, long enough to run; the
// orders, cannons and sorties that are there already bring the engines down. Nothing is added to the page. See README.md.
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { EngineLooks } from './looks.ts'
import type { RaidTrain } from './raid.ts'
import { SiegeTrain } from './siege.ts'

let siege: SiegeTrain | null = null
let raid: RaidTrain | null = null
let looks: EngineLooks | null = null
/** the raid that has been looked at, so that one they cannot join is not tried every frame */
let seen: CityDefense | null = null

function end(): void {
  siege?.dispose()
  raid?.dispose()
  looks?.dispose()
  siege = raid = looks = null
}

/** An engine that stands still is solid for the player's fighter, as the base's walls are. Returns what takes it back. */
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

const failed = (e: unknown): void => console.warn('siege-ram-catapult: no engines in this fight.', e)

/** Unseen engines would strike out of nowhere: without their bodies they do not come. */
function dress(ctx: FeatureContext, mine: SiegeTrain): void {
  import('./looks.ts').then(({ EngineLooks }) => {
    if (siege !== mine) return
    looks = new EngineLooks(mine.faction, mine.match.o.attacker, surfaceAt)
    ctx.scene.add(looks.group)
  }).catch((e) => {
    if (siege === mine) end()
    failed(e)
  })
}

function join(on: CityDefense): void {
  Promise.all([import('./raid.ts'), import('./looks.ts')]).then(([{ RaidTrain }, { EngineLooks }]) => {
    if (seen !== on || !on.group.parent) return
    const train = (raid = new RaidTrain(on))
    looks = new EngineLooks(train.shots.faction, train.shots.faction, on.walls.space.ground)
    train.onLand = (s) => looks?.land(s)
    on.group.add(looks.group)
  }).catch((e) => {
    if (seen === on) end()
    failed(e)
  })
}

const plugin: FeaturePlugin = {
  id: 'siege-ram-catapult',
  label: 'Siege rams and trebuchets',

  mount(ctx) {
    const leave = joinSieges((m) => {
      end()
      if (!m.o.player) return null
      siege = new SiegeTrain(m, m.o.player)
      dress(ctx, siege)
      return siege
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
      if (now) join(now)
    }
    const train = siege ?? raid
    if (train) looks?.update(ctx.paused ? 0 : dt, train.engines, train.shots)
  },
}

export default plugin
