// The ground under a Siege Champion's attacks: the marked zones that fill up while it winds up, what bursts out of them
// when the blow lands, and the scar that is left. It draws the very `BossZone`s that `bossAttackPatterns.ts` hits with.
// Fixed pools, no lights, nothing made during a fight: at most six draw calls. Flame, smoke, spray and wind come out
// of the game's own pool of soft cards (`plumes()`), where there is one.
import * as THREE from 'three'
import { plumes } from '../../../game/plumes.ts'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { BossZone } from './bossAttackPatterns.ts'
import { SIEGE_BOSSES, type BossDetail } from './bossConfig.ts'
import { crystal, hewn } from './bossSmithy.ts'

export const GROUND_FX = {
  /** Zones on the ground at once, scars included; the oldest goes first. */
  zones: 20,
  /** Points along each side of a zone's sheet, which lies on the ground's own shape. */
  grid: 24,
  spikes: { low: 40, medium: 70, high: 110 },
  chunks: { low: 36, medium: 70, high: 120 },
  /** Seconds a scar stays, and a broken-off warning takes to go. */
  scar: 6,
  cancel: 0.3,
} as const

const SHAPES = { disc: 0, ring: 1, cone: 2, lane: 3 } as const
const KIND: Readonly<Record<FactionId, number>> = { tide: 0, stone: 1, flame: 2, gale: 3 }

// (a zone's numbers are `flat`: blended between corners they come out a hair apart, and the frame of the blow would flicker)
const VERT = /* glsl */ `
  attribute vec2 aAt; attribute vec4 aZone; attribute vec4 aWhen;
  varying vec2 vAt; flat varying vec4 vZone; flat varying vec4 vWhen; varying vec2 vWorld;
  void main() {
    vAt = aAt; vZone = aZone; vWhen = aWhen; vWorld = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

const FRAG = /* glsl */ `
  uniform float uTime, uKind; uniform vec3 uGlow;
  varying vec2 vAt; flat varying vec4 vZone; flat varying vec4 vWhen; varying vec2 vWorld;
  float h(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  float vein(vec2 p, float w) { vec2 q = p + 0.5 * vec2(n(p * 1.7), n(p * 1.7 + 9.0)); return 1.0 - smoothstep(0.0, w, abs(n(q * 0.9) - 0.5)); }
  void main() {
    float r = length(vAt), inner = vZone.x, outer = vZone.y, half_ = vZone.z, shape = vZone.w;
    // how far outside the zone's edge this spot is (m; inside below 0), and how far along the zone it lies (0..1)
    float d, along;
    if (shape > 2.5) { d = max(abs(vAt.x) - half_, max(inner - vAt.y, vAt.y - outer)); along = (vAt.y - inner) / (outer - inner); }
    else {
      d = max(r - outer, inner > 0.0 ? inner - r : -99.0); along = (r - inner) / (outer - inner);
      if (shape > 1.5) d = max(d, (abs(atan(vAt.x, vAt.y)) - half_) * r);
    }
    float start = vWhen.x, hit = vWhen.y, gone = vWhen.z;
    float px = max(fwidth(d), 0.012);
    vec3 glow = vec3(0.0); float cover = 0.0; vec3 paint = vec3(0.0);
    if (uTime < hit) {
      // the warning: a dark bed so it reads by day, a bright rim, and a tide of light that reaches the rim as the blow lands
      float t = clamp((uTime - start) / max(0.01, hit - start), 0.0, 1.0);
      float in_ = 1.0 - smoothstep(-px, px, d);
      float rim = 1.0 - smoothstep(0.05, 0.05 + px * 1.5, abs(d + 0.07));
      float hem = (1.0 - smoothstep(0.0, 0.32, d)) * smoothstep(-px, px, d);
      float full = in_ * (1.0 - smoothstep(t - 0.015, t + 0.015, along));
      float front = in_ * exp(-pow((along - t) * (outer - inner) * 3.2, 2.0));
      float grain;
      if (uKind < 0.5) grain = pow(n(vWorld * 2.0 + 3.0 * n(vWorld * 3.0)), 2.0) * 1.2 + 0.5 * vein(vWorld * 1.6, 0.05);
      else if (uKind < 1.5) grain = 0.9 * vein(vWorld * 0.9, 0.06) + 0.25;
      else if (uKind < 2.5) grain = 0.9 * vein(vWorld * 1.1 + vec2(0.0, uTime * 0.15), 0.09) + 0.3 * n(vWorld * 3.0 - uTime);
      else grain = 0.25 + 0.75 * smoothstep(0.55, 0.95, sin(atan(vAt.x, vAt.y) * 5.0 + r * 1.6 - uTime * 7.0) * 0.5 + 0.5);
      float late = smoothstep(0.72, 1.0, t), beat = 0.75 + 0.25 * sin(uTime * (9.0 + 14.0 * late));
      float in2 = smoothstep(0.0, 0.12, t);
      paint = uGlow * 0.16;
      cover = max(in_ * (0.42 + 0.14 * full), hem * 0.45) * in2;
      glow = uGlow * (rim * (0.9 + late) + full * grain * (0.5 + 0.7 * late) * beat + front * 1.1 + in_ * 0.07) + vec3(1.0, 0.96, 0.9) * (rim * 0.5 * late + front * 0.35);
      glow *= in2;
      // broken off: it goes out
      float out_ = gone < hit ? clamp((gone - uTime) / ${GROUND_FX.cancel.toFixed(2)}, 0.0, 1.0) : 1.0;
      glow *= out_; cover *= out_;
    } else {
      float t = uTime - hit, left = clamp((gone - uTime) / (gone - hit), 0.0, 1.0);
      float rough = d + (n(vWorld * 1.7) - 0.5) * 1.3 + (n(vWorld * 6.0) - 0.5) * 0.4;
      float in_ = 1.0 - smoothstep(-0.5, 0.05, rough);
      float fade = smoothstep(0.0, 0.45, left), flash = exp(-t * 9.0);
      float crack = vein(vWorld * 0.8, 0.045), fine = vein(vWorld * 2.1 + 4.0, 0.05);
      if (uKind < 0.5) {
        float frost = smoothstep(0.25, 0.75, n(vWorld * 1.2) * 0.6 + n(vWorld * 7.0) * 0.5);
        paint = mix(vec3(0.5, 0.68, 0.8), vec3(0.9, 0.96, 1.0), frost + fine * 0.5); cover = in_ * (0.35 + 0.55 * frost) * fade;
      } else if (uKind < 1.5) { paint = vec3(0.045, 0.036, 0.026); cover = in_ * max(0.24 + 0.2 * n(vWorld * 4.0), max(crack, fine * 0.7) * 0.92) * fade; glow = uGlow * crack * in_ * exp(-t * 2.4) * 0.9; }
      else if (uKind < 2.5) { paint = vec3(0.022, 0.017, 0.015); cover = in_ * (0.6 + 0.3 * n(vWorld * 3.0)) * fade; glow = mix(vec3(0.9, 0.08, 0.01), vec3(1.0, 0.55, 0.15), exp(-t)) * max(crack, fine * 0.6) * in_ * 1.8 * exp(-t * 0.65); }
      else { float swirl = smoothstep(0.45, 1.0, sin(atan(vAt.x, vAt.y) * 4.0 + r * 1.4 + n(vWorld) * 2.0)); paint = vec3(0.11, 0.095, 0.075); cover = in_ * (0.14 + 0.36 * swirl) * fade; glow = uGlow * fine * in_ * exp(-t * 5.0) * 1.4; }
      glow += (uGlow * 1.2 + 0.5) * in_ * flash;
    }
    if (cover < 0.003 && glow.r + glow.g + glow.b < 0.003) discard;
    gl_FragColor = vec4(paint * cover + glow, cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

/** What bursts up: a wall of light and thrown matter running out from the blow. */
const WAVE_FRAG = /* glsl */ `
  uniform float uAge, uKind, uTime; uniform vec3 uGlow; varying vec2 vUv;
  float h(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    // (the pattern meets itself where the wall closes: it runs on a circle)
    float a = vUv.x * 6.28318; vec2 c = vec2(cos(a), sin(a)) * 6.0;
    float torn = n(c + vec2(0.0, vUv.y * 2.0 - uAge * 3.0)) * 0.65 + n(c * 3.1 + vUv.y * 5.0) * 0.35;
    float body = smoothstep(vUv.y - 0.12, vUv.y + 0.3, torn) * (1.0 - vUv.y);
    float k = (1.0 - uAge) * (1.0 - uAge);
    vec3 col = uKind > 0.5 && uKind < 1.5 ? vec3(0.42, 0.33, 0.22) : mix(uGlow, vec3(1.0), 0.35 * (1.0 - vUv.y));
    float solid = uKind > 0.5 && uKind < 1.5 ? 0.75 : 0.18;
    float v = body * k;
    gl_FragColor = vec4(col * v * (uKind > 0.5 && uKind < 1.5 ? 0.8 : 1.1), v * solid);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const OVER: THREE.ShaderMaterialParameters = {
  transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
}

interface Spike { x: number; y: number; z: number; born: number; high: number; wide: number; lean: THREE.Quaternion; stays: number }
interface Chunk { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; life: number; spin: THREE.Vector3; rot: THREE.Euler; floor: number }

const STUFF: Readonly<Record<FactionId, THREE.MeshStandardMaterialParameters>> = {
  tide: { color: 0xa8daee, roughness: 0.15, emissive: 0x2a7da0, emissiveIntensity: 0.35 },
  stone: { color: 0x6d675c, roughness: 0.95 },
  flame: { color: 0x141116, roughness: 0.2, emissive: 0xff4a10, emissiveIntensity: 0.22 },
  gale: { color: 0x8c8471, roughness: 0.95 },
}

const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0)
const M = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const P = new THREE.Vector3()
const S = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

export class BossGroundFx {
  /** Called with the marks as they are made, before anything is compiled: `siege-told-ground` gives the zones its look here. */
  static onMade: ((root: THREE.Group) => void) | null = null
  readonly root = new THREE.Group()
  private readonly faction: FactionId
  private readonly ground: (x: number, z: number) => number
  private readonly detail: BossDetail
  private time = 0
  private next = 0
  private readonly sheet: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly slots: { hit: number; gone: number }[] = []
  private readonly spikes: THREE.InstancedMesh
  private readonly spikeList: Spike[] = []
  private readonly chunks: THREE.InstancedMesh
  private readonly chunkList: Chunk[] = []
  private readonly waves: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; age: number; life: number; from: number; to: number; high: number }[] = []
  private readonly bolts: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null
  private boltLeft = 0
  private readonly rnd = makeRng(4711)

  constructor(faction: FactionId, ground: (x: number, z: number) => number, detail: BossDetail) {
    this.faction = faction
    this.ground = ground
    this.detail = detail
    this.root.name = 'siege-boss-ground'
    const glow = { value: new THREE.Color(SIEGE_BOSSES[faction].glow) }

    // every zone is a sheet of its own in one mesh
    const n = GROUND_FX.grid + 1
    const per = n * n
    const all = per * GROUND_FX.zones
    const g = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['aAt', 2], ['aZone', 4], ['aWhen', 4]] as const) {
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(all * size), size).setUsage(THREE.DynamicDrawUsage))
    }
    const index: number[] = []
    for (let s = 0; s < GROUND_FX.zones; s++) {
      this.slots.push({ hit: 0, gone: 0 })
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
        const a = s * per + j * n + i
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
      }
    }
    g.setIndex(index)
    this.sheet = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uKind: { value: KIND[faction] }, uGlow: glow }, vertexShader: VERT, fragmentShader: FRAG, ...OVER,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }))
    this.sheet.material.customProgramCacheKey = () => 'eb-siege-boss-ground'
    this.sheet.frustumCulled = false
    this.sheet.renderOrder = 2

    const stuff = new THREE.MeshStandardMaterial({ name: `boss-burst-${faction}`, ...STUFF[faction], flatShading: faction !== 'stone' })
    const pillar = faction === 'stone' ? hewn(0.9, 1.2, 0.8, 9, 5, 0.06).translate(0, 0.35, 0) : crystal(1, 0.2, 9, 0.1)
    this.spikes = new THREE.InstancedMesh(pillar, stuff, GROUND_FX.spikes[detail])
    this.chunks = new THREE.InstancedMesh(faction === 'tide' ? crystal(0.8, 0.3, 6).translate(0, -0.4, 0) : hewn(1, 0.8, 0.9, 3, 3, 0.08), stuff, GROUND_FX.chunks[detail])
    for (const m of [this.spikes, this.chunks]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false
      m.castShadow = detail !== 'low'
      m.receiveShadow = true
      for (let i = 0; i < m.count; i++) m.setMatrixAt(i, NOWHERE)
    }
    const wall = new THREE.CylinderGeometry(1, 0.94, 1, 48, 6, true).translate(0, 0.5, 0)
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(wall, new THREE.ShaderMaterial({
        uniforms: { uAge: { value: 1 }, uKind: { value: KIND[faction] }, uTime: this.sheet.material.uniforms.uTime, uGlow: glow },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: WAVE_FRAG, side: THREE.DoubleSide, ...OVER,
      }))
      mesh.material.customProgramCacheKey = () => 'eb-siege-boss-wave'
      mesh.scale.setScalar(0.001)
      mesh.frustumCulled = false
      mesh.renderOrder = 3
      this.waves.push({ mesh, age: 1, life: 1, from: 0, to: 0, high: 0 })
      this.root.add(mesh)
    }
    this.bolts = null
    if (faction === 'gale') {
      const b = new THREE.BufferGeometry()
      b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BOLTS * BOLT_STEPS * 12 * 3), 3).setUsage(THREE.DynamicDrawUsage))
      this.bolts = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ name: 'boss-bolt', color: new THREE.Color(2.2, 2.8, 3.6), side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
      this.bolts.frustumCulled = false
      this.root.add(this.bolts)
    }
    this.root.add(this.sheet, this.spikes, this.chunks)
    BossGroundFx.onMade?.(this.root)
  }

  /** Marks the zones of an attack whose blow lands in `windup` seconds. */
  warn(zones: readonly BossZone[], windup: number): void {
    for (const z of zones) this.lay(z, this.time, this.time + windup + z.delay)
  }

  /** The wind-up came to nothing: what has not been hit goes out. */
  cancel(): void {
    this.slots.forEach((s, i) => {
      if (s.hit > this.time && s.gone > this.time) this.when(i, undefined, this.time + GROUND_FX.cancel)
    })
  }

  private lay(q: BossZone, start: number, hit: number): void {
    const slot = this.next
    this.next = (this.next + 1) % GROUND_FX.zones
    const n = GROUND_FX.grid + 1
    const { position, aAt, aZone, aWhen } = this.sheet.geometry.attributes as Record<string, THREE.BufferAttribute>
    const [s, c] = [Math.sin(q.yaw), Math.cos(q.yaw)]
    const edge = 0.6
    const wide = q.shape === 'lane' ? q.half + edge : q.shape === 'cone' && q.half < Math.PI / 2 ? Math.sin(q.half) * q.outer + edge : q.outer + edge
    const from = q.shape === 'lane' ? q.inner - edge : q.shape === 'cone' && q.half < Math.PI / 2 ? -edge : -q.outer - edge
    const to = q.outer + edge
    const gone = hit + GROUND_FX.scar
    let k = slot * n * n
    for (let j = 0; j < n; j++) {
      const along = from + ((to - from) * j) / (n - 1)
      for (let i = 0; i < n; i++, k++) {
        const side = -wide + (2 * wide * i) / (n - 1)
        const x = q.x + s * along + c * side
        const z = q.z + c * along - s * side
        position.setXYZ(k, x, this.ground(x, z) + 0.06, z)
        aAt.setXY(k, side, along)
        aZone.setXYZW(k, q.inner, q.outer, q.half, SHAPES[q.shape])
        aWhen.setXYZW(k, start, hit, gone, 0)
      }
    }
    for (const a of [position, aAt, aZone]) {
      a.addUpdateRange(slot * n * n * a.itemSize, n * n * a.itemSize)
      a.needsUpdate = true
    }
    aWhen.needsUpdate = true
    this.slots[slot] = { hit, gone }
  }

  private when(slot: number, hit: number | undefined, gone: number): void {
    const per = (GROUND_FX.grid + 1) ** 2
    const a = this.sheet.geometry.attributes.aWhen as THREE.BufferAttribute
    for (let k = slot * per; k < (slot + 1) * per; k++) {
      if (hit !== undefined) a.setY(k, hit)
      a.setZ(k, gone)
    }
    a.needsUpdate = true
    this.slots[slot].gone = gone
    if (hit !== undefined) this.slots[slot].hit = hit
  }

  /** A blow lands on a zone. `strength` 1 is the slam itself; what follows it is smaller. */
  burst(q: BossZone, strength = 1): void {
    const { rnd, faction } = this
    const area = q.shape === 'lane' ? (q.outer - q.inner) * q.half * 2 : (q.outer ** 2 - q.inner ** 2) * (q.shape === 'cone' ? q.half : Math.PI)
    const share = { low: 0.4, medium: 0.7, high: 1 }[this.detail]
    const spot = (edge: number): [number, number] => {
      // anywhere in the zone, or (edge 1) near its rim
      const k = edge > 0 ? 0.62 + 0.34 * rnd() : Math.sqrt(rnd())
      if (q.shape === 'lane') {
        const [a, b] = [q.inner + (q.outer - q.inner) * rnd(), (rnd() * 2 - 1) * q.half * 0.8]
        return [q.x + Math.sin(q.yaw) * a + Math.cos(q.yaw) * b, q.z + Math.cos(q.yaw) * a - Math.sin(q.yaw) * b]
      }
      const r = q.inner + (q.outer - q.inner) * k
      const a = q.yaw + (q.shape === 'cone' ? (rnd() * 2 - 1) * q.half : rnd() * Math.PI * 2)
      return [q.x + Math.sin(a) * r, q.z + Math.cos(a) * r]
    }
    if (faction !== 'gale') {
      const n = Math.round(Math.min(34, area * (q.shape === 'lane' ? 0.75 : 0.26)) * share)
      for (let i = 0; i < n; i++) {
        const [x, z] = spot(q.shape === 'lane' ? 0 : 1)
        // they lean away from the blow
        const out = Math.atan2(x - q.x, z - q.z)
        const tilt = (0.25 + 0.45 * rnd()) * (q.shape === 'lane' ? 0.6 : 1)
        const high = (faction === 'stone' ? 0.75 : 1.5) * (0.55 + 0.75 * rnd()) * (0.75 + 0.25 * strength)
        const lean = new THREE.Quaternion().setFromAxisAngle(P.set(Math.cos(out), 0, -Math.sin(out)), tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rnd() * 6.28))
        if (this.spikeList.length >= GROUND_FX.spikes[this.detail]) this.spikeList.shift()
        this.spikeList.push({ x, y: this.ground(x, z), z, born: this.time + rnd() * 0.07, high, wide: high * (0.75 + 0.4 * rnd()), lean, stays: 1.5 + rnd() * 1.1 })
      }
    }
    const thrown = Math.round(Math.min(40, area * 0.35) * share)
    for (let i = 0; i < thrown; i++) {
      const [x, z] = spot(0)
      const a = Math.atan2(x - q.x, z - q.z) + (rnd() - 0.5) * 0.6
      const v = 1.5 + rnd() * 5
      if (this.chunkList.length >= GROUND_FX.chunks[this.detail]) this.chunkList.shift()
      this.chunkList.push({
        x, y: this.ground(x, z) + 0.1, z, vx: Math.sin(a) * v, vy: 4 + rnd() * 6.5 * strength, vz: Math.cos(a) * v, floor: this.ground(x, z),
        size: (0.08 + 0.3 * rnd() ** 3) * (faction === 'stone' ? 1.5 : 1), life: 1.8 + rnd(), spin: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(18), rot: new THREE.Euler(rnd() * 6, rnd() * 6, 0),
      })
    }
    if (q.shape === 'disc' || q.shape === 'ring') {
      const w = this.waves.reduce((a, b) => (a.age > b.age ? a : b))
      Object.assign(w, { age: 0, life: 0.55 + q.outer * 0.02, from: Math.max(0.6, q.inner * 0.9), to: q.outer * 1.04, high: (faction === 'gale' ? 2.4 : 1.7) * (0.6 + 0.4 * strength) })
      w.mesh.position.set(q.x, this.ground(q.x, q.z) - 0.1, q.z)
    }
    if (this.bolts && q.shape !== 'cone') this.lightning(q, spot)
    this.cards(q, spot, strength)
  }

  private lightning(q: BossZone, spot: (edge: number) => [number, number]): void {
    const p = this.bolts!.geometry.attributes.position as THREE.BufferAttribute
    let k = 0
    for (let b = 0; b < BOLTS; b++) {
      const [x1, z1] = b === 0 && q.shape === 'disc' ? [q.x, q.z] : spot(1)
      let [x, y, z] = [x1 + (this.rnd() - 0.5) * 5, 17, z1 + (this.rnd() - 0.5) * 5]
      const floor = this.ground(x1, z1)
      for (let i = 1; i <= BOLT_STEPS; i++) {
        const t = i / BOLT_STEPS
        const jag = (1 - t) * 1.3 + (i < BOLT_STEPS ? 0.35 : 0)
        const [nx, ny, nz] = [x + (x1 - x) / (BOLT_STEPS - i + 1) + (this.rnd() - 0.5) * jag, 17 + (floor - 17) * t, z + (z1 - z) / (BOLT_STEPS - i + 1) + (this.rnd() - 0.5) * jag]
        const w = b === 0 ? 0.09 : 0.045
        // two crossed ribbons a stretch
        for (const [ox, oz] of [[w, 0], [0, w]]) {
          p.setXYZ(k++, x - ox, y, z - oz); p.setXYZ(k++, x + ox, y, z + oz); p.setXYZ(k++, nx - ox, ny, nz - oz)
          p.setXYZ(k++, nx - ox, ny, nz - oz); p.setXYZ(k++, x + ox, y, z + oz); p.setXYZ(k++, nx + ox, ny, nz + oz)
        }
        ;[x, y, z] = [nx, ny, nz]
      }
    }
    p.needsUpdate = true
    this.boltLeft = BOLT_TIME
  }

  private cards(q: BossZone, spot: (edge: number) => [number, number], strength: number): void {
    const c = plumes()
    if (!c) return
    const { rnd, faction } = this
    const y = this.ground(q.x, q.z)
    const middle = q.shape === 'disc'
    if (faction === 'flame') {
      if (middle) c.fireball(q.x, y + 0.6, q.z, y, Math.min(4, q.outer * 0.75) * strength, q.outer < 3.5)
      for (let i = c.count(middle ? 8 : 18); i > 0; i--) {
        const [x, z] = spot(0)
        const f = this.ground(x, z)
        c.flame(x, f + 0.2, z, (x - q.x) * 0.35, 2 + rnd() * 2, (z - q.z) * 0.35, 0.5 + rnd() * 0.6, 0.9 + rnd() * 0.8, f)
        if (i % 3 === 0) c.smoke(x, f + 0.8, z, 0, 1.4, 0, 1.8 + rnd(), 2, f, 0x2c2622, 0.5)
      }
    } else if (faction === 'tide') {
      if (middle) c.burst(q.x, y + 0.2, q.z, y, Math.min(3.4, q.outer * 0.6) * strength)
      for (let i = c.count(12); i > 0; i--) {
        const [x, z] = spot(0)
        c.smoke(x, this.ground(x, z) + 0.4, z, (rnd() - 0.5) * 2, 0.6, (rnd() - 0.5) * 2, 1.6 + rnd(), 1.8 + rnd(), this.ground(x, z), 0xdcecf4, 0.4, 0.15)
      }
    } else if (faction === 'gale') {
      if (middle) c.gust(q.x, q.z, y, Math.min(3.6, q.outer * 0.65) * strength)
      for (let i = c.count(q.shape === 'cone' ? 26 : 14); i > 0; i--) {
        const [x, z] = spot(0)
        const a = q.shape === 'cone' ? Math.atan2(x - q.x, z - q.z) : Math.atan2(x - q.x, z - q.z) + 1.1
        const v = q.shape === 'cone' ? 15 : 7
        c.wisp(x, this.ground(x, z) + 0.4 + rnd() * 1.6, z, Math.sin(a) * v, 0.6, Math.cos(a) * v, 0.45 + rnd() * 0.3, 0.32 + rnd() * 0.3, y, 7, 0xeaf6ff, 0.75)
        if (i % 3 === 0) c.smoke(x, this.ground(x, z) + 0.3, z, Math.sin(a) * v * 0.5, 0.8, Math.cos(a) * v * 0.5, 1.1 + rnd(), 1.5, y, 0x9a8d78, 0.35)
      }
    } else {
      for (let i = c.count(middle ? 16 : 12); i > 0; i--) {
        const [x, z] = spot(1)
        const a = Math.atan2(x - q.x, z - q.z)
        c.smoke(x, this.ground(x, z) + 0.3, z, Math.sin(a) * 5, 1 + rnd() * 1.6, Math.cos(a) * 5, 1.5 + rnd() * 1.2, 1.7 + rnd() * 1.3, y, 0x8c7c64, 0.6, 0.3)
      }
    }
    if (strength >= 1 && middle && faction !== 'stone') c.glow(q.x, y + 1, q.z, 0.28, q.outer * 1.5, SIEGE_BOSSES[faction].glow, 0.7)
  }

  /** Dust from a heavy foot. */
  footfall(x: number, z: number): void {
    const c = plumes()
    if (!c) return
    const y = this.ground(x, z)
    for (let i = c.count(3); i > 0; i--) {
      const a = this.rnd() * 6.28
      c.smoke(x, y + 0.15, z, Math.sin(a) * 2, 0.4, Math.cos(a) * 2, 0.8, 0.9, y, this.faction === 'tide' ? 0xd2e2ea : 0x8f806a, 0.35, 0.2)
    }
  }

  update(dt: number): void {
    this.time += dt
    this.sheet.material.uniforms.uTime.value = this.time
    this.sheet.visible = this.slots.some((s) => s.gone > this.time) || this.time < 0.5 // (seen by a first compile)
    let shown = 0
    for (let i = this.spikeList.length - 1; i >= 0; i--) if (this.time > this.spikeList[i].born + this.spikeList[i].stays + 0.7) this.spikeList.splice(i, 1)
    for (const s of this.spikeList) {
      const t = this.time - s.born
      const up = t <= 0 ? 0 : t < 0.1 ? (t / 0.1) * 1.12 : t < 0.2 ? 1.12 - 1.2 * (t - 0.1) : 1
      const sunk = Math.max(0, (t - s.stays) / 0.7) ** 2
      this.spikes.setMatrixAt(shown++, M.compose(P.set(s.x, s.y - sunk * s.high * 1.1 - 0.05, s.z), s.lean, S.set(s.wide * Math.min(1, up + 0.2) * (up > 0 ? 1 : 0), s.high * up, s.wide * (up > 0 ? 1 : 0))))
    }
    this.trim(this.spikes, shown)
    shown = 0
    for (let i = this.chunkList.length - 1; i >= 0; i--) if ((this.chunkList[i].life -= dt) <= 0) this.chunkList.splice(i, 1)
    for (const c of this.chunkList) {
      c.vy -= 19 * dt
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.z += c.vz * dt
      if (c.y < c.floor + c.size * 0.3 && c.vy < 0) {
        c.y = c.floor + c.size * 0.3
        c.vy *= -0.32
        c.vx *= 0.55
        c.vz *= 0.55
        c.spin.multiplyScalar(0.45)
      }
      c.rot.set(c.rot.x + c.spin.x * dt, c.rot.y + c.spin.y * dt, c.rot.z + c.spin.z * dt)
      this.chunks.setMatrixAt(shown++, M.compose(P.set(c.x, c.y, c.z), Q.setFromEuler(c.rot), S.setScalar(c.size * Math.min(1, c.life * 3))))
    }
    this.trim(this.chunks, shown)
    for (const w of this.waves) {
      w.age = Math.min(1, w.age + dt / w.life)
      const out = 1 - (1 - w.age) ** 2.4
      const r = w.from + (w.to - w.from) * out
      w.mesh.scale.set(r, Math.max(0.001, w.high * (0.4 + 0.6 * Math.sin(Math.min(1, w.age * 2.2) * 1.57)) * (1 - w.age * 0.5)), r)
      w.mesh.visible = w.age < 1 || this.time < 0.5
      w.mesh.material.uniforms.uAge.value = w.age
    }
    if (this.bolts) {
      this.boltLeft = Math.max(0, this.boltLeft - dt)
      const k = this.boltLeft / BOLT_TIME
      this.bolts.material.opacity = k * (Math.sin(k * 31) > -0.3 ? 1 : 0.25)
      this.bolts.visible = k > 0 || this.time < 0.5
    }
  }

  /** What is drawn is `n` long; an empty pool costs no draw call. */
  private trim(m: THREE.InstancedMesh, n: number): void {
    m.count = n
    m.instanceMatrix.needsUpdate = n > 0
    m.visible = n > 0 || this.time < 0.5
  }

  dispose(): void {
    this.root.removeFromParent()
    this.sheet.geometry.dispose()
    this.sheet.material.dispose()
    this.spikes.geometry.dispose()
    this.chunks.geometry.dispose()
    ;(this.spikes.material as THREE.Material).dispose()
    this.spikes.dispose()
    this.chunks.dispose()
    this.waves[0].mesh.geometry.dispose()
    for (const w of this.waves) w.mesh.material.dispose()
    this.bolts?.geometry.dispose()
    this.bolts?.material.dispose()
  }
}

const BOLTS = 4
const BOLT_STEPS = 14
const BOLT_TIME = 0.34
