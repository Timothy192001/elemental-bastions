import { MATCH } from '../../bases/integration/stage3/match.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import type { HeroTarget } from '../../bases/integration/stage3/types.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { isFit } from '../../bases/siege/squads/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Orders } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

// Keep firing at nearby threats on the approach. Switch to the post
// once a squad on this order is within ground archer range of it.
function covering(m: Army['match'], request: CommandRequest, x: number, z: number): boolean {
  for (const squad of m.scene.squads) {
    if (m['told'].get(squad.id) !== request) continue
    const band = m.bands.get(squad.id)
    if (!band?.q.members.length || band.q.broken) continue
    const dx = band.proxy.x - x, dz = band.proxy.z - z
    if (dx * dx + dz * dz < TROOPS.range * TROOPS.range) return true
  }
  return false
}

// Reuse the launch snapshot and the battlefield's contact radius. Leave
// the usual aim intact when no fighting troops contest the post.
function defender(m: Army['match'], request: CommandRequest): HeroTarget | undefined {
  const post = m.commander.nodes.get('center-2')
  if (!post || !covering(m, request, post.x, post.z)) return
  let nearest = MATCH.notice * MATCH.notice
  let target: HeroTarget | undefined
  for (const hit of m['pool']) {
    if (hit.thing) continue
    const dx = hit.x - post.x, dz = hit.z - post.z
    const d2 = dx * dx + dz * dz
    if (d2 >= nearest) continue
    const s = m.army.soldier(hit.id)
    if (!s || !isFit(s) || m.army.squadOf(s)?.broken) continue
    nearest = d2
    target = hit
  }
  return target
}

const plugin: FeaturePlugin = {
  id: 'siege-center-volley',
  label: 'Cover the Center objective with Volley Fire',
  modes: ['siege'],
  mount() {
    let live = true
    // Hold and Retreat also use regroup. A detachment preserves the
    // army's last request but can leave nobody assigned to the post.
    const centers = new WeakSet<CommandRequest>()
    const give = Orders.prototype.give
    const order = Orders.prototype.give = function (this: Orders, action, id) {
      const why = give.call(this, action, id)
      const request = this.match['last']
      if (live && why === null && action === 'center' && !id && request?.command === 'regroup') {
        centers.add(request)
      }
      return why
    }

    const fire = Army.prototype.fire
    const volley = Army.prototype.fire = function (this: Army) {
      const why = fire.call(this)
      const m = this.match
      const request = m['last']
      if (!live || why !== null || m.counter.focus !== null || !request
        || !centers.has(request)) return why
      const hit = defender(m, request)
      if (hit) {
        this.target = hit.id
        this.tx = hit.x
        this.ty = hit.tall * 0.72
        this.tz = hit.z
      }
      return null
    }
    return () => {
      live = false
      if (Orders.prototype.give === order) Orders.prototype.give = give
      if (Army.prototype.fire === volley) Army.prototype.fire = fire
    }
  },
}

export default plugin
