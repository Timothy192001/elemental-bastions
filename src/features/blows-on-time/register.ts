// A blow is seen to land when it lands: the clip's own strike meets the moment the game does the damage, and a fist that went by in
// one frame is swung. Looks only: no damage, reach, timing or button is touched, nothing on the page. README.md.
import type { CaptainState } from '../../game/captain.ts'
import { FPS, framePose, type PoseClip } from '../../game/motion-clip.ts'
import { MotionDrive, strikePlan, strikeTime, type StrikePlan } from '../../game/motion-drive.ts'
import { makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import type { MotionClip } from '../../game/motion-types.ts'
import type { FeaturePlugin } from '../types.ts'
import { SWUNG, blowAt, frameWay, inTime, swingTime } from './rules.ts'

interface Own { readonly kind: string; plan: StrikePlan | null; readonly t: number }
/** What is private in the drive (the test says so if it changes). */
interface Drive {
  readonly body: { readonly lib: { readonly rest: RigRest } }
  readonly own: Own | null
  readonly show: { readonly clip: string; t: number }
  moves: (dt: number, s: CaptainState) => void
  clipOf(name: string): MotionClip | null
}

/** What strikes. */
const LIMBS = [BONE.handL, BONE.handR, BONE.ballL, BONE.ballR]

/** How far the fastest hand or foot has come at each frame of a clip, slow stretches counting for more than they are long. */
export function limbWay(clip: PoseClip, rest: RigRest): Float32Array {
  const joints = makeJoints()
  const pose = makePose()
  const way = new Float32Array(clip.frames)
  const was = LIMBS.flatMap(() => [0, 0, 0])
  for (let f = 0; f < clip.frames; f++) {
    framePose(pose, clip, f)
    placeJoints(joints, pose, rest, FINGER_START)
    let far = 0
    for (let limb = 0; limb < LIMBS.length; limb++) {
      const at = LIMBS[limb] * 3
      let sum = 0
      for (let k = 0; k < 3; k++) {
        const x = joints.pos[at + k]
        sum += (x - was[limb * 3 + k]) ** 2
        was[limb * 3 + k] = x
      }
      far = Math.max(far, Math.sqrt(sum))
    }
    way[f] = f ? way[f - 1] + frameWay(far, FPS) : 0
  }
  return way
}

const plugin: FeaturePlugin = {
  id: 'blows-on-time',
  label: 'Blows seen to land as they land',
  mount() {
    let live = true
    /** one for each clip of each body, measured when it is first thrown */
    const ways = new WeakMap<PoseClip, Float32Array>()
    /** the blow under way of each fighter, and whether its swing is spread */
    const thrown = new WeakMap<Drive, { own: Own; swung: boolean }>()
    const drive = MotionDrive.prototype as unknown as Drive
    const { moves } = drive

    /** A blow has just begun: puts the clip's true strike in its plan. Whether its swing is to be spread. */
    const right = (own: Own, m: MotionClip, clip: string, s: CaptainState): boolean => {
      const { strike, lead, wait } = own.plan!
      const listed = SWUNG[clip]
      const blow = listed || blowAt(m)
      // (a kick beside the hundred, or a cut of the game's own, has been given its true strike already)
      if (blow === strike || strike !== m.strike || !inTime(blow, lead)) return listed !== undefined && wait === 0
      own.plan = strikePlan(blow, m.clip.duration, lead, own.kind === 'combo' ? s.comboDur : 0)
      return own.plan.wait === 0
    }
    const moved: Drive['moves'] = function (this: Drive, dt, s) {
      moves.call(this, dt, s)
      const { own, show } = this
      if (!live || !own?.plan) return
      let blow = thrown.get(this)
      const fresh = blow?.own !== own
      if (fresh) {
        const m = this.clipOf(show.clip)
        const swung = !!m && right(own, m, show.clip, s)
        if (blow) {
          blow.own = own
          blow.swung = swung
        } else thrown.set(this, (blow = { own, swung }))
      }
      // (a combo's clock is the game's; a cast's has gone on by this tick already)
      const t = own.kind === 'combo' ? own.t : own.t - dt
      if (blow!.swung) {
        const { clip } = this.clipOf(show.clip)!
        let way = ways.get(clip)
        if (!way) ways.set(clip, (way = limbWay(clip, this.body.lib.rest)))
        show.t = swingTime(way, FPS, own.plan, t)
      } else if (fresh) show.t = strikeTime(own.plan, t) // (from the second tick on the drive reads the plan itself)
    }
    drive.moves = moved
    return () => {
      live = false
      if (drive.moves === moved) drive.moves = moves
    }
  },
}

export default plugin
