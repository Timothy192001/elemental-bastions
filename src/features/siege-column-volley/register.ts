import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Turret } from '../../bases/siege/turrets/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

function advancing(plans: BattlePlans, id: string): boolean {
  const m = plans.match
  const order = m.commander.orders.get(id)
  if (!plans['members'].has(id) || order?.command !== 'shield-march'
    || (order.task !== 'gather' && order.task !== 'march')) return false
  const band = m.bands.get(id)
  return !!band?.q.members.length && !band.q.broken
}

// Use the same road coverage as the siege commander. Finish one gun at
// a time, unless another is already lining up a shot on the column.
function battery(plans: BattlePlans): Turret | undefined {
  const m = plans.match
  if (!m.scene.squads.some(s => advancing(plans, s.id))) return
  let best: Turret | undefined
  let aimed = false
  for (const t of m.turrets.turrets) {
    if (t.hp <= 0 || t.phase === 'destroyed') continue
    const firing = t.phase === 'windup' && t.target !== null && advancing(plans, t.target)
    if (!firing && !m['turretLanes'].get(t.id)?.includes(plans['main'])) continue
    if (!best || (firing && !aimed) || (firing === aimed && t.hp < best.hp)) {
      best = t
      aimed = firing
    }
  }
  return best
}

const plugin: FeaturePlugin = {
  id: 'siege-column-volley',
  label: 'Cover the Shield March approach with Volley Fire',
  mount() {
    let live = true
    // A Feint also issues shield orders. Follow the accepted plan itself,
    // so a decoy or an independent squad cannot redirect the archers.
    const columns = new WeakMap<Army['match'], BattlePlans>()
    const give = BattlePlans.prototype.give
    const start = BattlePlans.prototype.give = function (this: BattlePlans, id) {
      const why = give.call(this, id)
      if (live && why === null && id === 'column') columns.set(this.match, this)
      return why
    }

    const fire = Army.prototype.fire
    const volley = Army.prototype.fire = function (this: Army) {
      const why = fire.call(this)
      const m = this.match
      if (!live || why !== null || m.counter.focus !== null) return why
      const plans = columns.get(m)
      if (plans?.plan !== 'column' || plans.part !== 'gather') return null
      const gun = battery(plans)
      if (!gun) return null

      // The match projects turret hit points onto the wall face. Copy the
      // existing launch target now, before another caller reuses the pool.
      for (const hit of m['pool']) {
        if (!hit.thing || hit.x !== gun.x || hit.z !== FACE || hit.tall !== gun.y) continue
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
      if (Army.prototype.fire === volley) Army.prototype.fire = fire
      if (BattlePlans.prototype.give === start) BattlePlans.prototype.give = give
    }
  },
}

export default plugin
