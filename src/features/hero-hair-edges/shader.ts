// The two things a head of hair still wants at its edges: ends that thin out over the skin, and, for cropped hair, points of
// stubble instead of a polished skullcap. Pure text, no three.js: README.md.
import type { WebGLProgramParametersWithUniforms as Shader } from 'three'

/** The hair picture's rows, from the top (measured on the five exports; brows and lashes begin at 0.8477): what is drawn on a
 *  card there. `long` strands end at the first line, `tufts` with open tips (Flame) at the second, `stubble` (Stone) at the third. */
export const ROWS = { long: 0.406, tufts: 0.704, stubble: 0.845 } as const

export const EDGES = {
  /** a card's ends below this much cover are not drawn by the hair itself (the export's own number) */
  solid: 0.38,
  /** least cover that is drawn at all */
  least: 0.03,
  /** millimetres of head to a whole turn of the picture, across and down */
  head: [235, 246],
  /** patches, whorls and points of stubble: how wide, how long (mm), how much of the tone each makes */
  points: [[11, 13, 0.25], [3.4, 4.2, 0.2], [1.1, 1.6, 0.6]],
  /** the darkest and the lightest of it, as shares of the hair's own colour */
  tone: [0.6, 2.1],
  relief: 1.7,
  /** what is left of the round shine */
  round: 0.4,
  rough: 0.82,
} as const

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v))

const PARS = /* glsl */ `
float hheHash(vec2 i) {
  vec3 p = fract(vec3(i.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
// a soft random height round 0, and how it climbs across x. Gone before it is finer than the screen can show
vec2 hhePoint(vec2 mm, vec2 size, float px) {
  vec2 p = mm / size + size * 7.0, i = floor(p), t = p - i;
  vec2 k = t * t * (3.0 - 2.0 * t);
  float a = hheHash(i), b = hheHash(i + vec2(1.0, 0.0)), c = hheHash(i + vec2(0.0, 1.0)), d = hheHash(i + vec2(1.0));
  float lo = mix(a, c, k.y), hi = mix(b, d, k.y);
  return vec2(mix(lo, hi, k.x) - 0.5, (hi - lo) * 6.0 * t.x * (1.0 - t.x) / size.x) * (1.0 - smoothstep(0.3, 0.75, px / size.x));
}
`

const CROP = /* glsl */ `
float hheRound = 1.0;
#ifdef USE_MAP
if (vMapUv.y > ${f(ROWS.tufts)} && vMapUv.y < ${f(ROWS.stubble)}) {
  vec2 hheMm = vMapUv * vec2(${EDGES.head.map(f).join(', ')});
  float hhePx = max(fwidth(hheMm.x), 1e-4);
  vec2 hheH = ${EDGES.points.map(([w, l, k]) => `${f(k)} * hhePoint(hheMm, vec2(${f(w)}, ${f(l)}), hhePx)`).join('\n    + ')};
  diffuseColor.rgb *= mix(${f(EDGES.tone[0])}, ${f(EDGES.tone[1])}, clamp(0.5 + hheH.x * 1.25, 0.0, 1.0));
  vec3 hheAcross = dFdx(-vViewPosition) * dFdy(vMapUv.y) - dFdy(-vViewPosition) * dFdx(vMapUv.y);
  hheAcross *= sign(dFdx(vMapUv.x) * dFdy(vMapUv.y) - dFdy(vMapUv.x) * dFdx(vMapUv.y));
  hheAcross -= normal * dot(normal, hheAcross);
  hheAcross *= inversesqrt(max(dot(hheAcross, hheAcross), 1e-20));
  normal = normalize(normal - hheAcross * clamp(hheH.y * ${f(EDGES.relief)}, -0.9, 0.9));
  roughnessFactor = max(roughnessFactor, ${f(EDGES.rough)});
  hheRound = ${f(EDGES.round)};
}
#endif
#include <lights_physical_fragment>
if (hheRound < 1.0) {
  material.specularColor *= hheRound;
  #ifdef PHYSICAL
    material.specularF90 *= hheRound;
  #endif
  // (what was added for a smooth sheet of hair before the lights)
  reflectedLight.directSpecular = vec3(0.0);
}
`

/** The second, blended drawing of a card: only its thin ends, which the hair itself leaves out. */
const THIN = /* glsl */ `#include <alphatest_fragment>
if (diffuseColor.a >= ${f(EDGES.solid)}) discard;
diffuseColor.a = min(1.0, diffuseColor.a * 2.0);`

const LIT = '#include <lights_physical_fragment>'
const TEST = '#include <alphatest_fragment>'
type Text = Pick<Shader, 'fragmentShader'>

/** Stubble for cropped hair, over whatever else was put into its shader. False: it is no shader of that kind. */
export function cropHair(sh: Text): boolean {
  if (!sh.fragmentShader.includes(LIT)) return false
  sh.fragmentShader = PARS + sh.fragmentShader.replace(LIT, () => CROP)
  return true
}

/** Turns a hair shader into that of its thin ends. */
export function thinEnds(sh: Text): boolean {
  if (!sh.fragmentShader.includes(TEST)) return false
  sh.fragmentShader = sh.fragmentShader.replace(TEST, () => THIN)
  return true
}
