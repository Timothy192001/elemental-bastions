// Shots, impacts, muzzle blasts and what lies on the ground after them. Two instanced meshes, one of patches, one of puffs.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { Puffs } from './puffs.ts'
import type { Impact, ShotLook, SiegeShots } from './siegeShots.ts'
import type { CannonShot } from './wallCannons.ts'

type Tier = 'low' | 'medium' | 'high'
const SHARE: Readonly<Record<Tier, number>> = { low: 0.4, medium: 0.7, high: 1 }
const MOST: Readonly<Record<Tier, number>> = { low: 260, medium: 520, high: 900 }

/** Per faction: the bright of it, its body, its smoke or spray, and what it throws up. */
const TONES: Readonly<Record<FactionId, readonly [number, number, number, number]>> = {
  flame: [0xffb040, 0xff5a14, 0x3a322f, 0x2a2020],
  tide: [0x9fdcf0, 0x4aa6d6, 0xa9c4d0, 0x8fc4dc],
  stone: [0xd8b878, 0x8a7a5c, 0x857b6b, 0x5c5448],
  gale: [0xd8e8ee, 0xa9c0cc, 0xb4bcbc, 0x938c74],
}
/** glowing ones are drawn unlit; the rest are stones and ice in the scene's own light */
const GLOWS: ReadonlySet<ShotLook> = new Set<ShotLook>(['ember', 'flame', 'magma', 'crescent', 'gust', 'shock'])
const FLAT: ReadonlySet<ShotLook> = new Set<ShotLook>(['crescent'])
const LANCE: ReadonlySet<ShotLook> = new Set<ShotLook>(['ice', 'arrow'])

const SOLIDS = 96
const PATCHES = 24

/** A rough stone (or ice): no two sides alike. */
function lump(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const k = 0.9 + 0.12 * Math.sin(x * 4.1 + y * 2.3) + 0.1 * Math.sin(z * 5.3 - y * 3.7) + 0.05 * Math.sin(x * 11 + z * 9)
    p.setXYZ(i, x * k, y * k, z * k)
  }
  return g
}

export class ShotVisuals {
  readonly group = new THREE.Group()
  readonly puffs: Puffs
  private readonly solid: THREE.InstancedMesh
  private readonly bright: THREE.InstancedMesh
  private readonly patch: THREE.InstancedMesh
  private readonly patchTime = { value: 0 }
  private readonly share: number
  private readonly tone: THREE.Color[]
  private readonly faction: FactionId
  private readonly ground: (x: number, z: number) => number
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly turn = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly d = new THREE.Vector3()
  private readonly z = new THREE.Vector3(0, 0, 1)
  private readonly c = new THREE.Color()
  private time = 0
  private trail = 0

  constructor(faction: FactionId, ground: (x: number, z: number) => number, tier: Tier = 'high') {
    this.group.name = 'wall-defense-shots'
    this.faction = faction
    this.ground = ground
    this.share = SHARE[tier]
    this.tone = TONES[faction].map((h) => new THREE.Color(h))
    this.puffs = new Puffs(MOST[tier])
    const mesh = (g: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, mat, n)
      o.count = 0
      o.frustumCulled = false
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      o.setColorAt(0, this.c.setScalar(1))
      this.group.add(o)
      return o
    }
    this.solid = mesh(lump(), new THREE.MeshStandardMaterial({ roughness: faction === 'tide' ? 0.15 : 0.9, flatShading: true }), SOLIDS)
    this.solid.castShadow = true
    this.bright = mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial(), SOLIDS)
    this.patch = mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), this.patchMaterial(), PATCHES)
    this.patch.geometry.setAttribute('aAge', new THREE.InstancedBufferAttribute(new Float32Array(PATCHES), 1).setUsage(THREE.DynamicDrawUsage))
    this.patch.renderOrder = 2
    this.group.add(this.puffs.mesh)
  }

  /** Burning slag or creeping frost, eaten in from its rim as it goes. */
  private patchMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: this.patchTime, uHot: { value: this.tone[1].clone() }, uBright: { value: this.tone[0].clone() }, uCold: { value: this.faction === 'tide' ? 1 : 0 } },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: /* glsl */ `attribute float aAge; varying vec2 vP; varying float vAge; varying vec2 vW;
        void main() { vP = position.xz; vAge = aAge; vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * modelViewMatrix * w; }`,
      fragmentShader: /* glsl */ `precision highp float; varying vec2 vP; varying float vAge; varying vec2 vW; uniform float uTime; uniform float uCold; uniform vec3 uHot; uniform vec3 uBright;
        float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float w = n(vW * 2.1) * 0.6 + n(vW * 5.3) * 0.4;
          float edge = smoothstep(1.0, 0.75, length(vP) + (0.5 - w) * 0.6 + vAge * vAge * 0.5);
          float crust = abs(n(vW * 3.0 + uTime * 0.08) - 0.5) * 2.0;
          vec3 slag = mix(uBright * 1.5, mix(uHot, vec3(0.03, 0.02, 0.02), smoothstep(0.1, 0.45, crust + vAge * 0.5)), smoothstep(0.0, 0.18, crust));
          vec3 rime = mix(uHot * 0.9, vec3(1.0), smoothstep(0.12, 0.0, crust) * 0.8 + 0.25 * w);
          gl_FragColor = vec4(mix(slag, rime, uCold), edge * mix(0.95, 0.7, uCold) * smoothstep(0.0, 0.05, vAge) * (1.0 - smoothstep(0.8, 1.0, vAge)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  }

  private burst(n: number, fn: (k: number) => void): void {
    const many = Math.max(1, Math.round(n * this.share))
    for (let i = 0; i < many; i++) fn(i / many)
  }

  /** The blast at a cannon's mouth: a tongue of the element, then smoke that rolls off ahead and to both sides. */
  muzzle(shot: CannonShot): void {
    const { from, v } = shot
    const l = Math.hypot(v.x, v.y, v.z) || 1
    const [dx, dy, dz] = [v.x / l, v.y / l, v.z / l]
    const [bright, body, smoke] = this.tone
    const r = (): number => Math.random() - 0.5
    this.puffs.add({ ...from, size: 2.6, grow: 1.5, life: 0.16, color: bright, glow: 1, alpha: 1 })
    this.burst(12, (k) => this.puffs.add({ x: from.x + dx * k * 1.6, y: from.y + dy * k * 1.6, z: from.z + dz * k * 1.6, vx: dx * 9 + r() * 3, vy: dy * 9 + r() * 3, vz: dz * 9 + r() * 3, size: 1 - k * 0.55, grow: 1.7, life: 0.16 + Math.random() * 0.14, color: k < 0.4 ? bright : body, glow: 1, alpha: 0.7 }))
    this.burst(20, (k) => {
      const side = (k * 20) % 3 < 1 ? 0 : k < 0.5 ? 4 : -4
      this.puffs.add({ ...from, vx: dx * (3 + 7 * k) + dz * side + r() * 2, vy: dy * 5 + 0.6 + r(), vz: dz * (3 + 7 * k) - dx * side + r() * 2, size: 0.7 + Math.random() * 0.5, grow: 3.4, life: 1.2 + Math.random() * 1.2, color: smoke, glow: 0, alpha: 0.5, lift: 0.5, delay: 0.03 })
    })
  }

  private impact(i: Impact): void {
    const { spec } = i
    if (spec.look === 'arrow') {
      this.puffs.add({ x: i.x, y: i.y + 0.1, z: i.z, vy: 0.8, size: 0.25, grow: 2.4, life: 0.4, color: this.tone[2], glow: 0, alpha: 0.35 })
      return
    }
    const [bright, body, smoke, grit] = this.tone
    const R = spec.radius
    const big = Math.min(1.6, 0.35 + R / 5) * (spec.source === 'cannon' && spec.look !== 'shard' ? 1.25 : 1)
    const hot = this.faction === 'flame'
    const n = spec.look === 'flame' || spec.look === 'shard' ? 0.3 : 1
    if (n === 1) this.puffs.add({ x: i.x, y: i.y + 0.5, z: i.z, size: R * 1.1, grow: 1.7, life: 0.2, color: bright, glow: 1, alpha: hot ? 0.9 : this.faction === 'stone' ? 0.12 : 0.35 })
    // out over the ground, all round
    this.burst(18 * big * n, (k) => {
      const a = k * Math.PI * 2 + Math.random() * 0.3
      const v = R * (1.5 + Math.random() * 0.8)
      this.puffs.add({ x: i.x, y: i.y + 0.3, z: i.z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 0.5 + Math.random(), size: 0.75 * big, grow: 3, life: 0.8 + Math.random() * 0.8, color: smoke, glow: 0, alpha: 0.5, lift: 0.3 })
    })
    // and up
    this.burst(16 * big * n, (k) => {
      const a = Math.random() * Math.PI * 2
      const v = R * 0.6 * Math.random()
      this.puffs.add({ x: i.x, y: i.y + 0.2, z: i.z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 4 + k * 7 * big, size: (0.9 - k * 0.4) * big, grow: 2.2, life: 0.4 + Math.random() * 0.5, color: k < 0.4 ? bright : hot ? body : k < 0.7 ? body : smoke, glow: hot ? 1 : 0, alpha: 0.8, lift: hot ? 2 : -9 })
    })
    this.burst(12 * big * n, () => {
      const a = Math.random() * Math.PI * 2
      const v = 3 + Math.random() * R * 1.6
      this.puffs.add({ x: i.x, y: i.y + 0.3, z: i.z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 5 + Math.random() * 6, size: 0.14 + Math.random() * 0.16, grow: 0.7, life: 0.6 + Math.random() * 0.4, color: hot ? bright : grit, glow: hot ? 1 : 0, alpha: 1, lift: -14 })
    })
  }

  update(dt: number, shots: SiegeShots, fired: readonly CannonShot[]): void {
    this.time += dt
    this.patchTime.value = this.time
    for (const f of fired) this.muzzle(f)
    for (const i of shots.impacts) this.impact(i)
    this.trail += dt
    const puff = this.trail >= 1 / 40
    if (puff) this.trail %= 1 / 40
    let a = 0
    let b = 0
    for (const s of shots.flying) {
      const { look, size } = s.spec
      const glow = GLOWS.has(look)
      if (glow ? b >= SOLIDS : a >= SOLIDS) continue
      this.d.set(s.v.x, s.v.y, s.v.z).normalize()
      this.q.setFromUnitVectors(this.z, this.d)
      if (look === 'arrow') this.s.set(0.022, 0.022, 0.42)
      else if (LANCE.has(look)) this.s.set(size * 0.34, size * 0.34, size * 2.4)
      else if (FLAT.has(look)) {
        this.q.multiply(this.turn.setFromAxisAngle(this.z, Math.sin(s.id) * 0.5))
        this.s.set(size * 2.4, size * 0.12, size * 0.6)
      } else {
        // it tumbles
        this.q.multiply(this.turn.setFromAxisAngle(this.p.set(1, 0.3, 0).normalize(), s.age * 7))
        this.s.setScalar(look === 'gust' || look === 'wave' || look === 'flame' ? size * 0.4 : size).multiplyScalar(look === 'shard' ? 0.7 : 1)
      }
      this.p.set(s.p.x, s.p.y, s.p.z)
      this.m.compose(this.p, this.q, this.s)
      const mesh = glow ? this.bright : this.solid
      const i = glow ? b++ : a++
      mesh.setMatrixAt(i, this.m)
      mesh.setColorAt(i, look === 'arrow' ? this.c.setHex(0x5a4630) : look === 'rock' || look === 'shatter' || look === 'shard' ? this.c.copy(this.tone[3]) : this.c.copy(this.tone[0]))
      if (!puff || look === 'arrow' || (look === 'shard' && this.faction !== 'flame')) continue
      const own = this.faction === 'flame'
      const r = (): number => (Math.random() - 0.5) * size
      this.puffs.add({ x: s.p.x + r(), y: s.p.y + r(), z: s.p.z + r(), vx: s.v.x * 0.15, vy: s.v.y * 0.15, vz: s.v.z * 0.15, size: size * (look === 'flame' ? 2.6 : 2.1), grow: own ? 0.8 : 2, life: own ? 0.35 : 0.5, color: own ? this.tone[1] : this.tone[2], glow: own ? 1 : 0, alpha: own ? 0.8 : 0.35, lift: own ? 1.5 : 0 })
      if (own && this.share > 0.6 && look !== 'flame') this.puffs.add({ x: s.p.x, y: s.p.y, z: s.p.z, size: size * 1.4, grow: 2.6, life: 0.9, color: this.tone[2], glow: 0, alpha: 0.3, lift: 0.6, delay: 0.1 })
    }
    for (const [mesh, n] of [[this.solid, a], [this.bright, b]] as const) {
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    // waves run low along the ground: a breaking crest of water, or a wall of wind and dust
    if (puff) for (const w of shots.rollers) {
      const n = Math.max(3, Math.round(9 * this.share))
      const left = w.left / w.length
      for (let k = 0; k < n; k++) {
        const u = ((k + Math.random()) / n) * 2 - 1
        const x = w.x + w.dirZ * u * w.spec.radius - w.dirX * u * u * 0.8
        const z = w.z - w.dirX * u * w.spec.radius - w.dirZ * u * u * 0.8
        const v = (w.spec.rollSpeed ?? 10) * 0.7
        this.puffs.add({ x, y: this.ground(x, z) + 0.3 + Math.random() * 0.9 * left, z, vx: w.dirX * v, vy: 1.4, vz: w.dirZ * v, size: 0.9 * (0.5 + left * 0.5), grow: 1.8, life: 0.45, color: k % 3 ? this.tone[1] : this.tone[0], glow: 0, alpha: this.faction === 'gale' ? 0.28 : 0.6, lift: -5 })
      }
    }

    const age = this.patch.geometry.getAttribute('aAge') as THREE.InstancedBufferAttribute
    let c = 0
    for (const z of shots.zones) {
      if (c >= PATCHES) break
      this.p.set(z.x, this.ground(z.x, z.z) + 0.03, z.z)
      this.m.compose(this.p, this.q.identity(), this.s.set(z.radius * 1.25, 1, z.radius * 1.25))
      this.patch.setMatrixAt(c, this.m)
      age.setX(c++, 1 - z.left / z.life)
      if (puff && Math.random() < 0.35 * this.share) {
        const a2 = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * z.radius
        const hot = this.faction === 'flame'
        this.puffs.add({ x: z.x + Math.sin(a2) * r, y: this.p.y + 0.1, z: z.z + Math.cos(a2) * r, vy: hot ? 1.6 : 0.3, size: hot ? 0.45 : 1.1, grow: hot ? 0.6 : 1.8, life: hot ? 0.6 : 1.4, color: this.tone[hot ? 1 : 2], glow: hot ? 1 : 0, alpha: hot ? 0.8 : 0.22 })
      }
    }
    this.patch.count = c
    this.patch.instanceMatrix.needsUpdate = age.needsUpdate = true
    this.puffs.update(dt)
  }

  dispose(): void {
    this.group.removeFromParent()
    this.puffs.dispose()
    for (const m of [this.solid, this.bright, this.patch]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
  }
}
