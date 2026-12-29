// The burning in a body's own shader. The game asks for one even light over the whole coat; here the same request becomes
// patches that have caught: black inside, a thin glowing edge that creeps, and the fire's light on the cloth around them.
import type { WebGLProgramParametersWithUniforms } from 'three'
import { BURN } from './rules.ts'

const f = (v: number): string => v.toFixed(4)
const [S, W] = [BURN.size, BURN.share]

const HEAD = `uniform float uBurnT;
uniform float uBurnM;
float bcHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float bcNoise(vec2 p) {
  vec2 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(bcHash(i), bcHash(i + vec2(1.0, 0.0)), u.x), mix(bcHash(i + vec2(0.0, 1.0)), bcHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`

const ASKED = 'vec3 totalEmissiveRadiance = emissive;'
const MAP = '#include <map_fragment>'
const LIT = '#include <emissivemap_fragment>'

/** Puts the burning into a shader. False (and nothing changed) if it has no picture to lie on or no such light. */
export function burn(sh: WebGLProgramParametersWithUniforms, time: { value: number }, metre: { value: number }): boolean {
  const was = sh.fragmentShader
  if (!was.includes(ASKED) || !was.includes(MAP) || !was.includes(LIT)) return false
  // (both are the game's own layers on a fighter: how high over the ground, and the scorch that stays)
  const high = was.includes('varying float vEbHigh') ? 'vEbHigh' : '1.0'
  const scar = was.includes('uniform vec4 uMarks') ? `min(1.0, uMarks.x * ${f(BURN.scar)})` : '0.0'
  sh.uniforms.uBurnT = time
  sh.uniforms.uBurnM = metre
  sh.fragmentShader = HEAD + was
    .replace(ASKED, `${ASKED}
float bcHeat = 0.0;
if (emissive.r > 0.01 && emissive.g < emissive.r * ${f(BURN.green)} && emissive.b < emissive.g * ${f(BURN.blue)}) {
  bcHeat = min(emissive.r, ${f(BURN.most)});
  totalEmissiveRadiance = vec3(0.0);
}
float bcOn = smoothstep(0.0, ${f(BURN.full)}, bcHeat);
float bcEdge = 0.0;`)
    .replace(MAP, `${MAP}
#ifdef USE_MAP
{
  float bcScar = max(bcOn, ${scar});
  if (bcScar > 0.01) {
    vec2 bcP = vMapUv * uBurnM;
    float bcT = uBurnT * 0.001;
    float bcN = ${f(W[0])} * bcNoise(bcP * ${f(S[0])} + vec2(0.0, bcT * 0.16)) + ${f(W[1])} * bcNoise(bcP * ${f(S[1])} + 7.0) + ${f(W[2])} * bcNoise(bcP * ${f(S[2])} - bcT * 0.5);
    float bcCut = ${f(BURN.caught)} + ${f(BURN.land)} * smoothstep(0.5, ${f(BURN.most)}, bcHeat) + ${f(BURN.hem)} * (1.0 - smoothstep(${f(BURN.hemFrom)}, ${f(BURN.hemTo)}, ${high}));
    // (never thinner than a pixel, or it would flicker far off)
    bcEdge = bcOn * (1.0 - smoothstep(0.0, ${f(BURN.edge)} + fwidth(bcN), abs(bcN - bcCut)));
    diffuseColor.rgb *= 1.0 - ${f(BURN.char)} * bcScar * (1.0 - smoothstep(bcCut - 0.04, bcCut + 0.05, bcN));
  }
}
#endif`)
    .replace(LIT, `${LIT}
if (bcHeat > 0.0) {
  #ifdef USE_MAP
    float bcGlow = bcEdge * (0.45 + 0.55 * bcNoise(vMapUv * uBurnM * 30.0 + uBurnT * 0.0016));
    totalEmissiveRadiance += mix(vec3(0.85, 0.09, 0.01), vec3(1.0, 0.46, 0.1), bcGlow * bcGlow) * bcGlow * (0.9 + 0.9 * bcHeat);
  #endif
  totalEmissiveRadiance += (diffuseColor.rgb + 0.015) * vec3(1.0, 0.4, 0.12) * bcHeat * (${f(BURN.warm)} + ${f(BURN.warmHem)} * (1.0 - smoothstep(0.2, 1.3, ${high})));
}`)
  return true
}
