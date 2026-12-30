// Let go of a sprint in the walkable base and the hero runs out of it: a few shorter, slower steps, then they stand. They used
// to be at rest within a step. The stick, pushed anywhere, has them back at once. Nothing on the page. README.md.
import { BaseWalker, WALKER } from '../../bases/walker/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { runOut } from './rules.ts'

const plugin: FeaturePlugin = {
  id: 'sprint-run-out',
  label: 'Run out of a sprint',

  mount() {
    const proto = BaseWalker.prototype
    const { update } = proto
    let on = true
    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      const { moveX, moveY, sprint } = input
      const { mv, pace } = this.state
      // The pace falls as it does from a sprint into a walk with the stick held; the walker takes that off in this frame too.
      const less = WALKER.ease * (dt < WALKER.frameMost ? dt : WALKER.frameMost)
      if (!on || !runOut(input, mv.vx, mv.vz, Math.max(WALKER.speed, pace - less), this.orbit.yaw, less)) return update.call(this, dt, input)
      input.sprint = false
      try {
        update.call(this, dt, input)
      } finally {
        input.moveX = moveX
        input.moveY = moveY
        input.sprint = sprint
      }
    }
    proto.update = walked
    return () => {
      on = false
      // (somebody who wrapped it later keeps this one, which now only passes on)
      if (proto.update === walked) proto.update = update
    }
  },
}

export default plugin
