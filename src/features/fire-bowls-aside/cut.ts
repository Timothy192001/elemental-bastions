// A few lines more in the shader of the ring's bowls: each goes as a whole, by where its own foot stands. The sight line is the
// game's (`SEE`: the eye and the hero, set every frame), so there is no list to keep and nothing to send. They go in as the
// duel is set up, before it is first drawn, so nothing is compiled in the fight.
import type * as THREE from 'three'
import { SEE } from '../../game/see-through.ts'
import { ASIDE } from './rules.ts'

/** How far the bowls make room at all (0: every one is whole). */
export const ON = { value: 0 }

const pair = (v: readonly [number, number]): string => `${v[0].toFixed(3)}, ${v[1].toFixed(3)}`
const HEAD = 'varying float vEbfbCut;\nuniform vec3 uEbfbEye;\nuniform vec3 uEbfbHero;\nuniform float uEbfbOn;\n'
// (`aside` in rules.ts)
const VERTEX = `
vEbfbCut = 0.0;
#ifdef USE_INSTANCING
if (uEbfbOn > 0.001) {
  vec2 ebfbD = uEbfbHero.xz - uEbfbEye.xz;
  float ebfbLen = max(length(ebfbD), 0.001);
  vec2 ebfbB = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz - uEbfbEye.xz;
  float ebfbPast = abs(ebfbB.x * ebfbD.y - ebfbB.y * ebfbD.x) / ebfbLen;
  float ebfbBy = max(1.0 - smoothstep(${pair(ASIDE.side)}, ebfbPast), 1.0 - smoothstep(${pair(ASIDE.near)}, length(ebfbB)));
  vEbfbCut = ebfbBy * (1.0 - smoothstep(${pair(ASIDE.along)}, dot(ebfbB, ebfbD) / (ebfbLen * ebfbLen))) * uEbfbOn;
}
#endif`
const FRAGMENT = `
if (vEbfbCut > 0.001 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vEbfbCut * 1.01) discard;`

const done = new WeakSet<THREE.Material>()

export function addCut(m: THREE.Material): boolean {
  if (done.has(m)) return false
  done.add(m)
  const before = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r)
    s.uniforms.uEbfbEye = SEE.a
    s.uniforms.uEbfbHero = SEE.b
    s.uniforms.uEbfbOn = ON
    s.vertexShader = HEAD + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERTEX)
    s.fragmentShader = 'varying float vEbfbCut;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + FRAGMENT)
  }
  m.customProgramCacheKey = () => key + '|fire-bowls-aside'
  m.needsUpdate = true
  return true
}
