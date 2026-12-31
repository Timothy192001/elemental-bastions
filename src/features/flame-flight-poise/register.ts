// Whoever flies on jets hangs upright over them when they go nowhere, leans in as they pick up speed and throws their body back
// to brake. Looks only: how high, how far and how fast is the game's. No button, nothing on the page. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { Poise } from './poise.ts'

const plugin: FeaturePlugin = {
  id: 'flame-flight-poise',
  label: 'Poise in flight on jets',
  mount() {
    let live = true
    const poises = new WeakMap<MotionBody, Poise>()
    const kept = makePose()
    const update = swap(MotionDrive.prototype, 'update', (own) => function (this: MotionDrive, dt, s) {
      if (live && dt > 0) {
        let poise = poises.get(this.body)
        // (most bodies never fly)
        if (!poise && s.flying === 'jet') poises.set(this.body, (poise = new Poise()))
        const { vx, vz, yaw } = this.place
        // (`playing` is the last tick's: the clip has the body from the next one on)
        poise?.tell(dt, s, this.playing, vx * Math.sin(yaw) + vz * Math.cos(yaw))
      }
      own.call(this, dt, s)
    })
    const reset = swap(MotionDrive.prototype, 'reset', (own) => function (this: MotionDrive) {
      poises.get(this.body)?.clear()
      own.call(this)
    })
    const write = swap(MotionBody.prototype, 'write', (own) => function (this: MotionBody, pose, loose) {
      const poise = live && pose === this.graph.pose ? poises.get(this) : undefined
      if (!poise || poise.weight <= 0) return own.call(this, pose, loose)
      // (the graph's pose is given back as it was: its next blend must not begin at a pose with this in it)
      copyPose(kept, pose)
      poise.lay(pose, this.rest)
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
