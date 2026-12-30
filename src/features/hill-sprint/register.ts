// A sprint keeps its form on a hillside. Every layer of it asks how high the ground under the boots is and gives way on a step;
// on a hill it took the slope for one. Here it is told how far the ground is off the slope. Looks only. README.md.
import type { Object3D } from 'three'
import { CaptainAnimator } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { Legs } from '../../game/motion-legs.ts'
import { Flight } from '../astra-sprint-flight-knee/flight.ts'
import { SprintPose } from '../astra-sprint-realism-v2/pose.ts'
import { Leg } from '../sprint-smooth-bounce/stand.ts'
import type { FeaturePlugin } from '../types.ts'
import { HILL, Hill } from './rules.ts'

let join: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'hill-sprint',
  label: 'Sprint up and down hills',
  onModeChange() { join?.() },
  mount() {
    let live = true
    const hills = new WeakMap<Legs, Hill>()
    /** the drawn legs, left and right, of whoever has sprinted on a slope */
    const drawn = new WeakMap<MotionBody, Leg[]>()
    const legs = Legs.prototype
    const drive = MotionDrive.prototype
    const boots = CaptainAnimator.prototype
    const knees = Flight.prototype
    const trunk = SprintPose.prototype
    const { update: solve } = legs
    const { update } = drive
    const { apply: drives } = knees
    const { apply: carries } = trunk

    /** The ground as the sprint is to see it: off the slope, not off a level floor. True if it was not so already. */
    const level = (l: Legs): boolean => {
      const h = hills.get(l)
      if (!h || h.off || !h.level) return false
      l.feet[0].gy -= h.left
      l.feet[1].gy -= h.right
      return (h.off = true)
    }
    const back = (l: Legs): void => {
      const h = hills.get(l)
      if (!h?.off) return
      l.feet[0].gy += h.left
      l.feet[1].gy += h.right
      h.off = false
    }
    const legsOf = (body: MotionBody): Legs => (body.graph as FullGraph).legs

    // The solver has set the boots on the real ground; what comes after it in the tick shapes the sprint.
    const solved: Legs['update'] = function (this: Legs, pose, dt, place, want) {
      solve.call(this, pose, dt, place, want)
      if (!live) return
      let h = hills.get(this)
      if (!h) hills.set(this, (h = new Hill()))
      const l = this.feet[0]
      const r = this.feet[1]
      h.off = false
      h.step(dt, place.x, place.y, place.z, place.yaw, l.x, l.z, r.x, r.z)
      level(this)
    }
    // Whoever lays something on the ground under a boot (the dust of a sprint) is told its true height ...
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      update.call(this, dt, s)
      const l = legsOf(this.body)
      if (l) back(l)
    }
    // ... and the two layers of the sprint that come after that are told of the slope again.
    const driven: Flight['apply'] = function (this: Flight, body, place, weight, travel) {
      const l = legsOf(body)
      const on = !!l && level(l)
      drives.call(this, body, place, weight, travel)
      if (on) back(l)
    }
    const carried: SprintPose['apply'] = function (this: SprintPose, body, weight) {
      const l = legsOf(body)
      const on = !!l && level(l)
      carries.call(this, body, weight)
      if (on) back(l)
    }

    /** A boot that comes down on a rise in front of the body is not carried into it: the knee gives a little more. */
    const clear = (body: MotionBody, l: Legs, h: Hill): void => {
      const holder = body.root.parent
      if (!holder) return
      let both = drawn.get(body)
      if (!both) {
        const bone = (n: string): Object3D => body.root.getObjectByName(n)!
        drawn.set(body, (both = ['l', 'r'].map((s) => new Leg(bone(`thigh_${s}`), bone(`calf_${s}`), bone(`foot_${s}`), bone(`ball_${s}`)))))
      }
      const e = holder.matrixWorld.elements
      // (the library works in the figure's own metres)
      const size = e[5]
      let any = false
      for (let i = 0; i < 2; i++) {
        if (l.stands(i as 0 | 1)) continue
        const leg = both[i]
        const b = leg.ball.matrixWorld.elements
        const up = e[13] + h.rise * ((b[12] - e[12]) * h.ux + (b[14] - e[14]) * h.uz) + body.rest.ball * size - b[13]
        if (!(up > 0.002 && up < HILL.deep)) continue
        leg.read()
        leg.stand(0, up)
        any = true
      }
      if (any) body.root.updateMatrixWorld(true)
    }
    // The even bounce of the sprint comes last, once the soles are on the ground: so this goes round all of it.
    let inner = boots.groundBoots
    let joined = false
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      const body = live && this.motion ? this.motion.body : undefined
      const l = body && legsOf(body)
      if (l) level(l)
      inner.call(this, dt, s)
      const h = l && hills.get(l)
      if (!h?.off) return
      if (!this.lite && s.grounded) clear(body!, l!, h)
      back(l!)
    }
    join = () => {
      if (joined || !live) return
      joined = true
      inner = boots.groundBoots
      boots.groundBoots = grounded
    }
    legs.update = solved
    drive.update = moved
    knees.apply = driven
    trunk.apply = carried
    return () => {
      live = false
      join = undefined
      if (legs.update === solved) legs.update = solve
      if (drive.update === moved) drive.update = update
      if (knees.apply === driven) knees.apply = drives
      if (trunk.apply === carried) trunk.apply = carries
      if (boots.groundBoots === grounded) boots.groundBoots = inner
    }
  },
}

export default plugin
