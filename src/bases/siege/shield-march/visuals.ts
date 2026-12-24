// The four shields of a Shield March. Flame's roaring curtain, Tide's rolling wave and Gale's dome are one grid and one
// shader; Stone's rampart is slabs of the game's own rock in one instanced mesh. Particles come from the game's pooled
// buses. Everything is made once and lies in the scene from the start: nothing is allocated and no program changes later.
//
// Each frame: `begin(dt)`, `add(march)` for every march, `end()`.
import * as THREE from 'three'
import type { StanceParticles } from '../../../character/stances/index.ts'
import { rockGeometry, rockMaterial } from '../../../game/earth-visuals.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import type { FactionId } from '../../core/index.ts'
import { MARCHES, SHIELD_MARCH, shieldHalf, wallAt, type ShieldMarch, type Spot } from './march.ts'

export const SHIELD_LOOK = {
  /** marches drawn at once; more are still there, only not seen */
  most: 6,
  /** nothing is drawn past this (m), no particles past the second */
  far: 160,
  near: 60,
  /** ground heights read along a wall */
  ground: 7,
  /** seconds a turret's hit shows on it */
  flash: 0.55,
  /** metres of rampart one slab covers, and boulders ploughed up at its foot, one to a slab */
  slab: 0.86,
} as const

const SLABS = Math.ceil((shieldHalf('stone', SHIELD_MARCH.maxSquad) * 2) / SHIELD_LOOK.slab) + 1
const KIND: Record<FactionId, number> = { flame: 0, tide: 1, gale: 2, stone: 3 }

const VERT = /* glsl */ `
uniform float uKind, uTime, uLevel;
uniform vec3 uSize; // half width, height, bow
uniform float uG[${SHIELD_LOOK.ground}];
varying vec2 vUv;
varying vec3 vN, vEye;
void main() {
  vUv = uv;
  float across = uv.x * 2.0 - 1.0;
  vec3 p;
  vec3 n = vec3(0.0, 0.0, 1.0);
  if (uKind > 1.5) {
    float a = across * 3.14159265, e = mix(-0.12, 1.5708, uv.y);
    n = vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e));
    p = n * uSize.x * mix(0.55, 1.0, uLevel) * vec3(1.0, 0.92, 1.0);
  } else {
    p = vec3(across * uSize.x, uv.y * uSize.y, ${SHIELD_MARCH.ahead.toFixed(3)} - uSize.z * across * across);
    // it stands on the ground it is on
    float at = uv.x * ${(SHIELD_LOOK.ground - 1).toFixed(1)};
    int i = int(min(floor(at), ${(SHIELD_LOOK.ground - 2).toFixed(1)}));
    p.y += mix(uG[i], uG[i + 1], at - float(i)) - 0.12;
    float v = uv.y;
    float roll = sin(across * uSize.x * 1.3 - uTime * 2.1);
    if (uKind > 0.5) {
      // a wave: hollow in front, its crest curling over
      p.z += (pow(v, 2.6) * 1.15 - sin(v * 3.14159) * 0.34) * uLevel + roll * 0.1 * v;
      p.y -= (pow(v, 5.0) * 0.45 - roll * 0.09 * v) * uLevel;
    } else {
      // a fire leaning the way it is driven
      p.z += v * v * 0.55 + roll * 0.06 * v;
    }
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vN = mat3(modelMatrix) * n;
  vEye = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const FRAG = /* glsl */ `
uniform float uKind, uTime, uLevel;
uniform vec3 uSize;
uniform vec3 uHit; // where along it (0..1), how strong now, how far the ring has run (m)
varying vec2 vUv;
varying vec3 vN, vEye;
${FLOW_GLSL}
void main() {
  float half1 = uKind > 1.5 ? uSize.x * 3.14159 : uSize.x;
  float across = vUv.x - uHit.x;
  if (uKind > 1.5) across -= floor(across + 0.5);
  // a hit: a bright spot and a ring running out from it
  float from = length(vec2(across * half1 * 2.0, (vUv.y - 0.45) * (uKind > 1.5 ? uSize.x * 1.4 : uSize.y)));
  float hit = uHit.y * (exp(-from * from * 4.0) + 0.45 * exp(-pow((from - uHit.z) * 4.0, 2.0)));
  float m = vUv.x * uSize.x * 2.0, y = vUv.y;
  float side = min(vUv.x, 1.0 - vUv.x) * uSize.x * 2.0;
  vec3 col;
  float a, cover;
  if (uKind < 0.5) {
    // fire: tongues tearing off a white-hot foot, roaring upward
    vec2 warp = ebNoise(vec2(m * 0.21, y * 0.5 - uTime * 0.55)).rg - 0.5;
    float n = ebNoise(vec2(m * 0.24 + warp.x * 0.16, y * 0.5 - uTime * 0.85)).r;
    float n2 = ebNoise(vec2(m * 0.62 - warp.y * 0.22, y * 1.15 - uTime * 1.5)).g;
    float body = uLevel * 1.02 - y * 1.0 + (n - 0.5) * 1.15 + (n2 - 0.5) * 0.45 - smoothstep(1.3, 0.0, side) * 0.95 + hit * 0.5;
    a = smoothstep(0.02, 0.3, body) * smoothstep(0.0, 0.25, uLevel);
    float k = body * 0.62 + (n2 - 0.5) * 0.5 + hit * 0.6;
    a *= 0.8;
    col = ebFire(clamp(k * 0.9, 0.0, 1.0));
    cover = 0.8;
  } else if (uKind < 1.5) {
    // water: a heavy sheet drawn up its own face, lace of foam running down it, white where the crest breaks
    float top = uLevel * (0.93 + 0.07 * sin(m * 1.7 + uTime * 3.0));
    vec4 t = ebNoise(vec2(m * 0.13, y * 0.34 - uTime * 0.26));
    vec4 t2 = ebNoise(vec2(m * 0.34 + (t.r - 0.5) * 0.2, y * 0.8 + (t.g - 0.5) * 0.2 - uTime * 0.5));
    vec4 t3 = ebNoise(vec2(m * 0.85 + (t2.r - 0.5) * 0.12, y * 1.9 - uTime * 0.75));
    float lace = t2.r * 0.55 + t3.g * 0.45;
    float crest = smoothstep(0.26, 0.0, top - y), foot = smoothstep(0.14, 0.0, y);
    float foam = smoothstep(0.6, 0.74, lace + crest * 0.36 + foot * 0.26 + hit * 0.4);
    float net = pow(clamp(1.0 - abs(t3.b - t2.g) * 4.5, 0.0, 1.0), 4.0);
    float glint = pow(clamp(1.0 - abs((t2.r - t2.g) * 1.7 + (t3.r - t3.b) * 1.1 - 0.16) * 3.2, 0.0, 1.0), 14.0);
    float thin = smoothstep(0.1, 0.9, y / max(top, 0.05));
    col = mix(vec3(0.012, 0.075, 0.105), vec3(0.05, 0.33, 0.37), thin * 0.7 + t.r * 0.3) + vec3(0.07, 0.4, 0.4) * net * 0.3;
    col = mix(col, vec3(0.84, 0.95, 0.96) * (0.6 + 0.45 * t3.r), foam) + glint * 1.2 + vec3(0.6, 0.95, 1.0) * hit * 0.7;
    a = clamp(0.66 + 0.12 * (1.0 - thin) + foam * 0.3 + glint * 0.3 + hit, 0.0, 0.97);
    a *= smoothstep(0.0, 0.5, side + (lace - 0.5) * 0.5) * smoothstep(0.02, 0.15, (top - y) + (lace - 0.5) * 0.3);
    cover = 0.96;
  } else {
    // wind: streaks winding round and up, thin where you look through it, drawn tight at its edge
    vec3 v = normalize(vEye);
    float rim = pow(1.0 - abs(dot(normalize(vN), v)), 3.2);
    // (whole turns only along x: the streaks close behind it)
    vec2 s = ebStreak(vec2(vUv.x * 2.0 - uTime * 0.34, 0.0), vec2(y * 0.9 + sin(vUv.x * 6.28318 - uTime * 1.4) * 0.05, uTime * 0.03));
    float line = smoothstep(0.7, 0.96, ebNoise(vec2(vUv.x - uTime * 0.27, y * 2.3 + sin(vUv.x * 12.56637) * 0.05)).b);
    float dust = smoothstep(0.24, 0.02, y);
    float grow = smoothstep(0.0, 0.3, uLevel * 1.3 - y);
    a = clamp(rim * 0.34 + s.x * (0.16 + rim * 0.2) + line * 0.24 + dust * 0.2 + hit * 0.8, 0.0, 0.9) * grow * smoothstep(1.0, 0.86, y);
    col = mix(ebWind(clamp(s.y * 0.7 + line * 0.8 + hit, 0.0, 1.0)) * 0.9, vec3(0.5, 0.43, 0.31), dust * 0.7);
    cover = 0.8;
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * a, a * cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

interface Uniforms {
  [name: string]: THREE.IUniform
  uKind: { value: number }
  uTime: { value: number }
  uLevel: { value: number }
  uSize: { value: THREE.Vector3 }
  uHit: { value: THREE.Vector3 }
  uG: { value: number[] }
}
interface Sheet {
  mesh: THREE.Mesh
  u: Uniforms
}

const AT: Spot = { x: 0, z: 0 }
const EYE = new THREE.Vector3()
const rnd = (a: number): number => (Math.random() * 2 - 1) * a
/** a number of its own for each thing, 0..1 */
const own = (i: number, s: number): number => {
  const h = Math.sin(i * 127.1 + s * 311.7) * 43758.5453
  return h - Math.floor(h)
}
const smooth = (u: number): number => {
  const k = u < 0 ? 0 : u > 1 ? 1 : u
  return k * k * (3 - 2 * k)
}
/** How many of `rate` a second fall into this frame. */
const some = (rate: number, dt: number): number => Math.floor(rate * Math.min(dt, 0.1) + Math.random())

export class ShieldMarchVisuals {
  private readonly sheets: Sheet[] = []
  private readonly rocks: THREE.InstancedMesh
  private readonly geometry: THREE.BufferGeometry
  private readonly dummy = new THREE.Object3D()
  private used = 0
  private drawn = 0
  private n = 0
  private dt = 0
  private time = 0

  constructor(
    private readonly scene: THREE.Scene,
    private readonly parts: StanceParticles,
    /** ground height at a point of the world (terrain.ts `surfaceAt`) */
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.geometry = new THREE.PlaneGeometry(1, 1, 36, 14)
    for (let i = 0; i < SHIELD_LOOK.most; i++) {
      const u: Uniforms = {
        uKind: { value: 0 }, uTime: { value: 0 }, uLevel: { value: 0 },
        uSize: { value: new THREE.Vector3(1, 1, 0) }, uHit: { value: new THREE.Vector3() },
        uG: { value: new Array<number>(SHIELD_LOOK.ground).fill(0) }, uNoise: noiseUniform(),
      }
      const mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
        name: 'shield-march', vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.DoubleSide, ...OVER_AND_GLOW,
      }))
      mesh.name = 'shield-march'
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.renderOrder = 6
      scene.add(mesh)
      this.sheets.push({ mesh, u })
    }
    this.rocks = new THREE.InstancedMesh(rockGeometry(1, 7), rockMaterial(), SHIELD_LOOK.most * SLABS * 2)
    this.rocks.name = 'shield-march-rampart'
    this.rocks.castShadow = this.rocks.receiveShadow = true
    this.rocks.frustumCulled = false
    this.rocks.count = 0
    scene.add(this.rocks)
  }

  begin(dt: number, camera: THREE.Camera): void {
    this.dt = Math.max(0, dt)
    this.time = (this.time + this.dt) % 3600
    this.used = this.n = this.drawn = 0
    EYE.setFromMatrixPosition(camera.matrixWorld)
  }

  add(m: ShieldMarch): void {
    if (m.level <= 0 || this.drawn >= SHIELD_LOOK.most) return
    const far = Math.hypot(m.x - EYE.x, m.z - EYE.z)
    if (far > SHIELD_LOOK.far) return
    this.drawn++
    const flash = m.hitAgo < SHIELD_LOOK.flash ? (1 - m.hitAgo / SHIELD_LOOK.flash) ** 2 : 0
    if (m.faction === 'stone') this.rampart(m, flash)
    else this.sheet(m, flash)
    if (far < SHIELD_LOOK.near && this.dt > 0) this.life(m)
  }

  end(): void {
    for (let i = this.used; i < this.sheets.length; i++) this.sheets[i].mesh.visible = false
    this.rocks.count = this.n
    if (this.n) this.rocks.instanceMatrix.needsUpdate = true
  }

  clear(): void {
    this.used = this.n = this.drawn = 0
    this.end()
  }

  /** Compile both programs while a loading screen is up. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera): Promise<void> {
    this.sheets[0].mesh.visible = true
    this.rocks.count = 1
    await renderer.compileAsync(this.scene, camera)
    this.clear()
  }

  get info(): { drawn: number; sheets: number; rocks: number } {
    return { drawn: this.drawn, sheets: this.used, rocks: this.n }
  }

  dispose(): void {
    for (const s of this.sheets) {
      this.scene.remove(s.mesh)
      ;(s.mesh.material as THREE.Material).dispose()
    }
    this.geometry.dispose()
    this.scene.remove(this.rocks)
    this.rocks.geometry.dispose()
    // (the rock's material is the whole game's)
    this.rocks.dispose()
  }

  private sheet(m: ShieldMarch, flash: number): void {
    const { mesh, u } = this.sheets[this.used++]
    const dome = m.faction === 'gale'
    const y = this.ground(m.x, m.z)
    mesh.visible = true
    mesh.position.set(m.x, y, m.z)
    mesh.rotation.y = m.yaw
    u.uKind.value = KIND[m.faction]
    u.uTime.value = this.time
    u.uLevel.value = smooth(m.level)
    u.uSize.value.set(m.half, MARCHES[m.faction].height, SHIELD_MARCH.bow)
    u.uHit.value.set(dome ? m.hitAt / (Math.PI * 2) + 0.5 : m.hitAt * 0.5 + 0.5, flash, m.hitAgo * 5)
    if (dome) return
    const last = SHIELD_LOOK.ground - 1
    for (let i = 0; i <= last; i++) {
      this.place(m, ((i / last) * 2 - 1) * m.half, 0)
      u.uG.value[i] = this.ground(AT.x, AT.z) - y
    }
  }

  /** Slabs side by side, driven up one after the other from the middle, ploughing boulders ahead of them. */
  private rampart(m: ShieldMarch, flash: number): void {
    const d = this.dummy
    const tall = MARCHES.stone.height
    const n = Math.min(SLABS, Math.max(3, Math.round((m.half * 2) / SHIELD_LOOK.slab)))
    const wide = (m.half * 2) / n
    // it grinds while it moves and jolts where a shell strikes it
    const grind = Math.min(1, m.speed * 0.6)
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * wide
      const u = n > 1 ? Math.abs(i / (n - 1) - 0.5) * 2 : 0
      const up = smooth(m.level * 1.5 - u * 0.5)
      this.place(m, x, 0)
      const y = this.ground(AT.x, AT.z)
      const struck = flash * Math.max(0, 1 - Math.abs(x / m.half - m.hitAt) * 2.5)
      const h = tall * (0.86 + own(i, 1) * 0.24)
      const shake = Math.sin(this.time * 31 + i * 2.3) * grind * 0.012
      d.position.set(AT.x, y + h * (up * 1.02 - 0.74) + shake, AT.z)
      // (some of them back to front, so no two neighbours are the same stone)
      const lean = -0.07 - struck * 0.12 + (own(i, 2) - 0.5) * 0.08 + shake
      d.rotation.set(own(i, 10) < 0.5 ? -lean : lean, m.yaw + (own(i, 10) < 0.5 ? Math.PI : 0) + (own(i, 3) - 0.5) * 0.35 - (x / m.half) * 0.2, (own(i, 4) - 0.5) * 0.09, 'YXZ')
      d.scale.set(wide * 0.7, h * 0.74, 0.36 + own(i, 5) * 0.08)
      d.updateMatrix()
      this.rocks.setMatrixAt(this.n++, d.matrix)
      this.place(m, x + (own(i, 6) - 0.5) * wide, 0.42 + own(i, 7) * 0.22)
      const r = (0.17 + own(i, 8) * 0.17) * up
      d.position.set(AT.x, this.ground(AT.x, AT.z) + r * 0.35, AT.z)
      // (they are pushed along: they roll with the ground covered)
      d.rotation.set(m.dist * 1.6 + i, m.yaw, own(i, 9) * 6, 'YXZ')
      d.scale.set(r * 1.2, r * 0.85, r)
      d.updateMatrix()
      this.rocks.setMatrixAt(this.n++, d.matrix)
    }
  }

  /** What flies off it, and what the soldiers give it. */
  private life(m: ShieldMarch): void {
    const { glow, haze } = this.parts
    const { dt } = this
    const sin = Math.sin(m.yaw)
    const cos = Math.cos(m.yaw)
    const k = m.level
    const wide = m.half * 2
    const h = MARCHES[m.faction].height
    if (m.faction === 'flame') {
      for (let i = some(6 * wide * k, dt); i > 0; i--) {
        const y = this.place(m, rnd(m.half * 0.95), 0.05)
        glow.flame(AT.x, y + 0.2 + Math.random() * 0.8, AT.z, sin * 0.9 + rnd(0.4), 2.4 + Math.random() * 1.8, cos * 0.9 + rnd(0.4), 0.4 + Math.random() * 0.2, 20 + Math.random() * 14)
      }
      for (let i = some(1.6 * wide * k, dt); i > 0; i--) {
        const y = this.place(m, rnd(m.half), 0.3)
        glow.emberFall(AT.x, y + 0.6 + Math.random() * h * 0.7, AT.z, sin + rnd(1.2), 1.5 + Math.random() * 1.6, cos + rnd(1.2), y)
      }
    } else if (m.faction === 'tide') {
      for (let i = some(2.6 * wide * k, dt); i > 0; i--) {
        const y = this.place(m, rnd(m.half * 0.95), 0.9)
        glow.droplet(AT.x, y + h * 0.8 * k, AT.z, sin * 1.4 + rnd(0.6), 0.4 + Math.random() * 0.9, cos * 1.4 + rnd(0.6), y, 3 + Math.random() * 2.5)
      }
      for (let i = some(1.7 * wide * k, dt); i > 0; i--) {
        const y = this.place(m, rnd(m.half), 0.25)
        haze.mist(AT.x, y + 0.12, AT.z, sin * 0.7 + rnd(0.3), 0.25, cos * 0.7 + rnd(0.3), 0.9, 15)
      }
    } else if (m.faction === 'stone') {
      const drive = m.phase === 'raise' || m.phase === 'lower' ? 1.6 : m.speed
      for (let i = some(2.4 * wide * drive, dt); i > 0; i--) {
        const y = this.place(m, rnd(m.half), 0.45)
        haze.dust(AT.x, y + 0.08, AT.z, sin * 0.6 + rnd(0.5), 0.3, cos * 0.6 + rnd(0.5), 0.9, 16)
      }
      for (let i = some(0.7 * wide * drive, dt); i > 0; i--) {
        const y = this.place(m, rnd(m.half), 0.35)
        haze.grit(AT.x, y + 0.4 + Math.random() * h * 0.6, AT.z, sin * 0.5 + rnd(0.4), 0.4, cos * 0.5 + rnd(0.4), y, 0x8d7f6c)
      }
    } else {
      for (let i = some(3.2 * m.half * k, dt); i > 0; i--) {
        const a = Math.random() * Math.PI * 2
        const r = m.half * (0.9 + Math.random() * 0.15)
        const x = m.x + Math.sin(a) * r
        const z = m.z + Math.cos(a) * r
        haze.swirl(Math.random() < 0.3 ? 'leaf' : 'dust', x, this.ground(x, z) + 0.1 + Math.random() * 0.5, z, m.x, m.z, 2.4, 0.1, 0.7, 1, 9, 0xb8ad98)
      }
    }
    // each soldier's own thread of it, hands to shield
    const i = Math.floor(Math.random() * m.count)
    if (m.faction === 'stone' || !some(m.count * 2.2 * k, dt) || !m.slot(i, AT)) return
    const x = AT.x + sin * 0.55
    const z = AT.z + cos * 0.55
    const y = this.ground(AT.x, AT.z) + 1.2
    if (m.faction === 'flame') glow.flame(x, y, z, sin * 2.6, 0.3, cos * 2.6, 0.22, 10)
    else if (m.faction === 'tide') glow.droplet(x, y, z, sin * 2.4 + rnd(0.3), 0.8, cos * 2.4 + rnd(0.3), y - 1.2, 3, 0.5)
    else haze.swirl('dust', x, y, z, AT.x, AT.z, 4, 0.5, 1.4, 0.5, 6, 0xdfe6e4)
  }

  /** `AT` = the point `x` m to the left along a wall, `out` m in front of it; returns the ground there. */
  private place(m: ShieldMarch, x: number, out: number): number {
    const z = wallAt(x, m.half) + out
    const c = Math.cos(m.yaw)
    const s = Math.sin(m.yaw)
    AT.x = m.x + x * c + z * s
    AT.z = m.z - x * s + z * c
    return this.ground(AT.x, AT.z)
  }
}
