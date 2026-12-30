// A fighter who is knocked down falls like a body and lies flat on their back. Who has the spring for it kips up as before;
// everybody else gets up the way it is done when it hurts: a hand and a boot on the ground, the other leg drawn back
// underneath, the guard up. Which of the two, and how long they are down, is the game's (src/combat/hit-reactions).
// Looks only, every full fighter, in every mode. No button, nothing on the page. See README.md.
import { reactionOf } from '../../combat/hit-reactions/index.ts'
import { CaptainAnimator } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { samplePose, type PoseClip } from '../../game/motion-clip.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose, mixPose, type Pose } from '../../game/motion-pose.ts'
import type { RigRest } from '../../game/motion-rig.ts'
import type { FeaturePlugin } from '../types.ts'
import { bakeKnockdown } from './bake.ts'
import { downAt, Knockdown } from './rules.ts'

/** One body: its knockdown, and the pose it fell out of. */
class Faller {
  readonly down = new Knockdown()
  readonly from: Pose = makePose()
  /** the last pose that went onto the bones */
  readonly last: Pose = makePose()
  clip: PoseClip | null = null
  /** this knockdown ends in a kip-up */
  kip = false
}

const shown = makePose()
/** one clip for each build of body (all bodies of a library share its measurements) */
const clips = new WeakMap<RigRest, PoseClip>()

let fallers = new WeakMap<MotionBody, Faller>()

const plugin: FeaturePlugin & { readonly of: (body: MotionBody) => Faller | undefined } = {
  id: 'knocked-flat',
  label: 'Knocked flat',
  mount() {
    let live = true
    fallers = new WeakMap()
    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const captain = CaptainAnimator.prototype
    const { update, reset } = drive
    const animate = captain.update
    const { write } = body

    const animated: CaptainAnimator['update'] = function (this: CaptainAnimator, dt, s) {
      // (a fighter without a reaction of their own, as in the labs, has the library's kip-up)
      const f = live && s.downT >= 0 && this.motion ? fallers.get(this.motion.body) : undefined
      if (f) f.kip = reactionOf(this)?.getUp !== 'roll'
      animate.call(this, dt, s)
    }
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      let f = fallers.get(this.body)
      if (live && dt > 0) {
        if (!f) {
          fallers.set(this.body, (f = new Faller()))
          // (now, behind the loading screen, and not in the middle of the first blow)
          const { rest } = this.body
          f.clip = clips.get(rest) ?? bakeKnockdown(rest)
          clips.set(rest, f.clip)
        }
        f.down.step(dt, s.alive, downAt(s.downT, s.bend), f.kip, s.dodging || s.dashT >= 0 || s.jumped || s.comboStep >= 0 || s.cast !== '')
      }
      update.call(this, dt, s)
      // (the body lies on the ground itself: the kip-up's own height is not for it)
      if (f && f.down.weight > 0) this.body.root.position.y *= 1 - f.down.weight
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      const f = live && pose === this.graph.pose ? fallers.get(this) : undefined
      if (!f) return write.call(this, pose, loose)
      const { down, from, last, clip } = f
      if (!down.on || !clip) {
        copyPose(last, pose)
        return write.call(this, pose, loose)
      }
      if (down.fresh) {
        down.fresh = false
        copyPose(from, last)
      }
      samplePose(shown, clip, down.t)
      if (down.entering < 1) mixPose(shown, from, shown, down.entering)
      if (down.staying < 1) mixPose(shown, pose, shown, down.staying)
      copyPose(last, shown)
      write.call(this, shown, (loose ?? 0) * (1 - down.staying))
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      fallers.get(this.body)?.down.clear()
      reset.call(this)
    }
    captain.update = animated
    drive.update = moved
    drive.reset = restarted
    body.write = posed
    return () => {
      live = false
      if (captain.update === animated) captain.update = animate
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (body.write === posed) body.write = write
    }
  },

  /** What is known of one body, for tests. */
  of: (body) => fallers.get(body),
}

export default plugin
