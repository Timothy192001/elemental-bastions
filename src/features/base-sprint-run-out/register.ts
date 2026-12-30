// Letting go of a sprint in the walkable base: the hero slows over a few steps instead of standing still at once. While they
// do, the walker is handed a stick that eases off along the way they were going, so walls, prompts, the camera, the footsteps
// and the fighter's own run, jog and walk all go on as if a thumb did it. Nothing on the page. README.md.
import { BaseWalker, WALKER, noInput } from '../../bases/walker/index.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { RUN_OUT, RunOut } from './rules.ts'

const HOMES = ['city', 'visit']
/** whoever stands this near the walker is the hero (m) */
const SAME = 0.12

const plugin: FeaturePlugin = {
  id: 'base-sprint-run-out',
  label: 'Running out a sprint in the base',
  modes: HOMES,
  mount(ctx) {
    let live = true
    let whose: BaseWalker | null = null
    const run = new RunOut()
    /** the stick that eases off (one, used again each frame) */
    const eased = noInput()
    /** how fast the hero still runs (m/s; 0: they do not, or are not told so) and which way */
    let going = 0
    let goX = 0
    let goZ = 0
    const walker = BaseWalker.prototype
    const { update } = walker

    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      if (!live || !HOMES.includes(ctx.mode)) return update.call(this, dt, input)
      if (whose !== this) {
        whose = this
        run.stop()
      }
      const s = this.state
      const led = input.moveX !== 0 || input.moveY !== 0
      // (let go beside a station it is meant to be used: there they stop as short as ever)
      const stay = input.interact || this.prompt !== null
      if (!run.ask(Math.min(WALKER.frameMost, dt), led, stay, s.x, s.z, s.mv.vx, s.mv.vz)) update.call(this, dt, input)
      else {
        // (seen from the camera, as a thumb's push is: `stickToWorld` the other way round)
        const sin = Math.sin(this.orbit.yaw)
        const cos = Math.cos(this.orbit.yaw)
        const push = Math.min(1, run.pace / Math.max(WALKER.speed, s.pace - WALKER.ease * dt))
        eased.moveX = (run.uz * sin - run.ux * cos) * push
        eased.moveY = (run.ux * sin + run.uz * cos) * push
        eased.lookX = input.lookX
        eased.lookY = input.lookY
        eased.wheel = input.wheel
        update.call(this, dt, eased)
      }
      run.took(s.x, s.z, s.speed)
      going = 0
      if (run.pace > 0) {
        going = run.pace
        goX = run.ux
        goZ = run.uz
      } else if (led && !input.sprint && s.speed > RUN_OUT.legs) {
        // (Shift let go, the stick still held: the same easing off, by the walker's own hand)
        going = s.speed
        const v = Math.sqrt(s.mv.vx * s.mv.vx + s.mv.vz * s.mv.vz) || 1
        goX = s.mv.vx / v
        goZ = s.mv.vz / v
      }
    }
    walker.update = walked

    // Nobody tells the hero's body in the base what the stick wants, so it takes slowing this hard for standing still, and at
    // 7 m/s it left off running and slid. While they run on it is told so.
    const drive = MotionDrive.prototype
    const { follow } = drive
    const followed: MotionDrive['follow'] = function (this: MotionDrive, m, dt) {
      follow.call(this, m, dt)
      if (!live || going <= RUN_OUT.legs || !whose || !HOMES.includes(ctx.mode)) return
      const s = whose.state
      const p = this.place
      if (p.wishX !== 0 || p.wishZ !== 0 || Math.abs(m[12] - s.x) > SAME || Math.abs(m[14] - s.z) > SAME) return
      p.wishX = goX
      p.wishZ = goZ
    }
    drive.follow = followed
    return () => {
      live = false
      whose = null
      if (walker.update === walked) walker.update = update
      if (drive.follow === followed) drive.follow = follow
    }
  },
}

export default plugin
