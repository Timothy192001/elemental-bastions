import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import { Fort, type Castle } from './fort.ts'

type World = Castle & Pick<SiegeWorld, 'dispose' | 'setTier'> & { buildTowers(tone: object): void }

// Locate the exact world during construction. Stage3 then calls the musters
// after the town and keep are in place, before warm-up and the walk-up.
export function createPlugin(): FeaturePlugin {
  let current: Fort | null = null
  return {
    id: 'siege-bf-realistic-base',
    label: 'Fortress masonry and gatehouse',
    modes: ['siege'],
    mount(ctx) {
      const pending = new WeakMap<SiegeMatch, World>()
      const proto = SiegeWorld.prototype as unknown as World
      const build = proto.buildTowers
      let active = true
      const locate = proto.buildTowers = function (this: World, tone) {
        build.call(this, tone)
        if (active && this.match.o.player === 'attacker' && ctx.mode === 'siege') pending.set(this.match, this)
      }
      let clear: (() => void) | undefined
      const leave = joinSieges(match => {
        const world = pending.get(match)
        if (!world || match.o.player !== 'attacker' || ctx.mode !== 'siege') return null
        pending.delete(match)
        clear?.()
        const fort = new Fort(world)
        try {
          fort.build()
        } catch (error) {
          fort.dispose()
          console.warn('siege-bf-realistic-base: original wall retained', error)
          return null
        }
        current = fort
        // Only this attacking world receives instance overrides. Removing
        // them restores the complete prototype chain, including later plugins.
        const end = world.dispose, quality = world.setTier
        const restore = () => {
          if (world.dispose === close) Reflect.deleteProperty(world, 'dispose')
          if (world.setTier === change) Reflect.deleteProperty(world, 'setTier')
          fort.dispose()
          current = null
          clear = undefined
        }
        const change = world.setTier = function (this: World, tier) {
          quality.call(this, tier)
          fort.tier = tier
        }
        const close = world.dispose = function (this: World) {
          restore()
          end.call(this)
        }
        clear = restore
        return null
      })
      return () => {
        active = false
        leave()
        clear?.()
        if (proto.buildTowers === locate) proto.buildTowers = build
      }
    },
    update(ctx) {
      if (current && ctx.mode === 'siege') current.look(ctx.camera.position)
    },
  }
}

export default createPlugin()
