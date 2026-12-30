import { FACE } from '../../bases/integration/stage3/ground.ts'
import { gettingUpSafely } from '../../combat/hit-reactions/machine.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

// Equipment.shot spreads arrows 1.75 m to either side and 1 m in depth.
// Use the same landing area even when fewer arrows are drawn.
function resolveImpact(army: Army): void {
  const m = army.match
  const original = m.army.soldier(army.target)
  // Fallen soldiers stay in the roster longer than the arrows fly.
  // Structures and champions have no entry and keep their original hit.
  if (!original || original.alive) return

  let nearest = Infinity
  for (const band of m.bands.values()) {
    if (band.q.side !== 'defend' || band.onWall) continue
    for (const s of band.q.members) {
      if (!s.alive || gettingUpSafely(s.downT) || (s.z > FACE) !== (army.tz > FACE)) continue
      const dx = s.x - army.tx
      const dz = s.z - army.tz
      if (dx * dx / (1.75 * 1.75) + dz * dz > 1) continue
      const distance = dx * dx + dz * dz
      if (distance >= nearest) continue
      nearest = distance
      army.target = s.id
    }
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-volley-impact',
  label: 'Resolve Volley Fire where the arrows land',
  mount() {
    let live = true
    const step = Army.prototype.step
    const land = Army.prototype.step = function (this: Army, dt) {
      // Only on the impact tick. The army still delivers one normal hit.
      if (live && this.volley > 0 && this.volley <= dt && this.match.stage === 'outer'
        && !this.match.result && this.match.o.player === 'attacker') resolveImpact(this)
      step.call(this, dt)
    }
    return () => {
      live = false
      if (Army.prototype.step === land) Army.prototype.step = step
    }
  },
}

export default plugin
