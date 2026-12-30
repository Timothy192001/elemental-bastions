// The rocks between the camera and the hero are left out of the picture, each as a whole: a few lines more in the boulders'
// shader (`siege-field-boulders`), driven by two shared uniforms. They go in while the siege is built, behind the loading
// screen, so nothing is compiled in the fight. No mesh, light or draw call; the shadows stay.
import * as THREE from 'three'
import { CUT } from './rules.ts'

/** The hero (x, y) and the eye (z, w) on the ground's plan; how far the rocks have gone (0..1). */
export const LINE = { at: { value: new THREE.Vector4() }, gone: { value: 0 } }

/** The boulders' material, by the name its feature gives it. */
export const BOULDER = 'siege-boulder'

const f = (v: number): string => v.toFixed(4)
const HEAD = 'varying float vEbbrCut;\nuniform vec4 uEbbrLine;\nuniform float uEbbrGone;\n'
// (`left` in rules.ts)
const VERTEX = `
vEbbrCut = 0.0;
#ifdef USE_INSTANCING
if (uEbbrGone > 0.001) {
  vec2 ebbrD = uEbbrLine.zw - uEbbrLine.xy;
  float ebbrLen = max(length(ebbrD), 0.001);
  vec2 ebbrC = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz - uEbbrLine.xy;
  float ebbrAlong = dot(ebbrC, ebbrD) / ebbrLen;
  float ebbrT = clamp(ebbrAlong, 0.0, ebbrLen);
  float ebbrEdge = length(instanceMatrix[0].xyz) * ${f(CUT.drawn)} + ${f(CUT.near)} + ${f(CUT.wide)} * ebbrT;
  vEbbrCut = smoothstep(0.0, 1.0, (ebbrEdge - length(ebbrC - ebbrD / ebbrLen * ebbrT)) / ${f(CUT.soft)} + 1.0) * smoothstep(0.0, ${f(CUT.start)}, ebbrAlong) * uEbbrGone;
}
#endif`
const FRAGMENT = `
if (vEbbrCut > 0.001 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vEbbrCut * 1.01) discard;`

const done = new WeakSet<THREE.Material>()

export function addCut(m: THREE.Material): boolean {
  if (done.has(m)) return false
  done.add(m)
  const before = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r)
    s.uniforms.uEbbrLine = LINE.at
    s.uniforms.uEbbrGone = LINE.gone
    s.vertexShader = HEAD + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERTEX)
    s.fragmentShader = 'varying float vEbbrCut;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + FRAGMENT)
  }
  m.customProgramCacheKey = () => key + '|siege-back-to-rock'
  m.needsUpdate = true
  return true
}

/** The field's boulders under `scene` (`siege-field-boulders` hangs them right there): are they ours to leave out? */
export function cutInto(scene: THREE.Object3D): boolean {
  for (let i = 0; i < scene.children.length; i++) {
    const g = scene.children[i]
    if (g.name !== 'siege-field-boulders') continue
    for (let k = 0; k < g.children.length; k++) {
      const m = (g.children[k] as THREE.Mesh).material as THREE.Material | undefined
      if (m && m.name === BOULDER) {
        addCut(m)
        return true
      }
    }
  }
  return false
}
