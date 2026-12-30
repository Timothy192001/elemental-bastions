import { joinSieges, Stage3, type Followers, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import type { Bay } from './ground.ts'
import { Lines, type Orders } from './lines.ts'

interface Sibling {
  trenchSegments?(m: SiegeMatch): readonly Bay[]
  Orders?: new (m: SiegeMatch) => Orders
}
const siblings: Record<string, Sibling> = import.meta.env
  ? import.meta.glob<Sibling>(['../siege-bf-trench-lines/register.ts', '../siege-bf-lane-orders/orders.ts'], { eager: true })
  : {}

interface Host { followers: Followers[]; h: Stage3Host; world: SiegeWorld }

const plugin: FeaturePlugin = {
  id: 'siege-bf-battle-line-ai',
  label: 'Battle lines',
  modes: ['siege'],
  mount(ctx) {
    let current: Lines | null = null
    let host: Host | null = null
    let pending: SiegeMatch | null = null
    let active = true
    const clear = () => {
      current?.dispose()
      current = host = pending = null
    }
    // The field army must finish mustering before the roads are surveyed.
    const leave = joinSieges(m => {
      if (ctx.mode !== 'siege' || m.o.player !== 'attacker') return null
      clear()
      pending = m
      return null
    })
    const stage = Stage3.prototype, world = SiegeWorld.prototype
    const init = stage.init, update = world.update, dispose = world.dispose
    const start = stage.init = function (this: Stage3) {
      init.call(this)
      if (!active || pending !== this.match || this.side !== 'attacker') return
      const at = host = this as unknown as Host
      const cuts = siblings['../siege-bf-trench-lines/register.ts']?.trenchSegments?.(this.match) ?? []
      const Orders = siblings['../siege-bf-lane-orders/orders.ts']?.Orders
      const orders = Orders ? at.followers.find(f => f instanceof Orders) as Orders | undefined : undefined
      const lines = current = new Lines(this.match, at.followers, cuts, at.h.tier(), orders)
      lines.say = text => at.h.announce(text)
      lines.ranks.still = at.h.reduceMotion()
      at.followers.push(lines)
    }
    const draw = world.update = function (this: SiegeWorld, dt, camera, sallied) {
      update.call(this, dt, camera, sallied)
      if (current && this === host?.world) current.ranks.still = host.h.reduceMotion()
    }
    const end = world.dispose = function (this: SiegeWorld) {
      if (this === host?.world) clear()
      dispose.call(this)
    }
    return () => {
      active = false
      leave()
      clear()
      if (stage.init === start) stage.init = init
      if (world.update === draw) world.update = update
      if (world.dispose === end) world.dispose = dispose
    }
  },
}

export default plugin
