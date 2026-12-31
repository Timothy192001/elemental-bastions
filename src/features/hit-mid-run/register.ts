// A blow that stops somebody in the middle of a run: they catch themselves on their boots instead of folding up on the spot. Every
// full fighter, in every match mode. Looks only: no button, nothing on the page, no blow, stagger or speed is touched. README.md.
import { reactionOf } from '../../combat/hit-reactions/index.ts'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { Catch } from './catch.ts'

let join: (() => void) | undefined
let find: ((drive: MotionDrive) => Catch | undefined) | undefined

/** On their feet, and the legs are nobody else's. */
const stands = (s: CaptainState): boolean =>
  s.alive && s.grounded && s.height <= 0.02 && s.downT < 0 && s.comboStep < 0 && !s.cast && !s.bend && !s.dodging && s.dashT < 0 && !s.sliding && !s.flying && !s.pounding &&
  !s.charging && !s.blocking && !s.jumped

const plugin: FeaturePlugin & { catchOf(drive: MotionDrive): Catch | undefined } = {
  id: 'hit-mid-run',
  label: 'Hit in the middle of a run',
  onModeChange() { join?.() },
  mount() {
    let live = true
    let joined = false
    let all = new WeakMap<MotionDrive, Catch>()
    find = (drive) => all.get(drive)
    const boots = CaptainAnimator.prototype
    const drives = MotionDrive.prototype
    let { groundBoots } = boots
    let { reset } = drives

    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      groundBoots.call(this, dt, s)
      const drive = this.motion
      if (!live || !drive || !(dt > 0)) return
      let c = all.get(drive)
      if (!c) all.set(drive, (c = new Catch(drive)))
      if (!c.whole) return
      if (this.lite || s.calm || !s.alive) return c.drop()
      try {
        // (thrown off their feet they have none to catch themselves on)
        const tier = reactionOf(this)?.blow?.tier
        const may = stands(s) && tier !== 'launch' && tier !== 'down'
        c.lay(dt, s, may, may && s.stunned)
      } catch (e) {
        live = false
        console.error('hit-mid-run is switched off', e)
      }
    }
    const again: MotionDrive['reset'] = function (this: MotionDrive) {
      all.get(this)?.drop()
      reset.call(this)
    }
    // At the first mode there is, once every other feature is mounted: this one comes after what they do to the legs.
    const start = (): void => {
      if (joined) return
      joined = true
      ;({ groundBoots } = boots)
      ;({ reset } = drives)
      boots.groundBoots = grounded
      drives.reset = again
    }
    join = start
    return () => {
      live = false
      all = new WeakMap()
      if (join === start) join = undefined
      // (whoever wrapped them after us keeps an empty shell)
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
      if (drives.reset === again) drives.reset = reset
    }
  },
  /** for checks */
  catchOf: (drive) => find?.(drive),
}

export default plugin
