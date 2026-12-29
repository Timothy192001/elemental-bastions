// Stairs up the front wall of a base under siege (Attack and Defend at the War Gate). The garrison ran up to the wall through
// the empty air, and those who found no room on it stood there, behind it, for the whole siege. Nothing on the page, and
// only looks: README.md.
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { StairLooks, wallStone } from './looks.ts'
import { WallStairs } from './siege.ts'

let siege: WallStairs | null = null
let looks: StairLooks | null = null
/** the siege has been on the screen (it is told of while it is still being built) */
let seen = false

function end(): void {
  siege?.dispose()
  looks?.dispose()
  siege = looks = null
  seen = false
}

/** The flights are solid for the player's fighter, as the walls are. Returns what takes it back. */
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
  id: 'siege-wall-stairs',
  label: 'Stairs up the besieged wall',

  mount(ctx) {
    const leave = joinSieges((m) => {
      end()
      siege = new WallStairs(m)
      // (behind the loading screen, and in the wall's own stone: nothing is compiled for it in the fight)
      looks = new StairLooks(m.o.defender, wallStone(ctx.scene))
      ctx.scene.add(looks.group)
      return siege
    })
    const soften = makeSolid()
    return () => {
      leave()
      soften()
      end()
    }
  },

  onModeChange(_ctx, mode) {
    if (seen && mode !== 'siege') end()
  },

  update(ctx) {
    if (!siege || !looks || ctx.mode !== 'siege') return
    seen = true
    looks.show(1, siege.stands(1))
    looks.show(-1, siege.stands(-1))
  },
}

export default plugin
