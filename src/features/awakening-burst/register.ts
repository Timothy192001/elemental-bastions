// Awakening, the biggest moment of a fight, moves the fighter: as the shock rolls out they throw themselves open in the way of
// their element, hold it while the element swells round them, and come back to their guard. Looks only. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { Burst } from './burst.ts'

const plugin: FeaturePlugin = {
  id: 'awakening-burst',
  label: 'Awakening moves the body',
  mount() {
    let live = true
    const bursts = new WeakMap<MotionBody, Burst>()
    const kept = makePose()
    const update = swap(MotionDrive.prototype, 'update', (own) => function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0)) return own.call(this, dt, s)
      let burst = bursts.get(this.body)
      if (!burst) bursts.set(this.body, (burst = new Burst()))
      const { vx, vz } = this.place
      // (`casting` is the last tick's: a move that begins now has the body from the next one on)
      burst.tell(dt, s, this.element, Math.sqrt(vx * vx + vz * vz), this.casting)
      own.call(this, dt, s)
      if (burst.weight > 0.5) this.hand = burst.shape.hand
    })
    const reset = swap(MotionDrive.prototype, 'reset', (own) => function (this: MotionDrive) {
      bursts.get(this.body)?.clear()
      own.call(this)
    })
    const write = swap(MotionBody.prototype, 'write', (own) => function (this: MotionBody, pose, loose) {
      const burst = live && pose === this.graph.pose ? bursts.get(this) : undefined
      if (!burst?.on) return own.call(this, pose, loose)
      // (the graph's pose is given back as it was: whoever reads it, or writes it once more, finds no burst in it)
      copyPose(kept, pose)
      burst.lay(pose, this.rest)
      own.call(this, pose, loose)
      copyPose(pose, kept)
    })
    return () => {
      live = false
      write()
      reset()
      update()
    }
  },
}

export default plugin
