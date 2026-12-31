// Who runs or walks through a skill keeps running: the body is told so, instead of that the stick was let go of (README.md).
// Looks only: nothing on the page, no speed, reach, damage or timing is touched.
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive, type DrivePlace } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { runsOn } from './rules.ts'

/** What is private in the drive (the test says so if it changes). */
interface Drive {
  readonly place: DrivePlace
  /** a move the drive times itself (a punch, a flight); a skill runs on the game's clock and leaves this empty */
  readonly own: object | null
  /** counts the skills */
  readonly show: { readonly serial: number }
  readonly input: { readonly move: { readonly legs: number } | null; readonly y: number }
  moves: (dt: number, s: CaptainState) => void
}

const plugin: FeaturePlugin = {
  id: 'skill-keeps-stride',
  label: 'Running through a skill',
  mount() {
    let live = true
    /** what each body did at the last tick: which skill it was in, how much of the legs that gave the walk (none: 0), and
     *  whether it ran on */
    const last = new WeakMap<Drive, { skill: number; legs: number; on: boolean }>()
    const drive = MotionDrive.prototype as unknown as Drive
    const { moves } = drive
    // (after the move of this tick is known, and before the way they want to go is read for the graph)
    const moved: Drive['moves'] = function (this: Drive, dt, s) {
      moves.call(this, dt, s)
      if (!live) return
      let was = last.get(this)
      if (!was) last.set(this, (was = { skill: -1, legs: 0, on: false }))
      const { place } = this
      const { move, y } = this.input
      const legs = this.own === null && move !== null && !s.calm ? move.legs : 0
      if (legs > 0) {
        const { vx, vz, yaw } = place
        const sin = Math.sin(yaw)
        const cos = Math.cos(yaw)
        const { serial } = this.show
        was.on = runsOn(was.legs === 0 || serial !== was.skill, was.on, legs, was.legs, vx * cos - vz * sin, vx * sin + vz * cos, s.grounded, y)
        if (was.on && place.wishX === 0 && place.wishZ === 0) {
          const k = 1 / Math.sqrt(vx * vx + vz * vz)
          place.wishX = vx * k
          place.wishZ = vz * k
        }
        was.skill = serial
      } else was.on = false
      was.legs = legs
    }
    drive.moves = moved
    return () => {
      live = false
      // (whoever wrapped it after us keeps an empty shell)
      if (drive.moves === moved) drive.moves = moves
    }
  },
}

export default plugin
