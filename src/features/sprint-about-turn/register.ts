// An about-turn at a full sprint: planted, low and leaning, not spun round like a top. Every full fighter, in every
// match mode; not the walkable base. Looks only, no buttons, nothing on the page. README.md.
import { CaptainAnimator } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { free } from './rules.ts'
import { AboutTurn } from './turn.ts'

let join: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'sprint-about-turn',
  label: 'Planted about-turns in a sprint',
  onModeChange() { join?.() },
  mount() {
    const proto = MotionDrive.prototype
    const boots = CaptainAnimator.prototype
    let groundBoots: CaptainAnimator['groundBoots']
    let bodies = new WeakMap<MotionDrive, AboutTurn>()
    let update: MotionDrive['update'] | null = null
    let reset: MotionDrive['reset']
    let live = true

    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0)) return update!.call(this, dt, s)
      let turn = bodies.get(this)
      if (!turn) bodies.set(this, (turn = new AboutTurn()))
      const { graph, rest } = this.body
      if (dt > 0.1) turn.reset()
      else turn.tell(this.place, dt, !this.casting && free(graph.state, s), rest.leg)
      update!.call(this, dt, s)
      if (!turn.on) return
      const phase = turn.clock(graph.state)
      if (phase >= 0) (graph as unknown as { phase: number }).phase = phase
      turn.lay(graph.pose, rest, this.place, dt)
      this.body.write(graph.pose, graph.loose)
    }
    // Whoever is on the ground by the rules is pulled down until a boot touches: a jolt as they push off, and another if
    // the turn begins in the middle of a stride's flight.
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      const turn = live && this.motion ? bodies.get(this.motion) : undefined
      if (!turn) return groundBoots.call(this, dt, s)
      const { root } = this.motion!.body
      const holder = root.parent
      const pelvis = (turn.pelvis ??= root.getObjectByName('pelvis') ?? null)
      const y = root.position.y
      groundBoots.call(this, dt, s)
      if (!holder || !pelvis) return
      const down = root.position.y
      const to = down < y ? down + (y - down) * turn.flight : down
      // (the drawn hips: other layers lift them on the bone itself)
      const size = holder.matrixWorld.elements[5] || 1
      const hips = (pelvis.matrixWorld.elements[13] - holder.matrixWorld.elements[13]) / size - down
      const by = turn.settle(to + hips, dt) - hips - down
      if (Math.abs(by) < 1e-5) return
      root.position.y += by
      root.updateMatrixWorld(true)
    }
    const restarted = function (this: MotionDrive) {
      bodies.get(this)?.reset()
      reset.call(this)
    }
    // Other layers of the stride take their places when the first mode is told: this comes after them.
    const enter = (): void => {
      bodies = new WeakMap()
      if (update) return
      update = proto.update
      reset = proto.reset
      groundBoots = boots.groundBoots
      proto.update = moved
      proto.reset = restarted
      boots.groundBoots = grounded
    }
    join = enter
    return () => {
      live = false
      if (join === enter) join = undefined
      if (update && boots.groundBoots === grounded) boots.groundBoots = groundBoots
      if (update && proto.update === moved) proto.update = update
      if (update && proto.reset === restarted) proto.reset = reset
    }
  },
}
export default plugin
