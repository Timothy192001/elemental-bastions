import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Orders } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

// The lane guide interleaves four-soldier files among four squad slots.
const COMPANY = [2, 3, 0, 1, 3, 0, 2, 3, 0, 1, 2, 1]

function waitForHero(a: Army, orders: Orders): void {
  const m = a.match
  let waiting = 0
  for (let j = 0; j < orders.parties.length; j++) {
    const p = orders.parties[j]
    // A new order from outside the lane drawer can take over immediately.
    if (p.action === 'rally' && p.request?.squads && m['told'].get(p.id) === p.request
      && m.commander.orders.get(p.id)?.command === 'follow-hero') {
      waiting |= 1 << j
    }
  }
  if (!waiting) return

  // The ordinary lane guide stops gathering when the hero falls. Its
  // fallback would send these files back to the main army's objectives.
  // Stop only their march, leaving crowd clearance and archery active.
  const x = a['goalX'], z = a['goalZ']
  for (let i = 0; i < a['active']; i++) {
    if (!(waiting & (1 << COMPANY[(i >> 2) % COMPANY.length]))) continue
    x[i] = a.figures[i].x
    z[i] = a.figures[i].z
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-escort-pause',
  label: 'Keep detached escorts together while the hero is down',
  modes: ['siege'],
  mount() {
    let live = true
    const escorts = new WeakMap<Army['match'], Orders>()
    const give = Orders.prototype.give
    const issue = Orders.prototype.give = function (this: Orders, action, id) {
      const why = give.call(this, action, id)
      if (live && why === null && action === 'rally' && id) escorts.set(this.match, this)
      return why
    }

    // All goals are filled before the first soldier moves and refreshed
    // every tick, so Rally resumes on the first frame after recovery.
    const move = Army.prototype['move']
    const steer = Army.prototype['move'] = function (this: Army, i) {
      if (i === 0 && live && this.match.stage === 'outer' && this.match.hero?.up === false) {
        const orders = escorts.get(this.match)
        if (orders) waitForHero(this, orders)
      }
      move.call(this, i)
    }
    return () => {
      live = false
      if (Orders.prototype.give === issue) Orders.prototype.give = give
      if (Army.prototype['move'] === steer) Army.prototype['move'] = move
    }
  },
}

export default plugin
