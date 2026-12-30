// The wall the camera has stepped into is left out of the picture: a few lines more in the shaders of what a wall is made of
// and what hangs on it, driven by two shared uniforms. They are put in as a siege is built, behind the loading screen, so
// nothing is compiled in the fight; the shadows are untouched.
import type * as THREE from 'three'
import { Vector4 } from 'three'
import { BACK, DRUM, type Cut } from './rules.ts'

/** For each axis: its side (1 / -1), from where on, how much of it (0..1). */
export const CUT = { x: { value: new Vector4(1, 1e6, 0, 0) }, z: { value: new Vector4(1, 1e6, 0, 0) } }

const VERTEX = `
{
  vec4 ebbwP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    ebbwP = instanceMatrix * ebbwP;
  #endif
  vEbbw = (modelMatrix * ebbwP).xyz;
}`
const f = (v: number): string => v.toFixed(3)
/** (a round tower goes as a whole: half of one left standing before the wall that has gone is a riddle) */
const from = (x: number, z: number): string => `length(ebbwQ - vec2(${f(x)}, ${f(z)}))`
/** `more`: how much further than the wall's own stone it stands out (m). */
const fragment = (more: number): string => `
if (uEbbwX.z + uEbbwZ.z > 0.001) {
  vec2 ebbwQ = vec2(abs(vEbbw.x), abs(vEbbw.z));
  float ebbwD = min(min(${from(DRUM.x[0], DRUM.z)}, ${from(DRUM.x[1], DRUM.z)}), min(${from(DRUM.x[2], DRUM.z)}, ${from(DRUM.corner.x, DRUM.corner.z)}));
  float ebbwOut = ebbwD < ${f(DRUM.r + 0.2 + more)} ? ${f(DRUM.out + more)} : ${f(more)};
  float ebbwCut = max(step(uEbbwX.y - ebbwOut, vEbbw.x * uEbbwX.x) * uEbbwX.z, step(uEbbwZ.y - ebbwOut, vEbbw.z * uEbbwZ.x) * uEbbwZ.z);
  if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < ebbwCut) discard;
}`

/** What else than the wall's own stone and wood stands in it or hangs on it, by the names their features give them. */
export const NAMED: ReadonlySet<string> = new Set(['ov83-timber', 'ov83-iron', 'siege-torches', 'siege-woven-banner'])

const done = new WeakSet<THREE.Material>()

export function addCut(m: THREE.Material): boolean {
  if (done.has(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return false
  done.add(m)
  const before = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  const torch = m.name === 'siege-torches'
  const text = fragment(torch ? BACK.torch : 0)
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r)
    s.uniforms.uEbbwX = CUT.x
    s.uniforms.uEbbwZ = CUT.z
    s.vertexShader = 'varying vec3 vEbbw;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERTEX)
    s.fragmentShader = 'varying vec3 vEbbw;\nuniform vec4 uEbbwX;\nuniform vec4 uEbbwZ;\n' +
      s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + text)
  }
  m.customProgramCacheKey = () => key + (torch ? '|siege-back-to-wall-torch' : '|siege-back-to-wall')
  m.needsUpdate = true
  return true
}

/** `stone` and `wood`: the wall's own; the rest is looked up in the scene. */
export function cutInto(scene: THREE.Object3D, stone: THREE.Material | undefined, wood: THREE.Material | undefined): number {
  let n = 0
  if (stone && addCut(stone)) n++
  if (wood && addCut(wood)) n++
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material
    if (m && !Array.isArray(m) && NAMED.has(m.name) && addCut(m)) n++
  })
  return n
}

export function show(x: Cut, z: Cut): void {
  CUT.x.value.set(x.side, x.at, x.share, 0)
  CUT.z.value.set(z.side, z.at, z.share, 0)
}

export function clear(): void {
  CUT.x.value.z = CUT.z.value.z = 0
}
