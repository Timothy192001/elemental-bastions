// Field works: the garrison's army outside the walls (siege-field-army) has dug in. Stakes stand beside the roads at each of
// its stands, and a standard in the base's colours, which falls when the stand is lost. Nothing on the page. README.md.
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeaturePlugin } from '../types.ts'
import type { WorksLooks } from './looks.ts'
import { FieldWorks } from './siege.ts'

let siege: FieldWorks | null = null
let looks: WorksLooks | null = null

function end(): void {
  siege?.dispose()
  looks?.dispose()
  siege = looks = null
}

/** The stakes are solid for the player's fighter, as the base's walls are. Returns what takes it back. */
function makeSolid(): () => void {
  const was = Stage3.prototype.circles
  const mine = function (this: Stage3): ReturnType<typeof was> {
    const out = was.call(this)
    if (siege?.match === this.match) siege.solids(out)
    return out
  }
  Stage3.prototype.circles = mine
  return () => {
    if (Stage3.prototype.circles === mine) Stage3.prototype.circles = was
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-field-works',
  label: 'Field works outside the walls',

  mount(ctx) {
    const leave = joinSieges((m) => {
      end()
      if (m.o.player !== 'attacker') return null
      const mine = new FieldWorks(m)
      if (!mine.works.length) return null
      siege = mine
      import('./looks.ts').then(({ WorksLooks }) => {
        if (siege !== mine) return
        looks = new WorksLooks(m.o.defender, mine.works, surfaceAt)
        ctx.scene.add(looks.group)
      }).catch((e) => {
        // (nobody shall run into stakes that are not seen)
        if (siege === mine) end()
        console.warn('siege-field-works: no works on this field.', e)
      })
      return mine
    })
    const soften = makeSolid()
    return () => {
      leave()
      soften()
      end()
    }
  },

  update(ctx, dt) {
    if (!siege) return
    if (ctx.mode !== 'siege' || ctx.hook('siegeMatch') !== siege.match) end()
    else looks?.update(ctx.paused ? 0 : dt, siege.lost)
  },
}

export default plugin
