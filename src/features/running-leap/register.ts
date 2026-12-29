// A jump out of a run is a leap: the knee in front drives up, the other leg trails, the arms go against the legs, and the leg
// in front comes down into the next stride. Every full fighter, in every mode; a jump on the spot is as it was. No button,
// nothing on the page: how high, how far and how fast is the game's. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { Leap } from './leap.ts'

const plugin: FeaturePlugin = {
  id: 'running-leap',
  label: 'Running leap',
  mount() {
    let live = true
    const leaps = new WeakMap<MotionBody, Leap>()
    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const { update, reset } = drive
    const { write } = body
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (live && dt > 0) {
        let leap = leaps.get(this.body)
        if (!leap) leaps.set(this.body, (leap = new Leap()))
        const { vx, vz, yaw } = this.place
        leap.tell(dt, s, vx, vz, yaw)
      }
      update.call(this, dt, s)
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      const leap = live && pose === this.graph.pose ? leaps.get(this) : undefined
      leap?.lay(this, pose)
      write.call(this, pose, loose)
      leap?.seen(this, pose)
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      leaps.get(this.body)?.clear()
      reset.call(this)
    }
    drive.update = moved
    drive.reset = restarted
    body.write = posed
    return () => {
      live = false
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (body.write === posed) body.write = write
    }
  },
}

export default plugin
