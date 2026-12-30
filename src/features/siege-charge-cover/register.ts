import { FACE } from '../../bases/integration/stage3/ground.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import { isFit, type Soldier } from '../../bases/siege/squads/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

type Match = Army['match']
type Band = NonNullable<ReturnType<Match['bands']['get']>>

function charging(m: Match, band: Band): boolean {
  const request = m['told'].get(band.id)
  if (!request || request.squads || band.q.broken) return false
  // Charge spreads the army out, falling back to a plain wall attack
  // with one squad or one section left. Explicit objectives keep their aim.
  return (request.command === 'scatter' || (request.command === 'attack-wall' && !request.target))
    && m.commander.orders.get(band.id)?.command === request.command
}

// Mirror the ground archers' choice in SiegeMatch.blows. A closer hero or
// detached squad can draw the shot away from the charging column.
function threatened(m: Match, guards: Band, archer: Soldier): Soldier | undefined {
  let nearest = TROOPS.range * TROOPS.range
  let victim: Soldier | undefined
  const reach = TROOPS.range + 9
  for (const band of m.bands.values()) {
    if (band.q.side !== 'attack') continue
    const x = band.proxy.x - guards.proxy.x, z = band.proxy.z - guards.proxy.z
    if (x * x + z * z >= reach * reach) continue
    for (const s of band.q.members) {
      if ((s.z > FACE) !== (archer.z > FACE)) continue
      const dx = s.x - archer.x, dz = s.z - archer.z
      const distance = dx * dx + dz * dz
      if (distance >= nearest) continue
      nearest = distance
      victim = charging(m, band) ? s : undefined
    }
  }
  const hero = m.hero
  if (victim && hero?.up && (hero.z > FACE) === (archer.z > FACE)) {
    const dx = hero.x - archer.x, dz = hero.z - archer.z
    if (dx * dx + dz * dz < nearest) return
  }
  return victim
}

function cover(m: Match): number {
  let id = -1, hp = Infinity
  for (const band of m.bands.values()) {
    if (band.q.side !== 'defend' || band.onWall || band.q.broken) continue
    for (const s of band.q.members) {
      if (!isFit(s) || band.bodies.get(s.id)?.role !== 'ranged') continue
      const ally = threatened(m, band, s)
      if (!ally || ally.hp >= hp) continue
      hp = ally.hp
      id = s.id
    }
  }
  return id
}

const plugin: FeaturePlugin = {
  id: 'siege-charge-cover',
  label: 'Cover charging squads against ranged defenders',
  mount() {
    let live = true
    const fire = Army.prototype.fire
    const volley = Army.prototype.fire = function (this: Army) {
      const why = fire.call(this)
      const m = this.match
      if (!live || why !== null || m.o.player !== 'attacker' || m.counter.focus !== null) return why

      // Only at launch, cover the threatened soldier with the least health.
      // Reuse the shot list and preserve the normal aim on a clear road.
      const id = cover(m)
      if (id < 0) return null
      for (const hit of m['pool']) {
        if (hit.id !== id) continue
        this.target = id
        this.tx = hit.x
        this.tz = hit.z
        this.ty = hit.tall * 0.72
        break
      }
      return null
    }
    return () => {
      live = false
      if (Army.prototype.fire === volley) Army.prototype.fire = fire
    }
  },
}

export default plugin
