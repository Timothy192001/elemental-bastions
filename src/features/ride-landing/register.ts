// A ride through the air ends on the fighter's own boots: off the Glider, the Gale Orb and Stone's slab. Every full fighter, in
// every match. No button, nothing on the page, nothing drawn: how high, how far and how long is the game's. See README.md.
import { MotionDrive } from '../../game/motion-drive.ts'
import { sampleRoot } from '../../game/motion-clip.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { FLOATS, LEAP_OFF, Ride } from './rules.ts'

type Ground = CaptainState['groundAt']

/** The ground as the legs are told of it: `by` metres higher than it is. */
class Raised {
  by = 0
  from: Ground = null
  readonly at = (x: number, z: number): number => this.from!(x, z) + this.by
}

const plugin: FeaturePlugin = {
  id: 'ride-landing',
  label: 'Landing after a ride',
  mount() {
    let live = true
    const rides = new WeakMap<MotionDrive, Ride>()
    const raised = new Raised()
    const way = new Float32Array(4)
    const drive = MotionDrive.prototype
    const { update, reset } = drive
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0)) return update.call(this, dt, s)
      let ride = rides.get(this)
      if (!ride) rides.set(this, (ride = new Ride()))
      const { bend: move, grounded, vy, groundAt, baseY } = s
      ride.tell(dt, move ? move.serial : NaN, move && s.alive ? FLOATS[move.clip] : undefined, s.height)
      if (ride.falls) {
        // The clip only hangs there. The body's own fall and landing take over; the rules go on with the move untouched.
        if (ride.touched) this.body.event({ kind: 'land', fall: ride.fall })
        s.bend = null
        if (ride.inAir) {
          s.grounded = false
          s.vy = ride.vy
        }
        const by = ride.hidden
        if (by > 0) {
          raised.by = by
          raised.from = groundAt
          if (groundAt) s.groundAt = raised.at
          s.baseY = baseY + by
        }
        try {
          update.call(this, dt, s)
        } finally {
          s.bend = move
          s.grounded = grounded
          s.vy = vy
          s.groundAt = groundAt
          s.baseY = baseY
        }
        return
      }
      update.call(this, dt, s)
      if (!move || !s.alive || s.staggered || s.downT >= 0) return
      const { body } = this
      const m = body.lib.named(move.clip)
      if (m?.role !== LEAP_OFF) return
      // the leap's own way down, from the slab's height to the ground
      sampleRoot(way, m.clip, move.t)
      if (way[1] < 0) body.root.position.y += way[1]
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      rides.get(this)?.clear()
      reset.call(this)
    }
    drive.update = moved
    drive.reset = restarted
    return () => {
      live = false
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
    }
  },
}

export default plugin
