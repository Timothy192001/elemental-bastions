// Stone's close crop, drawn as grown hair instead of a smooth shell. Pure: every number and the shader text, no three.js
// objects at run time (only its chunk names), so a test can read and check all of it.
//
// The crop is the band of the fighters' hair sheet between `CROP.from` and `CROP.to` in v (hero-hair-strands `SHEET.short` and
// `SHEET.end`): twenty rings of cut-out stubble around the crown, two shells deep. Brows and lashes lie on the same sheet below
// it and share the material, so the band is tested per pixel; longer hair lies above it and is left alone.
//
// What it adds, all of it read from where a pixel sits on the head at rest (the bind pose), so none of it slides as the head
// turns or the camera moves, and both shells show one and the same scalp:
//  - follicle units of one to three hairs, each a short dark streak leaning the way the hair grows from the crown
//  - clusters of them a few millimetres wide, and a soft mottle across the head: tone and roughness vary with both
//  - a rougher, duller surface than the bare shell, whose round spot read as plastic
//  - one broad band of light across the grain on the crown instead, in the hair's own colour, under the sun's shadow
// Each size of detail fades out as a pixel grows bigger than it, so far away the crop is calm and does not crawl.

/** Where the crop lies on the sheet (v). Flame's longer hair ends at 0.702, Stone's crop runs 0.705 to 0.843, brows and
 *  lashes begin at 0.848. */
export const CROP = { from: 0.7035, to: 0.846 } as const

export const STUBBLE = {
  /** a follicle unit's cell on the scalp (mm): about 80 units a square centimetre, as on a head */
  follicle: 1.15,
  /** clusters of units and a finer break-up inside them (mm), and the mottle across the head (mm) */
  cluster: 4.2,
  fine: 1.9,
  broad: 19,
  /** fade each size out between these shares of a pixel's width on the scalp: from `[0]` on it thins, by `[1]` it is gone */
  fade: [0.28, 0.68] as const,
  /** how much darker a unit's streak is, and its mean cover (taken out again so the crop keeps its brightness far away) */
  dark: 0.22,
  cover: 0.11,
  /** tone: clusters and the fine break-up, and the mottle (multiplied, about 1) */
  clusterTone: 0.26,
  fineTone: 0.12,
  broadTone: 0.1,
  /** the hair leans away from the crown and turns a little around it (a whorl), and the streak's shape in cells */
  whorl: 0.35,
  width: [0.09, 0.05] as const,
  length: [0.28, 0.26] as const,
}

export const ROUGH = {
  /** the cut ends scatter: never smoother than this */
  floor: 0.66,
  /** how far clusters, the mottle and the units move it */
  cluster: 0.12,
  broad: 0.06,
  follicle: 0.1,
  min: 0.5,
  max: 0.96,
  /** what is left of three's own round highlight on the crop */
  specular: 0.45,
}

export const SHEEN = {
  /** across the grain: a low power is a broad band; it is moved a little toward the roots */
  power: 14,
  shift: -0.08,
  /** strength, and how much of it is white rather than the hair's own colour (muted: mostly its own) */
  k: 0.052,
  white: 0.3,
  /** where the band is strongest: the crown, falling off toward the hairline and the nape (cosine from the crown) */
  crown: [0.05, 0.8] as const,
  edge: 0.5,
  /** round the whorl the hair turns every way, so the band there gives way to a round lobe as broad (cosine from the crown,
   *  about 37 to 14 degrees): a band that flips its way across the whorl draws a crease */
  whorl: [0.8, 0.97] as const,
  round: 10,
}

/** On medium the units themselves are left out (a number, not another program): clusters, mottle and the band stay. */
export const LEVEL = { units: 0.75 } as const

const g = (n: number): string => n.toFixed(4)

/** Declared in both shaders. `uCropLook` scales the band (x) and the grain's tone (y): 1, 1 as the numbers above say (a lab
 *  can try others without making a program). `uCropHead.xyz` the head's middle at rest, `.w` its radius (m); `uCropCrown` the way to the crown. */
const SHARED = /* glsl */ `
uniform float uCropOn;
uniform vec2 uCropLook;
uniform vec4 uCropHead;
uniform vec3 uCropCrown;
varying vec3 vCropRest;
varying vec3 vCropFlow;
`

/** After the skinned normal: where this corner is at rest, and the way its hair lies, carried along by the bones. */
const VERTEX = /* glsl */ `
vCropRest = position;
{
  vec3 ebcrOut = normalize(position - uCropHead.xyz) - uCropCrown;
  vec3 ebcrFlow = ebcrOut - normal * dot(ebcrOut, normal);
  ebcrFlow += cross(normal, ebcrFlow) * ${g(STUBBLE.whorl)};
  #ifdef USE_SKINNING
    ebcrFlow = (skinMatrix * vec4(ebcrFlow, 0.0)).xyz;
  #endif
  vCropFlow = (modelViewMatrix * vec4(ebcrFlow, 0.0)).xyz;
}`

const PARS = /* glsl */ `${SHARED}
float ebcrHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
vec3 ebcrHash3(vec3 p) {
  return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
}
float ebcrNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(ebcrHash(i), ebcrHash(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(ebcrHash(i + vec3(0.0, 1.0, 0.0)), ebcrHash(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(ebcrHash(i + vec3(0.0, 0.0, 1.0)), ebcrHash(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(ebcrHash(i + vec3(0.0, 1.0, 1.0)), ebcrHash(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}
// The follicle units near q (in cells): each a streak of one to three hairs leaning along the flow. 1 on a hair, 0 between.
float ebcrUnits(vec3 q, vec3 flow) {
  vec3 base = floor(q - 0.5);
  float most = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 cell = base + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 h = ebcrHash3(cell);
    vec3 d = q - (cell + 0.5 + (h - 0.5) * 0.8);
    float along = dot(d, flow);
    float across = length(d - flow * along);
    float hairs = floor(h.x * 2.99);
    float w = ${g(STUBBLE.width[0])} + ${g(STUBBLE.width[1])} * hairs;
    float l = ${g(STUBBLE.length[0])} + ${g(STUBBLE.length[1])} * h.y;
    float a = (along - l * 0.5) / (l * 0.5 + w);
    float e = across * across / (w * w) + a * a;
    most = max(most, (1.0 - smoothstep(0.45, 1.0, e)) * (0.6 + 0.4 * h.z));
  }
  return most;
}
`

const fade = (size: number): string =>
  `(1.0 - smoothstep(${g(STUBBLE.fade[0])}, ${g(STUBBLE.fade[1])}, ebcrPx * ${g(1 / size)}))`

/** After the picture is read (the cut-out is not touched): the crop's tone, and what the roughness and the band need. */
const COLOUR = /* glsl */ `#include <map_fragment>
// (derivatives before the branch: inside one that pixels take apart they mean nothing)
vec3 ebcrDx = dFdx(vCropRest), ebcrDy = dFdy(vCropRest);
float ebcrPx = max(length(ebcrDx), length(ebcrDy)) * 1000.0;
// (Medium is 0.5: all but the single units, in full)
float ebcrOn = step(0.25, uCropOn) * step(${g(CROP.from)}, vMapUv.y) * (1.0 - step(${g(CROP.to)}, vMapUv.y));
float ebcrGrain = 0.0, ebcrBroad = 0.0, ebcrUnit = 0.0, ebcrCrown = 0.0, ebcrWhorl = 0.0;
if (ebcrOn > 0.0) {
  vec3 dir = normalize(vCropRest - uCropHead.xyz);
  // both shells on one sphere, in mm: one scalp, one pattern
  vec3 s = dir * uCropHead.w * 1000.0;
  // the way the hair grows: away from the crown, turning a little around it (at the crown itself, any way at all)
  vec3 flow = dir * dot(uCropCrown, dir) - uCropCrown;
  float ff = dot(flow, flow);
  flow = ff > 1e-10 ? flow * inversesqrt(ff) : normalize(cross(dir, vec3(1.0, 0.0, 0.0)) + vec3(0.0, 0.0, 1e-3));
  flow = normalize(flow + cross(dir, flow) * ${g(STUBBLE.whorl)});
  float kCluster = ${fade(STUBBLE.cluster)};
  float kFine = ${fade(STUBBLE.fine)};
  float kUnits = ${fade(STUBBLE.follicle)} * step(${g(LEVEL.units)}, uCropOn);
  float kBroad = ${fade(STUBBLE.broad)};
  ebcrGrain = (ebcrNoise(s * ${g(1 / STUBBLE.cluster)} + 17.0) - 0.5) * ${g(STUBBLE.clusterTone)} * kCluster;
  ebcrGrain += (ebcrNoise(s * ${g(1 / STUBBLE.fine)} - 41.0) - 0.5) * ${g(STUBBLE.fineTone)} * kFine;
  ebcrBroad = (ebcrNoise(s * ${g(1 / STUBBLE.broad)} + 5.0) - 0.5) * ${g(STUBBLE.broadTone)} * kBroad;
  if (kUnits > 0.0) ebcrUnit = (ebcrUnits(s * ${g(1 / STUBBLE.follicle)}, flow) - ${g(STUBBLE.cover)}) * kUnits;
  // units gather in the denser clusters
  ebcrUnit *= 1.0 + ebcrGrain * 2.5;
  diffuseColor.rgb *= max(0.2, 1.0 + uCropLook.y * (ebcrGrain + ebcrBroad - ${g(STUBBLE.dark)} * ebcrUnit));
  ebcrCrown = smoothstep(${g(SHEEN.crown[0])}, ${g(SHEEN.crown[1])}, dot(dir, uCropCrown));
  ebcrWhorl = smoothstep(${g(SHEEN.whorl[0])}, ${g(SHEEN.whorl[1])}, dot(dir, uCropCrown));
}`

/** Before three reads the roughness into its material: duller, and not the same everywhere. */
const SURFACE = /* glsl */ `if (ebcrOn > 0.0) {
  float ebcrR = max(roughnessFactor, ${g(ROUGH.floor)}) + ${g(ROUGH.cluster)} * ebcrGrain / ${g(STUBBLE.clusterTone)}
    + ${g(ROUGH.broad)} * ebcrBroad / ${g(STUBBLE.broadTone)} + ${g(ROUGH.follicle)} * ebcrUnit;
  roughnessFactor = mix(roughnessFactor, clamp(ebcrR, ${g(ROUGH.min)}, ${g(ROUGH.max)}), ebcrOn);
}
#include <lights_physical_fragment>
if (ebcrOn > 0.0) material.specularColor *= mix(1.0, ${g(ROUGH.specular)}, ebcrOn);`

/** After three's lights: `directLight` is still the sun, its shadow in it (captain.ts' skin and coat read it there too). */
const BAND = /* glsl */ `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
if (ebcrOn > 0.0) {
  vec3 ebcrT = vCropFlow - normal * dot(vCropFlow, normal);
  float ebcrTT = dot(ebcrT, ebcrT);
  if (ebcrTT > 1e-12) {
    ebcrT *= inversesqrt(ebcrTT);
    vec3 ebcrL = directLight.direction;
    vec3 ebcrH = normalize(ebcrL + normalize(vViewPosition));
    float ebcrX = dot(normalize(ebcrT + normal * ${g(SHEEN.shift)}), ebcrH);
    float ebcrBand = pow(max(1.0 - ebcrX * ebcrX, 0.0), ${g(SHEEN.power / 2)});
    ebcrBand = mix(ebcrBand, pow(max(dot(normal, ebcrH), 0.0), ${g(SHEEN.round)}), ebcrWhorl);
    float ebcrLit = smoothstep(-0.05, 0.45, dot(normal, ebcrL));
    float ebcrMost = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
    vec3 ebcrOwn = mix(diffuseColor.rgb / max(ebcrMost, 0.001), vec3(1.0), ${g(SHEEN.white)});
    float ebcrVary = max(0.0, 1.0 + 2.2 * ebcrGrain + 1.5 * ebcrBroad - 1.6 * ebcrUnit);
    reflectedLight.directSpecular += directLight.color * ebcrOwn * (ebcrOn * ebcrLit * ebcrBand * ebcrVary
      * mix(${g(SHEEN.edge)}, 1.0, ebcrCrown) * ${g(SHEEN.k)} * uCropLook.x);
  }
}
#endif`

export const VERTEX_AT = '#include <skinnormal_vertex>'
export const PLACES: readonly (readonly [string, string])[] = [
  ['#include <map_fragment>', COLOUR],
  ['#include <lights_physical_fragment>', SURFACE],
  ['#include <lights_fragment_end>', BAND],
]

export interface CropShader {
  vertexShader: string
  fragmentShader: string
  uniforms: Record<string, { value: unknown }>
}

export interface CropUniforms {
  on: { value: number }
  look: { value: { x: number; y: number } }
  head: { value: { x: number; y: number; z: number; w: number } }
  crown: { value: { x: number; y: number; z: number } }
}

/** Puts the crop's layer in. False when the shader lacks a place it needs: then nothing is changed. Whatever other layers
 *  have put in stays, before or after it (each place keeps three's own line). */
export function shadeCrop(sh: CropShader, u: CropUniforms): boolean {
  if (!sh.vertexShader.includes(VERTEX_AT) || !PLACES.every(([at]) => sh.fragmentShader.includes(at))) return false
  if (sh.fragmentShader.includes('uniform float uCropOn;')) return false
  sh.uniforms.uCropOn = u.on
  sh.uniforms.uCropLook = u.look
  sh.uniforms.uCropHead = u.head
  sh.uniforms.uCropCrown = u.crown
  sh.vertexShader = SHARED + sh.vertexShader.replace(VERTEX_AT, () => VERTEX_AT + '\n' + VERTEX)
  let f = sh.fragmentShader
  for (const [at, now] of PLACES) f = f.replace(at, () => now)
  sh.fragmentShader = PARS + f
  return true
}

/** At least this many corners in the band before a geometry counts as a crop (Stone's has 1478). */
export const CROP_CORNERS = 64

/** The head a crop sits on, from its corners at rest (positions xyz, m) and their v on the sheet, read from the corners in the
 *  crop's band alone: the game joins every part of one material into one geometry as a body is made (captain.ts
 *  `levelBody`), so Stone's crop comes with the brows and lashes in it. Null when there is no crop in it (longer hair,
 *  brows or lashes alone, a hood). The crown is the mean way out from the middle: the crop covers the top and back of the
 *  head evenly on both sides, so that is the top of it, leaning back a little as a crown does. */
export function cropHead(position: ArrayLike<number>, v: ArrayLike<number>): { head: [number, number, number, number]; crown: [number, number, number] } | null {
  const n = v.length
  if (!n || position.length < n * 3) return null
  const inBand = (i: number): boolean => v[i] >= CROP.from && v[i] < CROP.to
  let k = 0
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < n; i++) {
    if (!inBand(i)) continue
    k++
    for (let c = 0; c < 3; c++) {
      const p = position[i * 3 + c]
      if (p < min[c]) min[c] = p
      if (p > max[c]) max[c] = p
    }
  }
  if (k < CROP_CORNERS) return null
  const mid = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  let sx = 0, sy = 0, sz = 0, r = 0
  for (let i = 0; i < n; i++) {
    if (!inBand(i)) continue
    const x = position[i * 3] - mid[0], y = position[i * 3 + 1] - mid[1], z = position[i * 3 + 2] - mid[2]
    const d = Math.sqrt(x * x + y * y + z * z)
    if (d < 1e-6) continue
    sx += x / d
    sy += y / d
    sz += z / d
    r += d
  }
  const len = Math.sqrt(sx * sx + sy * sy + sz * sz)
  if (!(len > 1e-6) || !(r > 0)) return null
  return { head: [mid[0], mid[1], mid[2], r / k], crown: [sx / len, sy / len, sz / len] }
}
