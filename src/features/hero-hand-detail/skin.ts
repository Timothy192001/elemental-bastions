// The skin of the hands: knuckles with their folds, tendons on the back, a warm palm with its lines, blood in the fingertips.
// Painted by the skin's own material from where a point lies on the body at rest, so it needs no texture, no draw call and
// no change to a shape. The layer is put over whatever the material already does, and taken off again.
import * as THREE from 'three'
import { FINGERS } from '../../game/hand-pose.ts'
import type { P3 } from '../../game/gear-shape.ts'

/** Metres and shares; what the light does with them is in the shader. */
export const SKIN = {
  /** out along the arm from here on (m from the middle of the body) */
  from: 0.66,
  /** reach of a knuckle, and of a tendon to either side */
  knuckle: 0.0105,
  tendon: 0.0027,
  /** how much of each shows */
  strength: 1,
} as const

/** The left hand at rest, in the body's bind pose; the right one is its mirror image. */
export interface HandMap {
  /** for each finger its three joints and its tip, the first finger first, the thumb last */
  joints: P3[]
  wrist: P3
  /** out of the palm, and from the little finger to the first (unit vectors) */
  palm: P3
  across: P3
}

const v = (p: P3): THREE.Vector3 => new THREE.Vector3(...p)

/** From the joints of a body (`joints` by bone name), or null when a finger is missing. */
export function mapHand(joints: ReadonlyMap<string, P3>): HandMap | null {
  const out: P3[] = []
  for (const name of [...FINGERS, 'thumb']) {
    const line = [1, 2, 3].map((i) => joints.get(`${name}_0${i}_l`))
    const tip = joints.get(`${name}_04_leaf_l`) ?? joints.get(`${name}_04_l`)
    const [, b, c] = line
    if (line.some((p) => !p) || !b || !c) return null
    // (without an end bone the last segment is a little shorter than the one before it)
    out.push(...(line as P3[]), tip ?? [c[0] + (c[0] - b[0]) * 0.85, c[1] + (c[1] - b[1]) * 0.85, c[2] + (c[2] - b[2]) * 0.85])
  }
  const wrist = joints.get('hand_l')
  if (!wrist) return null
  const w = v(wrist)
  const mid = new THREE.Vector3()
  for (let i = 0; i < 4; i++) mid.addScaledVector(v(out[i * 4]), 0.25)
  const along = mid.sub(w).normalize()
  const across = v(out[0]).sub(v(out[12]))
  across.addScaledVector(along, -across.dot(along)).normalize()
  const palm = new THREE.Vector3().crossVectors(along, across).normalize()
  if (palm.dot(v(out[18]).sub(w)) < 0) palm.negate()
  return { joints: out, wrist, palm: palm.toArray(), across: across.toArray() }
}

const n = (x: number): string => x.toFixed(5)

const PARS = /* glsl */ `
varying vec3 vHandP;
varying vec3 vHandN;
`
const FRAG_PARS = /* glsl */ `
${PARS}
uniform vec3 uHandJ[20];
uniform vec3 uHandW;
uniform vec3 uHandPalm;
uniform vec3 uHandAcross;
uniform vec2 uHandK; // how much of it shows, how tight the fist is
float ebHandH = 0.0;
float ebHandRough = 0.0;
// a line of this width where x is 0
float ebLine(float x, float w) { return exp(-x * x / (w * w)); }
vec3 ebHandSkin(vec3 col) {
  // both hands are read as the left one
  vec3 p = vec3(abs(vHandP.x), vHandP.yz);
  vec3 nor = normalize(vec3(vHandN.x * sign(vHandP.x), vHandN.yz));
  float inHand = smoothstep(${n(SKIN.from)}, ${n(SKIN.from + 0.03)}, p.x) * uHandK.x;
  if (inHand <= 0.0 || distance(p, uHandW) > 0.3) return col;
  float face = dot(nor, uHandPalm);
  float palm = smoothstep(-0.05, 0.55, face);
  float back = smoothstep(0.05, 0.6, -face);
  float knuckle = 0.0, fold = 0.0, crease = 0.0, tendon = 0.0, tip = 0.0, big = 0.0;
  for (int i = 0; i < 5; i++) {
    vec3 a = uHandJ[i * 4];
    vec3 dir = normalize(uHandJ[i * 4 + 1] - a);
    if (i < 4) {
      // the knuckle at the root of the finger, and the tendon that runs to it over the back of the hand
      vec3 q = p - a;
      q -= uHandPalm * dot(q, uHandPalm);
      big = max(big, exp(-dot(q, q) / ${n(SKIN.knuckle ** 2)}));
      vec3 from = uHandW + (a - uHandW) * 0.22;
      vec3 run = a - from;
      float t = clamp(dot(p - from, run) / dot(run, run), 0.0, 1.0);
      vec3 off = p - (from + run * t);
      off -= uHandPalm * dot(off, uHandPalm);
      tendon = max(tendon, exp(-dot(off, off) / ${n(SKIN.tendon ** 2)}) * smoothstep(0.0, 0.3, t) * (1.0 - 0.75 * smoothstep(0.82, 1.0, t)));
    }
    for (int k = 1; k < 3; k++) {
      vec3 j = uHandJ[i * 4 + k];
      vec3 d = normalize(uHandJ[i * 4 + k + 1] - uHandJ[i * 4 + k - 1]);
      vec3 q = p - j;
      float s = dot(q, d);
      float side = dot(q, uHandAcross);
      float here = 1.0 - smoothstep(0.011, 0.0155, length(q));
      float size = k == 1 ? 1.0 : 0.6;
      knuckle = max(knuckle, here * size * exp(-s * s / 0.00006));
      // three folds that bow round the joint
      float bow = s + side * side * (s > 0.0 ? 22.0 : -22.0);
      fold = max(fold, here * size * max(ebLine(bow, 0.0007), 0.75 * max(ebLine(bow - 0.0031, 0.0007), ebLine(bow + 0.0031, 0.0007))));
      crease = max(crease, here * ebLine(s + (k == 1 ? 0.0 : 0.001), 0.0009));
    }
    vec3 e = p - mix(uHandJ[i * 4 + 2], uHandJ[i * 4 + 3], 0.75);
    tip = max(tip, 1.0 - smoothstep(0.008, 0.0165, length(e)));
  }
  // the palm: u from the wrist (0) to the fingers (1), w from the first finger's side (0) to the little one's (1)
  vec3 mid = (uHandJ[0] + uHandJ[12]) * 0.5;
  vec3 up = mid - uHandW;
  up -= uHandAcross * dot(up, uHandAcross);
  float u = dot(p - uHandW, up) / dot(up, up);
  float w = 0.5 - dot(p - mid, uHandAcross) / max(0.001, dot(uHandJ[0] - uHandJ[12], uHandAcross));
  float inPalm = smoothstep(0.12, 0.3, u) * (1.0 - smoothstep(0.98, 1.06, u)) * smoothstep(-0.35, -0.1, w) * (1.0 - smoothstep(1.15, 1.35, w));
  float lines = ebLine(u - (0.94 - 0.2 * w * w - 0.02 * sin(w * 5.0)), 0.012) * smoothstep(0.1, 0.3, w);
  lines = max(lines, ebLine(u - (0.8 - 0.3 * w), 0.011) * (1.0 - smoothstep(0.75, 1.0, w)));
  lines = max(lines, ebLine(length(vec2((u - 0.42) * 1.15, w + 0.12)) - 0.44, 0.012) * step(0.1, u) * smoothstep(-0.05, 0.05, w));
  lines *= inPalm;

  float tight = uHandK.y;
  float joint = max(knuckle, big) * back;
  // blood under the skin: the palm, its heel and the tips; over the knuckles too, until the fist drives it out
  float warm = max(palm * 0.55, tip * (0.6 + 0.4 * palm));
  col *= mix(vec3(1.0), vec3(1.13, 0.88, 0.8), warm * inHand);
  col *= mix(vec3(1.0), mix(vec3(1.0, 0.74, 0.68), vec3(1.12, 1.03, 0.94), tight), joint * 0.85 * inHand);
  float dark = max(fold * back * 0.6 * (1.0 - 0.7 * tight), max(crease * 0.65, lines * 0.5) * palm);
  col *= mix(vec3(1.0), vec3(0.62, 0.46, 0.42), dark * inHand);
  float cord = tendon * back * (0.55 + 0.45 * tight);
  // (between the cords the skin sinks in, and is a little cooler)
  float sunk = back * (1.0 - tendon) * smoothstep(0.3, 0.6, u) * (1.0 - smoothstep(0.85, 1.0, u));
  col *= 1.0 + (0.07 * cord - 0.07 * sunk) * inHand;
  ebHandH = inHand * (0.0022 * big * back * (0.6 + 0.8 * tight) + 0.0009 * knuckle * back + 0.0017 * cord - 0.0007 * dark);
  ebHandRough = inHand * (0.1 * joint + 0.06 * dark - 0.05 * tip);
  return col;
}
// the height above as a bump, the way three.js does it with a picture; gone where it would only glitter
vec3 ebHandBump(vec3 nv) {
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  float px = max(length(dx), length(dy));
  vec2 dh = vec2(dFdx(ebHandH), dFdy(ebHandH)) * (1.0 - smoothstep(0.0012, 0.0035, px));
  vec3 r1 = cross(dy, nv), r2 = cross(nv, dx);
  float det = dot(dx, r1) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * nv - g + nv * 1e-12);
}
`

const put = (src: string, at: string, more: string): string => {
  const line = `#include <${at}>`
  if (!src.includes(line)) throw new Error(`the skin's shader has no ${at}`)
  return src.replace(line, `${line}\n${more}`)
}

// Three.js keeps a material's programs with the uniforms they were first given and finds them again by their key: a layer
// that is put on a second time has to come with the same ones, or nothing it says would be heard.
const KEPT = new WeakMap<THREE.Material, ReturnType<typeof uniformsOf>>()
const uniformsOf = (map: HandMap) => ({
  uHandJ: { value: map.joints.map(v) }, uHandW: { value: v(map.wrist) }, uHandPalm: { value: v(map.palm) }, uHandAcross: { value: v(map.across) }, uHandK: { value: new THREE.Vector2() },
})

/** The layer on one skin material. */
export class HandSkin {
  /** x: how much of it shows; y: how tight the fist is */
  readonly k: THREE.Vector2
  private readonly compile: THREE.Material['onBeforeCompile']
  private readonly key: THREE.Material['customProgramCacheKey']
  private readonly mine: THREE.Material['onBeforeCompile']
  private readonly myKey: THREE.Material['customProgramCacheKey']
  // (whether they were this very object's, to leave nothing behind)
  private readonly own: readonly [boolean, boolean]

  constructor(readonly mat: THREE.Material, map: HandMap) {
    const before = (this.compile = mat.onBeforeCompile)
    const key = (this.key = mat.customProgramCacheKey)
    this.own = [Object.hasOwn(mat, 'onBeforeCompile'), Object.hasOwn(mat, 'customProgramCacheKey')]
    const uniforms = KEPT.get(mat) ?? uniformsOf(map)
    KEPT.set(mat, uniforms)
    this.k = uniforms.uHandK.value.set(SKIN.strength, 0)
    // (its key as it is now: three.js's own answer is the text of `onBeforeCompile`, which is about to be this one)
    const was = key.call(mat)
    mat.onBeforeCompile = this.mine = (sh, r) => {
      before.call(mat, sh, r)
      Object.assign(sh.uniforms, uniforms)
      sh.vertexShader = PARS + put(sh.vertexShader, 'begin_vertex', 'vHandP = position;\nvHandN = normal;')
      let frag = put(sh.fragmentShader, 'color_fragment', 'diffuseColor.rgb = ebHandSkin(diffuseColor.rgb);')
      frag = put(frag, 'roughnessmap_fragment', 'roughnessFactor = clamp(roughnessFactor + ebHandRough, 0.04, 1.0);')
      frag = put(frag, 'normal_fragment_maps', 'normal = ebHandBump(normal);')
      sh.fragmentShader = put(frag, 'common', FRAG_PARS)
    }
    mat.customProgramCacheKey = this.myKey = () => `${was}|hero-hands`
    mat.needsUpdate = true
  }

  dispose(): void {
    const { mat } = this
    this.k.x = 0
    // (somebody may have put a layer over this one since: then it stays under theirs and shows nothing)
    if (mat.onBeforeCompile !== this.mine || mat.customProgramCacheKey !== this.myKey) return
    if (this.own[0]) mat.onBeforeCompile = this.compile
    else delete (mat as Partial<THREE.Material>).onBeforeCompile
    if (this.own[1]) mat.customProgramCacheKey = this.key
    else delete (mat as Partial<THREE.Material>).customProgramCacheKey
    mat.needsUpdate = true
  }
}
