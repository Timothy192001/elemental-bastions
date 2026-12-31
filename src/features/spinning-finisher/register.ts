// A blow that spins its fighter right round is seen to (README.md). Looks only: nothing on the page, no speed, reach, timing or
// damage is touched.
import type { CaptainState } from '../../game/captain.ts'
import type { PoseClip } from '../../game/motion-clip.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { AIR, GAIT, Legs, type LegsWant } from '../../game/motion-legs.ts'
import type { RigRest } from '../../game/motion-rig.ts'
import type { MotionClip } from '../../game/motion-types.ts'
import { pushesOff, standOf, swing, trail, type Foot } from '../strike-step-in/step.ts'
import type { FeaturePlugin } from '../types.ts'
import { SPIN, goesRound, hipTurn, strideHas, turnAt } from './rules.ts'

type Own = { readonly kind: string; legs: boolean; readonly plan: object | null } | null
/** What is private in the drive (the test says so if it changes). */
interface Drive {
  readonly body: { readonly lib: { readonly rest: RigRest } }
  readonly own: Own
  readonly show: { readonly clip: string; readonly t: number; legs: number }
  readonly speed: number
  legs: number
  moves: (dt: number, s: CaptainState) => void
  clipOf(name: string): MotionClip | null
}

type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void
type Aim = (this: Legs, i: number, f: Foot, w: LegsWant, x: number, z: number, under: number) => void

/** The last blow of a figure. */
interface Blow {
  own: Own
  /** seconds they have been running */
  run: number
  /** begun on the run */
  ran: boolean
  /** how far its hips come round, frame by frame; null: not right round, or it had its own legs anyway */
  turn: Float32Array | null
}

const plugin: FeaturePlugin = {
  id: 'spinning-finisher',
  label: 'Spinning blows turn right round',
  mount() {
    let live = true
    const blows = new WeakMap<Drive, Blow>()
    /** one for each clip of each body, measured when it is first thrown */
    const turns = new WeakMap<PoseClip, Float32Array>()
    const drive = MotionDrive.prototype as unknown as Drive
    const { moves } = drive
    const whole = MotionDrive.prototype
    const { update } = whole
    const legs = Legs.prototype as unknown as { hold: Hold; aim: Aim }
    const { hold, aim } = legs
    /** the body being moved is in a spinning move that is no blow of the combo: `strike-step-in` steps those */
    let casting = false

    const turnOf = (d: Drive): Float32Array | null => {
      const m = d.clipOf(d.show.clip)
      if (!m) return null
      let turn = turns.get(m.clip)
      if (!turn) turns.set(m.clip, (turn = hipTurn(m.clip, d.body.lib.rest)))
      return goesRound(turn) ? turn : null
    }
    const moved: Drive['moves'] = function (this: Drive, dt, s) {
      moves.call(this, dt, s)
      if (!live) return
      const { own } = this
      let blow = blows.get(this)
      if (!blow) blows.set(this, (blow = { own: null, run: 0, ran: false, turn: null }))
      if (blow.own !== own) {
        blow.own = own
        blow.ran = blow.run > SPIN.since
        blow.turn = own !== null && own.plan !== null && !own.legs ? turnOf(this) : null
        // (from now on it is to the game what a kick is)
        if (blow.turn) own!.legs = true
      }
      blow.run = this.speed > SPIN.run ? blow.run + dt : 0
      const { turn } = blow
      if (!turn) return
      casting = own!.kind !== 'combo' && s.grounded
      this.legs = this.show.legs = blow.ran && s.grounded ? strideHas(turnAt(turn, this.show.t), this.speed) : 0
    }
    // carried along, it steps: the boot behind pushes off and trails, the one ahead goes over the floor
    const updated: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      casting = false
      try {
        update.call(this, dt, s)
      } finally {
        casting = false
      }
    }
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      if (casting && pushesOff(standOf(this), i, w, sole)) trail(standOf(this), i)
      else hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
    }
    const aimed: Aim = function (this: Legs, i, f, w, x, z, under) {
      if (casting && w.kind !== AIR && w.kind !== GAIT) swing(standOf(this), i)
      aim.call(this, i, f, w, x, z, under)
    }
    drive.moves = moved
    whole.update = updated
    legs.hold = held
    legs.aim = aimed
    return () => {
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (drive.moves === moved) drive.moves = moves
      if (whole.update === updated) whole.update = update
      if (legs.hold === held) legs.hold = hold
      if (legs.aim === aimed) legs.aim = aim
    }
  },
}

export default plugin
