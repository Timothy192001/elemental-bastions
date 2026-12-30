// A kick thrown on the run is run into: the stride goes on under its wind-up until a boot is down to take off from (README.md).
// Looks only: nothing on the page, no speed, reach, damage or timing is touched.
import type { CaptainState } from '../../game/captain.ts'
import { COMBO_LAST } from '../../game/combo.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { CLIP, Legs, type LegsWant } from '../../game/motion-legs.ts'
import { springTo, type Spring } from '../../game/motion-math.ts'
import type { FeaturePlugin } from '../types.ts'
import { KICK, strideShare, takesOver } from './rules.ts'

type Own = { readonly kind: string; readonly legs: boolean; readonly t: number; readonly plan: { readonly lead: number } | null } | null
/** What is private in the drive and in the legs (the test says so if it changes). */
interface Drive {
  readonly body: { readonly graph: unknown }
  readonly speed: number
  readonly own: Own
  readonly show: { legs: number }
  moves: (dt: number, s: CaptainState) => void
}
interface Foot { readonly oy: Spring }
type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void

/** The last blow of a figure. */
interface Blow {
  own: Own
  /** seconds they have been running */
  run: number
  /** begun on the run */
  ran: boolean
  /** when in the blow the kick began to take the legs (below 0: not yet) */
  from: number
  /** seconds since each boot landed */
  readonly stood: [number, number]
  /** on their way into the kick: a boot that stands is what they take off from */
  off: boolean
}

const plugin: FeaturePlugin = {
  id: 'running-kicks',
  label: 'Kicks thrown on the run are run into',
  mount() {
    let live = true
    const blows = new WeakMap<Drive, Blow>()
    const leaps = new WeakMap<Legs, Blow>()
    const drive = MotionDrive.prototype as unknown as Drive
    const legs = Legs.prototype as unknown as { hold: Hold }
    const { moves } = drive
    const { hold } = legs

    const moved: Drive['moves'] = function (this: Drive, dt, s) {
      moves.call(this, dt, s)
      if (!live) return
      const { own } = this
      const feet = (this.body.graph as FullGraph).legs
      let blow = blows.get(this)
      if (!blow) {
        blows.set(this, (blow = { own: null, run: 0, ran: false, from: -1, stood: [9, 9], off: false }))
        leaps.set(feet, blow)
      }
      // (a boot in the air has not landed at all)
      blow.stood[0] = feet.stands(0) ? blow.stood[0] + dt : 0
      blow.stood[1] = feet.stands(1) ? blow.stood[1] + dt : 0
      if (blow.own !== own) {
        blow.own = own
        blow.ran = blow.run > KICK.since
        blow.from = -1
      }
      blow.run = this.speed > KICK.run ? blow.run + dt : 0
      blow.off = false
      if (!blow.ran || own === null || !own.legs || !own.plan || own.kind !== 'combo' || s.comboStep !== COMBO_LAST || !s.grounded) return
      const [a, b] = blow.stood
      if (blow.from < 0 && takesOver(own.t, own.plan.lead, a > 0 && (b <= 0 || a < b) ? a : b > 0 ? b : 9)) blow.from = own.t
      this.show.legs = strideShare(blow.from < 0 ? -1 : own.t - blow.from, this.speed)
      blow.off = blow.from >= 0 && own.t < own.plan.lead - KICK.free
    }
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      // the library lets go of every boot under a body that is carried along: this one is what carries it
      if (live && w.kind === CLIP && stretched < KICK.reach && w.down[i] > 0.35 && leaps.get(this)?.off) springTo(f.oy, 0, 0.1, (this as unknown as { now: { dt: number } }).now.dt)
      else hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
    }
    drive.moves = moved
    legs.hold = held
    return () => {
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (drive.moves === moved) drive.moves = moves
      if (legs.hold === held) legs.hold = hold
    }
  },
}

export default plugin
