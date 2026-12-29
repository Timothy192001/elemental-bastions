import { DirectionalLight, MathUtils, MeshStandardMaterial } from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { Surfaces } from '../astra-face-realism/materials.ts'
import { iris } from '../astra-face-realism/shaders.ts'
import type { FeaturePlugin } from '../types.ts'

// Move only the pupil and its warm inner rim. Keep the outer ring, the
// reflections and the lid shadow in the original corneal coordinates.
const responsive = iris.replace('float pupil =', /* glsl */ `
  float detail = 1.0 - smoothstep(0.06,0.22,aa);
  float shift = detail * (uPupilRadius - 0.40);
  radius -= shift;
  float pupil =`).replace('float windowLight =', /* glsl */ `
  radius += shift;
  // The atlas has a dark centre baked in. When the pupil contracts,
  // continue the same radial fibres inwards from beyond both glints.
  if (detail > 0.0 && radius < 0.75) {
    vec2 spoke = lens / max(radius,0.05);
    float mip = 2.0 * smoothstep(0.02,0.10,aa);
    vec3 fibres = textureLod(map,0.5 + spoke*(0.56 + 0.15*radius)/4.74,mip).rgb;
    vec3 centre = mix(1.27*fibres,vec3(0.0027),pupil);
    float glint = smoothstep(0.14,0.40,diffuseColor.g);
    float inner = 1.0 - smoothstep(0.52,0.75,radius);
    diffuseColor.rgb = mix(diffuseColor.rgb,centre,detail*inner*(1.0-glint));
  }
  float windowLight =`)

// A dedicated numeric uniform keeps the changing value unboxed on Node 22.
class Pupil {
  value = 0.40

  constructor(readonly sun: DirectionalLight) {}

  step(dt: number): void {
    // Both eyes share one response. Constrict faster than they reopen.
    const sun = this.sun
    const c = sun.color
    const luminance = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
    const light = sun.visible ? sun.intensity * luminance : 0
    const target = 0.56 - 0.28 * MathUtils.smoothstep(light, 0.35, 3.1)
    this.value = MathUtils.damp(this.value, target, target < this.value ? 5 : 1.5, dt)
  }
}

function fit(hero: BaseHero, surfaces: Surfaces) {
  const sun = hero.root.parent?.getObjectByName('city-sun')
  if (!(sun instanceof DirectionalLight)) return null
  const eyes = hero.captain.lod.parts().find(({ mesh }) =>
    mesh.material instanceof MeshStandardMaterial && mesh.material.userData.heroEyes)
  const mat = eyes?.mesh.material
  if (!(mat instanceof MeshStandardMaterial) || !mat.map) return null

  const radius = new Pupil(sun)
  surfaces.patch(mat, 'pupil', shader => {
    if (!shader.fragmentShader.includes(iris)) return
    shader.uniforms.uPupilRadius = radius
    shader.fragmentShader = 'uniform float uPupilRadius;\n' + shader.fragmentShader.replace(iris, responsive)
  })
  return radius
}

const plugin: FeaturePlugin = {
  id: 'base-pupil-response',
  label: 'Hero pupils adapt to daylight',
  mount(ctx) {
    const surfaces = new Surfaces()
    const eyes = new WeakMap<BaseHero, ReturnType<typeof fit>>()
    const proto = BaseHero.prototype
    const update = proto.update
    let active = true
    const step = proto.update = function (this: BaseHero, dt, level = 0) {
      update.call(this, dt, level)
      if (!active || !(dt > 0) || level > 1 || ctx.mode !== 'city' || !this.root.parent) return
      let pair = eyes.get(this)
      if (pair === undefined) {
        pair = fit(this, surfaces)
        eyes.set(this, pair)
      }
      pair?.step(dt)
    }
    return () => {
      active = false
      if (proto.update === step) proto.update = update
      surfaces.dispose()
    }
  },
}

export default plugin
