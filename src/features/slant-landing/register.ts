// A fighter who runs on a slant, their eyes on the foe, sets each boot down once and stands on it. It used to touch the floor,
// all but stop, shoot on for 40 cm and only then stand. Nothing on the page. README.md.
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import type { FeaturePlugin } from '../types.ts'
import { Landing, type Stride } from './landing.ts'

const plugin: FeaturePlugin = {
  id: 'slant-landing',
  label: 'Landings of a slanted run',
  mount() {
    const feet = new WeakMap<MotionBody, Landing>()
    const proto = MotionBody.prototype
    const { update, write } = proto
    const boots = CaptainAnimator.prototype
    const { groundBoots } = boots
    let live = true
    /** the body being posed: its first write is the pose fresh from the graph, later layers write it again */
    let body: MotionBody | null = null
    let input: MotionInput | null = null
    let dt = 0

    const moved: MotionBody['update'] = function (this: MotionBody, seconds, told, at) {
      if (live) {
        body = this
        input = told
        dt = seconds
      }
      update.call(this, seconds, told, at)
      body = null
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (body === this && pose === this.graph.pose) {
        body = null
        let f = feet.get(this)
        if (!f) feet.set(this, (f = new Landing()))
        f.apply(this.graph as unknown as Stride, this.rest, input!, dt)
      }
      write.call(this, pose, loose)
    }
    // The game draws the whole body down until the lower boot is on the floor. With both in the air that would take the height
    // off again and dip the hips instead, so it finds the floor under each boot as much higher as the boot was lifted. It asks
    // for the floor under every point of the left sole, then of the right one.
    let lift = new Float64Array(2)
    let floor: CaptainState['groundAt'] = null
    let base = 0
    let points = 0
    let asked = 0
    const under = (x: number, z: number): number => (floor ? floor(x, z) : base) + lift[asked++ < points ? 0 : 1]
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, seconds, s) {
      const f = live && this.motion ? feet.get(this.motion.body) : null
      if (!f || (!f.lift[0] && !f.lift[1])) return groundBoots.call(this, seconds, s)
      ;({ lift } = f)
      floor = s.groundAt
      base = s.baseY
      points = (this as unknown as { soles: unknown[][] }).soles[0]?.length ?? 0
      asked = 0
      s.groundAt = under
      try {
        groundBoots.call(this, seconds, s)
      } finally {
        s.groundAt = floor
      }
    }
    proto.update = moved
    proto.write = posed
    boots.groundBoots = grounded
    return () => {
      live = false
      body = null
      // (whoever wrapped them after us keeps an empty shell)
      if (proto.update === moved) proto.update = update
      if (proto.write === posed) proto.write = write
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
    }
  },
}

export default plugin
