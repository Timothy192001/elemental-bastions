import { Quaternion, Vector3, type Bone, type Object3D, type SkinnedMesh } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { clamp, ramp, wrap } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FACE, FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const rotation = new Quaternion()
const forward = new Vector3()
const up = new Vector3()

class Head {
  readonly front = new Vector3(0, 0, 1)
  readonly top = new Vector3(0, 1, 0)

  constructor(readonly root: Object3D, readonly bone: Bone) {}

  correct(s: CaptainState, yaw: number, pitch: number): number {
    // Read the posed bones before the renderer updates their world matrices.
    rotation.identity()
    for (let b: Object3D | null = this.bone; b && b !== this.root; b = b.parent) rotation.premultiply(b.quaternion)
    forward.copy(this.front).applyQuaternion(rotation)
    up.copy(this.top).applyQuaternion(rotation)

    // Let go through a spin or tumble, and at the edge of tracking range.
    const error = wrap(s.lookYaw - Math.atan2(forward.x, forward.z))
    const angle = Math.max(Math.abs(s.lookYaw), Math.abs(error))
    if (up.y <= 0.5 || angle >= DRIVE.behind[1]) return pitch
    const weight = ramp(up.y, 0.5, 0.9) * (1 - ramp(angle, DRIVE.behind[0], DRIVE.behind[1]))
      * (1 - ramp(s.foeDist, FACE.foe - 1, FACE.foe))

    // The eye morph moves the iris along the head's local X and Y axes.
    // Solve for Y at the intended elevation, including the vertical travel
    // already supplied by looking sideways with a tilted head.
    const sideY = up.z * forward.x - up.x * forward.z
    const local = (pitch - forward.y - yaw * sideY) / up.y
    return pitch + weight * (clamp(local, -0.13, 0.11) - pitch)
  }
}

const plugin: FeaturePlugin = {
  id: 'steady-combat-gaze',
  label: 'Keep eyes on the opponent as the head dips',
  mount(ctx) {
    let live = true
    let quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const heads = new WeakMap<FaceClock, Head>()
    const find = HeroFace.find
    const bind: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (!live || !face) return face
      const bone = root.getObjectByName('Head') as Bone | undefined
      if (!bone) return face
      // A newly visible fighter can already be mid-punch. Use the bind pose.
      root.traverse(node => {
        const skin = (node as SkinnedMesh).skeleton
        if (!skin || heads.has(face.clock)) return
        const i = skin.bones.indexOf(bone)
        if (i < 0) return
        const head = new Head(root, bone)
        head.front.transformDirection(skin.boneInverses[i])
        head.top.transformDirection(skin.boneInverses[i])
        heads.set(face.clock, head)
      })
      return face
    }

    const step = FaceClock.prototype.step
    const steady = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      const s = state as CaptainState
      if (!live || quiet || !(dt > 0) || ctx.phase !== 'play' || this.mood !== 'focus'
        || s.calm || s.dodging || s.flying || !(s.foeDist < FACE.foe) || !Number.isFinite(s.lookYaw)) return w
      const head = heads.get(this)
      if (!head) return w
      const pitch = head.correct(s, w.yaw, w.pitch)
      // Follow the iris with the lids without opening a blink.
      const open = 1 - w.lid
      if (open > 0) {
        const next = Math.min(1, open * (1 + 1.5 * (pitch - w.pitch)))
        w.lid = 1 - next
        w.lower *= next / open
      }
      w.pitch = pitch
      return w
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === steady) FaceClock.prototype.step = step
      if (HeroFace.find === bind) HeroFace.find = find
    }
  },
}

export default plugin
