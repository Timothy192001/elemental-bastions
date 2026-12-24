// Sparks where a blow, a shot or a slam lands: embers, chips of stone, drops or slivers of wind. One instanced mesh with a
// fixed number of places, reused oldest first. A spark is written once when it is made; the graphics card moves it.
import * as THREE from 'three'
import { makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { SPARKS, SPARK_POOL, factionIndex, type JuiceTier } from './juiceConfig.ts'
import { PAINT_OUT, glowMaterial, touched } from './shaderParts.ts'

const spec = (k: 'drag' | 'fall'): string => {
  const f = (v: number): string => v.toFixed(3)
  return `vec4(${f(SPARKS.stone[k])}, ${f(SPARKS.flame[k])}, ${f(SPARKS.gale[k])}, ${f(SPARKS.tide[k])})`
}

const VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 aFrom; // place, time it was made
  attribute vec4 aGo;   // velocity, seconds it lives
  attribute vec4 aKind; // faction (+ 10: the flash), size, seed, height of the ground
  varying vec2 vQ; varying vec4 vK; // faction, age 0..1, seed, flash
  float of(vec4 v, float el) { return el < 0.5 ? v.x : el < 1.5 ? v.y : el < 2.5 ? v.z : v.w; }
  void main() {
    float t = uTime - aFrom.w, u = t / max(aGo.w, 0.001);
    float flash = step(9.5, aKind.x), el = aKind.x - 10.0 * flash;
    vQ = position.xy * 2.0;
    vK = vec4(el, u, aKind.z, flash);
    if (t < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float drag = of(${spec('drag')}, el), fall = of(${spec('fall')}, el), e = exp(-drag * t);
    vec3 p = aFrom.xyz + aGo.xyz * (1.0 - e) / drag;
    vec3 go = aGo.xyz * e;
    p.y -= 0.5 * fall * t * t;
    go.y -= fall * t;
    float low = step(p.y, aKind.w + aKind.y);
    p.y = max(p.y, aKind.w + aKind.y * 0.5);
    go = mix(go, vec3(0.0), low);
    vec4 at = viewMatrix * vec4(p, 1.0);
    vec2 size;
    vec2 way;
    if (flash > 0.5) {
      way = vec2(cos(aKind.z * 6.283), sin(aKind.z * 6.283));
      size = vec2(aKind.y * (0.5 + 0.5 * sqrt(u)));
    } else if (el < 0.5) {
      // chips tumble
      float a = aKind.z * 40.0 + t * (aKind.z - 0.5) * 36.0 * (1.0 - low);
      way = vec2(cos(a), sin(a));
      size = aKind.y * vec2(1.0, 0.6 + 0.4 * cos(a * 0.7)) * (1.0 - smoothstep(0.75, 1.0, u));
    } else {
      // the rest are drawn out along their way across the screen
      vec2 v = (viewMatrix * vec4(go, 0.0)).xy;
      float s = length(v);
      way = s > 0.01 ? v / s : vec2(1.0, 0.0);
      float thin = aKind.y * (1.0 - 0.7 * u);
      size = vec2(max(thin, min(s * (el < 2.5 ? 0.024 : 0.012), aKind.y * 11.0)), thin);
    }
    // (the flash stands a little toward the eye, so that the wall it is on does not cut it in half)
    at.xyz *= 1.0 - flash * min(0.5, aKind.y / max(0.5, -at.z));
    vec2 q = vQ * size;
    at.xy += way * q.x + vec2(-way.y, way.x) * q.y;
    gl_Position = projectionMatrix * at;
  }`

const FRAG = /* glsl */ `
  uniform float uLit;
  varying vec2 vQ; varying vec4 vK;
  void main() {
    float el = vK.x, u = vK.y, seed = vK.z;
    float d = dot(vQ, vQ);
    vec4 c;
    if (vK.w > 0.5) {
      // the flash: a soft heart with four short rays
      float r = sqrt(d);
      float ray = max(0.0, 1.0 - abs(vQ.x * vQ.y) * 26.0) * (1.0 - r);
      float a = clamp((1.0 - smoothstep(0.0, 0.55, r)) * 0.8 + ray * 0.75, 0.0, 1.0) * (1.0 - u) * step(r, 1.0);
      vec3 tint = el < 0.5 ? vec3(1.0, 0.86, 0.62) * uLit : el < 1.5 ? vec3(1.8, 1.0, 0.4) : el < 2.5 ? vec3(0.95, 1.05, 1.08) * uLit : vec3(0.75, 1.0, 1.15) * uLit;
      c = vec4(tint * a, a * 0.25);
    } else if (el < 0.5) {
      // a chip: a crooked four-sided flake, lit from above on one half
      if (abs(vQ.x) + abs(vQ.y) * (0.8 + 0.4 * seed) > 0.95) discard;
      float side = step(vQ.x * 0.6 + seed - 0.5, vQ.y);
      c = vec4(mix(vec3(0.17, 0.14, 0.10), vec3(0.50, 0.42, 0.31), side * 0.8 + seed * 0.2) * uLit, 1.0);
    } else {
      float a = 1.0 - smoothstep(0.35, 1.0, d);
      if (el < 1.5) {
        a *= 1.0 - u * u;
        c = vec4(mix(vec3(2.1, 1.2, 0.4), vec3(1.4, 0.25, 0.03), smoothstep(0.0, 0.7, u + abs(vQ.y) * 0.3)) * a, a * 0.2);
      } else if (el < 2.5) {
        a *= 0.75 * (1.0 - u);
        c = vec4(vec3(0.94, 1.02, 1.03) * uLit * a, a * 0.5);
      } else {
        a *= 0.9 * (1.0 - smoothstep(0.7, 1.0, u));
        float shine = 1.0 - smoothstep(0.0, 0.4, length(vQ - vec2(0.2, 0.3)));
        c = vec4(mix(vec3(0.12, 0.44, 0.66), vec3(1.0, 1.08, 1.12), shine) * uLit * a, a * 0.75);
      }
    }
    if (max(c.a, max(c.r, c.b)) < 0.004) discard;
    gl_FragColor = c;
    ${PAINT_OUT}
  }`

export interface SparkBurst {
  x: number
  y: number
  z: number
  /** The way they fly: off the wall, or the way of the blow (up if left out). Need not be of length 1. */
  nx?: number
  ny?: number
  nz?: number
  faction: FactionId
  /** Sparks on High; size and speed against a strike's. */
  count: number
  size?: number
  speed?: number
  /** Height of the ground, where chips and drops come to lie. */
  ground?: number
  /** The player's own: made whatever else happens in this frame. */
  mine?: boolean
}

export interface SparkPoolOptions {
  tier?: JuiceTier
  seed?: number
}

const MOST = SPARK_POOL.room.high

export class ImpactSparksPool {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly from: THREE.InstancedBufferAttribute
  private readonly go: THREE.InstancedBufferAttribute
  private readonly kind: THREE.InstancedBufferAttribute
  private readonly attributes: THREE.InstancedBufferAttribute[]
  private readonly time = { value: 0 }
  private readonly lit = { value: 1 }
  private readonly rng: Rng
  private tier: JuiceTier
  private next = 0
  private until = 0
  private bursts = 0

  constructor(scene: THREE.Scene, options: SparkPoolOptions = {}) {
    this.tier = options.tier ?? 'high'
    this.rng = makeRng(options.seed ?? 79)
    const geo = new THREE.InstancedBufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    const make = (name: string): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
      geo.setAttribute(name, a)
      return a
    }
    this.from = make('aFrom')
    this.go = make('aGo')
    this.kind = make('aKind')
    this.attributes = [this.from, this.go, this.kind]
    geo.instanceCount = SPARK_POOL.room[this.tier]
    this.mesh = new THREE.Mesh(geo, glowMaterial(VERT, FRAG, { uTime: this.time, uLit: this.lit }))
    this.mesh.name = 'impact-sparks'
    this.mesh.frustumCulled = this.mesh.visible = false
    this.mesh.renderOrder = 9
    scene.add(this.mesh)
  }

  setTier(tier: JuiceTier): void {
    if (tier === this.tier) return
    this.tier = tier
    this.clear()
    this.mesh.geometry.instanceCount = SPARK_POOL.room[tier]
  }

  setLight(lit: number): void {
    this.lit.value = Math.min(1, Math.max(0.28, lit))
  }

  /** Returns how many were made (0: too many bursts in this frame already). */
  burst(b: SparkBurst): number {
    if (!Number.isFinite(b.x + b.y + b.z) || !(b.count > 0)) return 0
    if (this.bursts >= SPARK_POOL.bursts[this.tier] && !b.mine) return 0
    this.bursts++
    const { rng } = this
    const s = SPARKS[b.faction]
    const el = factionIndex(b.faction)
    const room = SPARK_POOL.room[this.tier]
    const size = b.size ?? 1
    const speed = b.speed ?? 1
    const ground = b.ground ?? -1e4
    let nx = b.nx ?? 0
    let ny = b.ny ?? 0
    let nz = b.nz ?? 0
    const long = Math.hypot(nx, ny, nz)
    if (long > 1e-6) {
      nx /= long
      ny /= long
      nz /= long
    } else ny = 1
    // the flash, and the sparks
    const n = Math.min(room - 1, Math.max(3, Math.round(b.count * SPARK_POOL.share[this.tier])))
    this.put(b.x, b.y, b.z, 0, 0, 0, SPARK_POOL.flash.life, el + 10, SPARK_POOL.flash.size * 0.05 * size, rng(), ground, room)
    for (let i = 0; i < n; i++) {
      // a way anywhere on the ball, drawn toward the blow's own
      const h = rng() * 2 - 1
      const a = rng() * Math.PI * 2
      const r = Math.sqrt(1 - h * h) * s.spread
      const v = s.speed * speed * (0.35 + 0.65 * rng())
      const life = s.life * (0.55 + 0.45 * rng())
      this.put(b.x, b.y, b.z, (nx + Math.cos(a) * r) * v, (ny + h * s.spread) * v, (nz + Math.sin(a) * r) * v, life, el, s.size * size * (0.6 + 0.8 * rng() ** 2), rng(), ground, room)
    }
    return n
  }

  private put(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, kind: number, size: number, seed: number, ground: number, room: number): void {
    const i = this.next
    this.next = (i + 1) % room
    this.from.setXYZW(i, x, y, z, this.time.value)
    this.go.setXYZW(i, vx, vy, vz, life)
    this.kind.setXYZW(i, kind, size, seed, ground)
    this.until = Math.max(this.until, this.time.value + life)
    this.fresh = Math.min(room, this.fresh + 1)
    this.mesh.visible = true
  }
  /** places written since the last `update`, the last of them just before `next` */
  private fresh = 0

  /** Once a frame, after the bursts. */
  update(dt: number): void {
    this.bursts = 0
    if (!this.mesh.visible) return
    const room = SPARK_POOL.room[this.tier]
    if (this.fresh > 0) {
      const start = this.next - this.fresh
      if (start >= 0) touched(this.attributes, start, this.fresh)
      else {
        touched(this.attributes, 0, this.next)
        touched(this.attributes, room + start, -start)
      }
      this.fresh = 0
    }
    if (dt > 0 && Number.isFinite(dt)) this.time.value += dt
    // (all gone: the clock starts again, so it never grows past what a shader can count in)
    if (this.time.value >= this.until) this.clear()
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const was = this.mesh.visible
    this.mesh.visible = true
    const done = renderer.compileAsync(scene, camera)
    this.mesh.visible = was
    await done
  }

  clear(): void {
    this.mesh.visible = false
    this.next = this.fresh = this.until = this.time.value = 0
    this.go.array.fill(0)
    touched([this.go], 0, MOST)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }

  info(): { alive: number; room: number } {
    const { from, go, time } = this
    let alive = 0
    if (this.mesh.visible) for (let i = 0; i < SPARK_POOL.room[this.tier]; i++) if (go.getW(i) > 0 && time.value - from.getW(i) < go.getW(i)) alive++
    return { alive, room: SPARK_POOL.room[this.tier] }
  }
}
