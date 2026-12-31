// A quick skill leaves the hands as they throw it: the opponent's bolt, jet or gust used to fly while its body was still gathering
// power. Looks only: no damage, reach, timing or button is touched, nothing on the page. README.md.
import { MotionDrive, strikeTime, type StrikePlan } from '../../game/motion-drive.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionClip } from '../../game/motion-types.ts'
import type { FeaturePlugin } from '../types.ts'
import { leavesAfter, releaseAt, throwPlan, tooShort } from './rules.ts'

/** What is private in the drive (the test says so if it changes). */
interface Drive {
  readonly own: { readonly kind: string; readonly key: string; plan: StrikePlan | null } | null
  readonly show: { readonly clip: string; t: number }
  moves: (dt: number, s: CaptainState) => void
  clipOf(name: string): MotionClip | null
}

const plugin: FeaturePlugin = {
  id: 'cast-on-release',
  label: 'Quick skills leave the hands as they are thrown',
  mount() {
    let live = true
    const drive = MotionDrive.prototype as unknown as Drive
    const { moves } = drive
    const moved: Drive['moves'] = function (this: Drive, dt, s) {
      const before = this.own
      moves.call(this, dt, s)
      const { own, show } = this
      // (only in the tick in which a skill begins: from then on the drive goes by the plan itself)
      if (!live || own === before || own?.kind !== 'cast' || !own.plan) return
      const m = this.clipOf(show.clip)
      if (!m) return
      const release = releaseAt(show.clip, m.fx)
      // (one that has its true strike already is left to it)
      if (release < 0 || own.plan.strike >= release - 1e-3 || !tooShort(release, own.plan.lead)) return
      own.plan = throwPlan(release, m.clip.duration, leavesAfter(own.key, own.plan.lead))
      show.t = strikeTime(own.plan, 0)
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
