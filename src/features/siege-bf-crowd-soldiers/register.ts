import { toElement } from '../../bases/core/index.ts'
import { Stage3, joinSieges, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import type { Ranks } from './ranks.ts'

// Stage owns both of these for the lifetime of one War Gate battle.
interface Field { h: Stage3Host; world: SiegeWorld }

const plugin: FeaturePlugin = {
  id: 'siege-bf-crowd-soldiers',
  label: 'Battlefield ranks',
  modes: ['siege'],
  mount(ctx) {
    let match: SiegeMatch | null = null
    let field: Field | null = null
    let ranks: Ranks | null = null
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      match = m
      // Keep visual extras out of the walk-up's soldier list and score.
      return { figures: [], step() {}, info: () => m === match ? ranks?.info() ?? {} : {} }
    })
    const clear = () => {
      ranks?.dispose()
      field = ranks = match = null
    }
    const stage = Stage3.prototype, world = SiegeWorld.prototype
    const { init, ready } = stage
    let loading: Promise<void> | undefined
    const { update, dispose } = world
    // Instant rematches call init but skip the loading-screen ready pass.
    const start: Stage3['init'] = function (this: Stage3) {
      init.call(this)
      if (this.match !== match || this.side !== 'attacker') return
      const at = field = this as unknown as Field
      const m = this.match
      loading = Promise.all([
        import('./ranks.ts'), import('./kit.ts').then(mod => mod.fittings()),
        at.h.crowd.prepare(toElement(m.o.attacker)), at.h.crowd.prepare(toElement(m.o.defender)),
      ]).then(([art, kit]) => {
        if (field !== at || match !== m || ranks) return
        ranks = new art.Ranks(m, at.h, kit)
        at.world.root.add(ranks.root)
      }).catch(e => console.warn('Battlefield reserves unavailable', e))
    }
    const prepare: Stage3['ready'] = async function (this: Stage3) {
      await ready.call(this)
      if (this.match === match) await loading
    }
    const draw: SiegeWorld['update'] = function (this: SiegeWorld, dt, camera, gate) {
      update.call(this, dt, camera, gate)
      if (!field || this !== field.world || !ranks) return
      ranks.root.visible = ctx.mode === 'siege' && (match?.stage === 'outer' || match?.phase === 'intro_cutscene')
      if (ranks.root.visible) ranks.update(dt, camera, field.h.tier(), ctx.paused || field.h.reduceMotion())
    }
    const end: SiegeWorld['dispose'] = function (this: SiegeWorld) {
      if (this === field?.world) clear()
      dispose.call(this)
    }
    stage.init = start
    stage.ready = prepare
    world.update = draw
    world.dispose = end
    return () => {
      leave()
      clear()
      if (stage.init === start) stage.init = init
      if (stage.ready === prepare) stage.ready = ready
      if (world.update === draw) world.update = update
      if (world.dispose === end) world.dispose = dispose
    }
  },
}
export default plugin
