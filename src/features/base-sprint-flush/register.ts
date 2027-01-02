import { MeshStandardMaterial, Scene } from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import type { Follow } from '../../game/motion-follow.ts'
import { ramp } from '../../game/motion-math.ts'
import type { MotionGraph } from '../../game/motion-types.ts'
import { Surfaces } from '../astra-face-realism/materials.ts'
import type { FeaturePlugin } from '../types.ts'

const physical = '#include <lights_physical_fragment>'
// Reuse the skin shader's cheek and T-zone masks before lighting. Leave
// its thin-skin channel alone because it also covers the fingertips.
const warmth = /* glsl */ `
if (uDermisDetail >= 0.0) {
  diffuseColor.rgb *= vec3(1.0) + vec3(0.17,-0.105,-0.07) * (uSprintWarmth * vDermis.x);
  roughnessFactor *= 1.0 - 0.15 * uSprintWarmth * vDermis.y;
}
`

const plugin: FeaturePlugin = {
  id: 'base-sprint-flush',
  label: 'Warm cheeks after a sprint',
  mount(ctx) {
    const surfaces = new Surfaces()
    const seen = new WeakSet<BaseHero>()
    let live = true
    const proto = BaseHero.prototype
    const update = proto.update
    const step = proto.update = function (this: BaseHero, dt, level = 0) {
      update.call(this, dt, level)
      if (!live || level > 1 || !(dt > 0) || seen.has(this) || ctx.mode !== 'city') return
      const scene = this.root.parent
      if (!scene) return
      seen.add(this)
      if (!(scene instanceof Scene) || !scene.getObjectByName('city-sun')) return

      // The full graph already builds effort over nine seconds and eases
      // it off over seven. A steady 1.60 m/s walk settles at 1.60 / 7.
      const graph = this.captain.animator.motion?.body.graph as (MotionGraph & { readonly follow?: Follow }) | undefined
      const breath = graph?.follow
      if (!breath) return
      const skin = this.captain.lod.parts().find(({ mesh }) =>
        mesh.material instanceof MeshStandardMaterial && mesh.material.userData.heroSkin)
      const mat = skin?.mesh.material
      if (!(mat instanceof MeshStandardMaterial) || !mat.map) return
      surfaces.patch(mat, 'sprint-flush', shader => {
        if (!shader.uniforms.uDermisDetail || !shader.fragmentShader.includes(physical)) return
        shader.uniforms.uSprintWarmth = {
          get value() { return live ? ramp(breath.effort, 0.28, 0.64) : 0 },
        }
        shader.fragmentShader = 'uniform float uSprintWarmth;\n'
          + shader.fragmentShader.replace(physical, warmth + physical)
      })
    }
    return () => {
      live = false
      if (proto.update === step) proto.update = update
      surfaces.dispose()
    }
  },
}

export default plugin
