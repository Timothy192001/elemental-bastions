import { PART_OF } from '../../bases/integration/stage3/ground.ts'
import { wallPart } from '../../bases/siege/walls/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

// The last command may belong to a detachment. Look for a squad still
// carrying the army's explicit Focus Gate or Focus Target order.
function focusedWall(m: Army['match']) {
  for (const squad of m.scene.squads) {
    const request = m['told'].get(squad.id)
    if (request?.command !== 'attack-wall' || !request.target || request.squads) continue
    const order = m.commander.orders.get(squad.id)
    if (order?.command === 'attack-wall' && order.target?.id === request.target) {
      return wallPart(m.walls, PART_OF[request.target])
    }
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-wall-volley',
  label: 'Direct Volley Fire at the selected wall',
  mount() {
    let live = true
    const fire = Army.prototype.fire
    const volley = Army.prototype.fire = function (this: Army) {
      const why = fire.call(this)
      const m = this.match
      if (!live || why !== null || m.counter.focus !== null) return why
      const wall = focusedWall(m)
      if (!wall || wall.hp <= 0) return null

      // fire() just collected the live targets. Each wall has three equal
      // hit areas. Aim at the middle one, keeping its ID for impact even
      // if a different order is given while the arrows are in flight.
      const { minX, maxX, minZ } = wall.box
      const center = (minX + maxX) / 2
      for (const hit of m['pool']) {
        if (!hit.thing || hit.z !== minZ || hit.r !== (maxX - minX) / 6 || Math.abs(hit.x - center) > 0.001) continue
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
    }
  },
}

export default plugin
