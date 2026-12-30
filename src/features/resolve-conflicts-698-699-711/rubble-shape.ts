// How a chip of rock is broken, and what its faces look like: text put into the shader of the pieces that fly off a blow
// (`src/features/combat-hit-sparks-debris/mesh.ts`), and the die they are cut from. Rock only; the other kinds keep theirs.
import * as THREE from 'three'
import { ICE, KINDS, ROCK } from '../combat-hit-sparks-debris/rules.ts'

export const RUBBLE = {
  /** flat faces split off each stone */
  cuts: 8,
  /** how far from its middle a stone is split, as a share of its half width: nearest and furthest */
  near: 0.34,
  far: 0.72,
  /** most of what flies is crumbs: a stone's size as a share of the piece's own, smallest and largest */
  size: [0.5, 1.2],
  /** how flat the flattest flake is, and how long the longest splinter */
  flat: 0.62,
  long: 1.3,
} as const

/** Half the height a rock comes to rest at, as a share of its size (the pool's own). */
const HALF = Math.min(...KINDS[ROCK].shape)

const n = (v: number): string => v.toFixed(3)

/** What the shader says now, and what it says instead. Each must be found once, or nothing is changed. */
export const VERTEX: readonly (readonly [string, string])[] = [
  ['void main() {', /* glsl */ `
attribute vec3 aMate; // the die's corner at the other end of the edge this one is the middle of, or itself
varying vec3 vBit; // where on the stone, in its half widths
varying float vSplit; // 1 on a face that was split off, 0 on the old weathered skin
float ebLess = 0.0; // how much lower than a whole piece the stone lies
vec3 ebAny(float s) {
  return fract(sin(vec3(s, s + 1.7, s + 4.1)) * vec3(4375.5, 2741.3, 3917.9));
}
/** A ball with flat faces split off it, each stone its own. A corner goes the same way for all the faces it belongs to. */
vec3 ebBroken(vec3 p, float seed) {
  float most = 0.0;
  for (int i = 0; i < ${RUBBLE.cuts}; i++) {
    vec3 r = ebAny(seed * 61.0 + float(i) * 7.3);
    float up = r.x * 2.0 - 1.0;
    float a = r.y * 6.2832;
    vec3 way = vec3(vec2(cos(a), sin(a)) * sqrt(1.0 - up * up), up);
    float over = dot(p, way) - mix(${n(RUBBLE.near)}, ${n(RUBBLE.far)}, r.z);
    if (over > 0.0) p -= way * over;
    most = max(most, over);
  }
  vSplit = smoothstep(0.0, 0.05, most);
  vec3 s = ebAny(seed * 97.0 + 3.0);
  p.y *= mix(${n(RUBBLE.flat)}, 1.0, s.x);
  p.x *= mix(1.0, ${n(RUBBLE.long)}, s.y * s.y);
  float size = mix(${n(RUBBLE.size[0])}, ${n(RUBBLE.size[1])}, s.z * s.z);
  ebLess = max(0.0, 1.0 - size * 0.8);
  return p * size;
}
vec3 ebChip(vec3 p) { return p * (0.74 + 0.42 * fract(sin(dot(p, vec3(12.9, 78.2, 37.7)) + aLook.y * 43.0) * 4375.5)); }
void main() {
  vSplit = 0.0;`],
  ['vec3 p = position;', 'vec3 p = 0.5 * (position + aMate);'],
  // (ice is chipped at the corners of the die alone, as it was)
  [`if (kind == ${ROCK}.0 || kind == ${ICE}.0) p *= 0.74 + 0.42 * fract(sin(dot(p, vec3(12.9, 78.2, 37.7)) + aLook.y * 43.0) * 4375.5);`,
    `if (kind == ${ROCK}.0) p = ebBroken(normalize(p), aLook.y);
  else if (kind == ${ICE}.0) p = 0.5 * (ebChip(position) + ebChip(aMate));`],
  ['(mat3(m) * position)', '(mat3(m) * 0.5 * (position + aMate))'],
  ['mat4 m = modelMatrix * instanceMatrix;', 'vBit = p;\n  mat4 m = modelMatrix * instanceMatrix;'],
  // (the pool lays a piece down by its whole half height: a crumb would hang over the ground)
  ['vec4 v = viewMatrix * w;', `w.y -= ebLess * ${n(HALF)} * length(m[0].xyz);\n  vec4 v = viewMatrix * w;`],
]

export const FRAGMENT: readonly (readonly [string, string])[] = [
  ['void main() {', /* glsl */ `
varying vec3 vBit;
varying float vSplit;
float ebDot(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 4375.5); }
float ebGrain(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(ebDot(i), ebDot(i + e.yxx), f.x), mix(ebDot(i + e.xyx), ebDot(i + e.yyx), f.x), f.y),
    mix(mix(ebDot(i + e.xxy), ebDot(i + e.yxy), f.x), mix(ebDot(i + e.xyy), ebDot(i + e.yyy), f.x), f.y), f.z);
}
/** The stone's own colour there: blotches, and grain while a grain is wider than a pixel (finer would glitter). */
vec3 ebStone(vec3 c, float seed) {
  vec3 q = vBit * 2.6 + seed * 31.0;
  vec3 w = fwidth(vBit);
  float wide = max(w.x, max(w.y, w.z));
  float k = mix(0.5, ebGrain(q), 1.0 - smoothstep(0.12, 0.34, wide)) * 0.62
    + mix(0.5, ebGrain(q * 4.3), 1.0 - smoothstep(0.03, 0.08, wide)) * 0.38;
  // (the skin is stained by the earth it lay in, a fresh split is paler and cleaner)
  vec3 skin = c * mix(vec3(0.5, 0.44, 0.36), vec3(1.3, 1.2, 1.06), k);
  vec3 fresh = (c * 1.25 + vec3(0.05, 0.045, 0.036)) * mix(0.6, 1.4, k);
  return mix(skin, fresh, vSplit);
}
void main() {`],
  ['vec3 c = vTint.rgb;', `vec3 c = vTint.rgb;\n  if (kind == ${ROCK}.0) c = ebStone(c, vLook.y);`],
  // the edges of the old skin are worn round, those of a split are sharp
  ['vec3 sun = normalize(', `if (kind == ${ROCK}.0) n = normalize(n + normalize(vRound) * mix(0.5, 0.08, vSplit));\n    vec3 sun = normalize(`],
]

/** `text` with every change made, or null if one of its places is not there just once. */
export function changed(text: string, by: readonly (readonly [string, string])[]): string | null {
  let out = text
  for (const [was, now] of by) {
    if (text.split(was).length !== 2) return null
    out = out.replace(was, () => now)
  }
  return out
}

/** What a piece is made of: the die it was, each of its 20 sides in four, so that a rock has an outline where it is split. A
 *  corner is told by both ends of its edge: rock is a ball through them, everything else stays on the die's own flat sides. */
export function die(): THREE.BufferGeometry {
  const whole = new THREE.IcosahedronGeometry(1, 0).getAttribute('position').array
  const one: number[] = []
  const two: number[] = []
  const put = (side: number, a: number, b: number): void => {
    for (let i = 0; i < 3; i++) {
      one.push(whole[side + a * 3 + i])
      two.push(whole[side + b * 3 + i])
    }
  }
  for (let side = 0; side < whole.length; side += 9)
    for (const [a, b] of [[0, 0], [0, 1], [2, 0], [0, 1], [1, 1], [1, 2], [2, 0], [1, 2], [2, 2], [0, 1], [1, 2], [2, 0]]) put(side, a, b)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(one, 3))
  g.setAttribute('aMate', new THREE.Float32BufferAttribute(two, 3))
  return g
}
