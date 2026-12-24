// What flies, burns and dusts in the yard. Everything is worked out from the clock (no particles are kept), written into
// one instanced draw of soft cards, plus one of rocks for Stone. No lights are added, so no material ever recompiles.
import * as THREE from 'three'
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import { throwsAt, type Plan, type SoldierPose, type Throw } from './choreography.ts'
import { LAUNCH } from './clips.ts'
import type { Surfaces } from './surfaces.ts'

const KIND = { flame: 0, puff: 1, water: 2, wind: 3, spark: 4 } as const
type Kind = keyof typeof KIND
type Rgb = readonly [number, number, number]

/** Most cards and rocks drawn at once; what does not fit is left out. */
const MOST = { low: 220, high: 460 } as const
const ROCKS = 48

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
  vec2 along = (modelViewMatrix * vec4(aHeading, 0.0)).xy;
  float far = length(along);
  float c = cos(aForm.z), s = sin(aForm.z);
  // what flies lies along its way, as long as it is seen from the side
  vec2 up = far > 0.05 ? along / far : vec2(-s, c);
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
  float kind = vForm.x;
  float seed = vForm.y;
  float rough = n(p * 2.3 + seed) * 0.65 + n(p * 5.1 - seed) * 0.35;
  vec3 col = vColor.rgb;
  float cover = 0.0;
  float light = 0.0;
  if (kind < 0.5) {
    // a tongue: wide and hot at its foot, torn at its tip
    float up = p.y * 0.5 + 0.5;
    float wide = mix(0.78, 0.06, up * up);
    float body = 1.0 - abs(p.x + (rough - 0.5) * 0.7 * up) / wide;
    float heat = clamp(body * 1.3, 0.0, 1.0) * smoothstep(0.0, 0.16, up) * smoothstep(1.0, 0.45, up + (0.5 - rough) * 0.5);
    // (it covers nearly as much as it shines: many tongues on top of each other must stay fire, not turn white)
    col = mix(col * vec3(0.75, 0.2, 0.06), mix(col, vec3(1.0, 0.74, 0.3), smoothstep(0.65, 1.0, heat)), smoothstep(0.05, 0.65, heat));
    light = smoothstep(0.0, 0.5, heat);
    cover = light * 0.88;
  } else if (kind < 1.5) {
    float body = smoothstep(1.0, 0.15, r + (rough - 0.5) * 0.9);
    col *= 0.72 + 0.45 * smoothstep(-0.7, 0.8, p.y + (rough - 0.5));
    cover = body;
    light = body;
  } else if (kind < 2.5) {
    // a slug of water: clear in the middle, bright where it turns away, a glint on top
    float edge = r + (rough - 0.5) * 0.28;
    float body = smoothstep(0.92, 0.82, edge);
    float rim = smoothstep(0.35, 0.88, edge);
    float glint = smoothstep(0.24, 0.05, length(p - vec2(-0.28, 0.36)));
    col = mix(col * 0.55, vec3(0.86, 0.95, 1.0), rim * 0.75 + glint);
    cover = body * (0.45 + 0.5 * rim);
    light = body * (0.45 + 0.5 * rim + glint * 0.5);
  } else if (kind < 3.5) {
    // a blade of pressed air: a thin bright crescent, its trailing side torn away
    float bow = length(vec2(p.x, p.y + 0.55)) - 1.05 + p.x * p.x * 0.12;
    float body = smoothstep(0.34, 0.0, -bow) * smoothstep(0.05, 0.0, bow) * smoothstep(1.0, 0.55, abs(p.x));
    body *= 0.55 + 0.6 * n(vec2(p.x * 7.0, p.y * 2.0 + seed));
    cover = body * 0.35;
    light = body;
  } else {
    float body = pow(max(0.0, 1.0 - r), 2.4);
    cover = body * 0.2;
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

const AIR: Rgb = [0.86, 0.94, 0.98]
const COLORS: Readonly<Record<FactionId, Rgb>> = { stone: [0.62, 0.52, 0.4], flame: [1, 0.46, 0.1], gale: AIR, tide: [0.22, 0.55, 0.78] }
const DUST: Readonly<Record<FactionId, Rgb>> = { stone: [0.52, 0.45, 0.35], flame: [0.4, 0.34, 0.31], gale: [0.64, 0.6, 0.53], tide: [0.53, 0.53, 0.5] }

export class YardFx {
  readonly group = new THREE.Group()
  private readonly faction: FactionId
  private readonly fires: readonly THREE.Vector3[]
  private readonly quality: 'low' | 'high'
  private readonly cards: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly rocks: THREE.InstancedMesh | null
  private readonly most: number
  private readonly place: THREE.InstancedBufferAttribute
  private readonly color: THREE.InstancedBufferAttribute
  private readonly form: THREE.InstancedBufferAttribute
  private readonly heading: THREE.InstancedBufferAttribute
  private readonly dummy = new THREE.Object3D()
  private n = 0
  private stones = 0

  constructor(faction: FactionId, surfaces: Surfaces, fires: readonly THREE.Vector3[], quality: 'low' | 'high') {
    this.faction = faction
    this.fires = fires
    this.quality = quality
    this.most = MOST[quality]
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const attr = (name: string, size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.most * size), size).setUsage(THREE.DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    }
    this.place = attr('aPlace', 4)
    this.color = attr('aColor', 4)
    this.form = attr('aForm', 4)
    this.heading = attr('aHeading', 3)
    g.instanceCount = 0
    this.cards = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'training-yard-fx',
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
    this.cards.frustumCulled = false
    this.cards.renderOrder = 3
    this.group.add(this.cards)
    this.rocks = null
    if (faction === 'stone') {
      this.rocks = new THREE.InstancedMesh(rockShape(), surfaces.materials.stone, ROCKS)
      this.rocks.castShadow = true
      this.rocks.frustumCulled = false
      this.rocks.count = 0
      this.group.add(this.rocks)
    }
    this.group.name = 'training-yard-fx'
  }

  private card(kind: Kind, x: number, y: number, z: number, size: number, c: Rgb, alpha: number, seed = 0, turn = 0, long = 1, hx = 0, hy = 0, hz = 0): void {
    if (this.n >= this.most || alpha <= 0.004 || size <= 0) return
    const i = this.n++
    this.place.setXYZW(i, x, y, z, size)
    this.color.setXYZW(i, c[0], c[1], c[2], alpha)
    this.form.setXYZW(i, KIND[kind], seed, turn, long)
    this.heading.setXYZ(i, hx, hy, hz)
  }

  private rock(x: number, y: number, z: number, size: number, spin: number): void {
    if (!this.rocks || this.stones >= ROCKS || size <= 0.004) return
    const d = this.dummy
    d.position.set(x, Math.max(size * 0.5, y), z)
    d.rotation.set(spin * 1.3, spin, spin * 0.7)
    d.scale.setScalar(size)
    d.updateMatrix()
    this.rocks.setMatrixAt(this.stones++, d.matrix)
  }

  /**
   * One frame. `time`: the yard's own clock (fires); `drill`: seconds into the plan; `poses`: the soldiers as they
   * stand now, the first `count` of them. `plan` null: nobody is throwing.
   */
  update(time: number, plan: Plan | null, drill: number, poses: readonly SoldierPose[], count: number): void {
    this.n = this.stones = 0
    this.fires.forEach((f, i) => this.fire(f, time + i * 3.7, i))
    if (plan) for (const t of throwsAt(plan, this.faction, drill)) if (t.slot < count) (t.struck < 0 ? this.fly(t, drill) : this.hit(t))
    for (let i = 0; i < count; i++) this.body(poses[i], i)
    const { geometry } = this.cards
    geometry.instanceCount = this.n
    this.cards.visible = this.n > 0
    if (this.n) for (const a of [this.place, this.color, this.form, this.heading]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.n * a.itemSize)
      a.needsUpdate = true
    }
    if (this.rocks) {
      this.rocks.count = this.stones
      this.rocks.visible = this.stones > 0
      this.rocks.instanceMatrix.needsUpdate = true
    }
  }

  private fire(f: THREE.Vector3, t: number, at: number): void {
    const n = this.quality === 'high' ? 9 : 6
    for (let i = 0; i < n; i++) {
      const life = 0.62 + (i % 3) * 0.13
      const u = ((t + i * 0.37) / life) % 1
      const turn = Math.floor((t + i * 0.37) / life)
      const a = (i * 2.4 + turn * 1.7 + at) % 6.283
      const r = 0.12 * (1 - u * 0.7)
      const s = 0.23 * (0.55 + Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.6)
      this.card('flame', f.x + Math.cos(a) * r, f.y + 0.12 + u * 0.42, f.z + Math.sin(a) * r, s, [1, 0.5, 0.13], 0.8 * Math.sin(Math.PI * Math.min(1, u * 1.05)), i * 3.1 + turn * 0.77 + u, Math.sin(t * 3 + i) * 0.16, 1.5)
    }
    for (let i = 0; i < 3; i++) {
      const u = (t * 0.55 + i / 3) % 1
      this.card('spark', f.x + Math.sin(t * 2.1 + i * 2) * 0.22 * u, f.y + 0.3 + u * 1.3, f.z + Math.cos(t * 1.7 + i * 3) * 0.22 * u, 0.026, [1, 0.62, 0.24], (1 - u) * 1.4)
    }
    this.card('spark', f.x, f.y + 0.2, f.z, 0.75, [1, 0.42, 0.12], 0.22 + 0.04 * Math.sin(t * 11))
  }

  private fly(t: Throw, drill: number): void {
    const { from, to } = t
    const dx = to.x - from.x
    const dy = to.y - from.y
    const dz = to.z - from.z
    const u = t.flight
    const arc = (this.faction === 'stone' ? 0.42 : this.faction === 'gale' ? 0.05 : 0.2) * 4
    const at = (k: number): Rgb => [from.x + dx * k, from.y + dy * k + arc * k * (1 - k), from.z + dz * k]
    const [x, y, z] = at(u)
    const seed = t.id * 1.31
    const hy = dy + arc * (1 - 2 * u)
    const trail = this.quality === 'high' ? 8 : 5
    const far = Math.hypot(dx, dz)
    if (this.faction === 'stone') {
      this.rock(x, y, z, 0.17 + (t.id % 3) * 0.018, drill * 9 + seed)
      for (let i = 1; i < trail; i++) {
        const k = u - (i * 0.24) / far
        if (k < 0) break
        const p = at(k)
        this.card('puff', p[0], p[1], p[2], 0.09 + i * 0.022, DUST.stone, 0.3 * (1 - i / trail), seed + i)
      }
      return
    }
    if (this.faction === 'gale') {
      this.card('wind', x, y, z, 0.52, AIR, 0.95, drill * 5 + seed, 0, 1, dx, hy, dz)
      for (let i = 0; i < trail; i++) {
        const k = u - (0.15 + i * 0.22) / far
        if (k < 0) break
        const p = at(k)
        const a = i * 1.5 + drill * 16
        this.card('spark', p[0] + Math.cos(a) * 0.2, p[1] + Math.sin(a) * 0.2, p[2], 0.07, AIR, 0.5 * (1 - i / trail), 0, 0, 4, dx, hy, dz)
      }
      return
    }
    const fire = this.faction === 'flame'
    for (let i = trail; i >= 0; i--) {
      const k = u - (i * (fire ? 0.17 : 0.13)) / far
      if (k < 0) continue
      const p = at(k)
      const s = 0.23 * (1 - i / (trail + 2))
      const wob = 0.05 * (i / trail)
      const ox = Math.sin(seed + i * 2 + drill * 21) * wob
      if (fire) this.card(i === 0 ? 'spark' : 'flame', p[0] + ox, p[1] + wob * Math.cos(i * 3 + drill * 17), p[2], i === 0 ? 0.34 : s * 1.15, i === 0 ? [1, 0.55, 0.18] : COLORS.flame, i === 0 ? 0.6 : 0.95 * (1 - i / (trail + 3)), seed + i + drill * 3, 0, 1.6, -dx, -hy, -dz)
      else this.card('water', p[0] + ox, p[1] + wob * Math.cos(i * 3), p[2], s * 0.85, COLORS.tide, 0.95, seed + i + drill * 2.4, 0, 1.7, dx, hy, dz)
    }
    if (!fire) this.card('puff', x, y, z, 0.24, [0.8, 0.9, 0.95], 0.16, seed + drill)
  }

  private hit(t: Throw): void {
    const age = t.struck
    const { x, y, z } = t.to
    const r = makeRng(t.id * 7 + 5)
    const n = this.quality === 'high' ? 12 : 7
    const f = this.faction
    const gone = clamp(1 - age / 0.85, 0, 1)
    if (f === 'flame') {
      this.card('spark', x, y, z + 0.1, 0.55 + age * 2.4, [1, 0.5, 0.16], 0.7 * clamp(1 - age / 0.2, 0, 1))
      for (let i = 0; i < 5; i++) {
        const a = r() * 6.283
        const d = 0.12 + age * 0.5
        this.card('flame', x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6 + age * 0.5, z + 0.12 + age * 0.3, 0.26 * clamp(1 - age / 0.5, 0, 1) + 0.04, COLORS.flame, clamp(1 - age / 0.5, 0, 1), i * 2 + age * 4, 0, 1.4)
      }
      for (let i = 0; i < 3; i++) this.card('puff', x + (r() - 0.5) * 0.3, y + 0.1 + age * (0.6 + r() * 0.4), z + 0.15, 0.16 + age * 0.4, [0.16, 0.15, 0.14], 0.32 * gone * clamp(age * 6, 0, 1), i * 5)
    }
    if (f === 'stone' || f === 'gale') for (let i = 0; i < 4; i++) this.card('puff', x + (r() - 0.5) * 0.4, y + (r() - 0.5) * 0.4 + age * 0.15, z + 0.1 + age * (0.5 + r() * 0.5), 0.15 + age * 0.5, f === 'stone' ? DUST.stone : AIR, (f === 'stone' ? 0.5 : 0.16) * gone, i * 3 + t.id)
    if (f === 'gale') this.card('wind', x, y, z + 0.15, 0.4 + age * 2.6, AIR, 0.8 * clamp(1 - age / 0.22, 0, 1), 0, r() * 6)
    if (f === 'tide') this.card('puff', x, y, z + 0.15 + age * 0.5, 0.25 + age * 0.8, [0.82, 0.9, 0.94], 0.4 * gone * gone, t.id)
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283
      const v = 0.8 + r() * 2.2
      const vx = Math.cos(a) * v
      const vy = Math.sin(a) * v + 1.2
      const vz = 0.7 + r() * 2
      const py = y + vy * age - 4.9 * age * age
      if (py < 0.03) continue
      const px = x + vx * age
      const pz = z + 0.05 + vz * age
      const s = 0.02 + r() * 0.03
      if (f === 'stone') this.rock(px, py, pz, s * 1.5 * Math.min(1, gone * 3), age * (6 + i) + i)
      else if (f === 'tide') this.card('water', px, py, pz, s * 1.3, COLORS.tide, 0.9 * gone, i, 0, 2, vx, vy - 9.8 * age, vz)
      else if (f === 'flame') this.card('spark', px, py + 1.5 * age * age, pz, s, [1, 0.6, 0.22], 1.6 * gone, 0, 0, 2.5, vx, vy - 6 * age, vz)
      // the wind has nothing of its own to throw: it is the butt's straw that flies
      else this.card('puff', px, py + 3 * age * age, pz, s * 0.8, [0.72, 0.58, 0.3], 0.9 * gone, i, i, 3)
    }
  }

  /** What one body stirs up: an element gathering in the hands, dust under a shove or a landing. */
  private body(p: SoldierPose, i: number): void {
    const s = Math.sin(p.yaw)
    const c = Math.cos(p.yaw)
    if (p.clip === 'cast') {
      const left = LAUNCH[this.faction] - p.time
      if (left > 0 && left < 0.4) {
        const u = 1 - left / 0.4
        const x = p.x + s * 0.5
        const z = p.z + c * 0.5
        const n = this.quality === 'high' ? 6 : 4
        for (let k = 0; k < n; k++) {
          const a = k * 2.4 + u * 4 + i
          const d = (1 - u) * 0.5 + 0.06
          const at: Rgb = [x + Math.cos(a) * d * c, 1.2 + Math.sin(a) * d - (this.faction === 'stone' ? (1 - u) * 0.7 : 0), z - Math.cos(a) * d * s]
          if (this.faction === 'stone') this.rock(...at, 0.05 * u + 0.015, a * 2)
          else this.card(this.faction === 'flame' ? 'flame' : this.faction === 'tide' ? 'water' : 'spark', ...at, this.faction === 'gale' ? 0.05 : 0.05 + 0.08 * u, COLORS[this.faction], u, k + u * 3, a, 1.4)
        }
      }
      return
    }
    // seconds since the feet came down hard in this clip
    const DOWN: Partial<Record<SoldierPose['clip'], number>> = { shove: 0.62, frontFlip: 29 / 30, flipLeft: 28 / 30, flipRight: 29 / 30, backFlip: 0.93, flyingKick: 1.15 }
    const mark = DOWN[p.clip]
    const age = mark === undefined ? -1 : p.time - mark
    if (age < 0 || age > 0.65) return
    const u = age / 0.65
    const big = p.clip === 'shove' ? 0.75 : 1
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + i
      const d = 0.16 + u * 0.4 * big
      this.card('puff', p.x + Math.cos(a) * d, 0.07 + u * 0.13, p.z + Math.sin(a) * d, (0.1 + u * 0.22) * big, DUST[this.faction], 0.3 * (1 - u) * (1 - u), k * 3 + i)
    }
  }

  info(): { cards: number; rocks: number } {
    return { cards: this.n, rocks: this.stones }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.cards.geometry.dispose()
    this.cards.material.dispose()
    this.rocks?.geometry.dispose()
    this.rocks?.dispose()
  }
}

/** A broken stone, about 1 m across, its own colours for the painted surfaces. */
function rockShape(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.62, 2)
  const p = g.getAttribute('position')
  const v = new THREE.Vector3()
  const cuts = [[1, 0.3, 0.2, 0.5], [-0.6, 0.8, 0.1, 0.52], [0.1, -0.9, 0.5, 0.46], [-0.3, -0.2, -1, 0.5], [0.4, 0.5, 0.9, 0.53], [-0.9, -0.4, 0.4, 0.49]].map(([x, y, z, d]) => new THREE.Plane(new THREE.Vector3(x, y, z).normalize(), -d))
  const color = new Float32Array(p.count * 3).fill(0.85)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    for (const c of cuts) {
      const over = c.distanceToPoint(v)
      if (over > 0) v.addScaledVector(c.normal, -over)
    }
    p.setXYZ(i, v.x, v.y * 0.86, v.z)
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  g.computeVertexNormals()
  return g
}
