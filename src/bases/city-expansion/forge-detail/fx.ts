// What burns, flies and steams in the forge: flames and embers over the coals, sparks off the anvil that bounce on the
// flags, steam from the trough, smoke at the chimney. One pool of soft cards in one draw call, written anew each frame;
// nothing is allocated, and no light is added, so no material ever has to compile again.
import * as THREE from 'three'
import { clamp, makeRng, type Rng } from '../../core/index.ts'
import { SPOTS, type P3 } from './plan.ts'

export type FxQuality = 'low' | 'high'
const KIND = { flame: 0, puff: 1, spark: 2, glow: 3 } as const
type Kind = keyof typeof KIND

/** Most cards alive at once; what does not fit is left out. */
export const FX_MOST: Readonly<Record<FxQuality, number>> = { low: 170, high: 340 }

const VERT = /* glsl */ `
attribute vec4 aPlace;
attribute vec4 aColor;
attribute vec4 aForm;
attribute vec3 aHeading;
varying vec2 vAt;
varying vec4 vColor;
varying vec2 vForm;
void main() {
  vAt = position.xy;
  vColor = aColor;
  vForm = aForm.xy;
  vec4 mid = modelViewMatrix * vec4(aPlace.xyz, 1.0);
  vec2 way = (modelViewMatrix * vec4(aHeading, 0.0)).xy;
  float far = length(way);
  float c = cos(aForm.z), s = sin(aForm.z);
  // what flies lies along its way, as long as its way is seen from the side
  vec2 up = far > 0.05 ? way / far : vec2(-s, c);
  float reach = 1.0 + (aForm.w - 1.0) * min(1.0, far > 0.05 ? far : 1.0);
  mid.xy += (vec2(up.y, -up.x) * position.x + up * position.y * reach) * aPlace.w;
  gl_Position = projectionMatrix * mid;
}`

const FRAG = /* glsl */ `
varying vec2 vAt;
varying vec4 vColor;
varying vec2 vForm;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float n(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = vAt;
  float r = length(p);
  float seed = vForm.y;
  vec3 col = vColor.rgb;
  float cover = 0.0;
  float light = 0.0;
  if (vForm.x < 0.5) {
    // a tongue: wide and hot at its foot, torn toward its tip
    float rough = n(p * vec2(2.6, 1.7) + seed) * 0.65 + n(p * 5.1 - seed) * 0.35;
    float up = p.y * 0.5 + 0.5;
    float wide = mix(0.72, 0.05, up * up);
    float body = 1.0 - abs(p.x + (rough - 0.5) * 0.8 * up) / wide;
    float heat = clamp(body * 1.3, 0.0, 1.0) * smoothstep(0.0, 0.2, up) * smoothstep(1.0, 0.4, up + (0.5 - rough) * 0.6);
    col = mix(col * vec3(0.8, 0.22, 0.05), mix(col, vec3(1.0, 0.76, 0.34), smoothstep(0.6, 1.0, heat)), smoothstep(0.05, 0.65, heat));
    light = smoothstep(0.0, 0.55, heat);
    cover = light * 0.6;
  } else if (vForm.x < 1.5) {
    // steam and smoke: a torn ball, lit from above
    float rough = n(p * 1.9 + seed) * 0.55 + n(p * 4.3 - seed) * 0.3 + n(p * 9.0 + seed * 2.0) * 0.15;
    float body = smoothstep(1.0, 0.1, r + (rough - 0.5) * 1.1);
    col *= 0.7 + 0.5 * smoothstep(-0.7, 0.8, p.y + (rough - 0.5) * 1.2);
    cover = body * body;
    light = cover;
  } else if (vForm.x < 2.5) {
    float body = pow(max(0.0, 1.0 - r), 1.6);
    col = mix(col, vec3(1.0, 0.86, 0.5) * 1.6, smoothstep(0.5, 1.0, body));
    cover = body * 0.3;
    light = body;
  } else {
    float body = pow(max(0.0, 1.0 - r), 2.6);
    light = body;
  }
  cover = clamp(cover * vColor.a, 0.0, 1.0);
  light = clamp(light * vColor.a, 0.0, 1.0);
  if (light < 0.004) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * light, cover);
}`

/** Fields of one particle in the pool. */
const F = { x: 0, y: 1, z: 2, vx: 3, vy: 4, vz: 5, age: 6, life: 7, size: 8, seed: 9, spin: 10, what: 11 } as const
const STRIDE = 12
const WHAT = { spark: 0, ember: 1, flame: 2, steam: 3, smoke: 4, flash: 5 } as const
type What = keyof typeof WHAT
const FLOOR = 0.035

export class ForgeFx {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly most: number
  private readonly pool: Float32Array
  private readonly rng: Rng
  private readonly attrs: readonly THREE.InstancedBufferAttribute[]
  private readonly place: Float32Array
  private readonly color: Float32Array
  private readonly form: Float32Array
  private readonly heading: Float32Array
  private readonly owed = { flame: 0, ember: 0, steam: 0, smoke: 0 }
  private live = 0
  private n = 0
  private readonly wind: { x: number; z: number }

  constructor(seed: number, quality: FxQuality, wind = { x: 0.35, z: 0.2 }) {
    this.most = FX_MOST[quality]
    this.wind = wind
    this.rng = makeRng(seed + 991)
    this.pool = new Float32Array(this.most * STRIDE)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const make = (name: string, size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.most * size), size)
      a.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    }
    this.attrs = [make('aPlace', 4), make('aColor', 4), make('aForm', 4), make('aHeading', 3)]
    ;[this.place, this.color, this.form, this.heading] = this.attrs.map((a) => a.array as Float32Array)
    g.instanceCount = 0
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.4, 4, -3.6), 7.5)
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, name: 'forge-fx', transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'forge-fx'
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 3
    // the fire is lit when somebody first looks
    for (let i = 0; i < 40; i++) this.step(0.08, 0.5)
  }

  get count(): number {
    return this.live
  }

  /** Cards drawn in the last frame. */
  get drawn(): number {
    return this.n
  }

  private add(what: What, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    if (this.live >= this.most) return
    const p = this.pool
    const i = this.live++ * STRIDE
    p[i] = x
    p[i + 1] = y
    p[i + 2] = z
    p[i + 3] = vx
    p[i + 4] = vy
    p[i + 5] = vz
    p[i + 6] = 0
    p[i + 7] = life
    p[i + 8] = size
    p[i + 9] = this.rng() * 50
    p[i + 10] = this.rng() * 6.28
    p[i + 11] = WHAT[what]
  }

  /** Sparks off the work where the hammer lands: 1 is a good blow. */
  sparks(strength: number, at: P3 = SPOTS.anvil): number {
    const k = clamp(strength, 0, 4)
    const before = this.live
    const n = Math.round(this.most * 0.085 * k)
    if (!n) return 0
    this.add('flash', at.x, at.y + 0.03, at.z, 0, 0, 0, 0.13, 0.3 + 0.16 * Math.min(2, k))
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2
      const fast = 1.1 + this.rng() ** 2 * (2.6 + k * 1.1)
      // (struck flat: most leave low over the anvil's face)
      const up = 0.25 + this.rng() ** 1.7 * 1.25
      this.add('spark', at.x + Math.cos(a) * 0.03, at.y + 0.02, at.z + Math.sin(a) * 0.03, Math.cos(a) * fast, up * (1 + fast * 0.35), Math.sin(a) * fast, 0.28 + this.rng() * 0.62, 0.011 + this.rng() * 0.012)
    }
    return this.live - before
  }

  /** The hot work goes into the water. */
  quench(strength = 1): number {
    const before = this.live
    const { x, y, z } = SPOTS.trough
    const n = Math.round(this.most * 0.1 * clamp(strength, 0, 2))
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2
      const out = this.rng() * 0.5
      this.add('steam', x + Math.cos(a) * 0.08, y + this.rng() * 0.1, z + Math.sin(a) * 0.12, Math.cos(a) * out, 0.7 + this.rng() * 1.5, Math.sin(a) * out, 1.1 + this.rng() * 1.5, 0.11 + this.rng() * 0.12)
    }
    return this.live - before
  }

  /** `blow`: how hard the bellows push just now, 0..1. */
  private step(dt: number, blow: number): void {
    const { coals, trough, chimney } = SPOTS
    const r = this.rng
    const few = this.most / FX_MOST.high
    const due = (kind: keyof typeof this.owed, rate: number): number => {
      this.owed[kind] += dt * rate * few
      const n = Math.floor(this.owed[kind])
      this.owed[kind] -= n
      return n
    }
    for (let i = due('flame', 24 + blow * 26); i > 0; i--) {
      const a = r() * Math.PI * 2
      const far = Math.sqrt(r()) * 0.62
      this.add('flame', coals.x + 0.1 + Math.cos(a) * far, coals.y - 0.02, coals.z - 0.35 + Math.sin(a) * far, (r() - 0.5) * 0.14, 0.5 + r() * 0.55 + blow * 0.35, (r() - 0.5) * 0.14, 0.42 + r() * 0.42, 0.12 + r() * 0.14 + blow * 0.05)
    }
    for (let i = due('ember', 7 + blow * 12); i > 0; i--) this.add('ember', coals.x + (r() - 0.5) * 1.1, coals.y + 0.08, coals.z - 0.2 + (r() - 0.5) * 1.1, (r() - 0.5) * 0.3, 0.6 + r() * 1.1, 0.05 + r() * 0.35, 1.1 + r() * 1.9, 0.009 + r() * 0.009)
    for (let i = due('steam', 3); i > 0; i--) this.add('steam', trough.x + 0.08 + (r() - 0.5) * 0.3, trough.y, trough.z + 0.1 + (r() - 0.5) * 0.8, 0, 0.16 + r() * 0.12, 0, 1.6 + r() * 1.2, 0.07 + r() * 0.06)
    for (let i = due('smoke', 5); i > 0; i--) this.add('smoke', chimney.x + 0.25 + (r() - 0.5) * 0.3, chimney.y + 0.25, chimney.z - 0.4 + (r() - 0.5) * 0.3, this.wind.x, 0.75 + r() * 0.4, this.wind.z, 3 + r() * 2, 0.28 + r() * 0.16)

    const p = this.pool
    for (let k = this.live - 1; k >= 0; k--) {
      const i = k * STRIDE
      p[i + F.age] += dt
      if (p[i + F.age] >= p[i + F.life]) {
        p.copyWithin(i, --this.live * STRIDE, (this.live + 1) * STRIDE)
        continue
      }
      const what = p[i + F.what]
      if (what === WHAT.spark) {
        p[i + F.vy] -= 9.8 * dt
        const drag = Math.exp(-dt * 0.9)
        p[i + F.vx] *= drag
        p[i + F.vz] *= drag
        if (p[i + F.y] < FLOOR && p[i + F.vy] < 0) {
          // it skips on the flags and is half gone
          p[i + F.y] = FLOOR
          p[i + F.vy] *= -0.36
          p[i + F.vx] *= 0.55
          p[i + F.vz] *= 0.55
          p[i + F.age] += 0.08
        }
      } else if (what === WHAT.ember) {
        const t = p[i + F.age] * 3 + p[i + F.seed]
        p[i + F.vx] += (Math.sin(t) * 1.1 - p[i + F.vx] * 0.9) * dt
        p[i + F.vz] += (Math.cos(t * 1.3) * 0.8 + 0.12 - p[i + F.vz] * 0.9) * dt
      } else if (what === WHAT.steam) {
        const drag = Math.exp(-dt * 1.5)
        p[i + F.vx] = p[i + F.vx] * drag + 0.05 * dt
        p[i + F.vy] = 0.3 + (p[i + F.vy] - 0.3) * drag
        p[i + F.vz] = p[i + F.vz] * drag + 0.12 * dt
      } else if (what === WHAT.smoke) {
        p[i + F.vy] += (0.35 - p[i + F.vy]) * dt * 0.4
      }
      p[i] += p[i + F.vx] * dt
      p[i + 1] += p[i + F.vy] * dt
      p[i + 2] += p[i + F.vz] * dt
    }
  }

  private card(kind: Kind, i: number, size: number, r: number, g: number, b: number, a: number, stretch: number, along: number, turn: number): void {
    const p = this.pool
    const at = this.n * 4
    this.place[at] = p[i]
    this.place[at + 1] = p[i + 1]
    this.place[at + 2] = p[i + 2]
    this.place[at + 3] = size
    this.color[at] = r
    this.color[at + 1] = g
    this.color[at + 2] = b
    this.color[at + 3] = a
    this.form[at] = KIND[kind]
    this.form[at + 1] = p[i + F.seed]
    this.form[at + 2] = turn
    this.form[at + 3] = stretch
    const h = this.n * 3
    this.heading[h] = p[i + F.vx] * along
    this.heading[h + 1] = p[i + F.vy] * along
    this.heading[h + 2] = p[i + F.vz] * along
    this.n++
  }

  update(dt: number, blow: number): void {
    // (a page that slept does not owe the fire a storm)
    if (dt > 0) this.step(Math.min(dt, 0.1), blow)
    this.n = 0
    const p = this.pool
    for (let k = 0; k < this.live; k++) {
      const i = k * STRIDE
      const u = p[i + F.age] / p[i + F.life]
      const size = p[i + F.size]
      switch (p[i + F.what]) {
        case WHAT.spark: {
          const v = Math.hypot(p[i + F.vx], p[i + F.vy], p[i + F.vz])
          const hot = 1 - u
          this.card('spark', i, size * (0.7 + 0.3 * hot), 2.1, 0.5 + 0.75 * hot, 0.07 + 0.3 * hot * hot, Math.min(1, hot * 1.8), 1 + Math.min(9, v * 2.1), 1 / Math.max(0.01, v), 0)
          break
        }
        case WHAT.ember: {
          const wink = 0.65 + 0.35 * Math.sin(p[i + F.age] * 11 + p[i + F.seed])
          this.card('spark', i, size, 2.4, 0.75 * wink, 0.12, Math.min(1, u * 8) * (1 - u) * 1.4 * wink, 1, 0, 0)
          break
        }
        case WHAT.flame:
          this.card('flame', i, size * (0.75 + u * 0.55), 1.7, 0.72, 0.2, Math.min(1, u * 5) * (1 - u) * 0.95, 1.7, 0, Math.sin(p[i + F.seed]) * 0.2)
          break
        case WHAT.steam:
          this.card('puff', i, size * (1 + u * 3.6), 0.84, 0.87, 0.9, Math.min(1, u * 7) * (1 - u) ** 1.6 * 0.42, 1, 0, p[i + F.spin] + u)
          break
        case WHAT.smoke:
          this.card('puff', i, size * (1 + u * 3.4), 0.24, 0.23, 0.225, Math.min(1, u * 6) * (1 - u) * 0.34, 1, 0, p[i + F.spin] + u * 0.6)
          break
        default:
          this.card('glow', i, size, 1.6, 0.75, 0.26, 1 - u, 1, 0, 0)
      }
    }
    for (const a of this.attrs) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.n * a.itemSize)
      a.needsUpdate = true
    }
    this.mesh.geometry.instanceCount = this.n
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
