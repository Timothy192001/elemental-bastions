// The match gives the head a target. Let the eyes cover the angle the
// animated head has yet to turn, without steering the fighter or camera.
import { Vector3, type Bone, type Object3D, type SkinnedMesh } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { clamp, clamp01, ramp, wrap } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FACE, FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

// The eye morph is linear. Keep the iris within ten degrees of centre.
const LIMIT = 0.17
// Keep full attention through the first half of the extra head-turn range.
const FADE = (FACE.foe + DRIVE.foe) / 2
const forward = new Vector3()

class Fixation {
  offset = 0
  readonly axis = new Vector3(0, 0, 1)

  constructor(readonly root: Object3D, readonly head: Object3D) {}

  // Read local rotations directly. World matrices may still hold last
  // frame's pose, and turning the whole figure must not move its pupils.
  aim(to: number): number {
    const from = DRIVE.behind[0], end = DRIVE.behind[1]
    if (!(Math.abs(to) < end)) return 0
    forward.copy(this.axis)
    for (let bone: Object3D | null = this.head; bone && bone !== this.root; bone = bone.parent) {
      forward.applyQuaternion(bone.quaternion)
    }
    const error = wrap(to - Math.atan2(forward.x, forward.z))
    // Fade out behind either shoulder, including during a spinning attack.
    const angle = Math.max(Math.abs(to), Math.abs(error))
    return clamp(error, -LIMIT, LIMIT) * clamp01((end - angle) / (end - from))
  }
}

const plugin: FeaturePlugin = {
  id: 'combat-eye-tracking',
  label: 'Fighters watch their opponent',
  mount(ctx) {
    let live = true
    let quiet = getSettings().reduceMotion
    const unsubscribe = onSettingsChange(s => { quiet = s.reduceMotion })
    // The match reuses one CaptainState for successive fighters. Keep
    // smoothing on the individual face, never on that shared input.
    const eyes = new WeakMap<FaceClock, Fixation>()
    const find = HeroFace.find
    const bind: typeof find = HeroFace.find = function (root, seed) {
      const face = find(root, seed)
      if (!live || !face) return face
      const head = root.getObjectByName('Head')
      if (!head) return face
      // The head can already be mid-turn when a nearby face first appears.
      // Recover straight ahead from its bind pose, even on merged meshes.
      root.traverse(node => {
        const skin = (node as SkinnedMesh).skeleton
        if (!skin || eyes.has(face.clock)) return
        const index = skin.bones.indexOf(head as Bone)
        if (index < 0) return
        const gaze = new Fixation(root, head)
        gaze.axis.transformDirection(skin.boneInverses[index])
        eyes.set(face.clock, gaze)
      })
      return face
    }

    const step = FaceClock.prototype.step
    const track: typeof step = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const gaze = eyes.get(this)
      if (!gaze) return w
      const s = state as CaptainState
      const focused = this.mood === 'focus'
      if (quiet || ctx.phase !== 'play' || s.calm || s.dodging || s.flying || (!focused && this.mood !== 'calm')) {
        gaze.offset = 0
        return w
      }
      // Focus can outlast a cast. Ease back to idle when it ends, and
      // never follow a camera bearing once the match loses the target.
      if (!focused && gaze.offset === 0) return w
      const target = focused && s.foeDist < DRIVE.foe
        ? gaze.aim(s.lookYaw) * (1 - ramp(s.foeDist, FADE, DRIVE.foe))
        : 0
      gaze.offset += (target - gaze.offset) * (1 - Math.exp(-dt / 0.045))
      if (target === 0 && Math.abs(gaze.offset) < 0.00001) gaze.offset = 0
      w.yaw = clamp(w.yaw + gaze.offset, -LIMIT, LIMIT)
      return w
    }

    return () => {
      live = false
      unsubscribe()
      if (HeroFace.find === bind) HeroFace.find = find
      if (FaceClock.prototype.step === track) FaceClock.prototype.step = step
    }
  },
}

export default plugin
