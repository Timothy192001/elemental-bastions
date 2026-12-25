// How a waking spot looks, one program each for the ground and for what rises over it. Everything moves on the graphics card
// from one clock, so a frame in which nothing wakes uploads nothing. Both are lit by the match's own light.
import * as THREE from 'three'
import { FLOW_GLSL, noiseUniform } from '../../game/element-glsl.ts'
import { SEEN } from './rules.ts'

export interface Shared {
  /** seconds of the fight */
  readonly now: { value: number }
  /** 0 with Reduce motion */
  readonly motion: { value: number }
}

const n = (v: number): string => v.toFixed(4)
const SEEN_GLSL = /* glsl */ `
float seenAt(float share) {
  return share <= 0.0 || share >= 1.0 ? 0.0 : smoothstep(0.0, ${n(SEEN.in)}, share) * (1.0 - smoothstep(${n(SEEN.out)}, 1.0, share));
}
float hash1(float v) { return fract(sin(v * 91.3458) * 47453.5453); }
`

/** Swaps a piece of three.js's shader for ours; a piece that is no longer there is an error, not a wrong picture. */
export function swap(source: string, piece: string, ours: string): string {
  if (!source.includes(piece)) throw new Error(`duel-arena-hazards: no ${piece} in the shader`)
  return source.replace(piece, () => ours)
}

const GROUND_FRAG = /* glsl */ `
varying vec2 vP;
varying vec4 vSpot; // seen, seconds awake, seed, half its width in metres
flat varying int vKind;
uniform float uMotion;
${FLOW_GLSL}
vec2 hash2(vec2 v) { return fract(sin(vec2(dot(v, vec2(127.1, 311.7)), dot(v, vec2(269.5, 183.3)))) * 43758.5453); }

// a crack along x, \`reach\` long, as wide as \`wide\`: how deep in it, 1 in its middle
float fissure(vec2 p, float reach, float wide, float seed) {
  float bow = (ebNoise(vec2(p.x * 0.16 + seed, seed)).r - 0.5) * 0.55 + (ebNoise(vec2(p.x * 0.6 - seed, seed)).g - 0.5) * 0.16;
  float along = clamp(1.0 - abs(p.x) / reach, 0.0, 1.0);
  return 1.0 - abs(p.y - bow) / max(wide * sqrt(along), 0.0001);
}
mat2 turned(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// what it adds to the ground: colour, how much of it, how rough, height in metres, light of its own
void ground(out vec3 col, out float a, out float rough, out float high, out vec3 glow) {
  vec2 p = vP;
  float t = vSpot.y, seed = vSpot.z;
  float d = length(p);
  float edge = 1.0 - smoothstep(0.72, 1.0, d + (ebNoise(p * 0.21 + seed).r - 0.5) * 0.35);
  col = vec3(0.0); a = 0.0; rough = 1.0; high = 0.0; glow = vec3(0.0);
  if (vKind == 0) {
    // an ember vent: the ground splits, breathes, and closes to soot
    float open = smoothstep(0.0, 0.3, t);
    float breath = 1.0 + 0.16 * uMotion * sin(t * 6.0 + seed * 40.0);
    float w = (0.05 + 0.05 * ebNoise(p * 0.7 + seed).b) * open;
    float c = max(fissure(p, 0.92, w, seed), max(fissure(turned(1.05 + seed) * p, 0.6, w * 0.7, seed + 0.31), fissure(turned(-0.9 - seed) * p, 0.55, w * 0.6, seed + 0.67)));
    float heat = vSpot.x * breath * (0.75 + 0.5 * ebNoise(p * 0.5 + vec2(0.0, -t * 0.12) + seed).g);
    float core = smoothstep(-0.1, 0.7, c);
    float lip = smoothstep(-3.4, 0.0, c);
    col = mix(vec3(0.05, 0.035, 0.028), vec3(0.012, 0.006, 0.004), core);
    a = max(core * 0.92, lip * 0.5 * edge);
    // (embers, not lightning: orange in the deepest places, red at the ends)
    glow = ebFire(clamp(core * heat * 0.62, 0.0, 0.62)) * core * 0.95 + vec3(0.8, 0.12, 0.01) * lip * lip * heat * 0.4;
    high = -0.03 * core + 0.012 * lip;
  } else if (vKind == 1) {
    // ripples: a film of water on the floor, rings running out through it
    float front = 0.12 + t * 0.62;
    float still = exp(-t * 0.85);
    d += (ebNoise(p * 0.12 + seed + t * 0.02).r - 0.5) * 0.14;
    float wave = sin((d * 3.2 - t * 1.4 * (0.25 + 0.75 * uMotion)) * 6.2832) * (1.0 - smoothstep(front - 0.2, front, d));
    float ring = wave * still;
    float film = (1.0 - smoothstep(0.5, 0.95, d + (ebNoise(p * 0.3 + seed).g - 0.5) * 0.4)) * (1.0 - smoothstep(front - 0.15, front + 0.05, d));
    float crest = smoothstep(0.35, 1.0, wave) * sqrt(still);
    col = mix(vec3(0.05, 0.13, 0.17), vec3(0.62, 0.85, 0.92), crest);
    a = film * 0.42 + crest * edge * 0.34;
    rough = 0.1;
    high = ring * 0.03;
    glow = vec3(0.12, 0.3, 0.36) * crest * edge * 0.2;
  } else if (vKind == 2) {
    // slabs: the floor breaks into plates that heave, then settle askew
    float front = smoothstep(0.0, 0.32, t) * 1.25;
    vec2 g = p * 2.3 + seed * 17.0, cell = floor(g), home = vec2(0.0), at = vec2(0.0);
    float f1 = 9.0, f2 = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 o = c + 0.15 + 0.7 * hash2(c) - g;
      float q = dot(o, o);
      if (q < f1) { f2 = f1; f1 = q; home = c; at = o; } else if (q < f2) f2 = q;
    }
    float gap = sqrt(f2) - sqrt(f1);
    vec2 own = hash2(home + 3.7);
    float reached = 1.0 - smoothstep(front - 0.25, front, d);
    float heave = 0.45 + 0.55 * exp(-t * 3.2);
    float line = (1.0 - smoothstep(0.02, 0.1 + 0.05 * heave, gap)) * reached;
    float face = ebNoise(p * 0.4 + own).b;
    col = mix(vec3(0.24, 0.205, 0.165) * (0.65 + 0.5 * own.x + 0.35 * face), vec3(0.018, 0.013, 0.01), line);
    a = (max(line * 0.88, 0.38 * reached * smoothstep(0.1, 0.5, own.y + 0.35))) * edge;
    high = (dot(own - 0.5, -at) * 0.13 * heave - line * 0.03) * reached;
    rough = 0.95;
  } else {
    // a gust: dust drawn into long curved strokes that run round and out
    float turns = atan(p.y, p.x) * 0.159155;
    float front = 0.25 + t * 0.75;
    vec2 s = ebStreak(vec2(turns * 2.0 + d * 0.55 - t * 0.5 * uMotion, 0.0), vec2(d * 0.42, seed));
    float band = smoothstep(0.08, 0.3, d) * (1.0 - smoothstep(front - 0.25, front + 0.1, d));
    col = mix(vec3(0.42, 0.37, 0.28), vec3(0.8, 0.8, 0.74), s.y);
    a = (s.x * 0.42 + s.y * 0.4) * band * edge;
    high = s.x * 0.012 * band;
  }
  a *= vSpot.x;
}
`

export function groundMaterial(shared: Shared): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name: 'arena-floor-spots', transparent: true, depthWrite: false, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNow: shared.now, uMotion: shared.motion, uNoise: noiseUniform() })
    s.vertexShader = /* glsl */ `
attribute vec4 aSpot; // born, seconds, kind, seed
attribute float aHalf;
uniform float uNow;
varying vec2 vP;
varying vec4 vSpot;
flat varying int vKind;
${SEEN_GLSL}` + swap(s.vertexShader, '#include <begin_vertex>', /* glsl */ `
#include <begin_vertex>
float age = uNow - aSpot.x;
float seen = seenAt(age / max(aSpot.y, 0.001));
vP = position.xz;
vSpot = vec4(seen, age, aSpot.w, aHalf);
vKind = int(aSpot.z + 0.5);
// (what sleeps is drawn with no size at all)
transformed *= step(0.002, seen);`)
    let f = GROUND_FRAG + s.fragmentShader
    f = swap(f, '#include <color_fragment>', /* glsl */ `
vec3 spotColor, spotGlow;
float spotA, spotRough, spotHigh;
ground(spotColor, spotA, spotRough, spotHigh, spotGlow);
diffuseColor = vec4(spotColor, spotA);`)
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = spotRough;')
    f = swap(f, '#include <normal_fragment_maps>', /* glsl */ `
vec3 alongX = dFdx(-vViewPosition), alongY = dFdy(-vViewPosition);
vec3 r1 = cross(alongY, normal), r2 = cross(normal, alongX);
float det = dot(alongX, r1);
float high = spotHigh * vSpot.x;
normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * r1 + dFdy(high) * r2) + normal * 1e-9);
if (spotA < 0.004) discard;`)
    f = swap(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += spotGlow;')
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'eb-arena-floor-spots'
  return m
}

export function moteMaterial(shared: Shared): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ name: 'arena-floor-motes', transparent: true, depthWrite: false })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNow: shared.now, uMotion: shared.motion })
    let v = /* glsl */ `
attribute vec4 aHome; // where its spot lies, half the spot's width
attribute vec4 aMote; // born, the spot's seconds, kind, seed
uniform float uNow;
uniform float uMotion;
varying vec2 vQ;
varying vec4 vHue; // colour, how much of it
varying vec3 vShine;
flat varying int vSort;
${SEEN_GLSL}` + s.vertexShader
    v = swap(v, '#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
    v = swap(v, '#include <begin_vertex>', /* glsl */ `
int sort = int(aMote.z + 0.5);
float r1 = hash1(aMote.w), r2 = hash1(aMote.w + 1.7), r3 = hash1(aMote.w + 3.1), r4 = hash1(aMote.w + 5.3);
// each in its own time: embers go on rising, the rest is thrown at once
float late = sort == 0 ? r3 * aMote.y * 0.5 : sort == 3 ? r3 * 0.7 : r3 * 0.18;
float last = sort == 0 ? 0.9 + r4 * 0.8 : sort == 3 ? 1.1 + r4 * 0.4 : 1.2;
float t = uNow - aMote.x - late;
float k = clamp(t / last, 0.0, 1.0);
float on = step(0.0001, t) * step(k, 0.9999) * step(0.001, aMote.y);
float turn = r1 * 6.2832;
float out0 = aHome.w * (0.15 + 0.6 * r2);
vec3 go = vec3(cos(turn) * out0, 0.03, sin(turn) * out0);
float big;
vQ = position.xy * 2.0;
vSort = sort;
vShine = vec3(0.0);
if (sort == 0) {
  go += vec3(sin(t * 3.0 + turn) * 0.09, t * (0.55 + 0.6 * r4), cos(t * 2.6 + turn) * 0.09);
  big = mix(0.045, 0.02, k);
  float dying = 1.0 - k;
  vHue = vec4(0.02, 0.01, 0.005, smoothstep(0.0, 0.12, k) * dying);
  vShine = mix(vec3(0.9, 0.09, 0.008), vec3(3.4, 1.3, 0.24), dying * dying);
} else if (sort == 3) {
  float round = turn + t * 1.9;
  float far = aHome.w * (0.35 + 0.75 * r2 + 0.5 * k);
  go = vec3(cos(round) * far, 0.12 + 0.35 * r4 + 0.3 * k, sin(round) * far);
  big = mix(0.22, 0.5, k);
  vHue = vec4(0.52, 0.47, 0.37, 0.17 * sin(k * 3.1416));
} else {
  float up = sort == 1 ? 1.6 + 1.3 * r4 : 1.2 + 1.3 * r4;
  float y = up * t - 4.905 * t * t;
  on *= step(0.0, y);
  go += vec3(cos(turn), 0.0, sin(turn)) * t * (0.35 + 0.5 * r2);
  go.y += y;
  big = sort == 1 ? 0.018 + 0.016 * r2 : 0.03 + 0.045 * r2 * r2;
  if (sort == 2) { float a = turn + t * 7.0 * (r3 - 0.5); vQ = position.xy * 2.0; float c = cos(a), sn = sin(a); vQ = mat2(c, -sn, sn, c) * vQ; }
  vHue = sort == 1 ? vec4(0.5, 0.72, 0.8, 0.75) : vec4(vec3(0.17, 0.14, 0.11) * (0.7 + 0.6 * r3), 1.0);
}
on *= uMotion;
vec3 transformed = aHome.xyz + go;`)
    v = swap(v, '#include <project_vertex>', /* glsl */ `
vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
mvPosition.xy += position.xy * 2.0 * big * on;
gl_Position = projectionMatrix * mvPosition;`)
    s.vertexShader = v
    let f = /* glsl */ `
varying vec2 vQ;
varying vec4 vHue;
varying vec3 vShine;
flat varying int vSort;
` + s.fragmentShader
    f = swap(f, '#include <color_fragment>', /* glsl */ `
float off = length(vQ);
// a chip of stone has corners; all else is round and soft
float body = vSort == 2 ? 1.0 - smoothstep(0.55, 0.62, max(abs(vQ.x) * 1.15, abs(vQ.y * 0.8 + vQ.x * 0.45))) : vSort == 3 ? exp(-off * off * 3.2) * (1.0 - smoothstep(0.7, 1.0, off)) : 1.0 - smoothstep(0.45, 1.0, off);
diffuseColor = vec4(vHue.rgb, vHue.a * body);
if (diffuseColor.a < 0.004) discard;`)
    f = swap(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += vShine;')
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'eb-arena-floor-motes'
  return m
}
