// The hair of the exported fighters, drawn as strands. Pure: shader text and its numbers.
//
// Every fighter's hair is laid on one sheet the same way (`SHEET`): across a strand is u, from its root to its tip is v. So
// where a pixel lies on that sheet says which strand it is on and how far out, and how the sheet runs over the surface says
// which way the strand lies. Nothing else is needed: no picture, no mesh, no draw call.
import { ShaderChunk, type IUniform, type WebGLProgramParametersWithUniforms as Shader } from 'three'

/** Where on the sheet what lies, in v: long strands, short ones, then cropped stubble; brows and lashes from `end` on. */
export const SHEET = { long: 0.405, short: 0.705, end: 0.846 }

export const HAIR = {
  /** strands and locks to one width of the sheet, about 17 cm of scalp: hairs a millimetre wide, locks of 9 mm */
  strands: 170,
  locks: 19,
  /** how dark it is where two locks part, at the most, and how far one strand's colour strays from the next one's */
  between: 0.5,
  stray: 0.62,
  /** how far a lock and a strand lean the surface to their sides */
  round: 0.44,
  fine: 0.34,
  /** the two bands of light hair has: the sun off its outside, paler and narrow, and through it, in its own colour, wide */
  outer: { power: 110, shift: 0.09, k: 0.12 },
  inner: { power: 16, shift: -0.13, k: 0.85 },
  /** the hairline: how far down the sheet a strand may begin, so that each has a root of its own */
  root: 0.05,
  /** the ends: over how much of the sheet the short hair thins out, each strand as long as it likes */
  tip: 0.15,
}

const g = (n: number): string => n.toFixed(4)

const PARS = /* glsl */ `
uniform float uHairOn;
float ebhsHash(float n) { return fract(sin(n * 12.9898 + 4.137) * 43758.5453); }
`

/** After the picture is read: `ebhsOn` how far this is hair with strands, their colour, and the hairline. */
const COLOUR = /* glsl */ `#include <map_fragment>
vec2 ebhsAt = vMapUv;
vec3 ebhsPx = dFdx(-vViewPosition), ebhsPy = dFdy(-vViewPosition);
vec2 ebhsUx = dFdx(ebhsAt), ebhsUy = dFdy(ebhsAt);
float ebhsOn = uHairOn * (1.0 - step(${g(SHEET.short)}, ebhsAt.y));
float ebhsNear = 0.0, ebhsLockNear = 0.0, ebhsStrand = 0.5, ebhsAcross = 0.0, ebhsLockAcross = 0.0;
if (ebhsOn > 0.0) {
  // locks wander, part and close again: no two alike, and none all the way down
  float bow = sin(ebhsAt.y * 11.0 + ebhsAt.x * 7.0) * 0.3 + sin(ebhsAt.y * 29.0 + ebhsAt.x * 19.0) * 0.14;
  float lock = ebhsAt.x * ${g(HAIR.locks)} + bow + 0.8 * sin(ebhsAt.x * 23.0) * sin(ebhsAt.x * 9.0 + 1.0);
  float strand = ebhsAt.x * ${g(HAIR.strands)} + bow * 5.0;
  float wide = abs(ebhsUx.x) + abs(ebhsUy.x);
  // (a strand thinner than a pixel is left out, or it would crawl)
  ebhsNear = 1.0 - smoothstep(0.35, 1.0, wide * ${g(HAIR.strands)});
  ebhsLockNear = 1.0 - smoothstep(0.3, 0.9, wide * ${g(HAIR.locks)});
  ebhsStrand = ebhsHash(floor(strand));
  ebhsAcross = fract(strand) * 2.0 - 1.0;
  ebhsLockAcross = fract(lock) * 2.0 - 1.0;
  float whole = ebhsHash(floor(lock) + 71.0);
  float beside = ebhsHash(floor(lock + 0.5) + 131.0);
  float parted = beside * smoothstep(-0.5, 0.7, sin(ebhsAt.y * 17.0 + beside * 40.0));
  ebhsLockAcross *= 0.35 + 0.65 * parted;
  float seam = smoothstep(0.35, 1.0, abs(fract(lock) * 2.0 - 1.0)) * parted;
  float tone = mix(1.0, 1.0 + (ebhsStrand - 0.5) * ${g(HAIR.stray)} - 0.3 * ebhsAcross * ebhsAcross, ebhsNear);
  tone *= mix(1.0, (1.0 - ${g(1 - HAIR.between)} * seam) * (0.88 + 0.24 * whole), ebhsLockNear);
  diffuseColor.rgb *= tone;
  // the hairline: hairs that each begin where they like and thicken from there, not one row of teeth
  float down = ebhsAt.y / ${g(HAIR.root)};
  if (down < 1.6 && ebhsNear > 0.0) {
    float own = ebhsStrand * ebhsStrand;
    float grown = smoothstep(own, own + 0.55, down);
    float hair = 1.0 - smoothstep(grown * 1.25 - 0.3, grown * 1.25 + 0.05, abs(ebhsAcross));
    diffuseColor.a = mix(diffuseColor.a, max(hair, smoothstep(1.2, 1.6, down)), ebhsNear);
  }
  // the fringe and the nape: strands that thin out to a point, each at its own length
  float left = (${g(SHEET.short)} - ebhsAt.y) / ${g(HAIR.tip)};
  if (left < 1.0 && ebhsNear > 0.0) {
    float still = smoothstep(ebhsStrand * 0.62, ebhsStrand * 0.62 + 0.36, left);
    float hair = 1.0 - smoothstep(still * 1.3 - 0.25, still * 1.3 + 0.05, abs(ebhsAcross));
    diffuseColor.a = mix(diffuseColor.a, hair, ebhsNear);
  }
}`

/** The way the strand lies here, and a surface that is round over each lock and each hair. */
const RELIEF = /* glsl */ `#include <normal_fragment_maps>
vec3 ebhsWay = vec3(0.0);
if (ebhsOn > 0.0) {
  float turn = ebhsUx.x * ebhsUy.y - ebhsUy.x * ebhsUx.y;
  vec3 way = (ebhsPy * ebhsUx.x - ebhsPx * ebhsUy.x) * sign(turn);
  vec3 side = (ebhsPx * ebhsUy.y - ebhsPy * ebhsUx.y) * sign(turn);
  way -= normal * dot(way, normal);
  side -= normal * dot(side, normal);
  float a = dot(way, way), b = dot(side, side);
  if (a > 1e-16 && b > 1e-16) {
    ebhsWay = way * inversesqrt(a);
    side *= inversesqrt(b);
    normal = normalize(normal + side * (ebhsLockAcross * abs(ebhsLockAcross) * ${g(HAIR.round)} * ebhsLockNear + ebhsAcross * ${g(HAIR.fine)} * ebhsNear));
  }
}`

/** The bands take the place of the round spot a smooth surface shows. */
const SURFACE = /* glsl */ `if (ebhsOn > 0.0) roughnessFactor = max(roughnessFactor, 0.72);
#include <lights_physical_fragment>
if (ebhsOn > 0.0) material.specularColor *= 0.3;`

/** In the loop over the directional lights, where the light still has its shadow. */
const BANDS = /* glsl */ `
if (ebhsOn > 0.0 && dot(ebhsWay, ebhsWay) > 0.5) {
  vec3 between = normalize(directLight.direction + geometryViewDir);
  float stray = (ebhsStrand - 0.5) * 0.16 * ebhsNear;
  float lit = smoothstep(-0.12, 0.5, dot(geometryNormal, directLight.direction));
  float x1 = dot(normalize(ebhsWay + geometryNormal * (${g(HAIR.outer.shift)} + stray)), between);
  float x2 = dot(normalize(ebhsWay + geometryNormal * (${g(HAIR.inner.shift)} + stray)), between);
  float outer = pow(max(1.0 - x1 * x1, 0.0), ${g(HAIR.outer.power / 2)});
  float inner = pow(max(1.0 - x2 * x2, 0.0), ${g(HAIR.inner.power / 2)});
  // (half white, half the hair's own hue: a white one turned brown hair ashen under a strong sun)
  vec3 own = mix(vec3(1.0), diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.001), 0.6);
  reflectedLight.directSpecular += directLight.color * lit * (0.55 + 0.9 * ebhsStrand)
    * (outer * ${g(HAIR.outer.k)} * 0.16 * own + inner * ${g(HAIR.inner.k)} * 0.32 * diffuseColor.rgb);
}
`
const BEGIN = '#include <lights_fragment_begin>'
const LIGHTS = ShaderChunk.lights_fragment_begin.replace(/(getDirectionalLightInfo\([\s\S]*?)(RE_Direct\()/, `$1${BANDS}$2`)

const PLACES: readonly (readonly [string, string])[] = [
  ['#include <map_fragment>', COLOUR],
  ['#include <normal_fragment_maps>', RELIEF],
  ['#include <lights_physical_fragment>', SURFACE],
  [BEGIN, LIGHTS],
]

/** False when the shader has not all the places it needs: then nothing is changed. */
export function shadeHair(sh: Pick<Shader, 'fragmentShader' | 'uniforms'>, on: IUniform<number>): boolean {
  if (!PLACES.every(([at]) => sh.fragmentShader.includes(at))) return false
  sh.uniforms.uHairOn = on
  let f = sh.fragmentShader
  for (const [at, now] of PLACES) f = f.replace(at, () => now)
  sh.fragmentShader = PARS + f
  return true
}
