// Hit sparks and debris: what flies off a blow in a one-on-one match and in the raid on the walkable city ("Defend"), in the
// element of whoever struck: sparks and ash, ice and spray, rock and dust, leaves and torn air. See README.md.
import type * as THREE from 'three'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { DuelFight, RaidFight, raidOf, type Fight, type Land, type Scrape } from './fights.ts'
import { DebrisMesh } from './mesh.ts'
import { DebrisPool } from './pool.ts'
import { POOL, SHARE, tierFrom, type Tier } from './rules.ts'

interface Running { readonly fight: Fight; readonly pool: DebrisPool; readonly look: DebrisMesh; readonly land: Land; readonly scrape: Scrape }

let on: Running | null = null
let live = false

function end(): void {
  on?.look.dispose()
  on = null
}

function begin(fight: Fight, scene: THREE.Object3D, tier: Tier): Running {
  const pool = new DebrisPool(POOL[tier], fight.ground)
  const { reduceMotion } = getSettings()
  const land: Land = (by, x, y, z, dx, dz, hard, size) =>
    // (fewer while frames run late, and with the player's own Particles setting: both are in LOAD_SHED)
    pool.burst(by, x, y, z, dx, dz, hard, SHARE[tier] * LOAD_SHED.share * (reduceMotion ? 0.5 : 1), size)
  // (with Reduce motion only the blow itself is shown)
  const scrape: Scrape = (by, x, y, z, dx, dz, speed) => {
    if (!reduceMotion) pool.scrape(by, x, y, z, dx, dz, speed)
  }
  return { fight, pool, look: new DebrisMesh(pool, scene), land, scrape }
}

function find(ctx: FeatureContext): Running | null {
  const raid = raidOf(ctx)
  if (raid) {
    let top: THREE.Object3D = raid.group
    while (top.parent) top = top.parent
    return begin(new RaidFight(ctx, raid), top, tierFrom(ctx.hook<{ quality?: string }>('cityInfo').quality))
  }
  const duel = DuelFight.find(ctx)
  return duel && begin(duel, ctx.scene, tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier))
}

const plugin: FeaturePlugin & { readonly now: Pick<Running, 'pool' | 'look'> | null } = {
  id: 'combat-hit-sparks-debris',
  label: 'Hit sparks and debris',

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!(on ??= find(ctx))) return
    if (!on.fight.update(dt, on.land, on.scrape)) return end()
    if (ctx.paused) return
    on.pool.update(dt)
    on.look.draw()
  },

  onModeChange() {
    end()
  },

  /** What flies now, for checks. */
  get now() {
    return on
  },
}

export default plugin
