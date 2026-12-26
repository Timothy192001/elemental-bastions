// Enemy supply wagons that trail the waves of a siege, in Attack and Defend at the War Gate and in the raid on the walkable
// city. Break one and the enemy's next push is slowed; what it carried lies there for the hero to take. They are met on the
// field: nothing is added to the page. See README.md.
import * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Eye, WagonLooks } from './looks.ts'
import type { RaidWagons } from './raid.ts'
import { SUPPLIES, lootWords } from './rules.ts'
import { SiegeWagons } from './siege.ts'

let siege: SiegeWagons | null = null
let raid: RaidWagons | null = null
let looks: WagonLooks | null = null
/** the raid that has been looked at, so that one they cannot join is not tried every frame */
let seen: CityDefense | null = null
/** the siege being played: it has the announcer */
let stage: Stage3 | null = null
const eye = { from: new THREE.Vector3(), dir: new THREE.Vector3() } satisfies Eye

function end(): void {
  siege?.dispose()
  raid?.dispose()
  looks?.dispose()
  siege = raid = looks = stage = null
}

/** Into the base's purse. A siege that is not the player's own (the practice siege) pays nothing. */
function pay(own: boolean): string {
  return lootWords(own ? stage2.earn({ gold: SUPPLIES.gold, essence: SUPPLIES.essence }, 'Supply wagon') : null)
}

/** A wagon that stands is solid for the player's fighter, as the base's walls are. Returns what takes it back. */
function makeSolid(): () => void {
  const was = Stage3.prototype.circles
  const mine = function (this: Stage3): ReturnType<typeof was> {
    const out = was.call(this)
    if (siege?.match === this.match) {
      stage = this
      siege.solids(out)
    }
    return out
  }
  Stage3.prototype.circles = mine
  return () => {
    if (Stage3.prototype.circles === mine) Stage3.prototype.circles = was
  }
}

const failed = (e: unknown): void => console.warn('siege-supply-wagons: no wagons in this fight.', e)

/** Without their bodies they do not come. */
function dress(ctx: FeatureContext, mine: SiegeWagons): void {
  import('./looks.ts').then(({ WagonLooks }) => {
    if (siege !== mine) return
    looks = new WagonLooks(mine.faction, surfaceAt)
    ctx.scene.add(looks.group)
  }).catch((e) => {
    if (siege === mine) end()
    failed(e)
  })
}

function join(on: CityDefense): void {
  Promise.all([import('./raid.ts'), import('./looks.ts')]).then(([{ RaidWagons }, { WagonLooks }]) => {
    if (seen !== on || !on.group.parent) return
    raid = new RaidWagons(on, () => pay(!!loadBasesSave().faction))
    looks = new WagonLooks(raid.faction, on.walls.space.ground)
    on.group.add(looks.group)
  }).catch((e) => {
    if (seen === on) end()
    failed(e)
  })
}

const plugin: FeaturePlugin = {
  id: 'siege-supply-wagons',
  label: 'Siege supply wagons',

  mount(ctx) {
    const leave = joinSieges((m) => {
      end()
      if (!m.o.player) return null
      siege = new SiegeWagons(m, m.o.player, {
        pay: () => pay(stage2.kind === 'siege'),
        say: (text) => (stage as unknown as { h?: { announce?: (t: string) => void } } | null)?.h?.announce?.(text),
      })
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
    if (!looks) return
    const step = ctx.paused ? 0 : dt
    if (raid) looks.update(step, raid.convoy, raid.camera)
    else if (siege) {
      ctx.camera.getWorldPosition(eye.from)
      ctx.camera.getWorldDirection(eye.dir)
      looks.update(step, siege.convoy, eye)
    }
  },
}

export default plugin
