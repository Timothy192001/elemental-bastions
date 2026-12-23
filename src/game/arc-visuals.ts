// Draws lightning (`arc-path.ts` says how it runs): every strand of every stroke is a ribbon that faces the camera, all
// in one mesh, one draw call and one program. A white-hot core, a cyan sheath, and a violet-blue corona many times as
// wide, so a stroke reads on a sunlit meadow (the corona also darkens what is behind it a little) and blooms at night.
//
// Three ways to use it, each frame ended by `update(dt)`:
//   strike(...)  a stroke that stutters and dies by itself, with small arcs jumping round it
//   crackle(...) sparks that run out over the ground
//   hold(...)    a stroke that stands as long as it is asked for again every frame
//   corona(...)  the burst of light where it lands
import * as THREE from 'three'
import { ARC, arcStrands, strikeLevel, type Strand } from './arc-path.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import { surfaceAt } from './terrain.ts'

export const ARC_LOOK = {
  /** most points in one frame (two vertices each): a whole storm of strokes; more are left out */
  points: { low: 900, medium: 1900, high: 3200 },
  /** the corona's half width against the core's, and its least (m) */
  corona: 7,
  least: 0.075,
  strikes: 24,
} as const

export interface StrikeOpts {
  /** half thickness of the core (m) */
  thick?: number
  branches?: number
  life?: number
  /** how crooked against the usual */
  stray?: number
  /** small arcs jumping round it at any moment */
  micro?: number
}

interface Strike {
  a: [number, number, number]
  b: [number, number, number]
  thick: number
  branches: number
  stray: number
  micro: number
  life: number
  t: number
  seed: number
  /** the strands lie on the ground */
  low: boolean
  shape: Strand[]
  step: number
}

interface Corona {
  x: number
  y: number
  z: number
  r: number
  t: number
  life: number
}

const VERT = /* glsl */ `
  attribute vec3 aTan;
  attribute vec4 aLook; // side (-1 / 1), half width, brightness, along (0..1, or -1..1 of a corona)
  varying vec3 vA;
  varying vec2 vP;
  void main() {
    vec3 v = cameraPosition - position;
    float d = length(v);
    // never thinner than a few pixels, so a far stroke is still a stroke
    float w = max(aLook.y, d * 0.0042 * step(1e-4, aLook.y));
    vec3 s = cross(aTan, v);
    float l = length(s);
    s = l > 1e-4 ? s / l : vec3(0.0, 1.0, 0.0);
    vA = vec3(aLook.x, aLook.z, aLook.w);
    vP = position.xz * 0.21 + position.y * 0.17;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + s * aLook.x * w, 1.0);
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vA;
  varying vec2 vP;
  ${FLOW_GLSL}
  void main() {
    float d = abs(vA.x);
    float n = ebNoise(vP + uTime * vec2(0.9, 1.7)).a;
    float core, halo;
    if (vA.y < 0.0) {
      // a corona: a hot middle with needles of light standing out of it
      vec2 p = vec2(vA.x, vA.z);
      float r = length(p);
      float ang = atan(p.y, p.x) * 0.15915;
      float ray = ebNoise(vec2(ang * 2.0, floor(uTime * 26.0) * 0.171)).b;
      core = smoothstep(0.34, 0.0, r) + ray * smoothstep(0.75, 0.1, r) * 0.6;
      halo = pow(max(0.0, 1.0 - r), 2.2) * (0.6 + ray);
      float k = -vA.y;
      gl_FragColor = vec4((ebBolt(clamp(core, 0.0, 1.0)) * core + vec3(0.12, 0.5, 1.25) * halo) * k, clamp(core * 0.8 + halo * 0.3, 0.0, 1.0) * k);
      return;
    }
    // a core no wider than a wire, hot enough to bloom by itself; the air right round it glows blue, then violet
    core = smoothstep(0.13, 0.035, d);
    float sheath = pow(max(0.0, 1.0 - d * 2.6), 2.0);
    halo = pow(max(0.0, 1.0 - d), 3.4) * (0.35 + 0.95 * n);
    vec3 c = vec3(0.16, 0.13, 0.95) * halo * 0.75 + vec3(0.1, 0.5, 1.5) * sheath * 0.8 + vec3(2.1, 2.3, 2.6) * core;
    float a = clamp(core + sheath * 0.45 + halo * 0.3, 0.0, 1.0);
    gl_FragColor = vec4(c, a) * vA.y;
  }`

let shared: THREE.ShaderMaterial | null = null
function arcMaterial(): THREE.ShaderMaterial {
  shared ??= new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNoise: noiseUniform() },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
  })
  return shared
}

export class ArcVisuals {
  readonly mesh: THREE.Mesh
  private readonly pos: THREE.BufferAttribute
  private readonly tan: THREE.BufferAttribute
  private readonly look: THREE.BufferAttribute
  private readonly strikes: Strike[] = []
  private readonly coronas: Corona[] = []
  private readonly held: { s: Strike; level: number }[] = []
  private readonly standing = new Map<number, Strike>()
  private tier: 'low' | 'medium' | 'high' = 'high'
  private used = 0
  private time = 0
  private seeds = 1
  /** strokes set off (the test hook) */
  made = 0

  constructor(scene: THREE.Scene) {
    const most = ARC_LOOK.points.high
    const geo = new THREE.BufferGeometry()
    const attr = (n: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(most * 2 * n), n).setUsage(THREE.DynamicDrawUsage)
    this.pos = attr(3)
    this.tan = attr(3)
    this.look = attr(4)
    geo.setAttribute('position', this.pos)
    geo.setAttribute('aTan', this.tan)
    geo.setAttribute('aLook', this.look)
    // one long strip: strands are parted by two points without width
    const idx = new Uint16Array((most - 1) * 6)
    for (let i = 0; i < most - 1; i++) idx.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6)
    geo.setIndex(new THREE.BufferAttribute(idx, 1))
    geo.setDrawRange(0, 0)
    this.mesh = new THREE.Mesh(geo, arcMaterial())
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    scene.add(this.mesh)
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.tier = tier
  }

  /** `n` branches or small arcs, fewer on the lower tiers. */
  private few(n: number): number {
    return Math.round(n * (this.tier === 'low' ? 0.45 : this.tier === 'medium' ? 0.75 : 1))
  }

  private make(ax: number, ay: number, az: number, bx: number, by: number, bz: number, o: StrikeOpts, low = false): Strike {
    return {
      a: [ax, ay, az], b: [bx, by, bz], thick: o.thick ?? 0.03, branches: this.few((o.branches ?? 3) * 1.7), stray: o.stray ?? 1, micro: this.few(o.micro ?? 1),
      life: o.life ?? 0.3, t: 0, seed: (this.seeds = (this.seeds * 7 + 11) % 99991), low, shape: [], step: -1,
    }
  }

  strike(ax: number, ay: number, az: number, bx: number, by: number, bz: number, o: StrikeOpts = {}): void {
    if (this.strikes.length >= ARC_LOOK.strikes) this.strikes.shift()
    this.strikes.push(this.make(ax, ay, az, bx, by, bz, o))
    this.made++
  }

  /** `n` arcs that run out over the ground from (x, z), `r` m far. */
  crackle(x: number, z: number, r: number, n: number, life = 0.42): void {
    const turn = Math.random() * 6.283
    n = Math.max(2, this.few(n))
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + Math.random() * 0.6) / n) * 6.283
      const d = r * (0.6 + Math.random() * 0.4)
      if (this.strikes.length >= ARC_LOOK.strikes) this.strikes.shift()
      this.strikes.push(this.make(x, 0, z, x + Math.sin(a) * d, 0, z + Math.cos(a) * d, { thick: 0.016, branches: 2, micro: 0, life: life * (0.6 + Math.random() * 0.4), stray: 1.5 }, true))
    }
  }

  /** A stroke that stands: ask again every frame with the same `id`. */
  hold(id: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, o: StrikeOpts = {}, level = 1): void {
    let s = this.standing.get(id)
    if (!s) {
      s = this.make(ax, ay, az, bx, by, bz, o)
      this.standing.set(id, s)
      this.made++
    }
    s.a[0] = ax
    s.a[1] = ay
    s.a[2] = az
    s.b[0] = bx
    s.b[1] = by
    s.b[2] = bz
    this.held.push({ s, level })
  }

  corona(x: number, y: number, z: number, r: number, life = 0.22): void {
    if (this.coronas.length > 12) this.coronas.shift()
    this.coronas.push({ x, y, z, r, t: 0, life })
  }

  // ---- drawing -----------------------------------------------------------------------------------------------------

  private put(x: number, y: number, z: number, tx: number, ty: number, tz: number, w: number, k: number, u: number): void {
    const i = this.used * 2
    for (let e = 0; e < 2; e++) {
      this.pos.setXYZ(i + e, x, y, z)
      this.tan.setXYZ(i + e, tx, ty, tz)
      this.look.setXYZW(i + e, e ? 1 : -1, w, k, u)
    }
    this.used++
  }

  private strand(s: Strand, k: number, low: boolean): void {
    const p = s.pts
    const n = p.length / 3
    if (this.used + n + 2 > ARC_LOOK.points[this.tier]) return
    k *= s.order === 0 ? 1 : s.order === 1 ? 0.8 : 0.6
    for (let i = 0; i < n; i++) {
      const j = i * 3, o = Math.max(0, i - 1) * 3, q = Math.min(n - 1, i + 1) * 3
      const u = i / (n - 1)
      const w = Math.max(ARC_LOOK.least * (s.order ? 0.7 : 1), (s.w0 + (s.w1 - s.w0) * u) * ARC_LOOK.corona)
      const y = low ? surfaceAt(p[j], p[j + 2]) + 0.05 + Math.abs(p[j + 1]) * 0.35 : p[j + 1]
      const tx = p[q] - p[o], ty = low ? 0 : p[q + 1] - p[o + 1], tz = p[q + 2] - p[o + 2]
      if (i === 0) this.put(p[j], y, p[j + 2], tx, ty, tz, 0, 0, 0)
      // a branch thins out to nothing; the stroke itself ends where it strikes
      this.put(p[j], y, p[j + 2], tx, ty, tz, w * (s.order && i === n - 1 ? 0.2 : 1), k * (s.order ? 1 - u * 0.6 : 1), u)
      if (i === n - 1) this.put(p[j], y, p[j + 2], tx, ty, tz, 0, 0, 1)
    }
  }

  private draw(s: Strike, k: number): void {
    const step = Math.floor(s.t / ARC.stand)
    if (step !== s.step) {
      s.step = step
      s.shape = arcStrands(s.seed + step * 13, s.a[0], s.a[1], s.a[2], s.b[0], s.b[1], s.b[2], s.thick, s.branches, s.stray)
    }
    for (const l of s.shape) this.strand(l, k, s.low)
    // small arcs that jump off the stroke and back, another every other frame
    const main = s.shape[0].pts
    const n = main.length / 3
    const beat = Math.floor(s.t / ARC.micro)
    for (let i = 0; i < s.micro; i++) {
      const seed = s.seed + beat * 7 + i * 131
      const from = Math.abs(Math.imul(seed, 40503)) % Math.max(1, n - 4)
      const to = Math.min(n - 1, from + 3 + (seed % 5))
      for (const l of arcStrands(seed, main[from * 3], main[from * 3 + 1], main[from * 3 + 2], main[to * 3], main[to * 3 + 1], main[to * 3 + 2], s.thick * 0.3, 0, 3)) this.strand(l, k * 0.8, s.low)
    }
  }

  update(dt: number): void {
    this.used = 0
    this.time = (this.time + dt) % 600
    ;(this.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = this.time
    for (const h of this.held) {
      h.s.t += dt
      this.draw(h.s, h.level * (Math.floor(h.s.t / ARC.micro) % 5 === 3 ? 0.7 : 1))
    }
    for (const [id, s] of this.standing) if (!this.held.some((h) => h.s === s)) this.standing.delete(id)
    this.held.length = 0
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]
      const k = strikeLevel(s.t / s.life, s.seed)
      if (k <= 0) this.strikes.splice(i, 1)
      else this.draw(s, k)
      s.t += dt
    }
    for (let i = this.coronas.length - 1; i >= 0; i--) {
      const c = this.coronas[i]
      const u = c.t / c.life
      c.t += dt
      if (u >= 1) {
        this.coronas.splice(i, 1)
        continue
      }
      if (this.used + 4 > ARC_LOOK.points[this.tier]) continue
      const r = c.r * (0.6 + 0.4 * u), k = -((1 - u) ** 1.4)
      this.put(c.x, c.y - r, c.z, 0, 1, 0, 0, 0, 0)
      this.put(c.x, c.y - r, c.z, 0, 1, 0, r, k, -1)
      this.put(c.x, c.y + r, c.z, 0, 1, 0, r, k, 1)
      this.put(c.x, c.y + r, c.z, 0, 1, 0, 0, 0, 0)
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.used - 1) * 6)
    if (!this.used) return
    for (const a of [this.pos, this.tan, this.look]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.used * 2 * a.itemSize)
      a.needsUpdate = true
    }
  }

  /** Something in the mesh, so its shader is compiled ahead (then `clear`). */
  warm(): void {
    this.mesh.geometry.setDrawRange(0, 6)
  }

  clear(): void {
    this.strikes.length = this.coronas.length = this.held.length = 0
    this.standing.clear()
    this.used = 0
    this.mesh.geometry.setDrawRange(0, 0)
  }

  info(): { strikes: number; points: number; made: number } {
    return { strikes: this.strikes.length + this.standing.size, points: this.used, made: this.made }
  }
}
