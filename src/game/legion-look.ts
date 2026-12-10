// The Hollow Legion's look (MASTER_PLAN 9.4): the horde's armour goes iron-dark with bone-pale
// highlights, under a violet glow (the glow is the emissive the game sets). The crowd soldiers read
// the strength from `aAnim.w` (crowd.ts); a full captain lent to a Legion soldier, or the warlord's
// own, gets it through a uniform, so the same captain can go back to the pool and look plain again.
import type * as THREE from 'three'
import type { Captain } from './captain.ts'

/**
 * GLSL after `map_fragment`: tint `diffuseColor` by `ebLeg`. 0 none, up to 1 the Legion's iron and bone (Last Stand);
 * from 1 up to 2 the Fortress Siege horde's black lacquer (Tim, 10 Dec: "black samurai armor"): near-black plates
 * that keep a little of their shading, the brightest trim dulled to old gold.
 */
export const LEGION_FRAG = `
  if (ebLeg > 0.0) {
    float ebLk = min(ebLeg, 1.0);
    float ebBk = clamp(ebLeg - 1.0, 0.0, 1.0);
    float ebLl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    vec3 ebIron = vec3(0.17, 0.165, 0.2) * (0.6 + ebLl);
    vec3 ebBone = vec3(0.85, 0.81, 0.72) * ebLl * 0.8;
    vec3 ebOld = mix(ebIron, ebBone, smoothstep(0.6, 0.9, ebLl));
    vec3 ebLac = vec3(0.03, 0.028, 0.034) * (0.55 + ebLl * 1.1);
    ebLac = mix(ebLac, vec3(0.36, 0.28, 0.13) * (0.4 + ebLl * 0.6), smoothstep(0.72, 0.93, ebLl));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(ebOld, ebLac, ebBk), ebLk);
  }`

/** GLSL after `metalnessmap_fragment`: the black lacquer is a glossy non-metal (it catches the sky in highlights). */
export const LEGION_SURF = `
  if (ebLeg > 1.0) {
    float ebBs = clamp(ebLeg - 1.0, 0.0, 1.0);
    roughnessFactor = mix(roughnessFactor, 0.3, ebBs);
    metalnessFactor = mix(metalnessFactor, 0.0, ebBs);
  }`

/** Give a captain the Legion's look at strength `k` (0 = its own colours). Patches its materials once. */
export function legionCaptain(c: Captain, k: number): void {
  const root = c.root
  const u = root.userData.legionU as { value: number } | undefined
  if (!u) {
    if (k <= 0) return
    const uni = { value: k }
    root.userData.legionU = uni
    const mats = new Set<THREE.MeshStandardMaterial>()
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.material && !Array.isArray(m.material)) mats.add(m.material as THREE.MeshStandardMaterial)
    })
    for (const mat of mats) {
      if (!mat.isMeshStandardMaterial) continue
      const prev = mat.onBeforeCompile
      const prevKey = mat.customProgramCacheKey()
      mat.onBeforeCompile = (sh, r) => {
        prev.call(mat, sh, r)
        sh.uniforms.ebLeg = uni
        sh.fragmentShader = 'uniform float ebLeg;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + LEGION_FRAG).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + LEGION_SURF)
      }
      mat.customProgramCacheKey = () => prevKey + '|legion'
      mat.needsUpdate = true
    }
    return
  }
  u.value = k
}
