// Woods on the far green hills (`ref-vibrant-arena-atmosphere`'s field day): clumps of round-crowned broadleaves and
// dark pointed firs, thick in the folds that the hills' own shader paints as woodland and in a few hedgerows across the
// meadows. One instanced mesh of cards that stand on the very hills that are drawn (read from that mesh), round the eye
// as they are, a hair nearer than the hill under them: a nearer hill hides them as it hides the hills behind it. Light,
// air and the day come from the hills' own uniform objects, so they are right at every hour with nothing to do a frame.
import * as THREE from 'three'
import { rng, WOODS, type Tier } from './rules.ts'

/** What the hills feature draws, as far as the woods need it. */
export interface Hills {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  /** rings out and steps round of its grid (its position attribute is (rings + 1) x (round + 1), near ring first) */
  readonly rings: number
  readonly round: number
  /** the first and last ring's distance (m) */
  readonly from: number
  readonly to: number
}

// ---- the hills' own woodland mask, the same numbers as theirs ----------------------------------------------------------
const smooth = (t: number): number => t * t * (3 - 2 * t)
function lattice(x: number, z: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1274126177)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function lumps(x: number, z: number, wide: number, seed: number): number {
  const u = x / wide + 512
  const v = z / wide + 512
  const i = Math.floor(u)
  const j = Math.floor(v)
  const a = smooth(u - i)
  const b = smooth(v - j)
  const low = lattice(i, j, seed) * (1 - a) + lattice(i + 1, j, seed) * a
  const high = lattice(i, j + 1, seed) * (1 - a) + lattice(i + 1, j + 1, seed) * a
  return low * (1 - b) + high * b
}
/** 0..1, woods above about 0.55: the hills paint woodland where this is over 0.5..0.64. */
export const woodAt = (x: number, z: number, seed: number): number => lumps(x, z, 150, seed + 31) * 0.7 + lumps(x, z, 46, seed + 37) * 0.3

/** The drawn hill's height (as drawn: y round the eye) at a ring share `fi` and a turn share `fj`, from its own grid. */
export function hillHeight(h: Hills, fi: number, fj: number): number {
  const pos = h.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const w = h.round + 1
  const gi = Math.min(h.rings - 1e-6, Math.max(0, fi * h.rings))
  const gj = Math.min(h.round - 1e-6, Math.max(0, fj * h.round))
  const i = Math.floor(gi)
  const j = Math.floor(gj)
  const u = gi - i
  const v = gj - j
  const p = i * w + j
  // the same two triangles the grid is cut into: (p, p+1, p+w) and (p+1, p+w+1, p+w)
  const y00 = pos.getY(p)
  const y01 = pos.getY(p + 1)
  const y10 = pos.getY(p + w)
  const y11 = pos.getY(p + w + 1)
  return u + v <= 1 ? y00 + (y01 - y00) * v + (y10 - y00) * u : y11 + (y10 - y11) * (1 - v) + (y01 - y11) * (1 - u)
}

export interface Planted {
  /** per clump: x, y (its foot, round the eye), z, how tall */
  readonly spot: Float32Array
  /** per clump: depth (as the hills' `behind`), firs share 0..1, a chance, how far off 0..1 */
  readonly kind: Float32Array
  readonly count: number
}

/** Where the clumps stand, the same every time for one hill mesh. */
export function plant(h: Hills, seed: number): Planted {
  const rnd = rng(seed * 7 + 3)
  const spot = new Float32Array(WOODS.most * 4)
  const kind = new Float32Array(WOODS.most * 4)
  const lnTo = Math.log(h.to / h.from)
  // (the hills' first ring is pulled far down out of sight: the woods begin past their second)
  const first = 1.15 / h.rings
  let n = 0
  // rows from just past the hills' foot (their first ring is pulled down out of sight) to most of the way out
  for (let row = 0; row < WOODS.rows && n < WOODS.most; row++) {
    const k = first + (0.88 - first) * (row + 0.5) / WOODS.rows
    const r0 = h.from * Math.exp(lnTo * k)
    const gap = WOODS.spacing * (1 + r0 * WOODS.spacingFar)
    const steps = Math.floor((Math.PI * 2 * r0) / gap)
    for (let s = 0; s < steps && n < WOODS.most; s++) {
      const a = ((s + rnd()) / steps) * Math.PI * 2
      const r = Math.max(h.from * Math.exp(lnTo * first), r0 * (1 + ((rnd() - 0.5) * lnTo) / WOODS.rows))
      const x = Math.sin(a) * r
      const z = Math.cos(a) * r
      const wood = woodAt(x, z, 5)
      // woods where the hills are woodland, a thin hedge now and then along the meadows
      const hedge = Math.abs(lumps(x, z, 90, 211) - 0.5) < 0.012 ? 0.6 : 0
      const want = Math.max(smoothStep(0.5, 0.62, wood), hedge * smoothStep(0.25, 0.4, wood))
      if (rnd() > want) continue
      const fi = Math.log(r / h.from) / lnTo
      const fj = (((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)
      const tall = (WOODS.tall + r * WOODS.tallFar) * (0.75 + 0.5 * rnd())
      const y = hillHeight(h, fi, fj) - tall * WOODS.sink
      spot.set([x, y, z, tall], n * 4)
      // a hair nearer than the hill it stands on (a quarter of one ring's step in depth), farther ones behind nearer
      const at = 0.9999 + (0.99998 - 0.9999) * fi - (0.25 * (0.99998 - 0.9999)) / h.rings
      kind.set([at, wood > 0.6 ? 0.25 + 0.6 * rnd() : 0.1 * rnd(), rnd(), fi], n * 4)
      n++
    }
  }
  // drawn in a shuffled order, so the share a lower tier draws is spread over all the woods
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    for (let c = 0; c < 4; c++) {
      const s = spot[i * 4 + c]
      spot[i * 4 + c] = spot[j * 4 + c]
      spot[j * 4 + c] = s
      const t = kind[i * 4 + c]
      kind[i * 4 + c] = kind[j * 4 + c]
      kind[j * 4 + c] = t
    }
  }
  return { spot: spot.slice(0, n * 4), kind: kind.slice(0, n * 4), count: n }
}

function smoothStep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const VERTEX = /* glsl */ `
attribute vec4 aSpot; // x, y, z (round the eye), tall
attribute vec4 aKind; // depth, firs, chance, far
varying vec2 vUv;
varying vec3 vWay;
flat varying vec3 vKind;
uniform vec3 uSun;
varying float vToward;
void main() {
  vUv = position.xy;
  vKind = aKind.yzw;
  vec3 out1 = normalize(vec3(aSpot.x, 0.0, aSpot.z));
  vec3 along = vec3(out1.z, 0.0, -out1.x);
  vToward = dot(along, uSun);
  vec3 p = aSpot.xyz + along * position.x * aSpot.w * ${WOODS.wide.toFixed(2)} * 0.5 + vec3(0.0, position.y * aSpot.w, 0.0);
  vWay = p;
  vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
  c.z = c.w * aKind.x;
  gl_Position = c;
}`

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWay;
flat varying vec3 vKind;
varying float vToward;
uniform vec3 uSun, uHorizon, uMid, uZenith, uGlow;
uniform vec3 uFog;
uniform float uLight, uDay;
vec3 lin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
float chance(float n) { return fract(sin(n * 12.9898 + vKind.y * 78.233) * 43758.5453); }
void main() {
  // a clump: five crowns side by side, round ones and pointed firs, the middle ones tallest
  vec2 p = vec2(vUv.x, vUv.y);
  float top = -1.0;
  vec3 n = vec3(0.0, 0.0, 0.001);
  for (int i = 0; i < 5; i++) {
    float f = float(i);
    float x = (f + 0.5) / 5.0 * 1.7 - 0.85 + (chance(f) - 0.5) * 0.22;
    float h = (0.62 + 0.38 * chance(f + 5.0)) * (1.0 - 0.45 * x * x);
    bool fir = chance(f + 11.0) < vKind.x;
    if (fir) {
      // a cone with ragged tiers
      float w = (h - p.y) * 0.34 * (0.9 + 0.2 * step(0.5, fract(p.y * 7.0 + chance(f + 2.0))));
      float d = w - abs(p.x - x);
      if (d > 0.0 && p.y > 0.0) {
        float k = clamp(d / 0.12, 0.0, 1.0);
        n += vec3((p.x - x) * 2.2, 0.55, k) * k;
        top = max(top, k);
      }
    } else {
      float r = h * 0.42;
      vec2 q = (p - vec2(x, h - r)) / vec2(r * 1.05, r);
      // a lumpy edge: leaves in bunches
      float ang = atan(q.y, q.x);
      float lump = 1.0 + 0.09 * sin(ang * 7.0 + f * 3.1) + 0.05 * sin(ang * 13.0 + f);
      float in1 = lump - dot(q, q);
      // and a trunk's dark under-side down to the hill
      if (in1 > 0.0) {
        n += vec3(q, sqrt(in1)) * in1;
        top = max(top, sqrt(in1));
      } else if (abs(p.x - x) < r * 0.85 && p.y < h - r) {
        n += vec3(0.0, -0.4, 0.2) * 0.3;
        top = max(top, 0.2);
      }
    }
  }
  if (top < 0.02) discard;
  n = normalize(n);
  float far = vKind.z;
  // leaves: dark green, firs darker and bluer, lit on the sun's side and from above, dark in the hollows between crowns
  vec3 leaf = mix(lin(vec3(0.26, 0.42, 0.17)), lin(vec3(0.17, 0.3, 0.19)), vKind.x);
  leaf *= 0.85 + 0.3 * chance(19.0);
  float sun = clamp(0.5 + 0.5 * (n.x * vToward + n.y * uSun.y * 0.8 + n.z * 0.35), 0.0, 1.0);
  float hollow = smoothstep(0.0, 0.55, top) * 0.55 + 0.45;
  vec3 fill = lin(mix(uMid, uZenith, 0.3)) * 0.24 + lin(uHorizon) * 0.36;
  vec3 col = leaf * (fill + lin(uGlow) * sun * mix(0.12, 0.78, uDay)) * hollow * uLight;
  // the same air as the hill under it, a little more for the farthest
  vec3 d = normalize(vWay);
  vec3 air = mix(lin(mix(uHorizon, uMid, 0.2)) * uLight, uFog, smoothstep(0.02, -0.04, d.y));
  col = mix(col, air, 0.08 + 0.7 * smoothstep(0.08, 1.0, far));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** The woods, as one instanced mesh; null when there are no hills to stand on. */
export class Woods {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly count: number
  readonly hills: Hills

  constructor(hills: Hills, seed: number) {
    this.hills = hills
    const { spot, kind, count } = plant(hills, seed)
    this.count = count
    const card = new THREE.InstancedBufferGeometry()
    card.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
    card.setIndex([0, 1, 2, 0, 2, 3])
    card.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spot, 4))
    card.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 4))
    card.instanceCount = count
    const u = hills.mesh.material.uniforms
    this.mesh = new THREE.Mesh(card, new THREE.ShaderMaterial({
      name: 'aad-woods',
      // the hills' own objects: one light, one air, one day for both
      uniforms: { uSun: u.uSun, uHorizon: u.uHorizon, uMid: u.uMid, uZenith: u.uZenith, uGlow: u.uGlow, uLight: u.uLight, uFog: u.uFog, uDay: u.uDay },
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
    }))
    this.mesh.name = 'aad-woods'
    // after the hills, which they stand on and which must be in the depth first
    this.mesh.renderOrder = 0.62
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.raycast = () => undefined
  }

  /** The share of the clumps a tier draws (no new program, no new buffer). */
  tier(t: Tier): void {
    this.mesh.geometry.instanceCount = Math.max(1, Math.round(this.count * WOODS.share[t]))
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

/** The field day's hills in a scene, if they are there: the mesh, and its grid from its size. */
export function findHills(scene: THREE.Object3D, from: number, to: number, rings: readonly number[], rounds: readonly number[]): Hills | null {
  let found: Hills | null = null
  scene.traverse((o) => {
    const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    if (found || !m.isMesh || (m.material as THREE.Material | undefined)?.name !== 'vibrant-hills') return
    const count = m.geometry.getAttribute('position')?.count ?? 0
    for (let i = 0; i < rings.length; i++) {
      if ((rings[i] + 1) * (rounds[i] + 1) === count) found = { mesh: m, rings: rings[i], round: rounds[i], from, to }
    }
  })
  return found
}
