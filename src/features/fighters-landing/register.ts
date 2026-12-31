// A jump on the spot ends in a fighter's landing: the knees give, the chest comes over the front one, the guard and the eyes
// stay on the foe. Before, it ended sitting on both heels with the hands down by the knees. No button, nothing on the page.
// See README.md.
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose, mixPose, type Pose } from '../../game/motion-pose.ts'
import type { RigRest } from '../../game/motion-rig.ts'
import type { FeaturePlugin } from '../types.ts'
import { layLanding } from './pose.ts'
import { LAND, landForce, landShare, sinkAt } from './rules.ts'

/** What is read of the motion graph (motion-graph.ts). `landPose` lays the landing over the pose of a body that stands or
 *  goes, `back` seconds ago; the graph asks for two moments of it to blend into, so it has to depend on nothing else. */
interface Landing {
  readonly lib: { readonly rest: RigRest }
  readonly land: { readonly t: number; readonly rate: number; readonly m?: { readonly clip: { readonly duration: number } } | null }
  readonly landK: number
  readonly landTime: number
  readonly goW: number
  readonly calm: boolean
  landPose(o: Pose, back: number): void
}

const own = makePose()

const plugin: FeaturePlugin = {
  id: 'fighters-landing',
  label: "Fighter's landing",
  mount() {
    let live = true
    let graph: Landing | null = null
    let landPose: Landing['landPose'] | null = null
    const landed: Landing['landPose'] = function (this: Landing, o, back) {
      const share = live && !this.calm ? landShare(this.landK, this.landTime) : 0
      const all = this.land.m?.clip.duration
      if (share <= 0 || !all) return landPose!.call(this, o, back)
      copyPose(own, o)
      if (share < 1) landPose!.call(this, o, back)
      // (the clip's clock runs at `rate`: these are the body's own seconds)
      const time = this.landTime * LAND.time
      const t = (this.land.t / all) * this.landTime - back
      const force = landForce(this.landK, this.goW)
      layLanding(own, this.lib.rest, sinkAt(t, time) * force, sinkAt(t - LAND.late, time - LAND.late) * force)
      mixPose(o, o, own, share)
    }
    const drive = MotionDrive.prototype
    const { update } = drive
    // The graph's class is not handed out: it is found at the first body that moves.
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (live && !graph) {
        const found = Object.getPrototypeOf(this.body.graph) as Landing
        if (typeof found.landPose === 'function') {
          graph = found
          landPose = found.landPose
          found.landPose = landed
        }
      }
      update.call(this, dt, s)
    }
    drive.update = moved
    return () => {
      live = false
      if (drive.update === moved) drive.update = update
      if (graph && landPose && graph.landPose === landed) graph.landPose = landPose
    }
  },
}

export default plugin
