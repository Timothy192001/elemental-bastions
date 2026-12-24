// Sparks, flames, water, stone and wind for the yard: one pool of cards moved entirely on the graphics card, one mesh, one
// program, one draw call. The processor only writes a card when it is born. Blending is premultiplied, so light adds and
// smoke covers in the same draw. No lights: an extra light would mean new shaders for the whole scene.
import * as THREE from 'three'
import { makeRng, type FactionId, type Rng } from '../../core/index.ts'
import type { StrikeKind } from './sim.ts'
import type { Quality } from './surfaces.ts'

const KIND = { spark: 0, flame: 1, puff: 2, drop: 3, chip: 4, wind: 5, ring: 6, flash: 7, stalk: 8 } as const
type Kind = keyof typeof KIND

export const FX = {
  cards: { low: 420, high: 900 } as Readonly<Record<Quality, number>>,
  /** Share of a burst a phone draws. */
  share: { low: 0.55, high: 1 } as Readonly<Record<Quality, number>>,
  /** Bigger blows, bigger bursts. */
  size: { light: 0.75, heavy: 1.25, finisher: 1.7, shot: 0.95 } as Readonly<Record<StrikeKind, number>>,
} as const

const VERT = /* glsl */ `
attribute vec4 iFrom;
attribute vec4 iWay;
attribute vec4 iTint;
attribute vec4 iForm;
attribute vec4 iPull;
uniform float uTime;
varying vec2 vUv;
varying vec4 vTint;
varying vec4 vForm;
varying float vAge;
varying float vSeed;
void main() {
  float age = uTime - iFrom.w;
  float t = age / max(iWay.w, 1e-3);
  vUv = uv * 2.0 - 1.0;
  vTint = iTint;
  vAge = t;
  vSeed = iForm.w;
  vForm = iForm;
  if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float kind = iForm.x;
  // thrown, slowed by the air, pulled down
  float drag = max(iPull.y, 1e-3);
  float run = (1.0 - exp(-drag * age)) / drag;
  vec3 vel = iWay.xyz * exp(-drag * age);
  vec3 p = iFrom.xyz;
  float size = iForm.y * mix(1.0, iForm.z, 1.0 - (1.0 - t) * (1.0 - t));
  if (kind > 5.5 && kind < 6.5) {
    // a ring lies across the way it was given
    vec3 n = normalize(iWay.xyz + vec3(0.0, 1e-4, 0.0));
    vec3 a = normalize(abs(n.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), n) : cross(vec3(1.0, 0.0, 0.0), n));
    vec3 b = cross(n, a);
    vec3 w = p + (a * vUv.x + b * vUv.y) * size;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
    return;
  }
  p += iWay.xyz * run;
  p.y -= iPull.x * (age - run) / drag;
  vel.y -= iPull.x * run;
  // stops on the floor
  float floorY = iPull.z;
  if (p.y < floorY) { p.y = floorY; vel = vec3(vel.x, 0.0, vel.z) * 0.2; }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec2 q = vUv;
  float ang = iPull.w * age + iForm.w * 6.2831;
  if (kind < 0.5 || (kind > 2.5 && kind < 3.5) || (kind > 4.5 && kind < 5.5)) {
    // drawn out along its way across the screen
    vec3 v = (modelViewMatrix * vec4(vel, 0.0)).xyz;
    float s = length(v.xy);
    vec2 d = s > 1e-3 ? v.xy / s : vec2(0.0, 1.0);
    float len = kind < 0.5 ? size * (1.0 + min(s * 0.55, 9.0)) : kind < 3.5 ? size * (1.0 + min(s * 0.5, 3.2)) : size * 2.6;
    mv.xy += d * q.y * len + vec2(d.y, -d.x) * q.x * size * (kind > 4.5 ? 0.9 : 1.0);
  } else {
    if (kind > 0.5 && kind < 1.5) ang = (iForm.w - 0.5) * 0.9;
    float c = cos(ang), s = sin(ang);
    q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    if (kind > 7.5) q = vec2(vUv.x * c * 0.08 - vUv.y * s, vUv.x * s * 0.08 + vUv.y * c);
    mv.xy += q * size;
  }
  gl_Position = projectionMatrix * mv;
}`

const FRAG = /* glsl */ `
uniform sampler2D uNoise;
varying vec2 vUv;
varying vec4 vTint;
varying vec4 vForm;
varying float vAge;
varying float vSeed;
void main() {
  float kind = vForm.x;
  float t = vAge;
  // (multisampling reads past a sliver's edge: held to the card)
  vec2 q = clamp(vUv, -1.0, 1.0);
  float r = length(q);
  vec3 col = vTint.rgb;
  float a = 0.0;
  float add = clamp(vTint.a, 0.0, 1.0);
  float out1 = 1.0 - t;
  if (kind < 0.5) {
    float w = 1.0 - abs(q.x);
    float l = 1.0 - abs(q.y);
    a = w * w * smoothstep(0.0, 0.6, l) * out1;
    col = mix(col, vec3(2.2, 2.0, 1.6), w * w * w * out1);
  } else if (kind < 1.5) {
    // a tongue: noise climbs through it and eats it from the top
    vec2 n = vec2(q.x * 0.32 + vSeed * 7.0, q.y * 0.3 - t * 0.55 + vSeed * 3.0);
    float f = texture2D(uNoise, n).r * 0.65 + texture2D(uNoise, n * 2.3).g * 0.35;
    f = smoothstep(0.22, 0.78, f);
    float body = 1.0 - smoothstep(0.1, 0.95, length(vec2(q.x * (1.15 + max(q.y, 0.0) * 0.9), q.y * 0.9 + 0.12)));
    float heat = body * 1.5 - (1.0 - f) * (0.75 + t * 1.5) - max(q.y, 0.0) * 0.25;
    a = smoothstep(0.02, 0.42, heat) * smoothstep(0.0, 0.06, t);
    vec3 cool = vTint.rgb * vec3(0.34, 0.13, 0.12);
    col = mix(cool, vTint.rgb, smoothstep(0.05, 0.4, heat));
    col = mix(col, vec3(1.9, 0.95, 0.22), smoothstep(0.5, 1.05, heat) * out1 * out1);
    a *= 0.72 * sqrt(out1);
  } else if (kind < 2.5) {
    // smoke, dust, spray: billowed, lit from above, worn away at the edge
    vec2 n = q * 0.24 + vec2(vSeed * 5.0, vSeed * 9.0 + t * 0.06);
    float f = texture2D(uNoise, n).r * 0.6 + texture2D(uNoise, n * 2.6 + t * 0.04).g * 0.4;
    float body = 1.0 - smoothstep(0.1, 1.0, r + (0.5 - f) * 0.85);
    a = body * smoothstep(0.0, 0.1, t) * out1 * sqrt(out1);
    col *= 0.62 + 0.5 * clamp(0.5 + q.y * 0.45 + (f - 0.5) * 1.3, 0.0, 1.0);
    a *= 0.5;
  } else if (kind < 3.5) {
    float edge = smoothstep(1.0, 0.72, r);
    float rim = smoothstep(0.35, 0.95, r);
    float glint = smoothstep(0.34, 0.0, length(q - vec2(-0.3, 0.34)));
    a = edge * (0.6 + 0.2 * rim + glint * 0.4) * smoothstep(1.0, 0.75, t);
    col = col * (0.5 + 0.5 * (1.0 - q.y) * 0.5 + 0.2 * rim) + vec3(1.1) * glint;
  } else if (kind < 4.5) {
    // a split stone: straight sides, one face to the light
    float g = atan(q.y, q.x);
    float n = 5.0 + floor(vSeed * 3.0);
    float k = 6.2831 / n;
    float side = cos(floor(0.5 + g / k) * k - g) * r * (1.0 + 0.25 * sin(g * 2.0 + vSeed * 9.0));
    a = smoothstep(0.72, 0.66, side) * smoothstep(1.0, 0.85, t);
    float faceL = step(0.0, q.x * sin(vSeed * 20.0) + q.y * cos(vSeed * 20.0) + 0.12);
    col *= (0.6 + 0.6 * faceL) * (0.8 + 0.4 * texture2D(uNoise, q * 0.3 + vSeed).g);
  } else if (kind < 5.5) {
    // a blade of moving air: a thin bow, brightest in the middle
    float bow = q.y * q.y * 0.55 - 0.2;
    float line = abs(q.x - bow);
    float thin = mix(0.2, 0.05, abs(q.y));
    float torn = 0.55 + 0.75 * texture2D(uNoise, vec2(q.y * 0.35 + t * 0.6 + vSeed, vSeed)).r;
    a = smoothstep(thin, 0.0, line) * smoothstep(1.0, 0.45, abs(q.y)) * torn * 0.6 * sin(3.1416 * min(1.0, t * 1.15 + 0.12));
  } else if (kind < 6.5) {
    float f = texture2D(uNoise, vec2(atan(q.y, q.x) * 0.4775 + vSeed, r * 0.4 - t * 0.3)).r;
    float band = smoothstep(0.74, 0.95, r) * smoothstep(1.0, 0.95, r);
    a = band * band * smoothstep(0.3, 0.75, f) * 0.5 * out1 * out1;
  } else if (kind < 7.5) {
    float rays = pow(abs(cos(atan(q.y, q.x) * 3.0 + vSeed * 6.0)), 14.0);
    float core = exp(-r * r * 9.0);
    a = clamp(core * 1.4 + rays * exp(-r * 3.4) * 0.7, 0.0, 1.0) * out1 * out1 * smoothstep(1.0, 0.8, r);
    col = mix(col, vec3(2.4, 2.2, 1.9), core * core);
  } else {
    a = smoothstep(1.0, 0.85, max(abs(q.x), abs(q.y))) * smoothstep(1.0, 0.7, t);
    col *= 0.75 + 0.35 * q.x;
  }
  a = clamp(a, 0.0, 1.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(min(col, vec3(3.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}`

let noise: THREE.DataTexture | null = null
let noiseUsers = 0
function noiseTexture(): THREE.DataTexture {
  if (noise) return noise
  const n = 128
  const data = new Uint8Array(n * n * 4)
  const rnd = makeRng(4711)
  for (const c of [0, 1]) {
    const sum = new Float32Array(n * n)
    let amp = 0.5
    for (let f = c ? 8 : 4; f <= 64; f *= 2, amp *= 0.55) {
      const g = Array.from({ length: f * f }, rnd)
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const u = (x / n) * f
          const v = (y / n) * f
          const i = Math.floor(u)
          const j = Math.floor(v)
          const a = (u - i) ** 2 * (3 - 2 * (u - i))
          const b = (v - j) ** 2 * (3 - 2 * (v - j))
          const at = (p: number, q: number): number => g[(q % f) * f + (p % f)]
          sum[y * n + x] += amp * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b)
        }
      }
    }
    let lo = Infinity
    let hi = -Infinity
    for (const v of sum) {
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    for (let i = 0; i < sum.length; i++) data[i * 4 + c] = ((sum[i] - lo) / (hi - lo)) * 255
  }
  for (let i = 3; i < data.length; i += 4) data[i] = 255
  noise = new THREE.DataTexture(data, n, n)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = THREE.LinearFilter
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  return noise
}

/** Colours are linear light; the last number is how much a card adds rather than covers. */
type Tint = readonly [number, number, number, number]
const C = {
  hot: [2.2, 1.35, 0.5, 1], gold: [1.9, 1.1, 0.36, 1], flame: [1.15, 0.27, 0.025, 0.22], ember: [2.2, 0.62, 0.1, 1], soot: [0.05, 0.045, 0.043, 0],
  water: [0.2, 0.42, 0.56, 0.12], spray: [0.42, 0.54, 0.6, 0], glow: [0.3, 0.95, 1.6, 1], ice: [0.36, 0.6, 0.74, 0],
  rock: [0.25, 0.23, 0.2, 0], dust: [0.42, 0.35, 0.26, 0], moss: [0.4, 1.5, 0.25, 1],
  wind: [0.6, 0.7, 0.76, 0.1], shock: [0.55, 0.66, 0.76, 0.2], straw: [0.62, 0.43, 0.16, 0], lint: [0.55, 0.45, 0.32, 0], leaf: [0.7, 0.32, 0.06, 0],
} as const satisfies Record<string, Tint>

interface Card {
  kind: Kind
  tint: Tint
  life: number
  size: number
  grow?: number
  gravity?: number
  drag?: number
  spin?: number
  /** Seconds before it shows. */
  wait?: number
}

export interface Burst {
  x: number
  y: number
  z: number
  /** Which way the blow went (unit). */
  dx: number
  dy: number
  dz: number
  element: FactionId | null
  strike: StrikeKind
  /** What was struck: straw flies from the soft ones, sparks from iron and stone. */
  body: 'soft' | 'hard'
}

export class SparringFx {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly cards: number
  private readonly share: number
  private readonly attrs: THREE.InstancedBufferAttribute[]
  private readonly rnd: Rng
  private readonly floor: number
  private next = 0
  private dirtyLo = Infinity
  private dirtyHi = -1
  private wrapped = false
  private until = 0
  private time = 0
  private warmed = false
  /** Cards born since the start (for the tests and the lab). */
  born = 0

  constructor(quality: Quality, seed: number, floor: number, reach: number) {
    this.cards = FX.cards[quality]
    this.share = FX.share[quality]
    this.floor = floor
    this.rnd = makeRng(seed ^ 0x5eed)
    const plane = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', plane.getAttribute('position'))
    g.setAttribute('uv', plane.getAttribute('uv'))
    g.setIndex(plane.getIndex())
    g.instanceCount = this.cards
    this.attrs = ['iFrom', 'iWay', 'iTint', 'iForm', 'iPull'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cards * 4), 4)
      a.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    })
    // (born long ago: nothing shows before the first burst)
    for (let i = 0; i < this.cards; i++) this.attrs[0].setW(i, -1e6)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), reach)
    noiseUsers++
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uNoise: { value: noiseTexture() } },
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    })
    m.name = 'training-targets-fx'
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'training-targets-fx'
    this.mesh.renderOrder = 5
    // (drawn once with nothing in it, so the first blow does not wait for its shader)
    this.mesh.frustumCulled = false
    this.mesh.onAfterRender = () => {
      this.warmed = true
      this.mesh.frustumCulled = true
      this.mesh.onAfterRender = () => {}
    }
  }

  get live(): boolean {
    return this.time < this.until
  }

  private put(c: Card, x: number, y: number, z: number, vx: number, vy: number, vz: number, delay = c.wait ?? 0): void {
    const i = this.next
    const [from, way, tint, form, pull] = this.attrs
    from.setXYZW(i, x, y, z, this.time + delay)
    way.setXYZW(i, vx, vy, vz, c.life)
    tint.setXYZW(i, c.tint[0], c.tint[1], c.tint[2], c.tint[3])
    form.setXYZW(i, KIND[c.kind], c.size, c.grow ?? 1, this.rnd())
    pull.setXYZW(i, c.gravity ?? 0, c.drag ?? 0.2, this.floor + c.size * 0.3, c.spin ?? 0)
    this.dirtyLo = Math.min(this.dirtyLo, i)
    this.dirtyHi = Math.max(this.dirtyHi, i)
    this.next = i + 1
    if (this.next >= this.cards) {
      this.next = 0
      this.wrapped = true
    }
    this.until = Math.max(this.until, this.time + delay + c.life)
    this.born++
  }

  /** `n` cards thrown about a way: `cone` 0 is straight along it, 1 all round. */
  private spray(n: number, make: (k: number) => Card, b: Burst, back: number, cone: number, speed: number, up = 0, spread = 0.04): void {
    const count = Math.max(1, Math.round(n * this.share))
    const r = this.rnd
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2
      const h = r() * 2 - 1
      const s = Math.sqrt(1 - h * h)
      const v = speed * (0.35 + r() * 0.9)
      this.put(
        make(r()), b.x + (r() - 0.5) * spread, b.y + (r() - 0.5) * spread, b.z + (r() - 0.5) * spread,
        (b.dx * back * (1 - cone) + Math.cos(a) * s * cone) * v,
        (b.dy * back * (1 - cone) + h * cone) * v + up * (0.4 + r() * 0.8),
        (b.dz * back * (1 - cone) + Math.sin(a) * s * cone) * v,
      )
    }
  }

  /** The look of one blow landing. */
  burst(b: Burst): void {
    const k = FX.size[b.strike]
    const big = b.strike === 'heavy' || b.strike === 'finisher'
    const one = (c: Card, vx = 0, vy = 0, vz = 0, off = 0): void => this.put(c, b.x - b.dx * off, b.y - b.dy * off, b.z - b.dz * off, vx, vy, vz)
    // every blow: a short white star, and what the target itself gives off
    one({ kind: 'flash', tint: b.element === 'flame' ? C.hot : b.element === 'tide' ? C.glow : b.element === 'stone' ? C.gold : b.element === 'gale' ? C.shock : C.hot, life: 0.13, size: 0.3 * k, grow: 1.7 }, 0, 0, 0, 0.1)
    if (b.body === 'soft') {
      this.spray(7 * k, (q) => ({ kind: 'stalk', tint: q < 0.6 ? C.straw : C.lint, life: 0.8 + q * 0.7, size: 0.035 + q * 0.045, gravity: 5, drag: 2.4, spin: 9 - q * 18 }), b, -0.8, 0.6, 3.1 * k, 1.4)
      this.spray(2 * k, (q) => ({ kind: 'puff', tint: C.lint, life: 0.6 + q * 0.4, size: 0.12, grow: 3, drag: 3 }), b, -0.4, 0.5, 1.1)
    } else {
      this.spray(9 * k, (q) => ({ kind: 'spark', tint: C.gold, life: 0.22 + q * 0.4, size: 0.011 + q * 0.008, gravity: 9, drag: 1.2 }), b, -0.8, 0.55, 6.5 * k, 1.2)
    }
    if (!b.element) {
      this.spray(8 * k, (q) => ({ kind: 'spark', tint: C.hot, life: 0.12 + q * 0.2, size: 0.013, gravity: 5, drag: 3 }), b, -0.5, 0.75, 6 * k)
      one({ kind: 'ring', tint: [1.1, 1.0, 0.82, 0.8], life: 0.2, size: 0.1 * k, grow: 4.2 }, b.dx, b.dy, b.dz, 0.06)
      return
    }
    if (b.element === 'flame') {
      this.spray(11 * k, (q) => ({ kind: 'flame', tint: C.flame, life: 0.32 + q * 0.4, size: (0.13 + q * 0.2) * k, grow: 1.6, gravity: -3.6, drag: 3.6 }), b, -0.25, 0.8, 2.6 * k, 0.8, 0.14)
      this.spray(16 * k, (q) => ({ kind: 'spark', tint: C.ember, life: 0.45 + q * 0.8, size: 0.009 + q * 0.007, gravity: 3.2, drag: 1.7 }), b, -0.5, 0.8, 5.4 * k, 1.7)
      // (the smoke comes as the flame goes, above it)
      this.spray(4 * k, (q) => ({ kind: 'puff', tint: C.soot, life: 0.9 + q * 0.9, size: 0.13 * k, grow: 3.4, gravity: -1.3, drag: 1.8, wait: 0.16 + q * 0.2 }), { ...b, y: b.y + 0.25 }, 0, 1, 0.8, 0.9, 0.3)
      if (big) one({ kind: 'ring', tint: [2, 0.7, 0.12, 0.9], life: 0.34, size: 0.18 * k, grow: 5 }, b.dx, b.dy, b.dz, 0.05)
    } else if (b.element === 'tide') {
      this.spray(20 * k, (q) => ({ kind: 'drop', tint: C.water, life: 0.55 + q * 0.6, size: 0.012 + q * q * 0.026, gravity: 9.8, drag: 0.7 }), b, -0.55, 0.65, 4.3 * k, 1.9)
      this.spray(5 * k, (q) => ({ kind: 'puff', tint: C.spray, life: 0.45 + q * 0.4, size: 0.15 * k, grow: 2.7, gravity: 1.4, drag: 3 }), b, -0.4, 0.7, 2.1 * k, 0.4)
      one({ kind: 'ring', tint: [0.35, 0.6, 0.75, 0.2], life: 0.36, size: 0.14 * k, grow: 4.6 }, b.dx, b.dy, b.dz, 0.08)
      if (big) this.spray(9 * k, (q) => ({ kind: 'chip', tint: C.ice, life: 0.7 + q * 0.5, size: 0.03 + q * 0.04, gravity: 9.8, drag: 0.5, spin: 14 - q * 28 }), b, -0.6, 0.7, 4.6 * k, 2)
    } else if (b.element === 'stone') {
      this.spray(13 * k, (q) => ({ kind: 'chip', tint: C.rock, life: 0.8 + q * 0.7, size: 0.022 + q * q * 0.075 * k, gravity: 9.8, drag: 0.35, spin: 11 - q * 22 }), b, -0.6, 0.65, 4.4 * k, 2)
      this.spray(8 * k, (q) => ({ kind: 'puff', tint: C.dust, life: 0.8 + q * 0.8, size: 0.2 * k, grow: 3.1, gravity: -0.12, drag: 3.2 }), b, -0.3, 0.8, 2.4 * k, 0.3)
      this.spray(5 * k, (q) => ({ kind: 'spark', tint: C.moss, life: 0.25 + q * 0.3, size: 0.01, gravity: 4, drag: 2 }), b, -0.4, 0.8, 4)
      if (big) this.put({ kind: 'ring', tint: [0.5, 0.42, 0.3, 0.05], life: 0.7, size: 0.35 * k, grow: 5.2 }, b.x, this.floor + 0.03, b.z, 0, 1, 0)
    } else {
      const turn = this.rnd() * Math.PI
      const blades = Math.round((big ? 9 : 6) * Math.max(0.7, this.share))
      for (let i = 0; i < blades; i++) {
        // blades of air wheel out about the way of the blow
        const a = turn + (i / blades) * Math.PI * 2
        const sx = Math.cos(a) * -b.dz
        const sz = Math.cos(a) * b.dx
        const v = (3.4 + this.rnd() * 2) * k
        this.put({ kind: 'wind', tint: C.wind, life: 0.26 + this.rnd() * 0.22, size: 0.13 * k, grow: 2.1, drag: 3.4 }, b.x, b.y, b.z, sx * v + b.dx * 1.6, Math.sin(a) * v, sz * v + b.dz * 1.6, i * 0.012)
      }
      one({ kind: 'ring', tint: C.shock, life: 0.3, size: 0.16 * k, grow: 5.6 }, b.dx, b.dy, b.dz, 0.05)
      if (big) this.put({ kind: 'ring', tint: C.shock, life: 0.42, size: 0.2 * k, grow: 6.4 }, b.x, b.y, b.z, b.dx, b.dy, b.dz, 0.07)
      this.spray(6 * k, (q) => ({ kind: 'stalk', tint: q < 0.5 ? C.leaf : C.straw, life: 1 + q, size: 0.04 + q * 0.03, gravity: 1.8, drag: 1.7, spin: 12 - q * 24 }), b, 0.7, 0.6, 5 * k, 1.4)
      this.spray(3 * k, (q) => ({ kind: 'puff', tint: [0.7, 0.72, 0.72, 0.1], life: 0.35 + q * 0.3, size: 0.13, grow: 3.6, drag: 3 }), b, 0.6, 0.5, 3)
    }
  }

  /** One step of a bolt's tail; called every so many centimetres of its way. */
  tail(element: FactionId, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const r = this.rnd
    const j = (): number => (r() - 0.5) * 0.9
    const k = 0.12
    if (element === 'flame') {
      this.put({ kind: 'flame', tint: C.flame, life: 0.2 + r() * 0.12, size: 0.21, grow: 0.7, gravity: -1.5, drag: 2 }, x, y, z, vx * k + j(), vy * k + j(), vz * k + j())
      if (r() < 0.5) this.put({ kind: 'spark', tint: C.ember, life: 0.3 + r() * 0.4, size: 0.01, gravity: 3, drag: 1.6 }, x, y, z, vx * 0.2 + j() * 2, j() * 2, vz * 0.2 + j() * 2)
    } else if (element === 'tide') {
      this.put({ kind: 'drop', tint: C.water, life: 0.16 + r() * 0.1, size: 0.1, grow: 0.5, gravity: 2, drag: 1 }, x, y, z, vx * 0.5, vy * 0.5, vz * 0.5)
      this.put({ kind: 'drop', tint: C.spray, life: 0.4, size: 0.018, gravity: 9, drag: 1 }, x, y, z, vx * k + j() * 2, j() * 2, vz * k + j() * 2)
    } else if (element === 'stone') {
      this.put({ kind: 'puff', tint: C.dust, life: 0.35 + r() * 0.25, size: 0.1, grow: 2.2, drag: 3 }, x, y, z, vx * 0.05 + j(), j(), vz * 0.05 + j())
      this.put({ kind: 'chip', tint: C.rock, life: 0.055, size: 0.13, drag: 0 }, x, y, z, vx, vy, vz)
    } else {
      const a = r() * Math.PI * 2
      this.put({ kind: 'wind', tint: C.wind, life: 0.2, size: 0.12, grow: 1.4, drag: 2 }, x + Math.cos(a) * 0.09, y + Math.sin(a) * 0.09, z, vx * 0.3, vy * 0.3, vz * 0.3)
      if (r() < 0.34) this.put({ kind: 'ring', tint: C.shock, life: 0.2, size: 0.09, grow: 2.4 }, x, y, z, vx, vy, vz)
    }
  }

  /** What still comes off a target that burns, drips or sheds dust. `r` is how wide it is. */
  linger(what: 'scorch' | 'wet' | 'dust', x: number, y: number, z: number, r: number): void {
    const a = this.rnd() * Math.PI * 2
    const px = x + Math.cos(a) * r
    const pz = z + Math.sin(a) * r
    if (what === 'scorch') {
      this.put({ kind: 'puff', tint: C.soot, life: 1.3, size: 0.07, grow: 3.4, gravity: -0.9, drag: 1.2 }, px, y, pz, 0.12, 0.25, 0)
      if (this.rnd() < 0.5) this.put({ kind: 'spark', tint: C.ember, life: 0.9, size: 0.007, gravity: -0.8, drag: 0.9 }, px, y, pz, (this.rnd() - 0.5) * 0.6, 0.5, (this.rnd() - 0.5) * 0.6)
    } else if (what === 'wet') this.put({ kind: 'drop', tint: C.water, life: 0.6, size: 0.012, gravity: 9.8, drag: 0.1 }, px, y, pz, 0, 0, 0)
    else this.put({ kind: 'puff', tint: C.dust, life: 0.9, size: 0.06, grow: 2.5, gravity: 0.5, drag: 2 }, px, y, pz, 0, 0, 0)
  }

  /** A target coming down, or a shot into the ground or the wall. */
  thud(x: number, y: number, z: number, size: number): void {
    const b: Burst = { x, y, z, dx: 0, dy: -1, dz: 0, element: null, strike: 'light', body: 'soft' }
    this.spray(7 * size, (q) => ({ kind: 'puff', tint: C.dust, life: 0.7 + q * 0.6, size: 0.16 * size, grow: 2.8, drag: 3.2 }), b, 0, 1, 1.8 * size, 0.2, 0.3 * size)
    this.spray(3 * size, (q) => ({ kind: 'stalk', tint: C.straw, life: 0.7 + q * 0.4, size: 0.04, gravity: 6, drag: 2, spin: 8 }), b, 0, 1, 2, 1.2, 0.3 * size)
  }

  /** Once a frame. */
  update(dt: number): void {
    // (while nothing shows the clock goes back to nought, so it never grows too large for the card's numbers)
    if (!this.live && this.dirtyHi < 0) {
      this.mesh.visible = !this.warmed
      if (this.time > 600) this.restart()
      return
    }
    if (this.dirtyHi >= 0) {
      for (const a of this.attrs) {
        // (three.js drops the ranges once they are sent; frames that were not drawn must not lose theirs)
        if (this.wrapped || a.updateRanges.length > 6) {
          a.clearUpdateRanges()
          a.addUpdateRange(0, this.cards * 4)
        } else a.addUpdateRange(this.dirtyLo * 4, (this.dirtyHi - this.dirtyLo + 1) * 4)
        a.needsUpdate = true
      }
      this.dirtyLo = Infinity
      this.dirtyHi = -1
      this.wrapped = false
    }
    this.mesh.material.uniforms.uTime.value = this.time
    this.mesh.visible = true
    this.time += dt
  }

  private restart(): void {
    this.time = 0
    this.until = 0
    for (let i = 0; i < this.cards; i++) this.attrs[0].setW(i, -1e6)
    this.attrs[0].clearUpdateRanges()
    this.attrs[0].addUpdateRange(0, this.cards * 4)
    this.attrs[0].needsUpdate = true
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    if (--noiseUsers <= 0) {
      noise?.dispose()
      noise = null
      noiseUsers = 0
    }
  }
}
