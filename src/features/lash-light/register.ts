import { Material, MeshStandardMaterial } from 'three'
import type { BodyParts } from '../../game/body-parts.ts'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'

// The lower right of the shared hair sheet holds both lids. The two rows
// of lashes start either side of v = 960/1024. Brows end at u = 480/1024 and the last
// scalp strip ends above v = 0.846, even on the cropped heads.
const output = '#include <opaque_fragment>'
const lashes = /* glsl */ `
#ifdef USE_MAP
  if (vMapUv.y > 0.846 && vMapUv.x > 0.5) {
    // At grazing angles, the arena and team rims can make a single lash
    // brighter than the cornea. Keep the diffuse strand and roll off the
    // extra light together in RGB, with a little more sheen at the tips.
    vec3 lashGlint = max(outgoingLight - totalDiffuse, vec3(0.0));
    float lashPeak = max(lashGlint.r, max(lashGlint.g, lashGlint.b));
    float lashLimit = mix(0.012, 0.038, smoothstep(0.0, 0.055, abs(vMapUv.y - 0.9375)));
    outgoingLight -= lashGlint * (lashPeak / (lashPeak + lashLimit));
  }
#endif
`

const plugin: FeaturePlugin = {
  id: 'lash-light',
  label: 'Soft highlights along the lash line',
  mount() {
    const undo = new Map<Material, () => void>()
    const seen = new WeakSet<CaptainLod>()
    const proto = CaptainLod.prototype
    const { parts, set } = proto
    let live = true

    function fit(m: MeshStandardMaterial): void {
      const before = m.onBeforeCompile, oldKey = m.customProgramCacheKey
      const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
      let active = true
      const compile: Material['onBeforeCompile'] = (sh, renderer) => {
        before.call(m, sh, renderer)
        if (active && sh.fragmentShader.includes('vec3 totalDiffuse =')) {
          sh.fragmentShader = sh.fragmentShader.replace(output, lashes + output)
        }
      }
      const key = () => (base ?? oldKey.call(m)) + (active ? '|lash-light' : '')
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

    // Fit during warm-up, using the full mesh before gear and face swaps.
    // Lids carry the same UVs through every expression and detail level.
    const read = proto.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (!live || seen.has(this)) return all
      seen.add(this)
      for (const { mesh, geo } of all) {
        const m = mesh.material
        if (!(m instanceof MeshStandardMaterial) || m.name !== 'hair' || !m.map || m.alphaTest <= 0 || undo.has(m)) continue
        const marks = geo.userData.parts as BodyParts | undefined
        if (mesh.name === 'Lashes' || marks?.of.includes(marks.names.indexOf('Lashes'))) fit(m)
      }
      return all
    }
    const level = proto.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    }
    return () => {
      live = false
      if (proto.parts === read) proto.parts = parts
      if (proto.set === level) proto.set = set
      for (const restore of undo.values()) restore()
    }
  },
}

export default plugin
