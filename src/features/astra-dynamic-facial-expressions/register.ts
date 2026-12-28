import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'
import { Jaw } from './jaw.ts'
import { Performance } from './performance.ts'

const plugin: FeaturePlugin = {
  id: 'astra-dynamic-facial-expressions',
  label: 'Facial expressions in motion',
  mount() {
    let live = true, quiet = false, fine = true
    const settings = (s: Settings) => {
      quiet = s.reduceMotion
      fine = s.quality !== 'low'
    }
    settings(getSettings())
    const unsubscribe = onSettingsChange(settings)
    const drives = new WeakMap<HeroFace['root'], MotionDrive>()
    const update = MotionDrive.prototype.update
    const record = MotionDrive.prototype.update = function (this: MotionDrive, dt, s) {
      update.call(this, dt, s)
      if (live && drives.get(this.body.root) !== this) drives.set(this.body.root, this)
    }

    // Base and matches have separate scenes. Both fit the same measured
    // face, including nearby opponents and the independent portrait clock.
    const attached = new Set<() => void>()
    const find = HeroFace.find
    const fit: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (!live || !face) return face
      const motion = new Performance()
      const jaw = Jaw.fit(root)
      const clock = face.clock
      let drawing = false, moving = false
      // The instance runs after the prototype's gaze and blink layers,
      // before HeroFace reads the weights and writes the skinned vertices.
      const step = clock.step = function (dt, s, cue) {
        const w = FaceClock.prototype.step.call(clock, dt, s, cue)
        const drive = drives.get(root)
        const graph = drive?.body.graph as unknown as { breathT?: number } | undefined
        motion.step(dt, s, clock.mood, w, !!drive?.casting, graph, quiet, fine)
        if (drawing && jaw) {
          moving = motion.open > 0.001 || motion.cheek > 0.001
          jaw.restore(!moving)
        }
        return motion.weights
      }
      const pose = face.update
      const draw = face.update = function (dt, s, cue, show = true) {
        drawing = show
        pose.call(face, dt, s, cue, show)
        drawing = false
        if (show && moving) jaw?.apply(motion)
      }
      const dispose = face.dispose
      const remove = face.dispose = function () {
        detach()
        dispose.call(face)
      }
      const detach = () => {
        attached.delete(detach)
        jaw?.restore(true)
        if (clock.step === step) Reflect.deleteProperty(clock, 'step')
        if (face.update === draw) face.update = pose
        if (face.dispose === remove) face.dispose = dispose
      }
      attached.add(detach)
      return face
    }
    return () => {
      live = false
      unsubscribe()
      for (const detach of attached) detach()
      if (HeroFace.find === fit) HeroFace.find = find
      if (MotionDrive.prototype.update === record) MotionDrive.prototype.update = update
    }
  },
}

export default plugin
