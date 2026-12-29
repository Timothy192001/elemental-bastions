import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-focused-volley',
  label: 'Aim Volley Fire at the focused turret',
  mount() {
    let live = true
    const fire = Army.prototype.fire
    const volley = Army.prototype.fire = function (this: Army) {
      // Let the army check readiness and prepare the usual fallback shot.
      const why = fire.call(this)
      if (!live || why !== null) return why
      const m = this.match
      const focus = m.counter.focus
      if (focus === null) return null
      const turret = m.turrets.turrets.find(t => t.id === focus)
      if (!turret || turret.hp <= 0 || turret.phase === 'destroyed') return null

      // fire just populated the match's reusable target list. Turret hit
      // points project onto the wall face, but the archers should aim at
      // the actual mount behind it. Keep only numbers across frames.
      for (const target of m['pool']) {
        if (!target.thing || target.x !== turret.x || target.tall !== turret.y
          || target.z !== m.ground.field.wall.faceZ) continue
        this.target = target.id
        this.tx = turret.x
        this.ty = turret.y
        this.tz = turret.z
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
