// A kick that carries its fighter in is a leap, not a slide on one boot (README.md). Nothing on the page, nothing drawn.
import { MotionDrive } from '../../game/motion-drive.ts'
import { Legs, type LegsWant } from '../../game/motion-legs.ts'
import { ramp, type Spring } from '../../game/motion-math.ts'
import type { FeaturePlugin } from '../types.ts'
import { LEAP_IN, leapHigh, leapShare, waysIn } from './rules.ts'

/** One body's kick: which one, how much of a leap it has been so far (0..1), and how high the body is in it (m). */
interface Kick {
  serial: number
  clip: string
  far: number
  lift: number
}

/** What is used of a foot of `Legs`, and its step that says where the foot goes (private there; the test says so if it changes). */
interface Foot { readonly oy: Spring }
type Aim = (this: Legs, i: number, f: Foot, w: LegsWant, x: number, z: number, under: number) => void

const plugin: FeaturePlugin = {
  id: 'kick-leap-in',
  label: 'Kicks leap in',
  mount() {
    let live = true
    const ways = waysIn()
    const kicks = new WeakMap<MotionDrive, Kick>()
    const drive = MotionDrive.prototype
    const { update } = drive
    const legs = Legs.prototype as unknown as { aim: Aim }
    const { aim } = legs
    /** how much of a whole leap the body being moved is in (0..1) */
    let up = 0

    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      const show = live && dt > 0 && s.alive ? s.bend : null
      const way = show ? ways.get(show.clip) : undefined
      let k = kicks.get(this)
      if (!show || (!way && !k?.lift)) {
        if (k) k.lift = 0
        return update.call(this, dt, s)
      }
      if (!k) kicks.set(this, (k = { serial: NaN, clip: '', far: 0, lift: 0 }))
      if (k.serial !== show.serial || k.clip !== show.clip) {
        k.serial = show.serial
        k.clip = show.clip
        k.far = 0
      }
      const high = way ? leapHigh(way, show.t) : 0
      if (high > 0) {
        const { vx, vz } = this.place
        const share = leapShare(Math.sqrt(vx * vx + vz * vz))
        if (share > k.far) k.far = share
      }
      k.lift = Math.max(high * k.far, k.lift - LEAP_IN.fall * dt, 0)
      // (the game's own leaps are never made lower)
      const own = show.lift
      if (k.lift > own) show.lift = k.lift
      up = k.lift / LEAP_IN.high
      try {
        update.call(this, dt, s)
      } finally {
        up = 0
        show.lift = own
      }
    }
    // the leg they stood on is drawn up behind them: the one the clip has on the floor
    const aimed: Aim = function (this: Legs, i, f, w, x, z, under) {
      const k = up > 0 ? up * ramp(w.down[i], 0.2, 0.8) : 0
      if (!(k > 0)) return aim.call(this, i, f, w, x, z, under)
      const was = f.oy.x
      f.oy.x = was + LEAP_IN.tuck * k
      aim.call(this, i, f, w, x, z - LEAP_IN.trail * k, under)
      f.oy.x = was
    }
    drive.update = moved
    legs.aim = aimed
    return () => {
      live = false
      // (whoever wrapped it after us keeps an empty shell)
      if (drive.update === moved) drive.update = update
      if (legs.aim === aimed) legs.aim = aim
    }
  },
}

export default plugin
