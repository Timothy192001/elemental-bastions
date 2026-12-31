// A blow and frost in a coat's own shader. The game asks for one even light over the whole coat; here the same request becomes
// a flash that keeps the cloth's colour and folds, and rime that lies in patches, most on what faces the sky.
import type { WebGLProgramParametersWithUniforms } from 'three'
import { LIGHTS, STRUCK as K } from './rules.ts'

const f = (v: number): string => v.toFixed(4)
const near = (a: string, b: string, share: number, by: number): string => `abs(${a} - ${b} * ${f(share)}) < ${b} * ${f(by)}`
const { blow, frost } = LIGHTS

const HEAD = `uniform float uStruckM;
float scHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float scNoise(vec2 p) {
  vec2 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(scHash(i), scHash(i + vec2(1.0, 0.0)), u.x), mix(scHash(i + vec2(0.0, 1.0)), scHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`

const ASKED = 'vec3 totalEmissiveRadiance = emissive;'
const LIT = '#include <emissivemap_fragment>'

/** What `captain.ts` lays evenly over whoever is frosted (its marks layer): the coat has its rime instead. */
export const EVEN = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.88, 1.0), uMarks.w * 0.45);'

/** Puts both into a shader. False (and nothing changed) if it has no such light. */
export function strike(sh: WebGLProgramParametersWithUniforms, metre: { value: number }): boolean {
  const was = sh.fragmentShader
  if (!was.includes(ASKED) || !was.includes(LIT)) return false
  // (the game's own layer on a fighter: how high over the ground)
  const high = was.includes('varying float vEbHigh') ? 'vEbHigh' : '1.0'
  sh.uniforms.uStruckM = metre
  sh.fragmentShader = HEAD + was
    .replace(EVEN, '')
    .replace(ASKED, `${ASKED}
float scBlow = 0.0;
float scFrost = 0.0;
if (emissive.r > 0.004 && ${near('emissive.g', 'emissive.r', blow.g, blow.near)} && ${near('emissive.b', 'emissive.r', blow.b, blow.near)}) {
  scBlow = min(1.0, emissive.r * ${f(1 / K.blowFull)});
  totalEmissiveRadiance = vec3(0.0);
} else if (emissive.b > 0.004 && ${near('emissive.r', 'emissive.b', frost.r, frost.near)} && ${near('emissive.g', 'emissive.b', frost.g, frost.near)}) {
  scFrost = min(1.0, emissive.b * ${f(1 / K.frostFull)});
  totalEmissiveRadiance = vec3(0.0);
}`)
    // (`normal` is known by here, and the lights have yet to read the cloth's colour)
    .replace(LIT, `${LIT}
if (scBlow > 0.0) {
  float scEdge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${f(K.edgePow)});
  totalEmissiveRadiance += vec3(1.0, 0.8, 0.6) * scBlow * (diffuseColor.rgb * ${f(K.lift)} + mix(vec3(1.0), diffuseColor.rgb, ${f(K.edgeOwn)}) * scEdge * ${f(K.edge)});
}
if (scFrost > 0.0) {
  float scRime = 0.4 * scFrost;
  #ifdef USE_MAP
    vec2 scP = vMapUv * uStruckM;
    float scN = ${f(K.share[0])} * scNoise(scP * ${f(K.size[0])}) + ${f(K.share[1])} * scNoise(scP * ${f(K.size[1])} + 5.0) + ${f(K.share[2])} * scNoise(scP * ${f(K.size[2])} + 11.0);
    float scUp = smoothstep(0.0, 0.8, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
    float scCut = scFrost * (${f(K.cover)} + ${f(K.sky)} * scUp + ${f(K.hem)} * (1.0 - smoothstep(${f(K.hemFrom)}, ${f(K.hemTo)}, ${high})));
    // (never thinner than a pixel, or it would flicker far off)
    float scSoft = ${f(K.soft)} + fwidth(scN);
    scRime = min(1.0, scFrost * 4.0) * (1.0 - smoothstep(scCut - scSoft, scCut + scSoft, scN));
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${K.rime.map(f).join(', ')}), scRime * ${f(K.hides)});
  roughnessFactor = mix(roughnessFactor, ${f(K.rough)}, scRime);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.55, 0.8, 1.0) * scFrost * ${f(K.cold)};
}`)
  return true
}
