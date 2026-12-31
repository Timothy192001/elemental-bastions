import { CHAMPION } from '../../bases/integration/stage3/champion.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import type { HeroTarget } from '../../bases/integration/stage3/types.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { isFit } from '../../bases/siege/squads/index.ts'
import { Army, type Order } from '../astra-siege-grand-army-tactics/army.ts'
import { Orders, type Action } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

function troopReach(m: Army['match'], id: number): number {
  for (const band of m.bands.values()) {
    const body = band.bodies.get(id)
    if (!body) continue
    if (band.q.broken) return 0
    return body.role === 'ranged' ? TROOPS.range : TROOPS.reach
  }
  return 0
}

// The outer target list contains structures, ground troops and the enemy
// champion. Check each soldier on Hold, including the edges of a formation.
function contact(m: Army['match'], hold: CommandRequest): HeroTarget | undefined {
  let best = Infinity
  let nearest: HeroTarget | undefined
  for (const t of m['pool']) {
    if (t.thing) continue
    const foe = m.army.soldier(t.id)
    if (foe && !isFit(foe)) continue
    if (!foe && !m.champions.some(c => c.side === 'defender' && c.up && c.stun <= 0)) continue
    const reach = foe ? troopReach(m, t.id) : CHAMPION.reach
    if (!reach) continue
    for (const squad of m.scene.squads) {
      if (m['told'].get(squad.id) !== hold) continue
      const q = m.bands.get(squad.id)?.q
      if (!q || q.broken) continue
      for (const s of q.members) {
        if ((t.z > FACE) !== (s.z > FACE)) continue
        const dx = t.x - s.x, dz = t.z - s.z
        const d2 = dx * dx + dz * dz
        // Champions measure to the edge of a soldier, troops to the centre.
        const range = foe ? reach : reach + s.radius
        if (d2 >= best || d2 >= range * range) continue
        best = d2
        nearest = t
      }
    }
  }
  return nearest
}

const plugin: FeaturePlugin = {
  id: 'siege-hold-volley',
  label: 'Cover the shield line with Volley Fire',
  mount() {
    let live = true
    // Both drawers issue regroup for Hold. Center and Retreat use it too,
    // so remember the accepted request by match and by the action chosen.
    const holds = new WeakMap<Army['match'], CommandRequest>()
    function remember(m: Army['match'], action: Order | Action): void {
      const request = m['last']
      if (action === 'hold' && request?.command === 'regroup') holds.set(m, request)
      else holds.delete(m)
    }

    const give = Army.prototype.give
    const order = Army.prototype.give = function (this: Army, id) {
      const why = give.call(this, id)
      if (live && why === null) remember(this.match, id)
      return why
    }

    const giveLane = Orders.prototype.give
    const lane = Orders.prototype.give = function (this: Orders, action, id) {
      const why = giveLane.call(this, action, id)
      // A detachment leaves the other squads covered.
      // Only All replaces the army order, and only after it succeeds.
      if (live && !id && why === null) remember(this.match, action)
      return why
    }

    const fire = Army.prototype.fire
    const volley = Army.prototype.fire = function (this: Army) {
      const why = fire.call(this)
      const hold = live && holds.get(this.match)
      if (!hold || why !== null || this.match.counter.focus !== null) return why
      // Reuse fire's target list once at launch. The army keeps its own
      // reload, flight, damage and original aim when the line is clear.
      const hit = contact(this.match, hold)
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
      if (Orders.prototype.give === lane) Orders.prototype.give = giveLane
      if (Army.prototype.give === order) Army.prototype.give = give
      if (Army.prototype.fire === volley) Army.prototype.fire = fire
    }
  },
}

export default plugin
