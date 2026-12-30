import { PART_OF } from '../../bases/integration/stage3/ground.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { wallPart } from '../../bases/siege/walls/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-assault-volley',
  label: 'Support the main assault with Volley Fire',
  mount() {
    let live = true
    // The shield lure and detached squads can give the match its last
    // command. Remember the accepted strike itself, only for this phase.
    const strikes = new WeakMap<CommandRequest, { plan: BattlePlans; turn: number }>()
    const issue = BattlePlans.prototype['issue']
    const remember: typeof issue = function (this: BattlePlans, request) {
      const result = issue.call(this, request)
      if (live && result.ok && this.part === 'strike' && request.command === 'attack-wall' && request.target) {
        strikes.set(request, { plan: this, turn: this.turns })
      }
      return result
    }
    BattlePlans.prototype['issue'] = remember

    const fire = Army.prototype.fire
    const support: typeof fire = function (this: Army) {
      const why = fire.call(this)
      const m = this.match
      if (!live || why !== null || m.counter.focus !== null) return why
      for (const squad of m.scene.squads) {
        const request = m['told'].get(squad.id)
        if (!request?.target || !squad.soldiers) continue
        const strike = strikes.get(request)
        if (!strike || strike.turn !== strike.plan.turns || !strike.plan['members'].has(squad.id)) continue
        const order = m.commander.orders.get(squad.id)
        if (order?.command !== 'attack-wall' || order.target?.id !== request.target) continue
        const wall = wallPart(m.walls, PART_OF[request.target])
        if (!wall || wall.hp <= 0) continue

        // fire() just collected the live hit areas. Lock the middle
        // third of this wall at release, with the normal flight and damage.
        const { minX, maxX, minZ } = wall.box
        const x = (minX + maxX) / 2
        for (const hit of m['pool']) {
          if (!hit.thing || hit.z !== minZ || hit.r !== (maxX - minX) / 6 || Math.abs(hit.x - x) > 0.001) continue
          this.target = hit.id
          this.tx = hit.x
          this.ty = hit.tall * 0.72
          this.tz = hit.z
          break
        }
        break
      }
      return null
    }
    Army.prototype.fire = support
    return () => {
      live = false
      if (Army.prototype.fire === support) Army.prototype.fire = fire
      if (BattlePlans.prototype['issue'] === remember) BattlePlans.prototype['issue'] = issue
    }
  },
}

export default plugin
