// The four liquids' shader code, put into three's standard material so sun, lamps, shadows, sky and fog stay the scene's.
//
// `aFlow` on every vertex (the same as city-details/ground-cobbles-paths' channels, so these run on those too):
// x metres across, y metres along the flow, z 0..1 nearness to the bank, w 0..1 how much it is falling.
import type { LiquidFamily } from './liquids.ts'

/** Heave of the surface: height and its two slopes. The same in both shaders, so light and shape agree. */
const SWELL = /* glsl */ `
uniform float uLqTime;
uniform float uLqSwell;
varying vec4 vFlow;
vec3 lqSwell(vec4 f) {
  float k = LQ_WAVE; float a = f.x * 0.8 * k + f.y * 0.5 * k + uLqTime * 0.71; float b = f.y * 1.1 * k - f.x * 0.4 * k - uLqTime * 0.53;
  float amp = uLqSwell * (1.0 - f.z) * (1.0 - f.w) * 0.5;
  return amp * vec3(sin(a) + sin(b), k * (0.8 * cos(a) - 0.4 * cos(b)), k * (0.5 * cos(a) + 1.1 * cos(b)));
}
`

const PARS = /* glsl */ `${SWELL}
uniform sampler2D uLqNoise;
uniform vec3 uLqDeep;
uniform vec3 uLqLight;
uniform vec3 uLqThird;
uniform vec3 uLqScale;
uniform vec4 uLqShiftA;
uniform vec4 uLqShiftB;
vec4 lqTex(vec2 p) { return texture2D(uLqNoise, p); }
// how the surface's own metres lie in view space
void lqFrame(vec3 pos, vec3 n, out vec3 t, out vec3 b) {
  vec3 q0 = dFdx(pos); vec3 q1 = dFdy(pos); vec2 s0 = dFdx(vFlow.xy); vec2 s1 = dFdy(vFlow.xy);
  vec3 r1 = cross(q1, n); vec3 r0 = cross(n, q0);
  t = r1 * s0.x + r0 * s1.x; b = r1 * s0.y + r0 * s1.y;
  float d = max(dot(t, t), dot(b, b)); float k = d == 0.0 ? 0.0 : inversesqrt(d);
  t *= k; b *= k;
}
`

/** Before each family's colour: the frame, and the way into the depth under a pixel. */
const HEAD = /* glsl */ `#include <color_fragment>
  vec3 lqUp = normalize(vNormal); vec3 lqT; vec3 lqB; lqFrame(-vViewPosition, lqUp, lqT, lqB);
  vec3 lqEye = normalize(vViewPosition);
  float lqDown = max(dot(lqEye, lqUp), 0.0);
  vec2 lqInto = vec2(dot(lqEye, lqT), dot(lqEye, lqB)) / max(lqDown + 0.12, 0.3);
  vec2 lqP = vFlow.xy; float lqBank = vFlow.z; float lqFall = vFlow.w;
  vec2 lqSlope = lqSwell(vFlow).yz; float lqRough = roughness; vec3 lqGlow = vec3(0.0); float lqMirror = 1.0;
`

const COLOR: Readonly<Record<LiquidFamily, string>> = {
  water: /* glsl */ `
  vec4 lqA = lqTex(lqP * uLqScale.x - uLqShiftA.xy);
  vec4 lqC = lqTex(vec2(lqP.y, -lqP.x) * uLqScale.y - uLqShiftA.wz * vec2(1.0, -1.0));
  lqSlope += (lqA.rg - 0.502 + 0.8 * vec2(0.502 - lqC.g, lqC.r - 0.502)) * uRipple * (1.0 + lqFall);
  float lqR = length(lqP);
  float lqRing = uRing * exp(-lqR * 0.45) * (1.0 - smoothstep(0.5, 1.8, fwidth(lqR) * 11.0)) * (1.0 - lqBank * lqBank);
  lqSlope += lqP / max(lqR, 0.05) * cos(lqR * 11.0 - uLqTime * 3.0) * lqRing;
  // the bed, bent by the surface over it
  float lqDeepK = (1.0 - lqBank * lqBank);
  vec2 lqBed = lqP - lqInto * uDepth * (0.35 + 0.4 * lqDeepK) + lqSlope * uDepth * 0.5;
  vec4 lqD = lqTex(lqBed * uLqScale.z - uLqShiftB.xy);
#ifdef LQ_LOW
  float lqWeb = pow(1.0 - lqD.a, 5.0);
#else
  vec4 lqE = lqTex(lqBed.yx * uLqScale.z * 0.83 - uLqShiftB.wz);
  float lqWeb = pow(1.0 - lqD.a * lqE.a, 14.0) * 0.55 + pow(max(0.0, 1.0 - 0.5 * (lqD.a + lqE.a)), 6.0);
#endif
  float lqHigh = 0.5 * (lqA.b + lqC.b);
  float lqGreen = uMoss * smoothstep(0.42, 0.7, lqTex(lqBed * 0.19).b + 0.3 * lqBank);
  vec3 lqWater = mix(uLqDeep, uLqLight, clamp(0.08 + 0.3 * lqHigh + 0.3 * lqBank * lqBank, 0.0, 1.0));
  lqWater = mix(lqWater, uLqThird * (0.45 + 0.8 * lqD.b), 0.6 * lqGreen);
  lqWater += uLqLight * lqWeb * uCaustic * (0.45 + 0.55 * lqBank) * (1.0 - 0.6 * lqGreen);
  // weed along the banks, foam that laps at them, and white water where it falls
  float lqWeed = uMoss * smoothstep(0.74, 0.96, lqBank + 0.42 * (lqC.b - 0.5) + 0.2 * (lqA.b - 0.5));
  float lqLap = lqBank + 0.09 * sin(lqP.y * 0.9 + uLqTime * 0.6 + lqA.b * 5.0) + 0.06 * sin(lqP.x * 0.7 - uLqTime * 0.43);
  float lqLace = smoothstep(0.55, 0.05, lqC.a) * 0.8 + 0.25 * smoothstep(0.45, 0.7, lqC.b);
  float lqFoam = uFoam * smoothstep(0.62, 0.98, lqLap) * lqLace;
  float lqPour = lqTex(vec2(lqP.x * 0.9, lqP.y * 0.22 - uLqShiftA.y * 4.0)).b;
  lqFoam = max(lqFoam, lqFall * smoothstep(0.3, 0.75, lqPour) * 0.9);
  diffuseColor.rgb = mix(mix(lqWater, uLqThird * (0.5 + 0.9 * lqC.b), lqWeed), vec3(0.9, 0.96, 0.98), lqFoam);
  float lqEdge = pow(1.0 - lqDown, 4.0);
  diffuseColor.a = clamp(mix(uClear, 1.0, 0.8 * lqEdge) + 0.18 * lqDeepK + 0.25 * lqWeb * uCaustic + 0.3 * lqGreen, 0.0, 0.96);
  diffuseColor.a = max(diffuseColor.a, max(lqWeed * 0.94, lqFoam));
  lqRough = mix(0.1, 0.85, max(lqFoam, lqWeed));
  // the banks stand in the mirror, not the sky
  lqMirror = uMirror * (1.0 - 0.55 * lqBank) * (1.0 - max(lqFoam, lqWeed));
`,
  ice: /* glsl */ `
  vec2 lqWarp = (lqTex(lqP * uLqScale.y * 0.5).rg - 0.5) * 0.05;
  vec4 lqA = lqTex(lqP * uLqScale.x + lqWarp);
  vec4 lqC = lqTex(lqP * uLqScale.y);
  vec4 lqN = lqTex(lqP * 1.7);
  float lqFw = fwidth(lqA.a);
  // wide cracks open to the sea here and there; elsewhere hairlines
  float lqLeadW = uLead * smoothstep(0.42, 0.62, lqTex(lqP * uLqScale.x * 0.37 + 0.3).b);
  float lqLead = 1.0 - smoothstep(lqLeadW, lqLeadW + 0.015 + lqFw, lqA.a);
  lqLead *= smoothstep(0.0, 0.03, lqLeadW);
  float lqHair = 1.0 - smoothstep(0.012, 0.05 + lqFw, lqA.a);
  float lqLip = (1.0 - smoothstep(lqLeadW, lqLeadW + 0.09, lqA.a)) * (1.0 - lqLead);
  vec2 lqBed = lqP - lqInto * uDepth;
  vec4 lqSea = lqTex(lqBed * uLqScale.z - uLqShiftB.xy);
#ifdef LQ_LOW
  float lqIn = 0.0;
#else
  // cracks and trapped air inside the sheet slide under the eye
  vec4 lqD = lqTex(lqBed * uLqScale.y * 0.62 + lqWarp + 0.41);
  float lqIn = (1.0 - smoothstep(0.0, 0.07 + fwidth(lqD.a), lqD.a)) * 0.6 + smoothstep(0.72, 0.8, lqTex(lqBed * 1.3).b) * 0.35;
#endif
  float lqFrost = smoothstep(0.62 - 0.5 * uFrost, 1.0 - 0.45 * uFrost, 0.62 * lqC.b + 0.38 * lqN.b + 0.3 * lqBank * lqBank + 0.16 * lqLip);
  vec3 lqBody = mix(uLqDeep, uLqLight, 0.22 + 0.5 * lqSea.b * lqSea.b + 0.25 * lqA.b);
  lqBody = mix(lqBody, uLqLight * 1.12, lqIn);
  lqBody = mix(lqBody, uLqThird, clamp(0.82 * lqFrost + 0.65 * lqHair + 0.35 * lqLip, 0.0, 1.0));
  vec3 lqOpen = mix(uLqDeep * 0.55, uLqLight, 0.35 * pow(1.0 - lqSea.a, 6.0));
  diffuseColor.rgb = mix(lqBody, lqOpen, lqLead);
  float lqEdge = pow(1.0 - lqDown, 4.0);
  diffuseColor.a = clamp(max(uCover + 0.2 * max(lqFrost, lqHair), lqEdge) - 0.1 * lqLead, 0.0, 1.0);
  lqSlope += mix((lqC.rg - 0.502) * 0.22 + (lqN.rg - 0.502) * (0.08 + 0.4 * lqFrost), (lqSea.rg - 0.502) * 0.8, lqLead);
  lqRough = mix(mix(0.12, 0.72, lqFrost), 0.06, lqLead);
  // single crystals catch the light as the eye moves
  lqGlow = uLqThird * smoothstep(0.86, 0.95, lqTex(lqP * 3.1 + lqInto * 0.35).b) * lqFrost * (1.0 - lqLead) * 0.12;
  lqMirror = uMirror * (1.0 - 0.7 * lqFrost);
`,
  lava: /* glsl */ `
  vec2 lqWarp = (lqTex(lqP * uLqScale.y - uLqShiftA.zw).rg - 0.5) * 0.09;
  vec2 lqUv = lqP * uLqScale.x - uLqShiftA.xy + lqWarp;
  vec4 lqA = lqTex(lqUv);
  vec4 lqC = lqTex(lqUv * 3.0 + 0.37);
  float lqHot = clamp(lqTex(lqP * uLqScale.z - uLqShiftB.xy).b * 1.15 - 0.42 * lqBank * lqBank + 0.6 * lqFall, 0.0, 1.0);
  float lqBreath = 0.92 + 0.08 * sin(uLqTime * 0.9 + lqP.y * 0.5 + lqHot * 4.0);
  float lqFw = fwidth(lqA.a);
  float lqW = uSeam * (0.35 + 1.5 * lqHot);
  float lqCrack = 1.0 - smoothstep(lqW * 0.35, lqW + lqFw, lqA.a + 0.05 * (lqC.b - 0.5));
  float lqFine = (1.0 - smoothstep(0.02, 0.12 + 3.0 * lqFw, lqC.a)) * smoothstep(0.35, 0.8, lqHot) * 0.55;
  // where it is hottest the crust has sunk and the melt lies open
  float lqOpen = smoothstep(1.02 - uMelt, 1.2 - uMelt, lqHot + 0.28 * (0.5 - lqA.a) + 0.16 * (lqC.b - 0.5));
  float lqHeat = clamp(max(max(lqCrack * (0.5 + 0.6 * lqHot), lqFine), lqOpen * (0.5 + 0.55 * lqC.b * lqHot)), 0.0, 1.0);
  float lqAsh = smoothstep(0.4, 0.75, 0.55 * lqA.b + 0.45 * lqC.b);
  diffuseColor.rgb = uLqDeep * (0.55 + 0.5 * lqC.b) + vec3(0.055, 0.05, 0.05) * lqAsh * (1.0 - 0.5 * uGloss);
  diffuseColor.rgb *= 1.0 - 0.85 * lqHeat;
  lqSlope += ((lqA.rg - 0.502) * 0.9 + (lqC.rg - 0.502) * 0.75) * (1.0 - 0.7 * lqHeat);
  lqRough = mix(mix(0.66, 0.24, uGloss), 0.9, max(0.75 * lqAsh, lqHeat));
  // dull red, orange, then the third colour; and red light on the crust beside a seam
  vec3 lqRamp = mix(uLqLight * vec3(0.42, 0.2, 0.12), uLqLight, smoothstep(0.12, 0.62, lqHeat));
  lqRamp = mix(lqRamp, uLqThird, smoothstep(0.7, 1.05, lqHeat));
  lqGlow = lqRamp * lqHeat * uGlow * lqBreath + uLqLight * vec3(0.5, 0.16, 0.08) * exp(-lqA.a * 7.0) * lqHot * 0.5;
  lqMirror = 0.35 * (1.0 - lqHeat);
`,
  cloud: /* glsl */ `
  vec4 lqA = lqTex(lqP * uLqScale.x - uLqShiftA.xy + lqFall * 0.37);
  vec2 lqWarp = (lqA.rg - 0.5) * 0.12;
  vec4 lqC = lqTex(lqP * uLqScale.y - uLqShiftA.zw + lqWarp + lqFall * 0.61);
#ifdef LQ_LOW
  float lqThick = 0.62 * lqA.b + 0.38 * lqC.b;
  vec2 lqRound = lqA.rg * 0.6 + lqC.rg * 0.4 - 0.502;
#else
  vec4 lqD = lqTex(lqP * uLqScale.z - uLqShiftB.xy + lqWarp * 2.0);
  float lqThick = 0.54 * lqA.b + 0.31 * lqC.b + 0.15 * lqD.b;
  vec2 lqRound = lqA.rg * 0.5 + lqC.rg * 0.34 + lqD.rg * 0.16 - 0.502;
#endif
  float lqShow = smoothstep(uGap, uGap + 0.26, lqThick) * (1.0 - smoothstep(0.45, 1.0, lqBank));
  diffuseColor.rgb = mix(uLqDeep, uLqLight, smoothstep(uGap + 0.05, 0.74, lqThick));
  // thin edges let the light through
  diffuseColor.rgb = mix(diffuseColor.rgb, uLqThird, 0.35 * lqShow * (1.0 - lqShow) * 4.0);
  diffuseColor.a = uCover * lqShow * (1.0 - 0.35 * lqFall);
  lqSlope += lqRound * uBillow;
  lqMirror = 0.0;
`,
}

const ROUGH = /* glsl */ `#include <roughnessmap_fragment>
  // ripples smaller than a pixel become a softer shine instead of sparks
  vec2 lqFine2 = fwidth(lqSlope);
  roughnessFactor = min(1.0, sqrt(lqRough * lqRough + min(0.2, 0.55 * dot(lqFine2, lqFine2)) + 0.02 * min(1.0, length(fwidth(lqP)) * 6.0)));`

const NORMAL = /* glsl */ `#include <normal_fragment_maps>
  normal = normalize(normal - lqT * lqSlope.x - lqB * lqSlope.y);`

const GLOW = /* glsl */ `#include <emissivemap_fragment>
  totalEmissiveRadiance += lqGlow;`

const MIRROR = /* glsl */ `#include <lights_fragment_end>
  reflectedLight.indirectSpecular *= lqMirror;
  reflectedLight.directSpecular *= 0.15 + 0.4 * lqMirror;`

/** A glint is as bright over clear water as over deep: what shines also covers. */
const SHINE = /* glsl */ `
#ifdef LQ_CLEAR
  float lqShine = clamp(dot(totalSpecular, vec3(0.333)), 0.0, 1.0);
  diffuseColor.a = mix(diffuseColor.a, 1.0, lqShine);
#endif
#include <opaque_fragment>`

interface ShaderText {
  vertexShader: string
  fragmentShader: string
}

function put(text: string, at: string, by: string): string {
  if (!text.includes(at)) throw new Error(`three's standard shader has no ${at} any more`)
  return text.replace(at, () => by)
}

/** Writes a family into the standard material's shaders. Throws if three has moved a chunk this hangs on. */
export function patchLiquid(s: ShaderText, family: LiquidFamily, knobs: readonly string[]): void {
  s.vertexShader = put(s.vertexShader, '#include <common>', `#include <common>\nattribute vec4 aFlow;\n${SWELL}`)
  s.vertexShader = put(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\n  vFlow = aFlow;\n  transformed.y += lqSwell(aFlow).x;')
  let f = s.fragmentShader
  f = put(f, '#include <common>', `#include <common>\n${PARS}${knobs.map((k) => `uniform float ${knobUniform(k)};`).join('\n')}`)
  f = put(f, '#include <color_fragment>', HEAD + COLOR[family])
  f = put(f, '#include <roughnessmap_fragment>', ROUGH)
  f = put(f, '#include <normal_fragment_maps>', NORMAL)
  f = put(f, '#include <emissivemap_fragment>', GLOW)
  f = put(f, '#include <lights_fragment_end>', MIRROR)
  f = put(f, '#include <opaque_fragment>', SHINE)
  s.fragmentShader = f
}

export const knobUniform = (knob: string): string => `u${knob[0].toUpperCase()}${knob.slice(1)}`
