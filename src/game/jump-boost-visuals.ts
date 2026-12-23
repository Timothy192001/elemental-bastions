/**
 * Draws the second jump's boost (a jet of flame, a twist of wind, a geyser; the rules are jump-boost.ts, Earth's rock is
 * pillar-visuals.ts) and the ribbons behind the hands and feet of the third jump's flip. Everything is made once and
 * compiled in the menu warm-up (two programs); no lights are added, and nothing is drawn while nobody jumps.
 */
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import { BOOST, RIBBON, boostFoot, boostLook, ribbonAlpha, ribbonWidth, type BoostLook, type BoostTier } from './jump-boost.ts'
import type { KitFx } from './kit-run.ts'
import { plumes } from './plumes.ts'
import { surfaceAt } from './terrain.ts'

const KIND = { flame: 0, core: 1, wind: 2, water: 3, flare: 4 } as const
const EL: Record<ElementId, number> = { fire: 0, air: 1, water: 2, earth: 3 }

const NOISE = /* glsl */ `
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // (tiles every \`w\` across: what goes round a column has no seam)
  float vn(vec2 p, float w) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = mod(i.x, w), b = mod(i.x + 1.0, w);
    return mix(mix(h21(vec2(a, i.y)), h21(vec2(b, i.y)), u.x), mix(h21(vec2(a, i.y + 1.0)), h21(vec2(b, i.y + 1.0)), u.x), u.y);
  }
  float fbm(vec2 p, float w) { return vn(p, w) * 0.55 + vn(p * 2.0 + vec2(0.0, 3.7), w * 2.0) * 0.3 + vn(p * 4.0 + vec2(0.0, 7.1), w * 4.0) * 0.15; }
`

const COLUMN_VERT = /* glsl */ `
  uniform float uKind; uniform float uT; uniform float uSeed;
  uniform vec4 uLook; // head (m), foot (m), girth, alpha
  uniform vec2 uBend; // how far the head is carried off (m)
  uniform float uFeet;
  attribute vec3 aRib; // wind: which ribbon, the side of it (-1, 1), its pitch (0 = a ring)
  varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying float vUp; varying vec3 vRib;
  ${NOISE}
  const float TAU = 6.2831853;
  void main() {
    vUv = uv; vRib = aRib;
    float v = uv.y, a = uv.x * TAU;
    float head = uLook.x, foot = uLook.y, wide = uLook.z;
    float y, r;
    vec3 n = vec3(cos(a), 0.0, sin(a));
    vec3 p;
    if (uKind > 3.5) {
      // the flare on the ground: a flat ring running out
      r = v * wide;
      p = vec3(n.x * r, 0.07, n.z * r);
      n = vec3(0.0, 1.0, 0.0);
    } else if (uKind > 2.5) {
      // the geyser: a skirt, a waist, and a crest that curls out over its own edge
      float lobes = sin(a * 5.0 + uSeed * 6.0) * 0.5 + sin(a * 3.0 - uT * 2.0 + uSeed) * 0.5;
      float s = min(1.0, v / 0.8), c = max(0.0, (v - 0.8) / 0.2);
      float twist = a + s * 1.5 - uT * 4.0;
      r = mix(0.98, 0.62, smoothstep(0.0, 0.3, s)) + 0.2 * smoothstep(0.5, 1.0, s);
      // (it surges: no side of it like the other, and it never holds still)
      r += (fbm(vec2(uv.x * 6.0 + 1.0, s * 1.6 - uT * 3.2 + uSeed), 6.0) - 0.5) * 0.52 * (0.25 + s);
      r += (sin(twist * 6.0) * 0.045 + sin(twist * 3.0 + 1.0) * 0.06) * (0.4 + s);
      y = head * s * (1.0 + 0.05 * lobes * s);
      float tall = 0.5 + 0.5 * sin(a + uSeed * 3.0); // one side of the crest breaks higher and further
      y += tall * 0.34 * s * s * min(1.0, head);
      r += sin(c * 1.9) * (0.36 + 0.24 * lobes + 0.3 * tall);
      y += (sin(c * 3.0) * 0.26 - c * c * 0.42) * (0.8 + 0.35 * lobes) * min(1.0, head);
      r *= wide;
      p = vec3(cos(a) * r, y, sin(a) * r);
      n = normalize(vec3(cos(a), 0.25 + 1.6 * c, sin(a)));
    } else if (uKind > 1.5) {
      // the wind: bands that climb as they go round, and rings that rise through them
      float id = aRib.x, ring = step(aRib.z, 0.001);
      float s = uv.x;
      float rise = mix(s, fract(id * 0.37 + uT * 1.7), ring);
      a = TAU * (s * mix(aRib.z, 1.0, ring) + id * 0.381966) + uT * 13.0 + rise * 1.2;
      y = mix(foot, head, rise);
      r = (0.42 + 0.62 * rise * rise + 0.1 * sin(id * 2.4 + rise * 5.0)) * wide * mix(1.0, 1.18, ring);
      float thick = mix(0.4 * sin(3.14159 * s), 0.12, ring);
      p = vec3(cos(a) * r, y + aRib.y * thick, sin(a) * r);
      n = vec3(cos(a), 0.0, sin(a));
      v = rise;
    } else {
      // the jet: broad where it leaves the ground, tongues at its head
      float core = uKind;
      y = mix(foot, head, v);
      r = mix(0.78, 0.4, smoothstep(0.0, 0.5, v)) + 0.16 * smoothstep(0.5, 0.85, v) - 0.4 * smoothstep(0.85, 1.0, v);
      r += (fbm(vec2(uv.x * 8.0, y * 1.7 - uT * 9.0 + uSeed), 8.0) - 0.5) * 0.42 * (0.35 + v);
      // (licks that lean out of the jet, each its own way)
      r += pow(max(0.0, sin(a * 4.0 + y * 2.2 - uT * 15.0 + uSeed)), 3.0) * 0.16 * (1.0 - core) * smoothstep(0.1, 0.6, v);
      r *= wide * mix(1.0, 0.4, core);
      p = vec3(cos(a) * r, y, sin(a) * r);
    }
    float up = clamp(p.y / max(0.4, uFeet), 0.0, 1.35);
    p.xz += uBend * up * up * step(uKind, 3.5);
    vUp = v; vN = n; vP = (modelMatrix * vec4(p, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`

const COLUMN_FRAG = /* glsl */ `
  uniform float uKind; uniform float uT; uniform float uSeed; uniform vec4 uLook; uniform float uLit; uniform float uEl; uniform float uLong;
  varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying float vUp; varying vec3 vRib;
  ${NOISE}
  void main() {
    vec3 eye = normalize(cameraPosition - vP);
    vec3 n = normalize(vN);
    float face = abs(dot(n, eye)); // 1 = the wall looks at us, 0 = its edge
    vec4 col;
    if (uKind > 3.5) {
      float q = vUv.y, age = uLook.x;
      float m = fbm(vec2(vUv.x * 12.0, q * 3.0 - uT * 4.0 + uSeed), 12.0);
      float band = smoothstep(0.25, 0.85, q + (m - 0.5) * 0.5) * (1.0 - smoothstep(0.86, 1.0, q + (m - 0.5) * 0.12));
      if (uEl < 0.5) {
        float mid = (1.0 - smoothstep(0.0, 0.8, q)) * (1.0 - age);
        float a = clamp(band * smoothstep(0.25, 0.65, m + 0.1) + mid, 0.0, 1.0) * uLook.w;
        col = vec4(mix(vec3(0.9, 0.13, 0.01), vec3(1.7, 1.0, 0.35), clamp(m * 0.8 + mid - age * 0.4, 0.0, 1.0)) * a, a * 0.3);
      } else if (uEl < 1.5) {
        float a = band * smoothstep(0.4, 0.62, m) * uLook.w * 0.7;
        col = vec4(vec3(0.93, 0.99, 0.98) * uLit * a, a * 0.5);
      } else {
        float foam = smoothstep(0.42, 0.7, m + band * 0.2);
        float a = band * mix(0.45, 1.0, foam) * uLook.w * 0.9;
        col = vec4(mix(vec3(0.12, 0.42, 0.62), vec3(0.95, 1.0, 1.02), foam) * uLit * a, a * 0.85);
      }
    } else if (uKind > 2.5) {
      // water: clear in the middle, bright at its edges, white where it breaks
      float c = max(0.0, (vUp - 0.8) / 0.2);
      float turn = vUv.x + min(1.0, vUp / 0.8) * 0.24 - uT * 0.6;
      float run = fbm(vec2(turn * 14.0, vUp * 3.2 * uLong - uT * 5.0 + uSeed), 14.0);
      float fine = fbm(vec2(turn * 26.0 + run * 2.0, vUp * 5.0 * uLong - uT * 9.0), 26.0);
      float lace = fbm(vec2(turn * 52.0 - run * 3.0, vUp * 13.0 * uLong - uT * 11.0), 52.0);
      float streak = smoothstep(0.56, 0.68, run * 0.6 + fine * 0.25 + (lace - 0.5) * 0.55 + 0.1);
      float foam = clamp(streak * 0.8 + smoothstep(0.12, 0.8, c + (run - 0.5) * 0.7) + (1.0 - smoothstep(0.0, 0.13, vUp + (run - 0.5) * 0.12)) * (0.25 + 1.1 * lace), 0.0, 1.0);
      float rim = pow(1.0 - face, 2.2);
      vec3 wav = normalize(n + vec3(run - 0.5, (fine - 0.5) * 0.7, 0.5 - run) * 1.3 + vec3(lace - 0.5, fine - 0.5, 0.5 - lace) * 0.9);
      float sheen = max(0.0, dot(wav, normalize(eye + vec3(0.45, 0.85, 0.3))));
      float glint = pow(sheen, 110.0) * 2.2 + pow(sheen, 14.0) * 0.12;
      vec3 body = mix(vec3(0.004, 0.07, 0.1), vec3(0.07, 0.36, 0.38), clamp(run * 0.75 + rim * 0.6, 0.0, 1.0));
      // (a tall one is tons of water: deeper, more broken, and its foot is lost in its own spray)
      float tall = step(1.01, uLong);
      body *= 1.0 - 0.45 * tall;
      foam = max(foam, tall * smoothstep(0.5, 0.78, lace * 0.6 + run * 0.5) * 0.75);
      vec3 rgb = mix(body, vec3(0.8, 0.85, 0.86) * (0.55 + 0.6 * lace), foam) * uLit + vec3(0.9, 1.0, 1.0) * glint * uLit;
      float a = mix(0.58 + 0.34 * rim, 0.94, foam);
      // the crest tears into drops at its rim
      a *= 1.0 - smoothstep(0.5, 0.72, c * 0.85 + (lace - 0.5) * 0.9 + (run - 0.5) * 0.5);
      a *= mix(1.0, smoothstep(0.0, 0.1, vUp + (lace - 0.5) * 0.12 + (run - 0.5) * 0.08), tall);
      a *= uLook.w;
      col = vec4(rgb * a, a);
    } else if (uKind > 1.5) {
      float s = vUv.x, ring = step(vRib.z, 0.001);
      // each band is a sheaf of fine lines, brightest at a head that runs along it
      float across = vRib.y;
      float m = vn(vec2(s * 9.0 - uT * 7.0 + vRib.x * 3.1, across * 1.5), 64.0);
      float lines = smoothstep(0.42, 0.8, vn(vec2(s * 5.0 - uT * 9.0 + vRib.x * 5.3, across * 5.0 + m * 1.2), 64.0));
      float soft = 1.0 - across * across;
      float run = fract(s * 1.0 - uT * 1.9 + vRib.x * 0.27);
      float a = soft * (0.14 + 0.7 * lines) * mix(0.35 + 0.65 * run * run, 0.55 * smoothstep(0.35, 0.6, m), ring);
      a *= smoothstep(0.0, 0.12, vUp) * (1.0 - smoothstep(0.78, 1.0, vUp)) * mix(smoothstep(0.0, 0.1, s) * (1.0 - smoothstep(0.88, 1.0, s)), 1.0, ring);
      a = clamp(a * 1.15, 0.0, 1.0) * uLook.w;
      col = vec4(mix(vec3(0.72, 0.79, 0.8), vec3(1.0, 1.03, 1.02), lines) * uLit * a, a * 0.62);
    } else {
      float v = vUp, core = uKind;
      float m = fbm(vec2(vUv.x * 10.0, v * 2.6 - uT * 6.5 + uSeed), 10.0);
      float soft = smoothstep(0.05, mix(0.75, 0.55, core), face);
      // eaten away toward its head, in tongues
      float eat = m + mix(0.4, 0.55, core) - v * mix(0.62, 0.85, core);
      float a = soft * smoothstep(0.28, 0.58, eat) * mix(1.0, smoothstep(0.0, 0.3, v + (m - 0.5) * 0.3), step(0.02, uLook.y));
      float hot = clamp((m - 0.42) * 2.6 + (1.0 - v) * 0.24 + (face - 0.72) * 0.8, 0.0, 1.0);
      vec3 outer = mix(vec3(0.40, 0.012, 0.004), mix(vec3(0.95, 0.15, 0.008), vec3(1.25, 0.46, 0.05), smoothstep(0.55, 1.0, hot)), smoothstep(0.1, 0.65, hot));
      vec3 inner = mix(vec3(1.25, 0.5, 0.06), vec3(1.5, 1.25, 0.7), smoothstep(0.25, 0.9, hot));
      a = clamp(a * mix(0.86, 0.8, core), 0.0, 1.0) * uLook.w;
      col = vec4(mix(outer, inner, core) * a, a * mix(0.88, 0.5, core));
    }
    if (max(col.a, max(col.r, col.b)) < 0.004) discard;
    gl_FragColor = col;
  }`

const RIBBON_VERT = /* glsl */ `
  attribute vec4 aT; // along 0..1, across -1..1, alpha, element
  varying vec4 vT;
  void main() { vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`

const RIBBON_FRAG = /* glsl */ `
  uniform float uTime; uniform float uLit;
  varying vec4 vT;
  ${NOISE}
  void main() {
    float u = vT.x, q = vT.y, el = vT.w;
    float m = vn(vec2(u * 14.0 - uTime * 5.0, q * 1.6 + el * 5.0), 64.0);
    float soft = 1.0 - q * q;
    float mid = 1.0 - smoothstep(0.0, 0.45, abs(q));
    float a = soft * vT.z;
    vec4 col;
    if (el < 0.5) { a *= 0.55 + 0.6 * m; col = vec4(mix(vec3(1.1, 0.2, 0.02), vec3(1.9, 1.25, 0.5), mid * (1.0 - u)) * a, a * 0.25); }
    else if (el < 1.5) { a *= 0.6 + 0.6 * smoothstep(0.3, 0.9, sin(q * 8.0 + m * 2.0) * 0.5 + 0.5); col = vec4(vec3(0.94, 1.03, 1.02) * uLit * a, a * 0.5); }
    else if (el < 2.5) { a *= 0.75 + 0.5 * m; col = vec4(mix(vec3(0.14, 0.52, 0.8), vec3(0.9, 1.0, 1.05), mid * m * 1.3) * uLit * a, a * 0.75); }
    else { a *= smoothstep(0.12, 0.6, m) * 1.15; col = vec4(mix(vec3(0.42, 0.30, 0.18), vec3(0.86, 0.68, 0.44), m) * uLit * a, a * 0.85); }
    if (max(col.a, max(col.r, col.b)) < 0.004) discard;
    gl_FragColor = col;
  }`

interface ColumnU {
  [k: string]: THREE.IUniform
  uKind: { value: number }
  uT: { value: number }
  uSeed: { value: number }
  uLook: { value: THREE.Vector4 }
  uBend: { value: THREE.Vector2 }
  uFeet: { value: number }
  uLit: { value: number }
  uEl: { value: number }
  /** how many times taller than a jump's a column of water is (its streaks keep their size) */
  uLong: { value: number }
}

function material(vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // the far wall of a column first, then the near one
    forceSinglePass: false,
    // premultiplied: one program both glows (flame) and hides (water)
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  })
}

/** A sheet `round` by `high` cells with only its uv: the shader says what it is. */
function sheet(round: number, high: number): THREE.BufferGeometry {
  const uv: number[] = []
  const at: number[] = []
  for (let j = 0; j <= high; j++) for (let i = 0; i <= round; i++) uv.push(i / round, j / high)
  for (let j = 0; j < high; j++) for (let i = 0; i < round; i++) {
    const k = j * (round + 1) + i
    at.push(k, k + 1, k + round + 1, k + 1, k + round + 2, k + round + 1)
  }
  return build(uv, new Array((uv.length / 2) * 3).fill(0), at)
}

/** Six bands that climb and three rings, in one mesh. */
function windBands(): THREE.BufferGeometry {
  const uv: number[] = []
  const rib: number[] = []
  const at: number[] = []
  const N = 56
  for (let b = 0; b < 9; b++) {
    const pitch = b < 6 ? 1.15 + (b % 3) * 0.3 : 0
    for (let i = 0; i <= N; i++) {
      for (const side of [-1, 1]) {
        uv.push(i / N, 0)
        rib.push(b, side, pitch)
      }
      if (i === N) continue
      const k = (b * (N + 1) + i) * 2
      at.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  return build(uv, rib, at)
}

function build(uv: number[], rib: number[], at: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((uv.length / 2) * 3), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2))
  g.setAttribute('aRib', new THREE.BufferAttribute(new Float32Array(rib), 3))
  g.setIndex(at)
  return g
}

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a

/** the scene's own light, shared by every column (`JumpBoosts.setLight`) */
const LIT = { value: 1 }

/**
 * The same column of breaking water for somebody else (the Geyser, technique-visuals.ts). Same shader, so same program.
 * `set`: its head `h` m up, `wide` m across at the waist, `alpha` 0..1, at `time`.
 */
export function waterColumn(): { mesh: THREE.Mesh; set(h: number, wide: number, alpha: number, time: number): void } {
  const u: ColumnU = {
    uKind: { value: KIND.water }, uT: { value: 0 }, uSeed: { value: Math.random() * 20 }, uLook: { value: new THREE.Vector4() },
    uBend: { value: new THREE.Vector2() }, uFeet: { value: 1 }, uLit: LIT, uEl: { value: EL.water }, uLong: { value: 2.6 },
  }
  const mesh = new THREE.Mesh(sheet(40, 26), material(COLUMN_VERT, COLUMN_FRAG, u))
  mesh.frustumCulled = false
  mesh.renderOrder = 7
  return {
    mesh,
    set(h, wide, alpha, time) {
      // (its crest is made for a column a man high: the whole is drawn that size and scaled)
      const k = Math.max(0.1, wide)
      mesh.scale.setScalar(k)
      u.uLook.value.set(Math.max(0.01, h / k), 0, 1, alpha)
      u.uT.value = time
    },
  }
}

interface Boost {
  root: THREE.Group
  parts: Record<keyof typeof KIND, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>
  /** whose it is (-1 = nobody's) */
  by: number
  el: ElementId
  t: number
  x: number
  z: number
  ground: number
  base: number
  /** the highest the feet have been, where they are over the ground now, and how far off */
  top: number
  bx: number
  bz: number
  acc: number
}

export interface BoostFeet {
  x: number
  z: number
  /** over the ground (m) */
  y: number
}

export class JumpBoosts {
  private readonly pool: Boost[] = []
  private readonly look: BoostLook = { head: 0, foot: 0, wide: 0, alpha: 0 }
  private readonly lit = LIT
  private readonly time = { value: 0 }
  private tier: BoostTier = 'high'
  // the ribbons: for each hand and foot its last places, newest first
  private readonly ends: { x: number; y: number; z: number; t: number }[][] = [[], [], [], []]
  private clock = 0
  private ribbonEl = 0
  private readonly rGeo = new THREE.BufferGeometry()
  private readonly rPos: THREE.BufferAttribute
  private readonly rT: THREE.BufferAttribute
  private readonly rMesh: THREE.Mesh
  readonly made = { boosts: { earth: 0, water: 0, fire: 0, air: 0 } as Record<ElementId, number>, ribbons: 0 }

  constructor(scene: THREE.Scene, private readonly fxs: KitFx) {
    const tube = sheet(40, 26)
    const flat = sheet(40, 6)
    const wind = windBands()
    for (let i = 0; i < BOOST.most; i++) {
      const root = new THREE.Group()
      const part = (kind: keyof typeof KIND, geo: THREE.BufferGeometry, order: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> => {
        const u: ColumnU = {
          uKind: { value: KIND[kind] }, uT: { value: 0 }, uSeed: { value: 0 }, uLook: { value: new THREE.Vector4() },
          uBend: { value: new THREE.Vector2() }, uFeet: { value: 1 }, uLit: this.lit, uEl: { value: 0 }, uLong: { value: 1 },
        }
        const m = new THREE.Mesh(geo, material(COLUMN_VERT, COLUMN_FRAG, u))
        m.frustumCulled = m.visible = false
        m.renderOrder = order
        m.userData.jump = kind
        root.add(m)
        return m
      }
      const parts = { flare: part('flare', flat, 6), flame: part('flame', tube, 7), core: part('core', tube, 8), wind: part('wind', wind, 8), water: part('water', tube, 7) }
      scene.add(root)
      this.pool.push({ root, parts, by: -1, el: 'fire', t: 0, x: 0, z: 0, ground: 0, base: 0, top: 0, bx: 0, bz: 0, acc: 0 })
    }
    const n = 4 * ((RIBBON.samples - 1) * RIBBON.between + 1)
    this.rPos = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.rT = new THREE.BufferAttribute(new Float32Array(n * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.rGeo.setAttribute('position', this.rPos)
    this.rGeo.setAttribute('aT', this.rT)
    const idx: number[] = []
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    this.rGeo.setIndex(idx)
    this.rMesh = new THREE.Mesh(this.rGeo, material(RIBBON_VERT, RIBBON_FRAG, { uTime: this.time, uLit: this.lit }))
    this.rMesh.frustumCulled = this.rMesh.visible = false
    this.rMesh.renderOrder = 8
    this.rMesh.userData.jump = 'ribbons'
    scene.add(this.rMesh)
  }

  setTier(tier: BoostTier): void {
    this.tier = tier
  }

  /** The scene's own light (0..1): water and wind are only as bright as the day. */
  setLight(lit: number): void {
    this.lit.value = Math.min(1, Math.max(0.28, lit))
  }

  private n(count: number): number {
    return Math.round(count * BOOST.tier[this.tier])
  }

  // ---------------- the second jump ----------------

  /** Up they go: fighter `by`, their feet at (x, z), `y` m over the ground. (Earth's rock comes from pillar-visuals.ts.) */
  boost(by: number, el: ElementId, x: number, z: number, y: number): void {
    this.made.boosts[el]++
    if (el === 'earth') return
    const b = this.pool.find((q) => q.by < 0) ?? this.pool.reduce((p, q) => (p.t > q.t ? p : q))
    const ground = surfaceAt(x, z)
    Object.assign(b, { by, el, t: 0, x, z, ground, base: boostFoot(y), top: y, bx: 0, bz: 0, acc: 0 })
    b.root.position.set(x, ground + b.base, z)
    const seed = Math.random() * 20
    for (const m of Object.values(b.parts)) {
      m.material.uniforms.uSeed.value = seed
      m.material.uniforms.uEl.value = EL[el]
    }
    const F = this.fxs
    const low = b.base === 0
    const g = ground + b.base
    if (el === 'fire') {
      F.fire.flash(x, g + 0.9, z)
      if (low) F.fire.scorchAt(x, z, 1.15)
      F.fire.heat(x, g + 0.4, z, 1.4, 2.4)
      for (let i = this.n(BOOST.fire.sparks); i > 0; i--) {
        const a = Math.random() * 6.283
        const s = 2.5 + Math.random() * 4
        F.fx.spark(x, g + 0.2, z, Math.cos(a) * s, 2 + Math.random() * 5, Math.sin(a) * s, ground)
      }
    } else if (el === 'air') {
      F.air.ripple(x, g + 0.5, z, 'gust', 0.9)
      // the body of the whirl: torn ribbons of air wound round the way up, dusty at the foot
      const p = plumes()
      if (p) for (let i = p.count(16); i > 0; i--) {
        const h = Math.random()
        p.coil(x, g + 0.2 + h * 2.2, z, 0.45 + 0.5 * h, 10 - 3 * h, 3 + Math.random() * 3, 0.4 + Math.random() * 0.4, 0.5 + 0.4 * h, ground, 1.8 + Math.random(), h < 0.3 ? 0xcdbb9c : 0xe8eef0, 0.6, 0.5)
      }
      if (low) {
        F.air.wave(x, z, 0.8)
        F.air.burst(x, z, 4.5, BOOST.air.dust, 0, 8)
      }
      for (let i = this.n(BOOST.air.leaves); i > 0; i--) {
        // carried round and up
        const a = Math.random() * 6.283
        const r = 0.5 + Math.random() * 0.7
        const s = 4 + Math.random() * 3
        F.air.leaf(x + Math.cos(a) * r, g + 0.1 + Math.random() * 1.2, z + Math.sin(a) * r, -Math.sin(a) * s, 5 + Math.random() * 4, Math.cos(a) * s)
      }
    } else if (low) F.water.wetAt(x, z, 3)
  }

  /** Is something throwing `by` up right now? */
  carries(by: number): boolean {
    return this.pool.some((b) => b.by === by && b.t < BOOST.life[b.el] * 0.6)
  }

  /** Every tick. `feet(by)`: where the one it threw is now, or null when that is nobody's business any more. */
  update(dt: number, feet: (by: number) => BoostFeet | null): void {
    this.clock += dt
    this.time.value = this.clock % 1000
    for (const b of this.pool) {
      if (b.by < 0) continue
      b.t += dt
      if (b.t >= BOOST.life[b.el]) {
        this.free(b)
        continue
      }
      const f = feet(b.by)
      // it follows them up, and lets them go at the top
      if (f && f.y >= b.top - 0.02) {
        b.top = f.y
        const dx = f.x - b.x
        const dz = f.z - b.z
        const k = Math.min(1, BOOST.bend / (Math.hypot(dx, dz) || 1))
        b.bx = dx * k
        b.bz = dz * k
      }
      this.throwOff(b, dt)
    }
  }

  /** Flames, embers, drops: what flies off it while it is young. */
  private throwOff(b: Boost, dt: number): void {
    const F = this.fxs
    const g = b.ground + b.base
    const rise = b.top - b.base
    const share = (n: number, over: number, k = 1): number => {
      if (b.t > over) return 0
      const x = (n * BOOST.tier[this.tier] * k * dt) / over
      return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0)
    }
    const on = (h: number, r: number): [number, number, number] => {
      const a = Math.random() * 6.283
      return [b.x + b.bx * h * h + Math.cos(a) * r, g + h * rise, b.z + b.bz * h * h + Math.sin(a) * r]
    }
    if (b.el === 'fire') {
      const B = BOOST.fire
      for (let i = share(B.flames, 0.4, 0.75); i > 0; i--) {
        const [x, y, z] = on(Math.random() * 0.85, 0.22)
        F.fx.flame(x, y, z, rnd(1.2), 4 + Math.random() * 4.5, rnd(1.2), 0.24 + Math.random() * 0.2, 26 + Math.random() * 16, Math.random() * 0.3)
      }
      // embers go on up after it
      for (let i = share(B.embers, 0.6); i > 0; i--) {
        const [x, y, z] = on(0.2 + Math.random() * 0.9, 0.45)
        F.fx.emberFall(x, y, z, rnd(1.6), 4 + Math.random() * 5, rnd(1.6), b.ground)
      }
      if (b.t > 0.3) for (let i = share(B.smoke, 0.7, 1.6); i > 0; i--) {
        const [x, y, z] = on(Math.random() * 0.7, 0.3)
        F.smoke.smoke(x, y, z, rnd(0.5), 1 + Math.random(), rnd(0.5), 0.7 + Math.random() * 0.5, 20 + Math.random() * 16, 0.32)
      }
      F.fire.heat(b.x + b.bx * 0.5, g + rise * 0.6, b.z + b.bz * 0.5, 1, rise)
    } else if (b.el === 'water') {
      const B = BOOST.water
      for (let i = share(B.drops, 0.6); i > 0; i--) {
        // off the crest, up and out
        const [x, y, z] = on(0.95, 0.5)
        const a = Math.random() * 6.283
        const s = 1.4 + Math.random() * 2.8
        F.fx.droplet(x, y, z, Math.cos(a) * s, 2 + Math.random() * 4.5, Math.sin(a) * s, b.ground)
      }
      for (let i = share(B.spray, 0.5); i > 0; i--) {
        const low = Math.random() < 0.4
        const [x, y, z] = on(low ? 0.06 : 0.95, low ? 0.8 : 0.55)
        const a = Math.random() * 6.283
        const s = low ? 2.5 + Math.random() * 2 : 1.4 + Math.random() * 1.6
        F.fx.spray(x, y, z, Math.cos(a) * s, 1.5 + Math.random() * 3, Math.sin(a) * s, 0.35 + Math.random() * 0.3, 10 + Math.random() * 10)
      }
      for (let i = share(B.mist, 0.8); i > 0; i--) {
        const [x, y, z] = on(Math.random() * 0.4, 0.8)
        F.smoke.mist(x, y, z, rnd(1), 0.5 + Math.random() * 0.8, rnd(1), 0.9 + Math.random() * 0.6, 26 + Math.random() * 18)
      }
    }
  }

  private place(b: Boost): void {
    const L = boostLook(b.el, b.t, this.look)
    const rise = Math.max(0.3, b.top - b.base)
    const set = (m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>, head: number, foot: number, wide: number, alpha: number): void => {
      const u = m.material.uniforms as ColumnU
      m.visible = alpha > 0.004
      u.uT.value = b.t
      u.uLook.value.set(head, foot, wide, alpha)
      u.uBend.value.set(b.bx, b.bz)
      u.uFeet.value = rise
    }
    const P = b.parts
    for (const m of Object.values(P)) m.visible = false
    // (air and fire reach a little over the feet, round the legs)
    const over = b.el === 'air' ? 0.9 : b.el === 'fire' ? 0.25 : 0
    const head = L.head * (rise + over)
    const foot = L.foot * head
    if (b.el === 'fire') {
      // (the flames themselves are cards, `step`; this is the glow they stand in)
      set(P.flame, head, foot, L.wide * 0.8, L.alpha * 0.34)
      set(P.core, head * 0.8, foot, L.wide * 0.8, L.alpha * 0.4)
    } else if (b.el === 'air') set(P.wind, head, foot, L.wide, L.alpha * 0.35)
    else set(P.water, head, 0, L.wide, L.alpha)
    // the ground's answer runs out in the first moments
    const u = b.t / 0.5
    if (b.base === 0 && u < 1) set(P.flare, u, 0, 0.7 + 1.9 * (1 - (1 - u) ** 2), (1 - u) ** 1.2)
  }

  private free(b: Boost): void {
    b.by = -1
    for (const m of Object.values(b.parts)) m.visible = false
  }

  // ---------------- the flip's ribbons ----------------

  /** How many of the hands and feet to say (feet first). */
  get trailed(): number {
    return RIBBON.ends[this.tier]
  }

  /** A flip begins: new ribbons. */
  flip(el: ElementId): void {
    for (const e of this.ends) e.length = 0
    this.ribbonEl = EL[el]
    this.made.ribbons++
  }

  /** Hand or foot `i` is here now (every frame of a flip). */
  trail(i: number, at: THREE.Vector3): void {
    const e = this.ends[i]
    const t = this.clock
    // (drawn again within the same tick: it only moves on)
    if (e.length && e[0].t === t) Object.assign(e[0], { x: at.x, y: at.y, z: at.z })
    else {
      const p = e.length >= RIBBON.samples ? e.pop()! : { x: 0, y: 0, z: 0, t: 0 }
      p.x = at.x
      p.y = at.y
      p.z = at.z
      p.t = t
      e.unshift(p)
    }
  }

  private drawRibbons(camera: THREE.Camera): void {
    let n = 0
    const P = this.rPos.array as Float32Array
    const T = this.rT.array as Float32Array
    const cam = camera.position
    const put = (x: number, y: number, z: number, sx: number, sy: number, sz: number, u: number, a: number): void => {
      for (const q of [-1, 1]) {
        P[n * 3] = x + sx * q
        P[n * 3 + 1] = y + sy * q
        P[n * 3 + 2] = z + sz * q
        T[n * 4] = u
        T[n * 4 + 1] = q
        T[n * 4 + 2] = a
        T[n * 4 + 3] = this.ribbonEl
        n++
      }
    }
    const S = RIBBON.between
    for (const e of this.ends) {
      while (e.length && this.clock - e[e.length - 1].t > RIBBON.life) e.pop()
      if (e.length < 3) continue
      const last = (e.length - 1) * S
      for (let i = 0; i <= last; i++) {
        const k = Math.min(e.length - 2, Math.floor(i / S))
        const f = i / S - k
        const a = e[Math.max(0, k - 1)]
        const b = e[k]
        const c = e[k + 1]
        const d = e[Math.min(e.length - 1, k + 2)]
        // a smooth curve through the places it has been, and the way it goes there
        const at = (p: number, q: number, r: number, s: number): number => 0.5 * (2 * q + (r - p) * f + (2 * p - 5 * q + 4 * r - s) * f * f + (3 * q - p - 3 * r + s) * f ** 3)
        const way = (p: number, q: number, r: number, s: number): number => 0.5 * (r - p + 2 * (2 * p - 5 * q + 4 * r - s) * f + 3 * (3 * q - p - 3 * r + s) * f * f)
        const x = at(a.x, b.x, c.x, d.x)
        const y = at(a.y, b.y, c.y, d.y)
        const z = at(a.z, b.z, c.z, d.z)
        const gx = way(a.x, b.x, c.x, d.x)
        const gy = way(a.y, b.y, c.y, d.y)
        const gz = way(a.z, b.z, c.z, d.z)
        const ex = cam.x - x
        const ey = cam.y - y
        const ez = cam.z - z
        const sx = gy * ez - gz * ey
        const sy = gz * ex - gx * ez
        const sz = gx * ey - gy * ex
        const u = i / last
        const w = ribbonWidth(u) / (Math.hypot(sx, sy, sz) || 1)
        // (the ends of two ribbons are joined by a piece nobody sees)
        const alpha = i === 0 || i === last ? 0 : ribbonAlpha(this.clock - (b.t + (c.t - b.t) * f), u)
        put(x, y, z, sx * w, sy * w, sz * w, u, alpha)
      }
    }
    this.rMesh.visible = n > 0
    this.rGeo.setDrawRange(0, Math.max(0, (n / 2 - 1) * 6))
    if (n > 0) this.rPos.needsUpdate = this.rT.needsUpdate = true
  }

  /** Once a frame. */
  draw(camera: THREE.Camera): void {
    for (const b of this.pool) if (b.by >= 0) this.place(b)
    this.drawRibbons(camera)
  }

  /** Both programs compile in the menu, so the first jump of a match does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const all = [this.rMesh, this.pool[0].parts.flame]
    for (const m of all) m.visible = true
    await renderer.compileAsync(scene, camera)
    for (const m of all) m.visible = false
  }

  clear(): void {
    for (const b of this.pool) this.free(b)
    for (const e of this.ends) e.length = 0
    this.rMesh.visible = false
  }

  info(): { up: string[]; ribbons: number; made: JumpBoosts['made'] } {
    return {
      up: this.pool.filter((b) => b.by >= 0).map((b) => `${b.el} ${b.t.toFixed(2)}`),
      ribbons: this.ends.filter((e) => e.length > 2).length,
      made: { ...this.made, boosts: { ...this.made.boosts } },
    }
  }
}
