// A light blow that meets a fighter as they jump makes them flinch; it no longer throws them on their back. Every full fighter,
// in every mode. No button, nothing on the page, and the rules of the fight are the game's. See README.md.
import { MotionDrive } from '../../game/motion-drive.ts'
import type { MotionEvent } from '../../game/motion-types.ts'
import type { FeaturePlugin } from '../types.ts'
import { FLINCH, OwnJump } from './rules.ts'

/** What this needs of the drive (motion-drive.ts): what it says to the body, and whether it takes the body for thrown. */
interface Drive {
  tell(e: MotionEvent): void
  flung: boolean
}

const plugin: FeaturePlugin = {
  id: 'struck-in-a-jump',
  label: 'Struck in a jump',
  mount() {
    let live = true
    /** the rise of the body whose turn it is, is its own */
    let own = false
    const jumps = new WeakMap<MotionDrive, OwnJump>()
    const drive = MotionDrive.prototype
    const inner = drive as unknown as Drive
    const { update, reset } = drive
    const { tell } = inner
    const looked: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live) return update.call(this, dt, s)
      let jump = jumps.get(this)
      if (!jump) jumps.set(this, (jump = new OwnJump()))
      own = jump.see(s)
      update.call(this, dt, s)
      // (left as it was, a blow that does throw them later in the same jump would go unseen)
      if (own) (this as unknown as Drive).flung = false
      own = false
    }
    const told: Drive['tell'] = function (this: Drive, e) {
      if (own) {
        if (e.kind === 'flung') return
        // (a hard one is a clip of its own, made for the ground: straight legs, hanging in the air)
        if (e.kind === 'hit') e.strength = Math.min(e.strength, FLINCH)
      }
      tell.call(this, e)
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      jumps.get(this)?.clear()
      reset.call(this)
    }
    drive.update = looked
    drive.reset = restarted
    inner.tell = told
    return () => {
      live = false
      if (drive.update === looked) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (inner.tell === told) inner.tell = tell
    }
  },
}

export default plugin
