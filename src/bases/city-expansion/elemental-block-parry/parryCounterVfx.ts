// The element's answer to a perfect parry (three.js): Flame's flare ring, Tide's wall of ice that shatters, Stone's shield of
// earth and its pulse, Gale's whirl. One object for every fighter: four instanced meshes whatever the number of bursts, made
// once, empty (no draw call) while nothing goes off. They use the game's own rock, ice, fire and wind; no lights, no sound.
import * as THREE from 'three'
import { rockGeometry, rockMaterial } from '../../../game/earth-visuals.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import type { FxBus } from '../../../game/fx.ts'
import { waterMaterial } from '../../../game/water-visuals.ts'
import type { CounterBurst } from './guardParryController.ts'
import { BURST, BURST_TIERS, icePlate, makePiece, stoneChip, stoneSlab, whirlAt, type Piece, type VfxTier } from './parryCounterLook.ts'

export type { VfxTier } from './parryCounterLook.ts'

/** The game's particle pools: `fx` glows, `smoke` covers. Without them the bursts have no sparks, spray, dust or leaves. */
export interface ParryFxPools {
  fx: FxBus
  smoke: FxBus
}

export interface ParryVfxOptions {
  tier?: VfxTier
  fx?: ParryFxPools | null
  /** height of the drawn ground (default: the defender's feet) */
  groundAt?: (x: number, z: number) => number
}

interface Live extends CounterBurst {
  age: number
  seed: number
  on: boolean
  /** particles already thrown as the wall breaks */
  broke: boolean
}

// what a ring is made of
const [R_FIRE, R_STONE, R_ICE, R_AIR, R_GLOW] = [0, 1, 2, 3, 4]
const RINGS = BURST.most * 3

const RING_VERT = /* glsl */ `
  attribute vec4 aLook; // what, brightness, seed, age 0..1
  attribute float aLay; // how much nearer than it is it counts as (m): what lies on the ground is not cut by a rise in it
  varying vec2 vP;
  varying vec4 vL;
  void main() {
    vP = position.xy;
    vL = aLook;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    mv.xyz *= 1.0 - min(0.5, aLay / length(mv.xyz));
    vec4 near = projectionMatrix * mv;
    gl_Position.z = near.z / near.w * gl_Position.w;
  }`

const RING_FRAG = /* glsl */ `
  varying vec2 vP;
  varying vec4 vL;
  ${FLOW_GLSL}
  void main() {
    float r = length(vP);
    if (r > 1.0) discard;
    float what = vL.x, k = vL.y, age = vL.w, left = 1.0 - age;
    if (what > 3.5) { // light thrown on the ground, by element (seed holds which)
      vec3 c = vL.z < 0.5 ? vec3(1.3, 0.42, 0.07) : vL.z < 1.5 ? vec3(0.75, 0.55, 0.2) : vL.z < 2.5 ? vec3(0.2, 0.62, 0.95) : vec3(0.4, 0.5, 0.55);
      gl_FragColor = vec4(c * (1.0 - r) * (1.0 - r) * k, 0.0);
      return;
    }
    // (whole numbers of tiles round the ring: no seam)
    float ang = atan(vP.y, vP.x) * 0.159155;
    vec4 a = ebNoise(vec2(ang * 2.0 + vL.z, r * 0.4 - age * 0.55));
    vec4 b = ebNoise(vec2(ang * 4.0 - vL.z, r * 1.1 - age * 1.3 + 0.37));
    vec3 col;
    float al;
    if (what < 0.5) {
      // a hoop of fire with tongues licking off its outside, hottest along the hoop, breaking up as it spreads
      float hoop = 0.62;
      float tongue = smoothstep(0.22, 0.85, a.r * 0.6 + b.g * 0.5) * 0.36;
      float d = r - hoop;
      float body = d > 0.0 ? smoothstep(tongue + 0.03, 0.0, d) : smoothstep(-0.2 * left - 0.05, 0.0, d);
      body *= smoothstep(age * 0.75 - 0.12, age * 0.75 + 0.2, b.r * 0.6 + a.g * 0.5);
      float heat = clamp(body * (0.45 + 0.6 * b.g) * (1.0 - 0.55 * age) + smoothstep(0.07, 0.0, abs(d)) * 0.35 * left, 0.0, 1.0);
      al = clamp(body * 1.15, 0.0, 1.0) * smoothstep(0.0, 0.25, left);
      col = ebFire(heat);
      gl_FragColor = vec4(col * al * k, al * 0.55 * k);
      return;
    }
    float front = 0.88 - (a.r - 0.5) * 0.12;
    float back = front - r;
    float cut = smoothstep(-0.03, 0.0, back);
    if (what < 1.5) {
      // earth: a rolling lip of dust with the green-gold of stone waking in it, and cracks of that light behind
      float lip = cut * smoothstep(0.26 * left + 0.05, 0.0, back) * smoothstep(0.2, 0.6, b.r);
      float vein = cut * smoothstep(0.55, 0.0, back) * smoothstep(0.72, 0.95, a.b) * left;
      al = clamp(lip * 0.75, 0.0, 1.0);
      col = mix(vec3(0.34, 0.26, 0.17), vec3(0.62, 0.52, 0.36), b.g) * al + vec3(0.75, 0.85, 0.25) * (vein * 1.3 + lip * 0.25 * left);
    } else if (what < 2.5) {
      // frost: needles running out over the ground
      float needle = smoothstep(0.45, 0.8, ebNoise(vec2(ang * 9.0 + vL.z, r * 0.12)).r);
      float rime = cut * smoothstep(0.75, 0.05, back) * (0.35 + 0.65 * needle);
      al = clamp(rime * 0.8, 0.0, 1.0);
      col = mix(vec3(0.42, 0.72, 0.9), vec3(0.97, 1.02, 1.06), needle) * al;
    } else {
      // pressed air: a crisp edge that comes and goes, and the haze it drags
      float edge = cut * smoothstep(0.05 * left + 0.012, 0.0, back) * smoothstep(0.25, 0.7, a.r);
      float haze = cut * smoothstep(0.5, 0.0, back) * smoothstep(0.35, 0.85, b.r * 0.55 + a.g * 0.55);
      al = clamp(edge * 0.7 + haze * 0.35, 0.0, 1.0);
      col = ebWind(clamp(edge + haze * 0.5, 0.0, 1.0)) * al;
    }
    float fade = smoothstep(0.0, 0.5, left) * k;
    gl_FragColor = vec4(col * fade, al * fade);
  }`

const WHIRL_VERT = /* glsl */ `
  attribute vec4 aLook; // strength, how far it has turned (turns), seed, inner (1) or outer (0)
  varying vec2 vUv;
  varying vec4 vL;
  varying float vFace;
  void main() {
    vUv = uv;
    vL = aLook;
    // narrow at the foot, opening to the top, its waist swaying
    float open = 0.62 + 0.5 * uv.y * uv.y;
    vec3 p = vec3(position.x * open, position.y, position.z * open);
    p.x += 0.07 * sin(uv.y * 5.0 + aLook.y * 9.0);
    p.z += 0.07 * cos(uv.y * 4.3 + aLook.y * 8.0);
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    vec3 n = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
    vFace = abs(dot(n, normalize(mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }`

const WHIRL_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec4 vL;
  varying float vFace;
  ${FLOW_GLSL}
  void main() {
    // bands that climb as they go round: only what goes round moves, so they stay true helices
    float round = vUv.x + vUv.y * (0.55 + 0.25 * vL.w) - vL.y;
    vec2 s = ebStreak(vec2(round, 0.0), vec2(vUv.y * 0.9, vL.z));
    float arm = smoothstep(0.62, 0.98, 0.5 + 0.5 * cos(6.28318 * (round * 3.0)));
    float ends = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    // thin where you look straight at it, so the fighter inside can be read; thick to its sides, and no drawn outline
    float side = mix(1.0, 0.42, smoothstep(0.3, 0.9, vFace)) * smoothstep(0.02, 0.42, vFace);
    float al = clamp((s.x * 0.5 + arm * (0.3 + 0.7 * s.x) * 0.75) * ends * side, 0.0, 1.0) * vL.x;
    gl_FragColor = vec4(ebWind(clamp(s.y * 0.7 + arm * 0.5, 0.0, 1.0)) * al, al * 0.85);
  }`

/** A plate of cracked ice, about 2 x 2 across and 2 thick: seven uneven corners, the edges cut slanting. */
function plateGeometry(): THREE.BufferGeometry {
  const n = 7
  const rim: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.3 * Math.sin(i * 2.6)) / n) * Math.PI * 2
    const r = 1 + 0.16 * Math.sin(i * 4.1 + 1)
    rim.push([Math.cos(a) * r, Math.sin(a) * r])
  }
  const pos: number[] = []
  const add = (...p: number[]): void => void pos.push(...p)
  for (let i = 0; i < n; i++) {
    const [x0, y0] = rim[i]
    const [x1, y1] = rim[(i + 1) % n]
    const k = 0.84
    // front, back, and a bevel each side of the rim
    add(0, 0, 1.25, x0 * k, y0 * k, 0.8, x1 * k, y1 * k, 0.8)
    add(0, 0, -1.25, x1 * k, y1 * k, -0.8, x0 * k, y0 * k, -0.8)
    add(x0 * k, y0 * k, 0.8, x0, y0, 0, x1, y1, 0, x0 * k, y0 * k, 0.8, x1, y1, 0, x1 * k, y1 * k, 0.8)
    add(x0, y0, 0, x0 * k, y0 * k, -0.8, x1 * k, y1 * k, -0.8, x0, y0, 0, x1 * k, y1 * k, -0.8, x1, y1, 0)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

const looks = (n: number, size: number): THREE.InstancedBufferAttribute =>
  new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage)

const rand = (a: number, b: number): number => a + Math.random() * (b - a)

export class ParryCounterVfx {
  readonly group = new THREE.Group()
  /** bursts since the start */
  made = 0
  private tier: VfxTier
  private readonly pools: ParryFxPools | null
  private readonly groundAt: ((x: number, z: number) => number) | null
  private readonly live: Live[] = []
  private readonly rings: THREE.InstancedMesh
  private readonly whirl: THREE.InstancedMesh
  private readonly ice: THREE.InstancedMesh
  private readonly rock: THREE.InstancedMesh
  private readonly ringLook: THREE.InstancedBufferAttribute
  private readonly ringLay: THREE.InstancedBufferAttribute
  private readonly whirlLook: THREE.InstancedBufferAttribute
  private readonly iceMat = waterMaterial('ice', false, false, 0.62)
  private readonly piece: Piece = makePiece()
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly eye = new THREE.Vector3()
  private time = 0
  private seen = false

  constructor(scene: THREE.Object3D, options: ParryVfxOptions = {}) {
    this.tier = options.tier ?? 'high'
    this.pools = options.fx ?? null
    this.groundAt = options.groundAt ?? null
    const most = BURST_TIERS.high
    const flow = (vertexShader: string, fragmentShader: string): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ uniforms: { uNoise: noiseUniform() }, vertexShader, fragmentShader, side: THREE.DoubleSide, ...OVER_AND_GLOW })

    const quad = new THREE.PlaneGeometry(2, 2)
    quad.setAttribute('aLook', (this.ringLook = looks(RINGS, 4)))
    quad.setAttribute('aLay', (this.ringLay = looks(RINGS, 1)))
    this.rings = new THREE.InstancedMesh(quad, flow(RING_VERT, RING_FRAG), RINGS)
    const tube = new THREE.CylinderGeometry(1, 1, 1, 36, 10, true).translate(0, 0.5, 0)
    tube.setAttribute('aLook', (this.whirlLook = looks(BURST.most * 2, 4)))
    this.whirl = new THREE.InstancedMesh(tube, flow(WHIRL_VERT, WHIRL_FRAG), BURST.most * 2)
    this.ice = new THREE.InstancedMesh(plateGeometry(), this.iceMat, BURST.most * most.columns * most.rows)
    this.rock = new THREE.InstancedMesh(rockGeometry(1, 11, 2), rockMaterial(), BURST.most * (most.slabs + most.chips))
    this.rock.castShadow = this.rock.receiveShadow = true
    ;[this.rock, this.ice, this.rings, this.whirl].forEach((mesh, i) => {
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.renderOrder = [0, 2, 3, 6][i]
      this.group.add(mesh)
    })
    this.group.name = 'parry-counter-vfx'
    scene.add(this.group)
    for (let i = 0; i < BURST.most; i++) this.live.push({ element: 'flame', x: 0, y: 0, z: 0, yaw: 0, age: 0, seed: 0, on: false, broke: false })
  }

  setTier(tier: VfxTier): void {
    this.tier = tier
  }

  /** Nothing is going off. */
  get idle(): boolean {
    return !this.live.some((b) => b.on)
  }

  /** A perfect parry: the element answers around the defender, toward `yaw`. */
  burst(at: CounterBurst): void {
    const b = this.live.find((l) => !l.on) ?? this.live.reduce((a, l) => (l.age > a.age ? l : a))
    b.element = at.element
    b.x = at.x
    b.y = this.groundAt?.(at.x, at.z) ?? at.y
    // (off the ground the burst goes with the defender)
    if (at.y > b.y + 0.4) b.y = at.y
    b.z = at.z
    b.yaw = at.yaw
    b.age = 0
    b.seed = (this.made++ * 0.61803 + 0.13) % 1
    b.on = true
    b.broke = false
    if (this.near(b)) this.throwOff(b)
  }

  /** Every frame, with the world's own time. `camera`: far bursts throw no particles. */
  update(dt: number, camera?: THREE.Camera): void {
    this.time += dt
    if (camera) {
      this.eye.setFromMatrixPosition(camera.matrixWorld)
      this.seen = true
    }
    this.iceMat.uniforms.uTime.value = this.time
    for (const mesh of [this.rings, this.whirl, this.ice, this.rock]) mesh.count = 0
    for (const b of this.live) {
      if (!b.on) continue
      if (b.age >= BURST.life[b.element]) {
        b.on = false
        continue
      }
      this.draw(b)
      b.age += dt
    }
    for (const mesh of [this.rings, this.whirl, this.ice, this.rock]) if (mesh.count) mesh.instanceMatrix.needsUpdate = true
    if (this.rings.count) this.ringLook.needsUpdate = this.ringLay.needsUpdate = true
    if (this.whirl.count) this.whirlLook.needsUpdate = true
  }

  /** Compile every shader ahead of the first parry (menu warm-up). */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    await renderer.compileAsync(this.group, camera, scene)
  }

  clear(): void {
    for (const b of this.live) b.on = false
    this.update(0)
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const mesh of [this.rings, this.whirl, this.ice, this.rock]) {
      mesh.geometry.dispose()
      mesh.dispose()
      // (the rock is everybody's)
      if (mesh !== this.rock) (mesh.material as THREE.Material).dispose()
    }
  }

  private near(b: Live): boolean {
    return !this.seen || Math.hypot(b.x - this.eye.x, b.z - this.eye.z) < BURST.far
  }

  private draw(b: Live): void {
    const T = BURST_TIERS[this.tier]
    const u = b.age / BURST.life[b.element]
    const flash = (1 - u) ** 3
    if (b.element === 'flame') {
      const F = BURST.flame
      const v = Math.min(1, b.age / F.life)
      const out = 1 - (1 - v) ** 3
      // (the hoop of the picture is at 0.62 of it)
      if (v < 1) this.ring(b, R_FIRE, (F.r0 + (F.r1 - F.r0) * out) / 0.62, v, 1, false)
      this.ring(b, R_FIRE, (0.5 + F.ground * (1 - (1 - u) ** 2)) / 0.62, u, 0.9, true)
      this.glow(b, 0, 3.6, flash * 0.9)
    } else if (b.element === 'tide') {
      this.ring(b, R_ICE, 0.8 + 2.4 * (1 - (1 - u) ** 3), u, 0.9, true)
      this.glow(b, 2, 3, flash * 0.5)
      for (let i = 0; i < T.columns * T.rows; i++) this.place(this.ice, b, icePlate(this.piece, i, T.columns, T.rows, b.seed, b.age))
      if (!b.broke && b.age >= BURST.tide.hold) {
        b.broke = true
        if (this.near(b)) this.shatter(b)
      }
    } else if (b.element === 'stone') {
      const v = Math.min(1, b.age / 0.7)
      if (v < 1) this.ring(b, R_STONE, 0.7 + BURST.stone.pulse * (1 - (1 - v) ** 2), v, 1, true)
      this.glow(b, 1, 3, flash * 0.6)
      for (let i = 0; i < T.slabs; i++) this.place(this.rock, b, stoneSlab(this.piece, i, T.slabs, b.seed, b.age))
      for (let i = 0; i < T.chips; i++) this.place(this.rock, b, stoneChip(this.piece, i, b.seed, b.age))
    } else {
      this.ring(b, R_AIR, 0.8 + 3 * (1 - (1 - u) ** 3), u, 1, true)
      const w = whirlAt(b.age)
      for (let inner = 0; inner < 2; inner++) {
        const n = this.whirl.count++
        const r = w.r * (inner ? 0.72 : 1)
        this.m.makeScale(r, w.h * (inner ? 1.1 : 1), r).setPosition(b.x, b.y + 0.03, b.z)
        this.whirl.setMatrixAt(n, this.m)
        this.whirlLook.setXYZW(n, w.k, w.turn * (inner ? 1.35 : 1), b.seed + inner * 0.37, inner)
      }
    }
  }

  /** A piece of the burst's own space, put into the world. */
  private place(mesh: THREE.InstancedMesh, b: Live, c: Piece): void {
    if (c.sx <= 0.001) return
    const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw)
    this.p.set(b.x + c.x * cos + c.z * sin, b.y + c.y, b.z - c.x * sin + c.z * cos)
    this.m.compose(this.p, this.q.setFromEuler(this.e.set(c.pitch, b.yaw + c.yaw, c.roll)), this.s.set(c.sx, c.sy, c.sz))
    mesh.setMatrixAt(mesh.count++, this.m)
  }

  /** Lying on the ground round the defender, or upright before the guard, facing the attacker. */
  private ring(b: Live, what: number, r: number, age: number, k: number, flat: boolean): void {
    if (flat) {
      this.p.set(b.x, b.y + 0.05, b.z)
      this.q.setFromEuler(this.e.set(-Math.PI / 2, 0, 0))
    } else {
      this.p.set(b.x + Math.sin(b.yaw) * BURST.reach, b.y + BURST.chest, b.z + Math.cos(b.yaw) * BURST.reach)
      this.q.setFromEuler(this.e.set(-0.08, b.yaw, 0))
    }
    this.quad(what, r, k, b.seed, age, flat ? 0.1 : 0)
  }
  private glow(b: Live, element: number, r: number, k: number): void {
    this.p.set(b.x, b.y + 0.06, b.z)
    this.q.setFromEuler(this.e.set(-Math.PI / 2, 0, 0))
    this.quad(R_GLOW, r, k, element, 0, 0.1)
  }
  private quad(what: number, r: number, k: number, seed: number, age: number, lay: number): void {
    const n = this.rings.count
    if (n >= RINGS) return
    this.rings.count++
    this.rings.setMatrixAt(n, this.m.compose(this.p, this.q, this.s.set(r, r, r)))
    this.ringLook.setXYZW(n, what, k, seed, age)
    this.ringLay.setX(n, lay)
  }

  // ---------------------------------------------------------------------------------------------- the game's particles

  private motes(n: number): number {
    return Math.round(n * BURST_TIERS[this.tier].motes)
  }

  /** What flies off at the moment of the parry. */
  private throwOff(b: Live): void {
    if (!this.pools) return
    const { fx, smoke } = this.pools
    const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw)
    const cx = b.x + sin * BURST.reach, cz = b.z + cos * BURST.reach, cy = b.y + BURST.chest
    if (b.element === 'flame') {
      for (let i = this.motes(26); i-- > 0; ) {
        // off the hoop, outward in its own plane and a little at the attacker
        const a = rand(0, Math.PI * 2), v = rand(2.5, 6), side = Math.cos(a) * v, on = rand(0.5, 2.5)
        fx.spark(cx, cy, cz, cos * side + sin * on, Math.sin(a) * v + 1, -sin * side + cos * on, b.y)
      }
      for (let i = this.motes(8); i-- > 0; ) fx.emberFall(cx + rand(-0.5, 0.5), cy + rand(0, 0.6), cz + rand(-0.5, 0.5), rand(-1, 1), rand(1, 2.5), rand(-1, 1), b.y)
    } else if (b.element === 'stone') {
      for (let i = this.motes(16); i-- > 0; ) {
        const a = b.yaw + rand(-2, 2), r = BURST.stone.r
        smoke.dust(b.x + Math.sin(a) * r, b.y + 0.2, b.z + Math.cos(a) * r, Math.sin(a) * rand(1, 3), rand(0.3, 1.4), Math.cos(a) * rand(1, 3), rand(0.6, 1.1), rand(26, 46), 0x8a7a66, b.y)
      }
      for (let i = this.motes(14); i-- > 0; ) {
        const a = b.yaw + rand(-2, 2)
        smoke.grit(b.x + Math.sin(a), b.y + 0.3, b.z + Math.cos(a), Math.sin(a) * rand(1, 4), rand(2, 4.5), Math.cos(a) * rand(1, 4), b.y)
      }
    } else if (b.element === 'gale') {
      for (let i = this.motes(14); i-- > 0; ) {
        const a = rand(0, Math.PI * 2), r = rand(0.7, 1.1)
        smoke.swirl(i % 3 ? 'leaf' : 'dust', b.x + Math.sin(a) * r, b.y + rand(0.1, 1.2), b.z + Math.cos(a) * r, b.x, b.z, rand(7, 10), rand(1, 2), rand(0.8, 2), rand(0.6, 1), i % 3 ? 7 : 22, i % 3 ? undefined : 0xb4ac98)
      }
    } else for (let i = this.motes(6); i-- > 0; ) smoke.mist(cx + rand(-0.6, 0.6), b.y + rand(0.2, 1), cz + rand(-0.6, 0.6), sin, rand(0.1, 0.4), cos, rand(0.6, 1), rand(26, 40))
  }

  /** The ice wall goes. */
  private shatter(b: Live): void {
    if (!this.pools) return
    const { fx, smoke } = this.pools
    for (let i = this.motes(24); i-- > 0; ) {
      const a = b.yaw + rand(-0.95, 0.95), r = BURST.tide.r, v = rand(2, 6)
      const x = b.x + Math.sin(a) * r, y = b.y + rand(0.2, 2), z = b.z + Math.cos(a) * r
      if (i % 3) fx.glint(x, y, z, Math.sin(a) * v, rand(0, 2.5), Math.cos(a) * v, rand(0.35, 0.8), rand(3, 7))
      else smoke.mist(x, y, z, Math.sin(a) * v * 0.4, rand(0.1, 0.5), Math.cos(a) * v * 0.4, rand(0.5, 0.9), rand(20, 34))
    }
  }
}
