// The shaders that take the place of ref-vibrant-arena-atmosphere's (impacts.ts there): same corners, same clock, same
// draw calls. The front is dust and torn soil in the scene's own light; the element only burns in its thin edge.
import { FLOW_GLSL } from '../../game/element-glsl.ts'
import { DRESS, IMPACT, ORDER } from '../ref-vibrant-arena-atmosphere/rules.ts'
import { BROKEN, GROUND, type Broken } from './rules.ts'

const f = (n: number): string => n.toFixed(4)
/** A faction's colour by its number in the pool. */
const pick = (name: string, of: keyof Broken): string => `vec3 ${name}(float k) { return ${ORDER.slice(0, 3)
  .map((id, i) => `k < ${i}.5 ? vec3(${BROKEN[id][of].map(f).join(', ')}) : `).join('')}vec3(${BROKEN[ORDER[3]][of].map(f).join(', ')}); }\n`

const LIGHT = /* glsl */ `
uniform vec3 uSunTo, uSunLight, uSkyLight, uLowLight;
varying float vGlow;
vec3 litBy(vec3 n) { return (uSunLight * max(dot(n, uSunTo), 0.0) + mix(uLowLight, uSkyLight, 0.5 + 0.5 * n.y)) * 0.3183; }
`
const GLOW = /* glsl */ `vGlow = clamp(sqrt(dot(litBy(vec3(0.0, 1.0, 0.0)), vec3(0.2126, 0.7152, 0.0722)) / ${f(GROUND.noon)}), ${f(GROUND.least)}, 1.0);`

export const RING_VERTEX = /* glsl */ `
attribute vec4 aAt; // middle, radius
attribute vec4 aHow; // slope to x, slope to z, born, faction + chance
uniform float uNow;
varying vec4 vP; // -1..1 over the disc, then metres
varying vec3 vHow; // age 0-1, faction, chance
varying vec3 vDay;
${LIGHT}
void main() {
  float age = (uNow - aHow.z) / ${f(IMPACT.ring)};
  vec2 at = position.xz * aAt.w;
  vP = vec4(position.xz, at);
  vHow = vec3(age, floor(aHow.w), fract(aHow.w));
  vDay = litBy(normalize(vec3(-aHow.x, 1.0, -aHow.y)));
  ${GLOW}
  vec3 p = vec3(aAt.x + at.x, aAt.y + at.x * aHow.x + at.y * aHow.y + 0.05, aAt.z + at.y);
  gl_Position = age < 0.0 || age >= 1.0 || aAt.w <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

export const RING_FRAGMENT = /* glsl */ `
uniform float uCalm;
varying vec4 vP;
varying vec3 vHow;
varying vec3 vDay;
varying float vGlow;
${FLOW_GLSL}
${pick('dustOf', 'dust')}${pick('soilOf', 'soil')}${pick('lightOf', 'light')}
void main() {
  float age = clamp(vHow.x, 0.0, 1.0), k = vHow.y, c = vHow.z;
  float r = length(vP.xy);
  if (r > 1.0) discard;
  float turn = atan(vP.y, vP.x) * 0.1591549;
  // (in metres, so a wide one is not a small one blown up)
  vec4 big = ebNoise(vP.zw * 0.13 + c * 5.0), fine = ebNoise(vP.zw * 0.41 - c * 3.0);
  float ran = mix(0.26 + 0.64 * (1.0 - pow(1.0 - age, 3.5)), 0.84, uCalm);
  float edge = ran + (big.r - 0.5) * 0.2 + (fine.g - 0.5) * 0.09;
  float mark = 0.0;
  if (k < 0.5) {
    // tongues lick back from the edge
    mark = smoothstep(0.6, 0.85, fine.r) * smoothstep(ran - 0.26, ran, r) * 0.8;
  } else if (k < 1.5) {
    // a second ripple follows the first
    mark = exp(-abs(r - edge * 0.7) * 46.0) * 0.55;
  } else if (k < 2.5) {
    // the ground splits: a few cracks from the middle outward, none of them straight
    float at = abs(fract(turn * 7.0 + c + (big.g - 0.5) * 1.1) - 0.5) * r;
    mark = (1.0 - smoothstep(0.004, 0.022, at)) * smoothstep(0.1, 0.22, r) * 0.75;
  } else {
    // three arms of wind wind in to the middle
    float arm = fract(turn * 3.0 - r * 1.3 + age * 1.4 * (1.0 - uCalm) + c);
    mark = (1.0 - smoothstep(0.0, 0.07, abs(arm - 0.5))) * smoothstep(0.12, 0.5, r) * 0.45 * fine.a;
  }
  // (the edge softens as it runs out)
  float in1 = 1.0 - smoothstep(edge - mix(0.03, 0.22, age), edge + 0.01, r);
  float left = 1.0 - smoothstep(0.35, 1.0, age), quick = 1.0 - smoothstep(0.08, 0.62, age);
  // what the front throws up hangs right behind it, in clumps
  float behind = max(edge - r, 0.0);
  float dust = in1 * exp(-behind * mix(4.5, 7.5, age)) * smoothstep(0.0, 0.42, fine.r * 0.6 + big.g * 0.4 - 0.22 - 0.34 * age) * left * ${f(GROUND.dust)};
  float soil = in1 * smoothstep(0.0, 0.2, fine.g * 0.65 + big.r * 0.35 + 0.16 * (1.0 - r) - 0.52 - 0.12 * age) * left * ${f(GROUND.soil)};
  float thin = mix(0.05, 0.016, age);
  float line = (1.0 - smoothstep(0.0, thin, abs(r - edge))) * smoothstep(0.42, 0.72, fine.b * 0.5 + big.g * 0.7);
  float flash = (1.0 - smoothstep(0.0, 0.34, r)) * exp(-age * 16.0);
  float lit = clamp((line + mark * in1) * quick + flash, 0.0, 1.0) * ${f(GROUND.light)};
  // soil, dust over it, light on top
  vec3 own = vDay * (0.82 + 0.36 * fine.a);
  vec4 col = vec4(soilOf(k) * own * soil, soil);
  col = vec4(dustOf(k) * own * dust, dust) + col * (1.0 - dust);
  col = vec4(lightOf(k) * vGlow * lit, lit * 0.7) + col * (1.0 - lit * 0.7);
  gl_FragColor = col * (1.0 - smoothstep(0.93, 1.0, r));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export const PIECE_VERTEX = /* glsl */ `
attribute vec4 aFrom; // where from, born
attribute vec4 aWay; // its speed, the floor's height
attribute vec4 aSort; // size, faction, chance, 1 = a spark
uniform float uNow;
varying vec3 vN, vO, vEye;
varying vec4 vSort; // age, faction, chance, spark
${LIGHT}
vec3 turned(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  float t = uNow - aFrom.w, age = t / ${f(IMPACT.debris)}, g = 15.0;
  // up and down once, a low hop, then it lies
  float up = max(aFrom.y - aWay.w, 0.0), lands = (aWay.y + sqrt(aWay.y * aWay.y + 2.0 * g * up)) / g;
  float hop = 0.3 * lands, was = min(t, lands), on = clamp(t - lands, 0.0, hop);
  float y = aFrom.y + aWay.y * was - 0.5 * g * was * was + on * (0.5 * g * hop) - 0.5 * g * on * on;
  vec3 at = vec3(aFrom.x + aWay.x * (was + on * 0.4), y, aFrom.z + aWay.z * (was + on * 0.4));
  float size = aSort.x * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.62, 1.0, age));
  // (one that flies past the lens would fill the picture)
  size *= smoothstep(${f(GROUND.lens[0])}, ${f(GROUND.lens[1])}, distance(cameraPosition, at));
  float c = aSort.z, k = aSort.y, spin = (was + on * 0.4) * (5.0 + 9.0 * c) + c * 40.0;
  vec3 axis = normalize(vec3(c - 0.5, 0.35, fract(c * 7.3) - 0.5));
  // no two of the same build; a shard of ice is long
  vec3 build = k > 0.5 && k < 1.5 ? vec3(0.58, ${f(DRESS.tide.long)}, 0.62) : vec3(0.8 + 0.4 * fract(c * 3.7), 0.62 + 0.4 * fract(c * 5.9), 0.8 + 0.4 * fract(c * 9.1));
  vN = turned(normalize(normal / build), axis, spin);
  vO = position;
  vSort = vec4(clamp(age, 0.0, 1.0), k, c, aSort.w);
  ${GLOW}
  at.y = max(at.y, aWay.w + size * 0.4);
  vec3 p = at + turned(position * build, axis, spin) * size;
  vEye = cameraPosition - p;
  gl_Position = t < 0.0 || age >= 1.0 || size <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

export const PIECE_FRAGMENT = /* glsl */ `
varying vec3 vN, vO, vEye;
varying vec4 vSort;
${LIGHT}
${FLOW_GLSL}
${pick('rockOf', 'rock')}${pick('seamOf', 'seam')}
void main() {
  float k = vSort.y, c = vSort.z;
  // grain from two sides of the piece: no face of it is one flat colour
  vec4 a = ebNoise(vO.xy * 0.16 + c), b = ebNoise(vO.zy * 0.16 + c * 2.0 + 0.4);
  float grain = 0.5 * (a.r + b.g);
  vec3 n = normalize(normalize(vN) + 0.5 * (vec3(a.r, a.g, b.r) - 0.5));
  float ice = step(0.5, k) * step(k, 1.5);
  vec3 col = rockOf(k) * mix(0.5 + 0.95 * grain, 0.8 + 0.4 * grain, ice) * litBy(n);
  float rim = 1.0 - abs(dot(n, normalize(vEye)));
  col += ice * uSkyLight * 0.12 * rim * rim;
  // the element glows in the cracks for as long as the piece is hot; a spark is all light
  float hot = 1.0 - smoothstep(0.1, 0.75, vSort.x);
  float seam = smoothstep(0.78, 0.98, max(a.b * a.a, b.b * b.a) * 1.5) * (k < 0.5 ? 0.6 : 0.14);
  col += seamOf(k) * mix(seam * vGlow, 0.35 + 0.65 * vGlow, vSort.w) * hot;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
