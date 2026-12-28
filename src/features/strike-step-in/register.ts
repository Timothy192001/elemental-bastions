// A blow that carries a fighter in is stepped, not slid (README.md). Nothing on the page, nothing drawn.
import { AIR, GAIT, Legs, type LegsWant } from '../../game/motion-legs.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { pushesOff, standOf, swing, trail, type Foot } from './step.ts'

type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void
type Aim = (this: Legs, i: number, f: Foot, w: LegsWant, x: number, z: number, under: number) => void

const plugin: FeaturePlugin = {
  id: 'strike-step-in',
  label: 'Blows are stepped in to',
  mount() {
    let live = true
    /** the body being moved is in the middle of a punch or kick, on the ground */
    let striking = false
    const drive = MotionDrive.prototype
    const { update } = drive
    const legs = Legs.prototype as unknown as { hold: Hold; aim: Aim }
    const { hold, aim } = legs

    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      striking = live && s.comboStep >= 0 && s.grounded && s.alive && s.downT < 0 && !s.staggered
      try {
        update.call(this, dt, s)
      } finally {
        striking = false
      }
    }
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      if (striking && pushesOff(standOf(this), i, w, sole)) trail(standOf(this), i)
      else hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
    }
    const aimed: Aim = function (this: Legs, i, f, w, x, z, under) {
      if (striking && w.kind !== AIR && w.kind !== GAIT) swing(standOf(this), i)
      aim.call(this, i, f, w, x, z, under)
    }
    drive.update = moved
    legs.hold = held
    legs.aim = aimed
    return () => {
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (drive.update === moved) drive.update = update
      if (legs.hold === held) legs.hold = hold
      if (legs.aim === aimed) legs.aim = aim
    }
  },
}

export default plugin
