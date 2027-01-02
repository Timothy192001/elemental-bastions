import { FACE } from '../../bases/integration/stage3/ground.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { isFit, type Soldier } from '../../bases/siege/squads/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import type { FeaturePlugin } from '../types.ts'

function threat(m: Army['match'], retreats: WeakSet<CommandRequest>): Soldier | undefined {
  let target: Soldier | undefined
  let best = 0
  for (const squad of m.scene.squads) {
    const request = m['told'].get(squad.id)
    if (!request || !retreats.has(request)) continue
    const plan = m.commander.plans.get(squad.id)
    const q = m.bands.get(squad.id)?.q
    if (!plan || plan.arrived || plan.order.command !== 'regroup' || !q || q.broken) continue
    for (const s of q.members) {
      if (!s.alive) continue
      // A close pursuer can be left behind before the arrows land. Look
      // one attack cycle ahead without projecting through a turn in the road.
      const x = plan.order.x - s.x, z = plan.order.z - s.z
      const distance = Math.sqrt(x * x + z * z)
      const step = distance > 0 ? Math.min(1, q.speed * TROOPS.every / distance) : 0
      const px = s.x + x * step, pz = s.z + z * step
      for (const band of m.bands.values()) {
        if (band.q.side !== 'defend' || band.onWall || band.q.broken) continue
        for (const foe of band.q.members) {
          if (!isFit(foe) || (foe.z > FACE) !== (s.z > FACE)) continue
          const reach = band.bodies.get(foe.id)?.role === 'ranged' ? TROOPS.range : TROOPS.reach
          const dx = foe.x - px, dz = foe.z - pz
          // Prefer the enemy whose reach the soldier is deepest inside.
          const margin = reach - Math.sqrt(dx * dx + dz * dz)
          if (margin <= best) continue
          target = foe
          best = margin
        }
      }
    }
  }
  return target
}

const plugin: FeaturePlugin = {
  id: 'siege-retreat-volley',
  label: 'Cover the road back to camp with Volley Fire',
  mount() {
    let live = true
    // Hold also uses regroup. Track only accepted army-wide Retreat taps.
    const retreats = new WeakSet<CommandRequest>()
    const give = Tray.prototype.give
    const record = Tray.prototype.give = function (this: Tray, id) {
      const m = this['match']
      const before = m?.['last']
      give.call(this, id)
      if (!live || id !== 'retreat' || m?.stage !== 'outer') return
      const request = m['last']
      if (request?.command === 'regroup' && !request.squads && request !== before && this['given']?.order === request) {
        retreats.add(request)
      }
    }

    const fire = Army.prototype.fire
    const volley = Army.prototype.fire = function (this: Army) {
      const why = fire.call(this)
      const m = this.match
      if (!live || why !== null || m.o.player !== 'attacker' || m.counter.focus !== null) return why
      const foe = threat(m, retreats)
      if (!foe) return null
      // Copy the launch coordinates before the match reuses its target list.
      for (const hit of m['pool']) {
        if (hit.thing || hit.id !== foe.id) continue
        this.target = hit.id
        this.tx = hit.x
        this.ty = hit.tall * 0.72
        this.tz = hit.z
        break
      }
      return null
    }
    return () => {
      live = false
      if (Tray.prototype.give === record) Tray.prototype.give = give
      if (Army.prototype.fire === volley) Army.prototype.fire = fire
    }
  },
}

export default plugin
