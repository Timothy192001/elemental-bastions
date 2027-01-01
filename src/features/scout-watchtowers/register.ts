// Scout watchtowers: two timber towers on the starter base's front wall, a lookout on each. As a wave comes up, in the raid
// on the walkable base ("Defend") and on both sides of a base siege (Attack and Defend at the War Gate), the lookout raises
// a signal flag and the road they come by is marked on the ground for a few seconds. Nothing is on the page. README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { TowerLook } from './look.ts'
import { RAID_TOWERS, RaidEyes, SIEGE_TOWERS, SIGNAL, SiegeEyes, Watch, YARD_TOWERS, type Eyes, type TowerSpot } from './rules.ts'

/** The streets outside the raid's gate are drawn a little over the ground the garrison walks on. */
const STREET = 0.13

interface Post {
  /** the city, raid or siege it stands in */
  of: object
  watch: Watch
  look: TowerLook
  /** null: nobody comes here */
  eyes: Eyes | null
  wait: number
  /** a siege is made behind the loading screen, before the game shows it */
  shown: boolean
}

let battle: Post | null = null
let yard: Post | null = null

function man(of: object, faction: FactionId, spots: readonly TowerSpot[], eyes: Eyes | null, ground: (x: number, z: number) => number, shadows = true): Post {
  const watch = new Watch(spots)
  return { of, watch, look: new TowerLook(faction, spots, watch, ground, shadows), eyes, wait: 0, shown: false }
}

function leave(): void {
  battle?.look.dispose()
  battle = null
}

function close(): void {
  yard?.look.dispose()
  yard = null
}

function step(p: Post, dt: number): void {
  if (p.eyes && (p.wait -= dt) <= 0) {
    p.wait = SIGNAL.look
    p.eyes.look(p.watch)
  }
  p.watch.step(dt)
  p.look.draw(dt, getSettings().reduceMotion)
}

/** Every walkable base is met as it has been built, before its shaders are compiled: the raid's are then there too. */
function meetBases(): () => void {
  const proto = CityWorld.prototype
  const { build } = proto
  let live = true
  const manned: CityWorld['build'] = async function (this: CityWorld, rest) {
    const whole = await build.call(this, rest)
    const root = whole && live ? this.scene.children.find((o) => o.name === 'outpost') : null
    if (root) {
      close()
      // (it must never keep a city shut)
      try {
        yard = man(this, this.plan.faction, YARD_TOWERS, null, () => 0, CITY_QUALITY[this.quality].shadows)
        root.add(yard.look.group)
      } catch (e) {
        console.warn('scout-watchtowers: no towers in this base.', e)
        close()
      }
    }
    return whole
  }
  proto.build = manned
  return () => {
    live = false
    // (whoever wrapped it after this keeps it: ours only passes on)
    if (proto.build === manned) proto.build = build
  }
}

function overRaid(d: CityDefense): void {
  const { space, faction } = d.walls
  const out = space.plan.gate.maxZ
  battle = man(d, faction, RAID_TOWERS, new RaidEyes(d), (x, z) => space.ground(x, z) + (z > out ? STREET : 0))
  battle.shown = true
  d.group.add(battle.look.group)
}

function find(ctx: FeatureContext): object | null {
  if (ctx.mode === 'siege') return ctx.hook<SiegeMatch | null>('siegeMatch')
  // (a base screen may lie over the raid for a while: it is still the same one)
  const raid = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

const plugin: FeaturePlugin = {
  id: 'scout-watchtowers',
  label: 'Scout watchtowers',

  mount(ctx) {
    const unmeet = meetBases()
    // asked as a siege is built, behind the loading screen: so the towers are compiled with everything else
    const unjoin = joinSieges((m) => {
      leave()
      if (!m.o.player) return null
      battle = man(m, m.o.defender, SIEGE_TOWERS, new SiegeEyes(m), surfaceAt)
      ctx.scene.add(battle.look.group)
      return null
    })
    return () => {
      unjoin()
      unmeet()
      leave()
      close()
    }
  },

  update(ctx, dt) {
    if (yard && !yard.look.inScene) close()
    if (!battle && ctx.mode !== 'city' && ctx.mode !== 'base' && ctx.mode !== 'visit') return
    const now = find(ctx)
    if (battle && battle.of === now) battle.shown = true
    else if (battle?.shown) leave()
    if (!battle && now && ctx.mode !== 'siege') overRaid(now as CityDefense)
    if (ctx.paused) return
    if (battle?.shown) step(battle, dt)
    else if (yard && ctx.mode !== 'base') step(yard, dt)
  },
}

export default plugin

/** What stands and shows now, for checks (lab/check.cjs, the test). */
export const towersNow = (): { battle: Post | null; yard: Post | null } => ({ battle, yard })
