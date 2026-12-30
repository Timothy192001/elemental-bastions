// Easing off from a sprint in the walkable base, the hero's legs run on. Nobody tells their body there what the stick wants;
// `MotionDrive.follow` guesses it from how the figure moves and takes any slowing above 6 m/s each second for standing still, so
// at 7 m/s the legs left off running and slid. Looks only: no speed, no way, no button is touched. README.md.
import { BaseWalker } from '../../bases/walker/index.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { runsOn } from './rules.ts'

/** whoever stands this near the walker is the hero (m) */
const SAME = 0.12

const plugin: FeaturePlugin = {
  id: 'base-legs-run-on',
  label: 'Legs that run on while a sprint eases off',
  mount(ctx) {
    let live = true
    let walker: BaseWalker | null = null
    /** Shift and the stick are both held: what slows them then is a corner, and that has a look of its own */
    let driven = false
    const walk = BaseWalker.prototype
    const drive = MotionDrive.prototype
    const { update } = walk
    const { follow } = drive

    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      walker = this
      driven = input.sprint && (input.moveX !== 0 || input.moveY !== 0)
      update.call(this, dt, input)
    }
    const followed: MotionDrive['follow'] = function (this: MotionDrive, m, dt) {
      const p = this.place
      const was = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
      follow.call(this, m, dt)
      if (!live || !walker || driven || p.wishX !== 0 || p.wishZ !== 0) return
      const now = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
      if (!runsOn(was, now, dt) || (ctx.mode !== 'city' && ctx.mode !== 'visit')) return
      const s = walker.state
      if (Math.abs(m[12] - s.x) > SAME || Math.abs(m[14] - s.z) > SAME) return
      p.wishX = p.vx / now
      p.wishZ = p.vz / now
    }
    walk.update = walked
    drive.follow = followed
    return () => {
      live = false
      walker = null
      if (walk.update === walked) walk.update = update
      if (drive.follow === followed) drive.follow = follow
    }
  },
}

export default plugin
