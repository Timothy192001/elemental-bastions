import { Vector3, type Bone, type Object3D } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import { SeismicSlamVisuals } from '../../game/seismic-slam-visuals.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

interface Sight {
  head: Bone
  axis: Vector3
  age: number
  strength: number
  round: number
}

const plugin: FeaturePlugin = {
  id: 'flame-glare',
  label: 'Narrow the eyes at a close Flame burst',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const eyes = new WeakMap<FaceClock, Sight>()
    const forward = new Vector3(), origin = new Vector3(), delta = new Vector3()
    // The match delivers impacts before posing the fighters and calls
    // sync after the last pose. Keep only this frame's bright bursts.
    const bursts = Array.from({ length: 4 }, () => new Vector3())
    let count = 0, round = 0
    const off = onSettingsChange(s => {
      quiet = s.reduceMotion
      if (quiet) { count = 0; round++ }
    })
    const field = SeismicSlamVisuals.prototype
    const { event, sync, clear } = field
    const flash = field.event = function (this: SeismicSlamVisuals, e, bodies) {
      event.call(this, e, bodies)
      if (!live || quiet || e.type !== 'break' || e.el !== 'fire' || e.kind !== 'bolt'
        || ctx.paused || ctx.phase !== 'play' || count >= bursts.length) return
      // Range expiry is a small puff (0.3 before charge scaling).
      if (e.size > 0.5 * (e.big ?? 1)) bursts[count++].set(e.x, surfaceAt(e.x, e.z) + e.y, e.z)
    }
    const drawn = field.sync = function (this: SeismicSlamVisuals, things, bodies, dt, time) {
      sync.call(this, things, bodies, dt, time)
      count = 0
    }
    const reset = field.clear = function (this: SeismicSlamVisuals) {
      clear.call(this)
      count = 0
      round++
    }

    const find = HeroFace.find
    const bind: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (!live || !face) return face
      // The head can already be turned. Recover its forward axis from
      // the eye mesh's bind pose, including on joined character meshes.
      const mesh = face['worn'].find(p => p.morphs.yaw)?.mesh
      if (!mesh?.skeleton) return face
      const skin = mesh.skeleton
      const i = skin.bones.findIndex(b => b.name === 'Head')
      if (i >= 0) {
        const axis = new Vector3(0, 0, 1).transformDirection(mesh.bindMatrix).transformDirection(skin.boneInverses[i])
        eyes.set(face.clock, { head: skin.bones[i], axis, age: 0, strength: 0, round })
      }
      return face
    }

    const step = FaceClock.prototype.step
    const react = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const eye = eyes.get(this)
      if (!eye || (!count && !eye.strength)) return w
      const s = state as CaptainState
      if (eye.round !== round) {
        eye.round = round
        eye.strength = 0
      }
      if (quiet || ctx.phase !== 'play' || ctx.paused || s.calm || s.blocking || s.dodging
        || (this.mood !== 'focus' && this.mood !== 'calm')) {
        eye.strength = 0
        return w
      }
      if (count) {
        const head = eye.head
        let scene: Object3D = head
        while (scene.parent) scene = scene.parent
        if (scene !== ctx.scene) return w
        head.updateWorldMatrix(true, false)
        origin.setFromMatrixPosition(head.matrixWorld)
        forward.copy(eye.axis).transformDirection(head.matrixWorld)
        let peak = 0
        for (let i = 0; i < count; i++) {
          delta.subVectors(bursts[i], origin)
          const distance = delta.length()
          const facing = forward.dot(delta) / Math.max(0.1, distance)
          peak = Math.max(peak, ramp(facing, 0.12, 0.85) * (1 - ramp(distance, 1.5, 5)))
        }
        // A fan of bolts elicits one reflex. Never add closures together.
        if (peak > 0 && !eye.strength) {
          eye.strength = peak
          eye.age = 0
        }
      }
      if (!eye.strength) return w
      eye.age += dt
      const t = eye.age
      if (t >= 0.25) {
        eye.strength = 0
        return w
      }
      const effort = eye.strength * ramp(t, 0.02, 0.075) * (1 - ramp(t, 0.10, 0.25))
      const close = 0.38 * effort
      w.lid += (1 - w.lid) * close
      w.lower *= 1 - close
      w.inner -= 0.27 * effort
      return w
    }

    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === react) FaceClock.prototype.step = step
      if (HeroFace.find === bind) HeroFace.find = find
      if (field.event === flash) field.event = event
      if (field.sync === drawn) field.sync = sync
      if (field.clear === reset) field.clear = clear
    }
  },
}

export default plugin
