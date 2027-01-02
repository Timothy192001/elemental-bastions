import { Stage3, type Followers, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { trenchSegments } from '../siege-bf-trench-lines/register.ts'
import { Field } from './field.ts'
import { Orders } from './drawer.ts'
import type { View } from './view.ts'

interface Stage { followers: Followers[]; h: Stage3Host }
let current: Field | null = null
let orders: Orders | null = null

const plugin: FeaturePlugin = {
  id: 'siege-bf-massed-march',
  label: 'March in ranks and turn the enemy line',
  modes: ['siege'],
  mount(ctx) {
    let view: View | null = null
    let loading: Promise<void> | undefined
    let active = true
    const clear = () => {
      orders?.dispose()
      orders = null
      view?.dispose()
      view = null
      current?.dispose()
      current = null
    }
    // Muster after all contributors have joined, including the trench
    // survey and the actual field companies. Draw on the same stage clock.
    const proto = Stage3.prototype
    const { init, ready, draw, dispose } = proto
    const start = proto.init = function (this: Stage3) {
      init.call(this)
      if (!active || ctx.mode !== 'siege' || this.match.o.player !== 'attacker') return
      clear()
      const { followers, h } = this as unknown as Stage
      const m = this.match
      const field = current = new Field(m, trenchSegments(m), h.tier())
      field.bind(followers)
      followers.push(field)
      loading = import('./view.ts').then(({ View }) => {
        if (current === field) view = new View(h, m, field.ranks)
      }).catch(error => {
        if (current === field) clear()
        console.warn('Marching ranks unavailable', error)
      })
    }
    const wait = proto.ready = async function (this: Stage3) {
      await ready.call(this)
      if (current?.match === this.match) await loading
    }
    const show = proto.draw = function (this: Stage3, dt, camera, playing, shadow) {
      draw.call(this, dt, camera, playing, shadow)
      if (current?.match === this.match) view?.frame(dt)
    }
    const end = proto.dispose = function (this: Stage3) {
      if (current?.match === this.match) clear()
      dispose.call(this)
    }
    return () => {
      active = false
      clear()
      if (proto.init === start) proto.init = init
      if (proto.ready === wait) proto.ready = ready
      if (proto.draw === show) proto.draw = draw
      if (proto.dispose === end) proto.dispose = dispose
    }
  },
  update(ctx) {
    if (!current) return
    if (ctx.mode !== 'siege' || current.match.stage !== 'outer' || current.match.result) {
      orders?.dispose()
      orders = null
      return
    }
    if (!orders) {
      const root = document.querySelector<HTMLElement>('.ebod-siege.ebat-army')
      if (root) orders = new Orders(root, current)
    }
    orders?.update()
  },
}

export default plugin
