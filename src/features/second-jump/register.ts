// The second jump steps off the element that throws the fighter up: one leg pushes, the other knee drives, the arms come down
// with it and go back to the guard, and the legs reach for the ground. Every full fighter, in every mode. No button, nothing on
// the page: how high, how far and how fast is the game's. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { SecondJump } from './second.ts'

const plugin: FeaturePlugin = {
  id: 'second-jump',
  label: 'Second jump',
  mount() {
    let live = true
    const jumps = new WeakMap<MotionBody, SecondJump>()
    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const { update, reset } = drive
    const { write } = body
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (live && dt > 0) {
        let jump = jumps.get(this.body)
        if (!jump) jumps.set(this.body, (jump = new SecondJump()))
        const { vx, vz, yaw } = this.place
        jump.tell(dt, s, vx, vz, yaw)
      }
      update.call(this, dt, s)
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      const jump = live && pose === this.graph.pose ? jumps.get(this) : undefined
      jump?.lay(this, pose)
      write.call(this, pose, loose)
      jump?.seen(this, pose)
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      jumps.get(this.body)?.clear()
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
