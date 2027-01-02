import { cellAt, orderUnit, type InnerState, type InnerUnit } from '../../bases/siege/inner/index.ts'
import { StreetFight } from '../siege-after-breach/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// Split Up first divides the soldiers by headcount. Exchange destinations
// only when both posts get a shorter approach through the actual streets.
function shorten(fight: StreetFight, s: InnerState): void {
  const sent = fight['sent']
  const routes: { unit: InnerUnit; forge: number; barracks: number }[] = []
  let balance = 0
  for (const unit of s.units) {
    if (unit.side !== 'attacker' || !unit.soldiers || sent.get(unit.id) !== unit.order) continue
    if (unit.order !== 'forge' && unit.order !== 'barracks') continue
    balance += unit.order === 'forge' ? unit.soldiers : -unit.soldiers
    const cell = cellAt(s.nav, unit.x, unit.z)
    const forge = s.fields.forge[cell]
    const barracks = s.fields.barracks[cell]
    if (Number.isFinite(forge) && Number.isFinite(barracks)) routes.push({ unit, forge, barracks })
  }

  // Run only on the accepted order. Each exchange strictly reduces the
  // total route cost, so ties keep the original assignments and we finish.
  let changed
  do {
    changed = false
    for (const a of routes) {
      if (a.unit.order !== 'forge') continue
      for (const b of routes) {
        if (b.unit.order !== 'barracks' || b.forge >= a.forge || a.barracks >= b.barracks) continue
        const next = balance + 2 * (b.unit.soldiers - a.unit.soldiers)
        if (Math.abs(next) > Math.abs(balance)) continue
        balance = next
        orderUnit(s, a.unit.id, 'barracks')
        orderUnit(s, b.unit.id, 'forge')
        // StreetFight releases a squad to the player if its order differs
        // from the one it sent. Keep both under the plan until overridden.
        sent.set(a.unit.id, 'barracks')
        sent.set(b.unit.id, 'forge')
        changed = true
        break
      }
    }
  } while (changed)
}

const plugin: FeaturePlugin = {
  id: 'siege-split-routes',
  label: 'Shorter street routes for Split Up',
  mount() {
    let active = true
    const give = StreetFight.prototype.give
    const route: typeof give = function (this: StreetFight, id) {
      const result = give.call(this, id)
      if (active && result === null && id === 'split' && this.match.o.player === 'attacker' && this.match.inner) {
        shorten(this, this.match.inner)
      }
      return result
    }
    StreetFight.prototype.give = route
    return () => {
      active = false
      if (StreetFight.prototype.give === route) StreetFight.prototype.give = give
    }
  },
}

export default plugin
