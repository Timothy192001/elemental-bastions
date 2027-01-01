import { Material, MeshStandardMaterial } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'

// The five heads share a skin atlas. The narrow fold between lips stretches
// with the jaw, even on the simplified phone mesh. Vertex tint alone leaves
// the sky and the specular highlight shining through the open mouth.
export const fold = { u: 0.482, v: 0.472, radiusU: 0.051, radiusV: 0.019 } as const
const shadow = `
#ifdef USE_MAP
  vec2 lipUV = (vMapUv - vec2(${fold.u}, ${fold.v})) / vec2(${fold.radiusU}, ${fold.radiusV});
  float lipEdge = smoothstep(0.38, 1.0, dot(lipUV, lipUV));
  outgoingLight = mix(totalDiffuse * vec3(0.38, 0.18, 0.14), outgoingLight, lipEdge);
#endif
#include <opaque_fragment>`

function fit(m: MeshStandardMaterial, undo: Map<Material, () => void>) {
  const before = m.onBeforeCompile, oldKey = m.customProgramCacheKey
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  let active = true
  const compile: Material['onBeforeCompile'] = (sh, renderer) => {
    before.call(m, sh, renderer)
    if (active && sh.fragmentShader.includes('vec3 totalDiffuse')) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', shadow)
    }
  }
  const key = () => (base ?? oldKey.call(m)) + (active ? '|mouth-shadow' : '')
  const restore = () => {
    active = false
    if (m.onBeforeCompile === compile) m.onBeforeCompile = before
    if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
    m.removeEventListener('dispose', restore)
    undo.delete(m)
    m.needsUpdate = true
  }
  m.onBeforeCompile = compile
  m.customProgramCacheKey = key
  m.addEventListener('dispose', restore)
  undo.set(m, restore)
  m.needsUpdate = true
}

const plugin: FeaturePlugin = {
  id: 'mouth-shadow',
  label: 'Shadow inside the lips',
  mount() {
    const undo = new Map<Material, () => void>()
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    let live = true
    // Fit during portrait warm-up or first level selection. Later changes
    // of expression and detail level share the same shader.
    const read = lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (!live || seen.has(this)) return all
      seen.add(this)
      for (const { mesh } of all) {
        const m = mesh.material
        if (m instanceof MeshStandardMaterial && m.userData.heroSkin && m.map && !undo.has(m)) fit(m, undo)
      }
      return all
    }
    const level = lod.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    }
    return () => {
      live = false
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      for (const restore of undo.values()) restore()
    }
  },
}

export default plugin
