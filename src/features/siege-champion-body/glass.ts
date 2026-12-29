// The piece of shader that leaves out what of the champion stands before the hero. It joins the champion's own materials before
// they are first compiled, so none is made in the fight. Its shadow is drawn without them and stays whole.
import type { Material } from 'three'
import { SEE } from '../../game/see-through.ts'
import { GLASS as G, TIP } from './rules.ts'

/** 0: nothing is left out. (`SEE` is what makes the holes in walls: the camera's place and the hero's chest.) */
export const ON = { value: 0 }

const n = (v: number): string => v.toFixed(3)
const VERT = /* glsl */ `
vCbW = (modelMatrix * vec4(transformed, 1.0)).xyz;`
const FRAG = /* glsl */ `
if (uCbOn > 0.001) {
  vec3 cbWay = uCbB - uCbA, cbOff = vCbW - uCbA;
  float cbT = dot(cbOff, cbWay) / max(dot(cbWay, cbWay), 1e-4);
  float cbSide = length(cbOff - cbWay * cbT) / clamp(cbT, ${n(TIP)}, 1.0);
  float cbHole = ${n(G.most)} * (1.0 - smoothstep(${n(G.hole * (1 - G.edge))}, ${n(G.hole)}, cbSide)) * (1.0 - smoothstep(${n(G.front[0])}, ${n(G.front[1])}, cbT));
  float cbThin = ${n(G.thin)} * (1.0 - smoothstep(${n(G.near[0])}, ${n(G.near[1])}, cbT)) * (1.0 - smoothstep(${n(G.wide[0])}, ${n(G.wide[1])}, cbSide));
  float cbLens = 1.0 - smoothstep(${n(G.lens[0])}, ${n(G.lens[1])}, length(cbOff));
  if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < max(max(cbHole, cbThin), cbLens) * uCbOn) discard;
}`

const done = new WeakSet<Material>()

/** Once a material; false if it has it already. */
export function glaze(m: Material): boolean {
  if (done.has(m)) return false
  done.add(m)
  const own = m.onBeforeCompile
  const key = m.customProgramCacheKey
  m.onBeforeCompile = (s, r) => {
    own.call(m, s, r)
    s.uniforms.uCbA = SEE.a
    s.uniforms.uCbB = SEE.b
    s.uniforms.uCbOn = ON
    s.vertexShader = 'varying vec3 vCbW;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${VERT}`)
    s.fragmentShader = 'varying vec3 vCbW;\nuniform vec3 uCbA, uCbB;\nuniform float uCbOn;\n'
      + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${FRAG}`)
  }
  m.customProgramCacheKey = () => `${key.call(m)}|eb-champion-glass`
  m.needsUpdate = true
  return true
}
