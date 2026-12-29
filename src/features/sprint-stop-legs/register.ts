// Letting go of a sprint: the legs come to a stand without a knee folding backwards or a boot jumping. Every full fighter,
// in every mode. Looks only, no buttons, nothing on the page. README.md.
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { StopKnees } from './knees.ts'

let join: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'sprint-stop-legs',
  label: 'Sound knees in a sprint stop',
  onModeChange() { join?.() },
  mount() {
    const proto = MotionDrive.prototype
    let bodies = new WeakMap<MotionDrive, StopKnees>()
    let update: MotionDrive['update'] | null = null
    let reset: MotionDrive['reset']
    let live = true

    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      update!.call(this, dt, s)
      if (!live) return
      let knees = bodies.get(this)
      if (!knees) bodies.set(this, (knees = new StopKnees()))
      if (!(dt > 0) || dt > 0.1 || !s.alive || !s.grounded || s.flying || s.downT >= 0) return knees.reset()
      const { graph, rest } = this.body
      if (knees.step(graph.pose, rest, this.place, graph.state, dt)) this.body.write(graph.pose, graph.loose)
    }
    const restarted = function (this: MotionDrive) {
      bodies.get(this)?.reset()
      reset.call(this)
    }
    // `astra-wave5-base-walk-foot-lock` lays the last of the braking steps over everybody's, and takes its place when the
    // first mode is told: this comes after it.
    const enter = (): void => {
      bodies = new WeakMap()
      if (update) return
      update = proto.update
      reset = proto.reset
      proto.update = moved
      proto.reset = restarted
    }
    join = enter
    return () => {
      live = false
      if (join === enter) join = undefined
      if (update && proto.update === moved) proto.update = update
      if (update && proto.reset === restarted) proto.reset = reset
    }
  },
}
export default plugin
