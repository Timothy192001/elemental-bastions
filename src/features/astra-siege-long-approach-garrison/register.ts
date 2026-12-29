import { Stage3, joinSieges, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { fixedCircles, type Circle } from '../../bases/integration/stage3/ground.ts'
import type { FeaturePlugin } from '../types.ts'
import { extend, Outwatch } from './approach.ts'
import type { Dressing } from './dressing.ts'

// The match already exists when init starts. Roads and cover must be in
// place before SiegeWorld builds, troops before the walk-up takes its roll.
interface Field {
  h: Stage3Host
  fixed: Circle[]
}

const plugin: FeaturePlugin = {
  id: 'astra-siege-long-approach-garrison',
  label: 'Long siege road and outer garrison',
  mount() {
    let active = true
    let current: Stage3 | null = null
    let art: Dressing | null = null
    const clear = () => {
      art?.dispose()
      art = null
      current = null
    }
    const proto = Stage3.prototype
    const { init, draw, dispose, ready } = proto
    let loading: Promise<void> | undefined
    const leave = joinSieges(m => {
      if (!current || current.match !== m) return null
      const watch = new Outwatch(m)
      const stage = current
      loading = import('./dressing.ts').then(({ Dressing }) => {
        if (current === stage) art = new Dressing((stage as unknown as Field).h, m, watch)
      }).catch(e => console.warn('Siege road details unavailable', e))
      return watch
    })
    const prepare: Stage3['init'] = function (this: Stage3) {
      if (active && this.side === 'attacker') {
        clear()
        current = this
        const { h, fixed } = this as unknown as Field
        extend(this.match)
        fixed.splice(0, fixed.length, ...fixedCircles(this.match.ground))
        const hero = h.hero()
        if (hero) hero.z = this.spawn.z
      }
      init.call(this)
    }
    const wait: Stage3['ready'] = async function (this: Stage3) {
      await ready.call(this)
      if (this === current) await loading
    }
    const show: Stage3['draw'] = function (this: Stage3, dt, camera, playing, shadow) {
      draw.call(this, dt, camera, playing, shadow)
      if (this === current) art?.update()
    }
    const end: Stage3['dispose'] = function (this: Stage3) {
      if (this === current) clear()
      dispose.call(this)
    }
    proto.init = prepare
    proto.ready = wait
    proto.draw = show
    proto.dispose = end
    return () => {
      active = false
      leave()
      clear()
      if (proto.init === prepare) proto.init = init
      if (proto.ready === wait) proto.ready = ready
      if (proto.draw === show) proto.draw = draw
      if (proto.dispose === end) proto.dispose = dispose
    }
  },
}

export default plugin
