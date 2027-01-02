import { MeshStandardMaterial, SkinnedMesh, type WebGLProgramParametersWithUniforms } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { Surfaces } from '../astra-face-realism/materials.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'
import { cornea } from './cornea.ts'
import { Gaze } from './gaze.ts'

const plugin: FeaturePlugin = {
  id: 'astra-lifelike-eyes-gaze-blink',
  label: 'Lifelike eyes and gaze',
  mount() {
    const finish = new Surfaces()
    let live = true, quiet = false
    const configure = (s: Settings) => {
      quiet = s.reduceMotion
      finish.detail.value = s.quality === 'low' ? 0 : 1
    }
    configure(getSettings())
    const unsubscribe = onSettingsChange(configure)
    const light = '#include <lights_physical_fragment>'
    function shade(shader: WebGLProgramParametersWithUniforms) {
      shader.uniforms.uIrisDetail = finish.detail
      // The two caps have mirrored UVs. Put their painted window on the
      // same side of both pupils, in line with the live sky reflection.
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        if (position.x < 0.0) vMapUv.x = 1.0 - vMapUv.x;`)
      shader.fragmentShader = 'uniform float uIrisDetail;\n' + shader.fragmentShader.replace(light, cornea + light)
    }
    function coat(mesh: SkinnedMesh) {
      const m = mesh.material
      if (!(m instanceof MeshStandardMaterial) || !m.map || !m.userData.heroEyes) return
      finish.patch(m, 'cornea', shade)
    }

    // The arena reads these parts during warm-up. A preview or a walker
    // can also come straight to the face fitter with a new material.
    const parts = CaptainLod.prototype.parts
    const read = CaptainLod.prototype.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (live) for (let i = 0; i < all.length; i++) {
        if (all[i].mesh.name === 'Eyes') coat(all[i].mesh)
      }
      return all
    }
    const fitted = new WeakMap<FaceClock, Gaze>()
    const find = HeroFace.find
    const fit: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (live && face) {
        const eyes = root.getObjectByName('Eyes')
        if (eyes instanceof SkinnedMesh && eyes.skeleton) {
          coat(eyes)
          fitted.set(face.clock, new Gaze(root, eyes, seed))
        }
      }
      return face
    }
    // After the existing expression layers, before the face writes the
    // private vertices for this level of detail. No separate render pass.
    const step = FaceClock.prototype.step
    const pose = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      const gaze = live && fitted.get(this)
      if (!gaze) return w
      gaze.step(this, dt, state, quiet)
      return gaze.output
    }
    return () => {
      live = false
      unsubscribe()
      finish.dispose()
      if (CaptainLod.prototype.parts === read) CaptainLod.prototype.parts = parts
      if (HeroFace.find === fit) HeroFace.find = find
      if (FaceClock.prototype.step === pose) FaceClock.prototype.step = step
    }
  },
}

export default plugin
