import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Orders } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

// Each file of four belongs to one party. Same repeating layout as
// siege-bf-lane-orders/ranks.ts, including the split center column.
const COMPANY = [2, 3, 0, 1, 3, 0, 2, 3, 0, 1, 2, 1]

interface Post {
  id: string
  request: CommandRequest
  slots?: Float32Array
}

function hold(a: Army, posts: (Post | undefined)[]): void {
  for (let j = 0; j < posts.length; j++) {
    const post = posts[j]
    if (!post) continue
    const id = post.id
    if (a.match['told'].get(id) !== post.request || !a.match.bands.get(id)?.q.members.length) {
      posts[j] = undefined
      continue
    }

    // Remember the ground occupied on the first tick. Neighbours and
    // the hero can still push a soldier aside, then he returns here.
    const first = !post.slots
    const slots = post.slots ??= new Float32Array(2 * a.size)
    for (let i = 0; i < a['active']; i++) {
      if (COMPANY[(i >> 2) % COMPANY.length] !== j) continue
      if (first) {
        slots[2 * i] = a.figures[i].x
        slots[2 * i + 1] = a.figures[i].z
      }
      a['goalX'][i] = slots[2 * i]
      a['goalZ'][i] = slots[2 * i + 1]
    }
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-detached-hold',
  label: 'Hold the supporting ranks with their squad',
  modes: ['siege'],
  mount() {
    let live = true
    const held = new WeakMap<Army['match'], (Post | undefined)[]>()
    const give = Orders.prototype.give
    const issue = Orders.prototype.give = function (this: Orders, action, id) {
      const why = give.call(this, action, id)
      // The lane guide already handles a Hold on an assigned road.
      if (!live || why !== null || action !== 'hold' || !id) return why
      const p = this.find(id)
      if (!p?.request?.squads || p.lane || this.match['told'].get(id) !== p.request) return why
      let posts = held.get(this.match)
      if (!posts) held.set(this.match, posts = [])
      posts[this.parties.indexOf(p)] = { id, request: p.request }
      return null
    }

    const move = Army.prototype['move']
    const steer = Army.prototype['move'] = function (this: Army, i) {
      // All destinations have been laid out before the first soldier moves.
      if (live && i === 0 && this.match.stage === 'outer') {
        const posts = held.get(this.match)
        if (posts) hold(this, posts)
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
