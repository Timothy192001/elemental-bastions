// How the reactions look: one program for everything that flies (steam, dust and grit, flames, splashes) and one for the mud
// on the ground. All movement is worked out on the graphics card from the fight's clock, so a frame in which nothing begins
// uploads nothing. Both are lit by the scene's own light.
import * as THREE from 'three'
import { FLOW_GLSL, noiseUniform } from '../../game/element-glsl.ts'
import { FAN, MUD } from './rules.ts'

export interface Shared {
  /** seconds of the fight */
  readonly now: { value: number }
  /** 1, or 0 with Reduce motion: then nothing whirls */
  readonly motion: { value: number }
}

const n = (v: number): string => v.toFixed(4)

/** Swaps a piece of three.js's shader for ours; a piece that is no longer there is an error, not a wrong picture. */
export function swap(source: string, piece: string, ours: string): string {
  if (!source.includes(piece)) throw new Error(`elemental-terrain-reactions: no ${piece} in the shader`)
  return source.replace(piece, () => ours)
}

/** Seconds a puff of each kind flies at most, after at most so many of waiting (by KIND): the shader has the same numbers. */
export const FLIES = [1.9, 2.2, 0.62, 0.8] as const
export const WAITS = [1.25, 0.7, 0.26, 0.3] as const

export function puffMaterial(shared: Shared): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ name: 'terrain-reaction-puffs', transparent: true, depthWrite: false })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNow: shared.now, uMotion: shared.motion, uNoise: noiseUniform() })
    let v = /* glsl */ `
attribute vec4 aHome; // the middle of its zone, and the zone's radius
attribute vec4 aPuff; // born, 1 if it is thrown at all, kind, seed
attribute vec2 aWay; // where a fan points
uniform float uNow;
uniform float uMotion;
varying vec3 vQ; // across the card, and its own seed
varying vec4 vHue;
varying float vHeat;
flat varying int vSort; // 0 soft, 1 flame, 2 a hard crumb or drop
float hash1(float v) { return fract(sin(v * 91.3458) * 47453.5453); }
` + s.vertexShader
    v = swap(v, '#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
    v = swap(v, '#include <begin_vertex>', /* glsl */ `
int kind = int(aPuff.z + 0.5);
float r1 = hash1(aPuff.w), r2 = hash1(aPuff.w + 1.7), r3 = hash1(aPuff.w + 3.1), r4 = hash1(aPuff.w + 5.3);
float R = aHome.w;
float late = kind == 0 ? r3 * ${n(WAITS[0])} : kind == 1 ? r3 * ${n(WAITS[1])} : kind == 2 ? r2 * ${n(WAITS[2])} : r3 * ${n(WAITS[3])};
float last = kind == 0 ? ${n(FLIES[0])} : kind == 1 ? ${n(FLIES[1])} : kind == 2 ? ${n(FLIES[2])} : ${n(FLIES[3])};
last *= 0.75 + 0.25 * r4;
float t = uNow - aPuff.x - late;
float k = clamp(t / last, 0.0, 1.0);
float on = step(0.0001, t) * step(k, 0.9999) * step(0.5, aPuff.y);
float turn = r1 * 6.2832;
float swell = smoothstep(0.0, 0.2, k) * (1.0 - smoothstep(0.45, 1.0, k));
vec3 go;
float big;
vec2 card = position.xy * 2.0;
vQ = vec3(card, r4 * 5.0 + r1);
vSort = 0;
vHeat = 0.0;
if (kind == 0) {
  // steam: rolls up off the ground, slower and wider as it climbs
  float far = R * sqrt(r2) * (0.45 + 0.4 * k);
  float up = 1.0 - (1.0 - k) * (1.0 - k);
  go = vec3(cos(turn) * far, 0.25 + up * (1.5 + 1.5 * r4) * (0.55 + 0.25 * R), sin(turn) * far);
  go.x += sin(t * 1.3 + turn) * 0.18 * uMotion;
  big = R * mix(0.24, 0.62, sqrt(k));
  vHue = vec4(vec3(0.83, 0.87, 0.89), 0.4 * swell);
} else if (kind == 1) {
  // a squall: dust wound round the middle, quicker near it; every third is grit
  bool grit = r2 > 0.7;
  swell = smoothstep(0.0, 0.14, k) * (1.0 - smoothstep(0.6, 1.0, k));
  float far = R * (0.2 + 0.55 * fract(r2 * 7.0) + 0.16 * k);
  float round = turn + t * mix(0.5, 3.4 / (0.6 + 0.45 * far), uMotion);
  go = vec3(cos(round) * far, 0.2 + 0.25 * r3 + k * (0.5 + 1.7 * r4), sin(round) * far);
  if (grit) {
    vSort = 2;
    go.y *= 0.8;
    big = 0.04 + 0.05 * r1;
    vHue = vec4(vec3(0.24, 0.2, 0.15) * (0.7 + 0.6 * r4), 1.0);
  } else {
    big = R * mix(0.24, 0.46, sqrt(k));
    // (drawn out along the wind)
    card.x *= 1.45;
    vHue = vec4(vec3(0.5, 0.39, 0.25) * (0.85 + 0.3 * r4), 0.68 * swell);
  }
} else if (kind == 2) {
  // fire with the wind in it: tongues that run out over the whole width of the fan
  float side = (r1 * 2.0 - 1.0) * ${n(FAN.half)};
  float c = cos(side), sn = sin(side);
  vec2 way = vec2(aWay.x * c + aWay.y * sn, aWay.y * c - aWay.x * sn);
  float far = R * (0.1 + (0.5 + 0.38 * r4) * (1.0 - (1.0 - k) * (1.0 - k)));
  go = vec3(way.x * far, 0.45 + 0.35 * r3 + 0.55 * k, way.y * far);
  big = R * mix(0.09, 0.2, sqrt(k)) * (1.0 - 0.35 * k * k);
  vSort = 1;
  vHeat = 1.0 - k;
  vHue = vec4(vec3(0.03, 0.015, 0.01), 1.0 - smoothstep(0.55, 1.0, k));
} else {
  // mud thrown up as the two meet
  float up = 1.6 + 2.0 * r4;
  float y = up * t - 4.905 * t * t;
  on *= step(0.0, y + 0.02);
  float far = R * 0.5 * sqrt(r2) + t * (0.5 + r3);
  go = vec3(cos(turn) * far, 0.05 + y, sin(turn) * far);
  big = 0.03 + 0.05 * r2;
  vSort = 2;
  vHue = vec4(vec3(0.13, 0.085, 0.05) * (0.8 + 0.4 * r3), 1.0);
}
vec3 transformed = aHome.xyz + go;`)
    v = swap(v, '#include <project_vertex>', /* glsl */ `
vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
mvPosition.xy += card * big * on;
gl_Position = projectionMatrix * mvPosition;`)
    s.vertexShader = v
    let f = /* glsl */ `
varying vec3 vQ;
varying vec4 vHue;
varying float vHeat;
flat varying int vSort;
uniform float uNow;
${FLOW_GLSL}
` + s.fragmentShader
    f = swap(f, '#include <color_fragment>', /* glsl */ `
// (multisampling reads a hair past the card's edge)
vec2 q = clamp(vQ.xy, -1.0, 1.0);
float off = length(q);
vec4 rag = ebNoise(q * 0.16 + vQ.z + vec2(0.0, -uNow * (vSort == 1 ? 0.5 : 0.05)));
float body;
float hot = 0.0;
if (vSort == 2) body = 1.0 - smoothstep(0.6, 0.8, off + (rag.g - 0.5) * 0.5);
else if (vSort == 1) {
  float lick = 1.0 - off + (rag.r - 0.5) * 1.1 - (1.0 - vHeat) * 0.35;
  body = smoothstep(0.08, 0.42, lick) * (1.0 - smoothstep(0.8, 1.0, off));
  hot = clamp(lick * 0.75 + vHeat * 0.22, 0.0, 0.9);
} else {
  float thick = 1.0 - off + (rag.r - 0.5) * 0.9 + (rag.b - 0.5) * 0.3;
  body = smoothstep(0.05, 0.75, thick) * (1.0 - smoothstep(0.75, 1.0, off));
}
// (lit from above: a cloud's underside is darker)
float shade = vSort == 0 ? 0.82 + 0.18 * q.y + (rag.g - 0.5) * 0.25 : 1.0;
diffuseColor = vec4(vHue.rgb * shade, clamp(vHue.a * body, 0.0, 1.0));
if (diffuseColor.a < 0.004) discard;`)
    f = swap(f, '#include <emissivemap_fragment>', 'if (vSort == 1) totalEmissiveRadiance += ebFire(hot) * 0.9;')
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'eb-terrain-reaction-puffs'
  return m
}

export function mudMaterial(shared: Shared): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name: 'terrain-reaction-mud', transparent: true, depthWrite: false, roughness: 0.3, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNow: shared.now, uMotion: shared.motion, uNoise: noiseUniform() })
    s.vertexShader = /* glsl */ `
attribute vec4 aMud; // born, seconds, half its width in metres, seed
uniform float uNow;
varying vec2 vP;
varying vec4 vMud; // share of its life, seconds, half width, seed
` + swap(s.vertexShader, '#include <begin_vertex>', /* glsl */ `
#include <begin_vertex>
float age = uNow - aMud.x;
float share = age / max(aMud.y, 0.001);
vP = position.xz;
vMud = vec4(share, age, aMud.z, aMud.w);
transformed *= step(0.0, share) * step(share, 1.0);`)
    let f = /* glsl */ `
varying vec2 vP;
varying vec4 vMud;
uniform float uMotion;
${FLOW_GLSL}
` + s.fragmentShader
    f = swap(f, '#include <color_fragment>', /* glsl */ `
vec2 at = vP * vMud.z;
float seed = vMud.w * 7.0;
vec4 big = ebNoise(at * 0.09 + seed), fine = ebNoise(at * 0.31 - seed);
// it soaks outward in ${n(MUD.soaks)} of its life and dries from the rim after ${n(MUD.sets)}
float reach = 0.35 + 0.65 * smoothstep(0.0, ${n(MUD.soaks)}, vMud.x);
float edge = length(vP) + (big.r - 0.5) * 0.3;
float wet = (1.0 - smoothstep(reach - 0.24, reach - 0.02, edge)) * (1.0 - smoothstep(${n(MUD.sets - 0.12)}, 1.0, vMud.x));
// slow bubbles that swell and go
vec2 cell = floor(at * 2.2 + seed), in1 = fract(at * 2.2 + seed) - 0.5;
float own = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
float beat = fract(vMud.y * 0.55 * uMotion + own);
float dome = own > 0.62 ? (1.0 - smoothstep(0.0, 0.1 + 0.28 * beat, length(in1))) * (1.0 - smoothstep(0.85, 1.0, beat)) : 0.0;
float high = (big.g * 0.05 + fine.r * 0.03 + dome * 0.05) * wet;
diffuseColor = vec4(mix(vec3(0.055, 0.034, 0.02), vec3(0.15, 0.1, 0.062), fine.b * 0.6 + big.b * 0.4), wet * 0.93);
if (diffuseColor.a < 0.004) discard;`)
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.55, 0.16, wet) + fine.g * 0.18;')
    f = swap(f, '#include <normal_fragment_maps>', /* glsl */ `
vec3 alongX = dFdx(-vViewPosition), alongY = dFdy(-vViewPosition);
vec3 b1 = cross(alongY, normal), b2 = cross(normal, alongX);
float det = dot(alongX, b1);
normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * b1 + dFdy(high) * b2) + normal * 1e-9);`)
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'eb-terrain-reaction-mud'
  return m
}
