// A fighter whose Balance is broken looks it: thrown back, then hanging over their knees with the arms down until they pull
// themselves up as the opening closes. And from then on their blows are seen again. Every full fighter, in every mode with a
// Balance bar. Looks only: no buttons, nothing on the page. README.md.
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { laySlump } from './lay.ts'
import { Break, BROKEN, falling } from './rules.ts'

const TURN = Math.PI * 2
const RECOIL = { kind: 'play', role: 'hit.front', seconds: BROKEN.thrown } as const

const plugin: FeaturePlugin = {
  id: 'broken-balance',
  label: 'A broken Balance shows',
  mount() {
    let live = true
    const breaks = new WeakMap<MotionDrive, Break>()
    const drive = MotionDrive.prototype
    const { update, reset } = drive
    const posed: MotionDrive['update'] = function (this: MotionDrive, dt: number, s: CaptainState) {
      if (!live || !(dt > 0)) return update.call(this, dt, s)
      let b = breaks.get(this)
      if (!b) breaks.set(this, (b = new Break()))
      const blow = b.tell(dt, s, falling(this.body.graph.state))
      // (the game fills this state in anew for every fighter and frame. What is put right here stays right for what comes
      // after the body: combat/hit-reactions, the face, the layers over it)
      if (blow) s.staggerLen = BROKEN.thrown
      if (b.over) s.staggered = false
      update.call(this, dt, s)
      // by itself the library answers a blow from the front by going over backwards on to the ground. combat/hit-reactions puts
      // this recoil in its place, but not when the blow was a very heavy one
      if (blow && s.hitSide === 'front' && s.grounded && s.downT < 0) this.body.event(RECOIL)
      if (b.shown <= 0.001) return
      const { graph, rest } = this.body
      laySlump(graph.pose, rest, b.shown, (b.t / BROKEN.round) * TURN, Math.sin((b.t / BROKEN.breath) * TURN), getSettings().reduceMotion ? 0 : 1)
      this.body.write(graph.pose, graph.loose)
      if (b.shown > 0.4) this.hand = 'relaxed'
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      breaks.get(this)?.reset()
      reset.call(this)
    }
    drive.update = posed
    drive.reset = restarted
    return () => {
      live = false
      if (drive.update === posed) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
    }
  },
}

export default plugin
