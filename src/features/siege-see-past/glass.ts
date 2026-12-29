// The piece of shader that leaves out what `rules.ts` says. It joins a material that is there already, before that is first drawn, so
// there is no new mesh, light or draw call. A shadow is drawn with a material of its own and stays whole.
import { Material } from 'three'
import { SEE } from '../../game/see-through.ts'
import { PAST as P } from './rules.ts'

/** 0: nothing is left out. (`SEE` is what makes the holes in walls and rocks: the camera's place and the hero's chest.) */
export const ON = { value: 0 }

const n = (v: number): string => v.toFixed(3)
const less = (range: readonly [number, number], x: string): string => `(1.0 - smoothstep(${n(range[0])}, ${n(range[1])}, ${x}))`

const VERT = /* glsl */ `
{
  vec4 spAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    spAt = instanceMatrix * spAt;
  #endif
  vSpW = (modelMatrix * spAt).xyz;
}`
const FRAG = /* glsl */ `
if (uSpOn > 0.001) {
  vec3 spWay = uSpB - uSpA, spOff = vSpW - uSpA;
  float spT = dot(spOff, spWay) / max(dot(spWay, spWay), 1e-4);
  float spSide = length(spOff - spWay * spT) / clamp(spT, ${n(P.tip)}, 1.0);
  float spHole = ${n(P.most)} * ${less(P.hole, 'spSide')} * ${less(P.front, 'spT')};
  float spThin = ${n(P.thin)} * ${less(P.near, 'spT')} * ${less(P.wide, 'spSide')};
  float spLens = ${less(P.lens, 'length(spOff)')};
  if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < max(max(spHole, spThin), spLens) * uSpOn) discard;
}`

const done = new WeakSet<Material>()

/** Whether `m` still wants the piece. (Glows and marks that are see-through anyway stay as they are, and so do shaders of somebody's own.) */
export function wants(m: Material): boolean {
  return !done.has(m) && !m.transparent && !(m as { isShaderMaterial?: boolean }).isShaderMaterial
}

export function glaze(m: Material): void {
  done.add(m)
  const own = m.onBeforeCompile
  // (a material without a key of its own is known by the text of its `onBeforeCompile`, which is ours from now on)
  const key = m.customProgramCacheKey === Material.prototype.customProgramCacheKey ? m.customProgramCacheKey() : null
  const keyed = m.customProgramCacheKey
  m.onBeforeCompile = (s, r) => {
    own.call(m, s, r)
    s.uniforms.uSpA = SEE.a
    s.uniforms.uSpB = SEE.b
    s.uniforms.uSpOn = ON
    s.vertexShader = 'varying vec3 vSpW;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${VERT}`)
    s.fragmentShader = 'varying vec3 vSpW;\nuniform vec3 uSpA, uSpB;\nuniform float uSpOn;\n'
      + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${FRAG}`)
  }
  m.customProgramCacheKey = () => `${key ?? keyed.call(m)}|eb-see-past`
  m.needsUpdate = true
}
