import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Orders } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

// The lane guide assigns each file of four to one of the four squad slots.
const COMPANY = [2, 3, 0, 1, 3, 0, 2, 3, 0, 1, 2, 1]

function separate(a: Army, orders: Orders, ranks: Int8Array): void {
  const m = a.match
  const hero = m.hero
  if (!hero?.up) return

  // The commander reserves a distinct escort rank for each squad. Use
  // that same left/right and front/back order for the soldiers behind it.
  let count = 0, lastRow = 0
  for (let j = 0; j < orders.parties.length; j++) {
    const p = orders.parties[j]
    ranks[j] = -1
    if (p.action !== 'rally' || !p.request?.squads || m['told'].get(p.id) !== p.request) continue
    const plan = m.commander.plans.get(p.id)
    if (!plan || plan.lost || plan.order.command !== 'follow-hero') continue
    ranks[j] = plan.rank
    lastRow = Math.max(lastRow, Math.floor(plan.rank / 2))
    count++
  }
  if (count < 2) return

  // Keep the guide's file spacing and wedge profile. Shift each block
  // as a whole, leaving a passage down the middle for the hero.
  const tight = a.shape === 'phalanx'
  const width = tight ? 4 : 8
  const span = width * (tight ? 1 : 1.27)
  const rows = Math.ceil(Math.ceil(a['active'] / 16) * 4 / width)
  const gap = tight ? 1.08 : 1.42
  // Partly depleted companies can differ by a file. Leave a spare row
  // so a trailing archer never takes the next company's front slot.
  const depth = (rows + 1) * gap
  const bounds = m.ground.field.bounds
  // At camp there may be less ground behind the hero than the depth
  // of the formation. Move it forward enough to fit the last row.
  const tail = (lastRow + 1) * depth - gap + (a.shape === 'wedge' ? 3.5 * 1.52 : 0)
  const forward = Math.max(0, bounds.minZ + 0.5 + tail - (hero.z - 2))
  const margin = span + 1.5
  const center = Math.max(bounds.minX + margin, Math.min(bounds.maxX - margin, hero.x))
  const x = a['goalX'], z = a['goalZ']
  for (let i = 0; i < a['active']; i++) {
    const rank = ranks[COMPANY[(i >> 2) % COMPANY.length]]
    if (rank < 0) continue
    // A file changing roads first lines up with a crossing, then moves
    // across it. Leave both parts of the guide's detour alone.
    const from = a.figures[i].x, to = x[i]
    if (Math.abs(to - hero.x) > span / 2) continue
    if (Math.abs(to - from) > 14 && ((from > 14) !== (to > 14) || (from < -14) !== (to < -14))) continue
    x[i] += center - hero.x + (rank % 2 ? 1 : -1) * (span / 2 + 1.5)
    z[i] += forward - Math.floor(rank / 2) * depth
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-rally-spacing',
  label: 'Space out squads rallying to the hero',
  modes: ['siege'],
  mount() {
    let live = true
    const escorts = new WeakMap<Army['match'], Orders>()
    const ranks = new Int8Array(4)
    const give = Orders.prototype.give
    const issue = Orders.prototype.give = function (this: Orders, action, id) {
      const why = give.call(this, action, id)
      if (live && why === null && action === 'rally' && id) escorts.set(this.match, this)
      return why
    }

    // All destinations are ready before the first soldier moves. Keep
    // the army's acceleration, collision checks and draw timing intact.
    const move = Army.prototype['move']
    const steer = Army.prototype['move'] = function (this: Army, i) {
      if (i === 0 && live && this.match.stage === 'outer') {
        const orders = escorts.get(this.match)
        if (orders) separate(this, orders, ranks)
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
