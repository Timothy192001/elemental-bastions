import { DirectionalLight, MathUtils, MeshStandardMaterial } from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, castLine } from '../../bases/walker/index.ts'
import { Surfaces } from '../astra-face-realism/materials.ts'
import type { FeaturePlugin } from '../types.ts'

// Measure direct light at eye height against the same building outlines
// as the courtyard camera. The shadow camera moves both ends of the light.
function shaded(walker: BaseWalker, sun: DirectionalLight): boolean {
  if (!sun.visible || sun.intensity <= 0) return false
  const x = sun.position.x - sun.target.position.x
  const y = sun.position.y - sun.target.position.y
  const z = sun.position.z - sun.target.position.z
  const span = Math.sqrt(x * x + z * z)
  if (y <= 0 || span < 0.001) return false
  const at = walker.state
  return castLine(walker['shapes'], at.x, at.z, x / span, z / span, 90, 1.56, y / span) < 90
}

class Adaptation {
  private check = 0
  private target = 0
  amount = 0

  constructor(readonly sun: DirectionalLight) {}

  step(walker: BaseWalker, dt: number): void {
    this.check -= dt
    if (this.check <= 0) {
      this.target = shaded(walker, this.sun) ? 1 : 0
      this.check = 0.1
    }
    // Widen slowly under cover, contract faster on emerging.
    this.amount = MathUtils.damp(this.amount, this.target, this.target ? 1.5 : 5, dt)
  }
}

function fit(hero: BaseHero, surfaces: Surfaces): Adaptation | null {
  const sun = hero.root.parent?.getObjectByName('city-sun')
  if (!(sun instanceof DirectionalLight)) return null
  const eyes = hero.captain.lod.parts().find(({ mesh }) =>
    mesh.material instanceof MeshStandardMaterial && mesh.material.userData.heroEyes)
  const mat = eyes?.mesh.material
  if (!(mat instanceof MeshStandardMaterial) || !mat.map) return null

  const shade = new Adaptation(sun)
  surfaces.patch(mat, 'pupil-shade', shader => {
    // Keep the daylight response running underneath. Open shade still
    // receives skylight and must never constrict an already dark-adapted eye.
    const daylight = shader.uniforms.uPupilRadius
    if (!daylight) return
    shader.uniforms.uPupilRadius = {
      get value() {
        const r = daylight.value
        return r + Math.max(0, 0.46 - r) * shade.amount
      },
    }
  })
  return shade
}

const plugin: FeaturePlugin = {
  id: 'base-pupil-shade',
  label: 'Let pupils widen in courtyard shade',
  mount(ctx) {
    const surfaces = new Surfaces()
    const walks = new WeakMap<object, { walker: BaseWalker | null; shade?: Adaptation | null }>()
    let live = true

    // Match the walker to the hero it actually posed, never a preview.
    const fill = BaseWalker.prototype.locomotion
    const link = BaseWalker.prototype.locomotion = function (this: BaseWalker, out) {
      fill.call(this, out)
      if (!live) return
      const walk = walks.get(out)
      if (walk) walk.walker = this
      else walks.set(out, { walker: this })
    }
    const update = BaseHero.prototype.update
    const pose = BaseHero.prototype.update = function (this: BaseHero, dt, level = 0) {
      update.call(this, dt, level)
      if (!live) return
      const walk = walks.get(this.state)
      if (!walk) return
      const walker = walk.walker
      walk.walker = null
      if (!(dt > 0)) return
      if (!walker || ctx.mode !== 'city' || level > 1 || !this.root.parent) {
        if (walk.shade) walk.shade.amount = 0
        return
      }
      if (walk.shade === undefined) walk.shade = fit(this, surfaces)
      walk.shade?.step(walker, dt)
    }
    return () => {
      live = false
      if (BaseHero.prototype.update === pose) BaseHero.prototype.update = update
      if (BaseWalker.prototype.locomotion === link) BaseWalker.prototype.locomotion = fill
      surfaces.dispose()
    }
  },
}

export default plugin
