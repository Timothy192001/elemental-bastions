// The layer on an outfit material's own shader. It comes after whatever is there (the element marks, the rim, the
// arena's light and its thread finish, other features' weave and folds) and changes only albedo, roughness, metalness,
// the shading normal and the clear coat, just before three.js turns them into the physical material.
//
// Where: three projections of the corner's bind-pose position (metres, so it moves with the skin through every clip
// and never stretches with a UV layout), blended by the bind-pose normal. One projection at Medium.
// Relief: each tile stores its height's slope, so the height's change across a pixel is worked out exactly from the
// projection's own derivatives (no extra taps) and tilts the normal as a surface gradient (Mikkelsen 2010, the method
// three.js's bump map uses). Mipmaps fade it into its average far off, where its roughness takes over.
// Edges: `aLpcaEdge` (edges.ts) is 1 on a border and 0 a corner further in; its gradient gives the distance to the
// border in millimetres, so worn rims, burnished leather and stitch rows have real widths on any triangle.
import { LOOK, MACRO_REPEAT, STEEL, type Layer } from './rules.ts'

export const ATTR = 'aLpcaEdge'
export const KEY = '|lpca-'

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : v.toFixed(5))
const v3 = (a: readonly number[]): string => `vec3(${f(a[0])}, ${f(a[1])}, ${f(a[2])})`

export const VERTEX_HEAD = /* glsl */ `
attribute float ${ATTR};
varying vec4 vLpca;
varying vec3 vLpcaN;
`

export const VERTEX_BODY = /* glsl */ `
vLpca = vec4(position, ${ATTR});
vLpcaN = normal;
`

export const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D lpcaTile;
uniform sampler2D lpcaMacro;
uniform vec4 lpcaG; // x level (0 off, 1 one projection, 2 three), y slope range, z tile pixels, w unused
uniform vec4 lpcaM; // x strength, y metal under the lacquer, z woven already by another layer, w unused
uniform vec3 lpcaThread;
varying vec4 vLpca;
varying vec3 vLpcaN;
void lpcaTap(vec2 uv, vec2 gx, vec2 gy, float w, inout vec2 dh, inout vec2 ha) {
  if (w <= 0.0) return;
  vec4 t = textureGrad(lpcaTile, uv, gx, gy);
  vec2 g = (t.rg - 0.5) * lpcaG.y; // height units per tile unit
  dh += w * vec2(dot(g, gx), dot(g, gy));
  ha += w * t.ba;
}
vec4 lpcaMacroTap(vec2 uv, vec2 gx, vec2 gy, float w) {
  return w > 0.0 ? w * textureGrad(lpcaMacro, uv, gx, gy) : vec4(0.0);
}
// a surface gradient: the change of height across a pixel tilts the normal (all in view space)
vec3 lpcaTilt(vec3 n, vec3 sx, vec3 sy, vec2 dh, float face) {
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  if (abs(det) < 1e-14) return n;
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - g);
}
`

/** What every layer works out first: the taps, how far off the detail is, the edge, the stitch row. */
function common(l: Layer): string {
  const L = LOOK[l]
  return /* glsl */ `
  vec3 lpP = vLpca.xyz;
  vec3 lpX = dFdx(lpP);
  vec3 lpY = dFdy(lpP);
  float lpE = vLpca.w;
  float lpEx = dFdx(lpE);
  float lpEy = dFdy(lpE);
  vec3 lpVx = dFdx(-vViewPosition);
  vec3 lpVy = dFdy(-vViewPosition);
  vec3 lpN = normalize(vLpcaN + vec3(1e-5));
  vec3 lpW = lpN * lpN;
  lpW *= lpW;
  if (lpcaG.x < 1.5) {
    float lpTop = max(lpW.x, max(lpW.y, lpW.z));
    lpW = step(vec3(lpTop), lpW);
  }
  lpW /= max(1e-4, lpW.x + lpW.y + lpW.z);
  float lpS = ${f(L.repeat)};
  vec2 lpDH = vec2(0.0);
  vec2 lpHA = vec2(0.0);
  lpcaTap(lpP.zy * lpS, lpX.zy * lpS, lpY.zy * lpS, lpW.x, lpDH, lpHA);
  lpcaTap(lpP.xz * lpS + 0.37, lpX.xz * lpS, lpY.xz * lpS, lpW.y, lpDH, lpHA);
  lpcaTap(lpP.xy * lpS + 0.71, lpX.xy * lpS, lpY.xy * lpS, lpW.z, lpDH, lpHA);
  float lpH = lpHA.x;
  float lpA = lpHA.y;
  float lpMs = ${f(MACRO_REPEAT)};
  vec4 lpM = lpcaMacroTap(lpP.zy * lpMs, lpX.zy * lpMs, lpY.zy * lpMs, lpW.x)
    + lpcaMacroTap(lpP.xz * lpMs + 0.5, lpX.xz * lpMs, lpY.xz * lpMs, lpW.y)
    + lpcaMacroTap(lpP.xy * lpMs + 0.25, lpX.xy * lpMs, lpY.xy * lpMs, lpW.z);
  // a pixel's size (mm) and how many texels of the tile it covers: under ~1 texel the relief is seen, over ~6 it is
  // only a tone and a roughness
  float lpPx = max(1e-3, max(length(lpX), length(lpY)) * 1000.0);
  float lpNear = 1.0 - smoothstep(1.5, 7.0, lpPx * 0.001 * lpS * lpcaG.z);
  // ---- distance to the edge, mm (1e3 where there is none)
  vec3 lpXm = lpX * 1000.0;
  vec3 lpYm = lpY * 1000.0;
  vec3 lpGN = cross(lpXm, lpYm);
  vec3 lpR1 = cross(lpYm, lpGN);
  vec3 lpR2 = cross(lpGN, lpXm);
  float lpDet = dot(lpXm, lpR1);
  vec3 lpG = (lpEx * lpR1 + lpEy * lpR2) / (abs(lpDet) > 1e-12 ? lpDet : 1e-12);
  float lpGl = length(lpG);
  float lpD = lpE > 0.998 ? ${f(L.wear)} * (0.3 + 1.8 * (1.0 - lpM.b)) : (lpE > 0.002 && lpGl > 1e-5 ? (1.0 - lpE) / lpGl : 1e3);
  float lpRing = lpGl > 1e-5 ? 1.0 / lpGl : 0.0; // how wide the first ring of triangles is, mm
  float lpChip = lpM.b;
  float lpWearW = ${f(L.wear)} * (0.45 + 1.1 * lpChip) * mix(1.0, 0.55, lpA);
  float lpSoft = max(0.5, lpPx);
  float lpWear = 1.0 - smoothstep(lpWearW - lpSoft * 0.5, lpWearW + lpSoft * 0.5, lpD);
  lpWear *= lpE > 0.002 ? 1.0 : 0.0;
  // ---- the stitch row: a dash and a gap along the edge, raised, its holes a little darker
  float lpStitch = 0.0;
  float lpHole = 0.0;
  float lpStitchH = 0.0;
  ${L.stitchAt > 0 ? `
  {
    vec3 lpAlongDir = normalize(cross(normalize(lpGN + vec3(1e-9)), lpG + vec3(1e-6)));
    float lpAlong = dot(lpP * 1000.0, lpAlongDir) / ${f(L.stitchPitch)};
    float lpRowD = abs(lpD - ${f(L.stitchAt)});
    float lpHalf = 0.38;
    float lpCover = min(1.0, 2.0 * lpHalf / lpPx);
    float lpAcross = (1.0 - smoothstep(lpHalf, lpHalf + lpPx, lpRowD)) * lpCover;
    float lpPhase = fract(lpAlong);
    float lpDash = smoothstep(0.02, 0.16, lpPhase) * (1.0 - smoothstep(0.6, 0.74, lpPhase));
    float lpSeen = 1.0 - smoothstep(0.6, 1.6, lpPx);
    float lpRoom = step(${f(L.stitchAt * 1.5)}, lpRing) * step(lpD, ${f(L.stitchAt * 2.0)});
    lpStitch = lpAcross * mix(0.62, lpDash, lpSeen) * lpRoom;
    lpHole = lpAcross * (1.0 - smoothstep(0.0, 0.1, abs(lpPhase - 0.85))) * lpSeen * lpRoom;
    lpStitchH = lpStitch * sqrt(max(0.0, 1.0 - lpRowD * lpRowD / (lpHalf * lpHalf + 1e-4)));
  }` : ''}
  float lpDust = (1.0 - smoothstep(0.06, 0.6, lpP.y)) * (0.3 + 0.7 * lpM.a) * ${f(L.dust)};
  float lpLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 lpDustC = vec3(0.44, 0.39, 0.31) * (0.42 + 0.9 * lpLum);
  float lpStrength = lpcaM.x;`
}

const BODY: Record<Layer, string> = {
  cloth: /* glsl */ `
  float lpWeave = mix(1.0, 0.4, lpcaM.z);
  diffuseColor.rgb *= (1.0 + 0.34 * (lpH - 0.5) * lpNear * lpWeave) * (1.0 + 0.24 * (lpA - 0.5)) * (0.9 + 0.2 * lpM.r);
  // a hem rubbed paler and fuzzier, and its running stitch in the cloth's own dye, a shade lighter
  float lpHem = lpWear * 0.55;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.22 + 0.012, lpHem);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.45 + 0.02, lpStitch * 0.85);
  diffuseColor.rgb = mix(diffuseColor.rgb, lpDustC, lpDust);
  roughnessFactor = clamp(roughnessFactor + 0.1 * (0.5 - lpH) * lpNear + 0.05 * (1.0 - lpNear) + 0.12 * lpDust + 0.06 * lpHem, 0.45, 1.0);
  lpDH *= lpWeave;`,
  leather: /* glsl */ `
  diffuseColor.rgb *= (1.0 + 0.3 * (lpH - 0.6) * lpNear) * (1.0 - 0.22 * lpA * lpNear) * (0.88 + 0.24 * lpM.r);
  // scuffs: drier, paler patches where it rubs
  float lpScuff = smoothstep(0.55, 0.88, lpM.g) * 0.55;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.4 + vec3(0.016, 0.013, 0.009), lpScuff);
  // edges burnished dark and smooth by handling
  diffuseColor.rgb *= 1.0 - 0.32 * lpWear;
  diffuseColor.rgb = mix(diffuseColor.rgb, lpDustC, lpDust);
  roughnessFactor = roughnessFactor * (1.0 + 0.3 * (0.6 - lpH) * lpNear) + 0.14 * lpScuff - 0.24 * lpWear + 0.1 * lpDust;
  // the waxed thread and the holes it goes through
  diffuseColor.rgb = mix(diffuseColor.rgb, lpcaThread * (0.85 + 0.3 * lpM.r), lpStitch * 0.92);
  diffuseColor.rgb *= 1.0 - 0.45 * lpHole;
  roughnessFactor = mix(roughnessFactor, 0.6, lpStitch);
  roughnessFactor = clamp(roughnessFactor, 0.28, 1.0);`,
  armour: /* glsl */ `
  // the lacquer's own unevenness and grime that settles where it is not rubbed clean
  float lpGrime = smoothstep(0.5, 0.92, lpM.g) * 0.4 * (1.0 - lpWear);
  diffuseColor.rgb *= (0.93 + 0.14 * lpM.r) * (1.0 - 0.28 * lpGrime);
  roughnessFactor += 0.16 * lpGrime + 0.06 * (lpM.r - 0.5);
  // worn through at the rims, and along the deeper scratches
  float lpScr = clamp(lpA * 1.6, 0.0, 1.0) * mix(0.25, 1.0, lpNear);
  float lpBare = clamp(max(lpWear, lpScr * 0.75), 0.0, 1.0);
  vec3 lpSteel = ${v3(STEEL)} * (0.9 + 0.2 * lpH);
  if (lpcaM.y > 0.5 || metalnessFactor > 0.5) {
    diffuseColor.rgb = mix(diffuseColor.rgb, lpSteel, lpBare);
    metalnessFactor = mix(metalnessFactor, 1.0, lpBare);
    roughnessFactor = mix(roughnessFactor, 0.24 + 0.22 * (1.0 - lpH), lpBare);
  } else {
    // lacquer over hide or wood: the paler ground shows
    vec3 lpGround = mix(diffuseColor.rgb * 1.7, vec3(0.42, 0.35, 0.26), 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, lpGround, lpBare * 0.85);
    roughnessFactor = mix(roughnessFactor, 0.78, lpBare);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, lpDustC, lpDust * (1.0 - lpBare));
  roughnessFactor = clamp(roughnessFactor + 0.08 * lpDust, 0.12, 1.0);
  lpcaCoat = 1.0 - lpBare;`,
  metal: /* glsl */ `
  // brushing: streaks a little brighter and smoother; scratches catch the light paler and rougher
  float lpScr = clamp(lpA * 1.8, 0.0, 1.0) * mix(0.3, 1.0, lpNear);
  float lpTarnish = smoothstep(0.45, 0.9, lpM.g) * 0.45 * (1.0 - lpWear);
  diffuseColor.rgb *= (0.9 + 0.2 * lpH) * (1.0 - 0.3 * lpTarnish) * (1.0 + 0.18 * lpScr);
  roughnessFactor = roughnessFactor * (0.75 + 0.5 * (1.0 - lpH)) + 0.2 * lpScr + 0.18 * lpTarnish;
  // edges polished bright by wear
  diffuseColor.rgb *= 1.0 + 0.3 * lpWear;
  roughnessFactor *= 1.0 - 0.55 * lpWear;
  diffuseColor.rgb = mix(diffuseColor.rgb, lpDustC, lpDust * 0.6);
  roughnessFactor = clamp(roughnessFactor, 0.08, 1.0);`,
}

/** The fragment code for a layer, put just before `#include <lights_physical_fragment>`. */
export function fragmentBody(l: Layer): string {
  return /* glsl */ `
float lpcaCoat = 1.0;
if (lpcaG.x > 0.5 && lpcaM.x > 0.0) {
  ${common(l)}
  vec3 lpBefore = diffuseColor.rgb;
  float lpRoughBefore = roughnessFactor;
  float lpMetalBefore = metalnessFactor;
  ${BODY[l]}
  // (a weaker strength leaves more of what was there)
  diffuseColor.rgb = mix(lpBefore, diffuseColor.rgb, lpStrength);
  roughnessFactor = mix(lpRoughBefore, roughnessFactor, lpStrength);
  metalnessFactor = mix(lpMetalBefore, metalnessFactor, lpStrength);
  lpcaCoat = mix(1.0, lpcaCoat, lpStrength);
  vec2 lpRelief = lpDH * ${f(LOOK[l].depth)} + vec2(dFdx(lpStitchH), dFdy(lpStitchH)) * 0.0004 * (1.0 - smoothstep(0.8, 2.0, lpPx));
  normal = lpcaTilt(normal, lpVx, lpVy, lpRelief * lpStrength, faceDirection);
}
`
}

/** After `#include <lights_physical_fragment>`: worn-through lacquer has no clear coat. */
export const AFTER_LIGHTS = /* glsl */ `
#ifdef USE_CLEARCOAT
  material.clearcoat *= lpcaCoat;
#endif
`

export const ANCHOR_VERTEX = '#include <begin_vertex>'
export const ANCHOR_FRAGMENT = '#include <lights_physical_fragment>'

export interface ShaderText {
  vertexShader: string
  fragmentShader: string
}

/** Puts the layer into a shader's text; false (and nothing changed) when an anchor is missing. */
export function layerInto(sh: ShaderText, l: Layer): boolean {
  if (!sh.vertexShader.includes(ANCHOR_VERTEX) || !sh.fragmentShader.includes(ANCHOR_FRAGMENT)) return false
  if (sh.fragmentShader.includes('lpcaTilt(')) return false
  sh.vertexShader = VERTEX_HEAD + sh.vertexShader.replace(ANCHOR_VERTEX, ANCHOR_VERTEX + '\n' + VERTEX_BODY)
  sh.fragmentShader = FRAGMENT_HEAD + sh.fragmentShader.replace(ANCHOR_FRAGMENT, fragmentBody(l) + ANCHOR_FRAGMENT + '\n' + AFTER_LIGHTS)
  return true
}
