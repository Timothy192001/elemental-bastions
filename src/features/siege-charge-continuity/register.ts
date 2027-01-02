import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Orders, type Party } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

// The lane guide restarts a column from its leading shield on a new
// request. On the same road that shield is already behind the companies
// ahead. Restarting would subtract their depth a second time.
function column(orders: Orders) {
  // An army order shares one request, but each squad can have a
  // different marching start. Keep at most one layout per party slot.
  const layouts: { current: CommandRequest, party: Party }[] = []
  const saved = orders.parties.slice()
  let refreshed = false
  let place: Army['place']
  let step: Orders['step']

  // The guide refreshes the parties once before laying out the first
  // file. Keep the new action and speed, but let its progress
  // check see the original request. Never change the commander's orders.
  function refresh(): void {
    step.call(orders)
    const list = orders.parties
    refreshed = true
    for (let j = 0; j < list.length; j++) {
      const p = list[j]
      saved[j] = p
      const layout = layouts[j]
      if (layout && layout.current === p.request && layout.party.id === p.id) list[j] = layout.party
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
        if (request && layouts[j]?.current === request) {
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
  label: 'Keep ranks advancing on repeated lane orders and charges',
  modes: ['siege'],
  mount() {
    let live = true
    const columns = new WeakMap<Army['match'], ReturnType<typeof column>>()
    const give = Orders.prototype.give
    const issue = Orders.prototype.give = function (this: Orders, action, id) {
      if (!live || action === 'hold' || action === 'rally' || (action === 'charge' && !id)) {
        return give.call(this, action, id)
      }
      // give mutates parties in place. Only carry over a live road order
      // repeated by the player, or a detached Charge on that same road.
      const before = this.parties.map(p => {
        if (!p.lane || !p.request || (id && p.id !== id)) return null
        if (action !== 'charge' && p.action !== action) return null
        return this.match['told'].get(p.id) === p.request ? { ...p } : null
      })
      const why = give.call(this, action, id)
      if (why !== null) return why
      for (let j = 0; j < before.length; j++) {
        const old = before[j], p = this.parties[j]
        if (!old || p.id !== old.id || p.lane !== old.lane || !p.request || p.request === old.request) continue
        let c = columns.get(this.match)
        if (!c) columns.set(this.match, c = column(this))
        const prior = c.layouts[j]
        const request = prior && prior.current === old.request ? prior.party.request : old.request
        c.layouts[j] = { current: p.request, party: { ...p, request } }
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
