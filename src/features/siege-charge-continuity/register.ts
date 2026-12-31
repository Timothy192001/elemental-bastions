import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Orders, type Party } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

// The lane guide restarts a column from its leading shield on a new
// request. On the same road that shield is already behind the companies
// ahead. Restarting would subtract their depth a second time.
function column(orders: Orders) {
  const layouts = new WeakMap<CommandRequest, Party>()
  const saved = orders.parties.slice()
  let refreshed = false
  let place: Army['place']
  let step: Orders['step']

  // The guide refreshes the parties once before laying out the first
  // file. Keep the new Charge action and speed, but let its progress
  // check see the original request. Never change the commander's orders.
  function refresh(): void {
    step.call(orders)
    const list = orders.parties
    refreshed = true
    for (let j = 0; j < list.length; j++) {
      const p = list[j]
      saved[j] = p
      const layout = p.request && layouts.get(p.request)
      if (layout && layout.id === p.id) list[j] = layout
    }
  }

  function first(this: Army, i: number): void {
    this['place'] = place
    step = orders.step
    const own = Object.hasOwn(orders, 'step')
    orders.step = refresh
    try {
      place.call(this, i)
    } finally {
      if (own) orders.step = step
      else Reflect.deleteProperty(orders, 'step')
      if (refreshed) {
        for (let j = 0; j < saved.length; j++) orders.parties[j] = saved[j]
        refreshed = false
      }
    }
  }

  return {
    layouts,
    march(a: Army, advance: Army['step'], dt: number) {
      let active = false
      for (let j = 0; j < orders.parties.length; j++) {
        const request = orders.parties[j].request
        if (request && layouts.has(request)) {
          active = true
          break
        }
      }
      if (!active) return advance.call(a, dt)
      place = a['place']
      a['place'] = first
      try {
        advance.call(a, dt)
      } finally {
        // No files are placed on a paused tick or with an empty army.
        if (a['place'] === first) a['place'] = place
      }
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-charge-continuity',
  label: 'Keep ranks advancing when a squad charges on its road',
  modes: ['siege'],
  mount() {
    let live = true
    const columns = new WeakMap<Army['match'], ReturnType<typeof column>>()
    const give = Orders.prototype.give
    const issue = Orders.prototype.give = function (this: Orders, action, id) {
      if (!live || action !== 'charge' || !id) return give.call(this, action, id)
      const p = this.find(id)
      const previous = p?.request
      const lane = p?.lane
      const assigned = previous && this.match['told'].get(id) === previous
      const why = give.call(this, action, id)
      if (why === null && assigned && lane && p?.lane === lane && p.request) {
        let c = columns.get(this.match)
        if (!c) columns.set(this.match, c = column(this))
        const key = c.layouts.get(previous)?.request ?? previous
        c.layouts.set(p.request, { ...p, request: key })
      }
      return why
    }

    const advance = Army.prototype.step
    const march = Army.prototype.step = function (this: Army, dt) {
      const c = live && this.match.stage === 'outer' && columns.get(this.match)
      if (c && Object.hasOwn(this, 'place')) c.march(this, advance, dt)
      else advance.call(this, dt)
    }
    return () => {
      live = false
      if (Orders.prototype.give === issue) Orders.prototype.give = give
      if (Army.prototype.step === march) Army.prototype.step = advance
    }
  },
}

export default plugin
