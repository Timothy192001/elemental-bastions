import { isFit, type Soldier, type Squad } from '../../bases/siege/squads/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

// Before release, shift at most one arrow spread across the same formation.
// The fallen soldier still belongs to the roster, but has left its live ranks.
const SPREAD_WIDTH = 3.5

function replacement(army: Army, squad: Squad, fallen: Soldier): Soldier | undefined {
  if (squad.broken) return
  for (const band of army.match.bands.values()) {
    if (band.q !== squad) continue
    if (band.onWall) return
    const wall = army.match.ground.field.wall.faceZ
    let nearest: Soldier | undefined
    let best = SPREAD_WIDTH * SPREAD_WIDTH
    for (const s of squad.members) {
      if (!isFit(s) || s.z > wall) continue
      const dx = s.x - fallen.x, dz = s.z - fallen.z
      const distance = dx * dx + dz * dz
      if (distance >= best) continue
      nearest = s
      best = distance
    }
    return nearest
  }
}

// A volley hits by soldier ID, but the arrows land at a fixed point.
// Estimate that point while the bows are drawn, using the defender's
// current steering goal. A soldier pressed against cover can have full
// steering velocity and still cover no ground.
function aim(army: Army, remaining: number): void {
  const m = army.match
  let s = m.army.soldier(army.target)
  if (!s) return
  const squad = m.army.squadOf(s)
  if (squad?.side !== 'defend') return
  const field = m.ground.field
  const wall = field.wall.faceZ
  if (s.z > wall || army.tz > wall) return
  if (!s.alive) {
    const next = replacement(army, squad, s)
    if (!next) return
    s = next
    army.target = s.id
  }

  army.tx = s.x
  army.tz = s.z
  if (!isFit(s) || s.pace <= 0) return
  const dx = s.tx - s.x, dz = s.tz - s.z
  const along = s.vx * dx + s.vz * dz
  if (along <= 0) return
  // Project the pace onto the route, fading out on sideways steps.
  // Stop at the next waypoint even if the arrows have farther to fly.
  const speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz)
  const fraction = Math.min(1, remaining * s.pace * along / (speed * (dx * dx + dz * dz)))
  army.tx = Math.max(field.bounds.minX, Math.min(field.bounds.maxX, s.x + dx * fraction))
  army.tz = Math.max(field.bounds.minZ, Math.min(wall, s.z + dz * fraction))
}

const plugin: FeaturePlugin = {
  id: 'siege-volley-lead',
  label: 'Lead moving defenders on Volley Fire',
  modes: ['siege'],
  mount() {
    let live = true
    const step = Army.prototype.step
    const draw = Army.prototype.step = function (this: Army, dt) {
      // Archer 7 is in the first release group. Lock the whole spread
      // once it leaves, including when only some arrows are drawn.
      if (live && dt > 0 && this.volley > dt && this.flight(7) < 0
        && this.match.o.player === 'attacker' && this.match.stage === 'outer' && !this.match.result) {
        // Match movement already ran this tick. The volley clock ticks next.
        aim(this, this.volley - dt)
      }
      step.call(this, dt)
    }
    return () => {
      live = false
      if (Army.prototype.step === draw) Army.prototype.step = step
    }
  },
}

export default plugin
