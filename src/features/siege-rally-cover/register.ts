import { FACE } from '../../bases/integration/stage3/ground.ts'
import { MATCH } from '../../bases/integration/stage3/match.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

// A squad wheel order may be newer than the army's Rally. Only an
// escort still following the army-wide order can call for cover.
function escort(m: Army['match']): boolean {
  for (const squad of m.scene.squads) {
    const request = m['told'].get(squad.id)
    if (request?.command !== 'follow-hero' || request.squads) continue
    if (m.commander.orders.get(squad.id)?.command === 'follow-hero' && m.bands.get(squad.id)?.q.members.length) return true
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'siege-rally-cover',
  label: 'Cover the hero with Volley Fire during Rally',
  mount() {
    let live = true
    const fire = Army.prototype.fire
    const cover = Army.prototype.fire = function (this: Army) {
      const why = fire.call(this)
      const m = this.match
      const hero = m.hero
      if (!live || why !== null || !hero?.up || m.o.player !== 'attacker' || m.counter.focus !== null || !escort(m)) return why

      // Use the same contact radius and wall boundary as the squads.
      // Keep the archers' original shot when nobody threatens the hero.
      let nearest = MATCH.notice * MATCH.notice
      for (const foe of m['pool']) {
        if (foe.thing || (foe.z > FACE) !== (hero.z > FACE)) continue
        const dx = foe.x - hero.x
        const dz = foe.z - hero.z
        const distance = dx * dx + dz * dz
        if (distance >= nearest) continue
        nearest = distance
        this.target = foe.id
        this.tx = foe.x
        this.ty = foe.tall * 0.72
        this.tz = foe.z
      }
      return null
    }
    return () => {
      live = false
      if (Army.prototype.fire === cover) Army.prototype.fire = fire
    }
  },
}

export default plugin
