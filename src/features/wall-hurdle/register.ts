// A low wall in the way of a run is hurdled: the lead leg goes out over it, the chest comes down to it, the other leg folds and
// comes round the side, and the run goes on from the lead foot. No button, nothing on the page: when the game crosses a wall,
// how high, how far and how fast is its own. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { RUINS } from '../../game/ruins.ts'
import type { LowObstacle } from '../../game/traverse.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Hurdle } from './hurdle.ts'

/** The player's own body is never further than this from where the game has them (m). */
const NEAR = 0.6

const plugin: FeaturePlugin = {
  id: 'wall-hurdle',
  label: 'Wall hurdle',
  mount(ctx: FeatureContext) {
    let live = true
    const hurdles = new WeakMap<MotionBody, Hurdle>()
    const near: LowObstacle[] = []
    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const { update, reset } = drive
    const { write } = body
    /** Only the player crosses walls, and only fields with ruins have them. */
    const start = (d: MotionDrive, h: Hurdle, s: Parameters<MotionDrive['update']>[1]): void => {
      const p = ctx.player()
      const e = d.body.root.parent?.matrixWorld.elements
      if (!p || !e || Math.abs(e[12] - p.x) > NEAR || Math.abs(e[14] - p.z) > NEAR) return
      near.length = 0
      for (const site of RUINS) {
        if (Math.abs(site.x - p.x) > site.r + 4 || Math.abs(site.z - p.z) > site.r + 4) continue
        for (const o of site.low) if (Math.abs(o.x - p.x) < 3 && Math.abs(o.z - p.z) < 3) near.push(o)
      }
      h.begin(p.x, p.z, d.place.vx, d.place.vz, s, ctx.element === 'air', near)
    }
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (live && dt > 0 && RUINS.length > 0) {
        let hurdle = hurdles.get(this.body)
        if (!hurdle) hurdles.set(this.body, (hurdle = new Hurdle()))
        if (hurdle.asks(s)) start(this, hurdle, s)
        hurdle.tell(dt, s, this.place)
      }
      update.call(this, dt, s)
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      const hurdle = live && pose === this.graph.pose ? hurdles.get(this) : undefined
      hurdle?.lay(this, pose)
      write.call(this, pose, loose)
      hurdle?.seen(this, pose)
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      hurdles.get(this.body)?.moved()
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
