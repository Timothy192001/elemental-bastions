// Seismic Slam's look: the shockwave that runs out from the fists, and the fissure tearing toward the foe. The rules
// (seismic-slam.ts) say where its front is and how the broken ground lies; this draws exactly that: the jagged fault,
// glowing where it has just torn open and dusty after, its two lips thrown up as splintered slabs, spikes driven up out
// of the middle, and the dust, chips and sparks that fly off the front as it goes.
//
// Four meshes for all of it (slabs, spikes, the fault, the ring), two materials, made once and in the scene from the
// start: nothing is built or compiled when somebody slams. The crater, the first heave of soil and the ground shaking
// along the way come from the slam's own happenings (`BendEarthVisuals` draws every `slam` and `stomp`).

import * as THREE from 'three'
import { columnShape, lumpShape, stoneLook, triangles } from './bending-earth-geo.ts'
import type { BendBodies, BendKit, BendLook } from './bending-look.ts'
import { endShare, type BendFx, type BendThing } from './bending-world.ts'
import { SLAM, SLAM_ID } from './seismic-slam-move.ts'
import { fissureCrown, fissureLine, fissureShards, type Shard } from './seismic-slam.ts'
import { surfaceAt } from './terrain.ts'

/** Fissures drawn at once (the oldest makes room), and rings. */
const SLOTS = 3
const RINGS = 3
/** Steps of the fault (m), its half width (m), side cracks, and the corners each fissure has room for. */
const FAULT = { step: 0.21, half: 0.64, branches: 14, limb: 4 } as const
const STEPS = Math.ceil(SLAM.wave.range / FAULT.step)
const VERTS = (STEPS + 1) * 2 + FAULT.branches * (FAULT.limb + 1) * 2
const RING = { parts: 56, time: 0.62, from: 0.5, to: 6.4, wide: 1.25 } as const
const SHARE = { low: 0.4, medium: 0.7, high: 1 } as const

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v)
const rand = (r: number): number => (Math.random() * 2 - 1) * r

/** Broken out of the ground: up in a blink, a little too far, then it sags back and leans there. */
function heave(age: number): number {
  if (age <= 0) return 0
  const u = age / 0.1
  if (u < 1) return 1.12 * (1 - (1 - u) ** 3)
  return 0.8 + 0.32 * Math.exp(-(age - 0.1) * 5)
}

const VERT = /* glsl */ `
  attribute vec4 aFault; // across (-1..1), metres along, which fissure (or -1: the ring), how thin here
  uniform vec4 uSlot[${SLOTS}]; // how far its front is, seconds since it stopped growing, how closed (0..1), its seed
  varying vec4 vFault;
  varying vec3 vSlot;
  varying vec3 vAt;
  void main() {
    vFault = aFault;
    vSlot = vec3(0.0);
    for (int i = 0; i < ${SLOTS}; i++) if (abs(aFault.z - float(i)) < 0.5) vSlot = uSlot[i].xyz;
    vAt = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec4 vFault;
  varying vec3 vSlot;
  varying vec3 vAt;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
  }
  // deep amber, gold, near white: heat out of the rock, not a flame
  vec3 amber(float k) { return mix(mix(vec3(0.62, 0.17, 0.02), vec3(1.0, 0.56, 0.12), smoothstep(0.0, 0.55, k)), vec3(1.0, 0.9, 0.62), smoothstep(0.55, 1.0, k)); }
  void main() {
    float u = abs(vFault.x);
    if (vFault.z < -0.5) {
      // the ring: a hard bright lip with torn dust behind it (y: 0..1 of its life)
      float t = vFault.y;
      float rag = n(vAt.xz * 3.4) * 0.6 + n(vAt.xz * 9.0) * 0.4;
      float lip = smoothstep(0.35, 0.98, vFault.x) * (1.0 - smoothstep(0.985, 1.0, vFault.x));
      float body = smoothstep(-1.0, 0.8, vFault.x) * (1.0 - smoothstep(0.96, 1.0, vFault.x)) * smoothstep(0.28 + t * 0.4, 0.75, rag);
      float a = (lip * (0.55 + 0.45 * rag) + body * 0.55) * (1.0 - t) * (1.0 - t);
      if (a < 0.01) discard;
      gl_FragColor = vec4(mix(vec3(0.72, 0.6, 0.42) * 0.8, amber(0.75), lip * (1.0 - t * 0.7)) * a, a * 0.75);
      return;
    }
    float behind = vSlot.x - vFault.y; // metres the front has gone past
    if (behind < 0.0 || vFault.w <= 0.001) discard;
    float age = behind / ${SLAM.wave.speed.toFixed(1)} + vSlot.y;
    float rag = n(vAt.xz * 7.0) * 0.6 + n(vAt.xz * 17.0) * 0.4;
    // it tears open from the middle, and closes the same way
    float open = smoothstep(0.0, 0.5, behind) * (1.0 - vSlot.z);
    float gap = vFault.w * open * (0.3 + 0.26 * rag);
    float core = 1.0 - smoothstep(gap * 0.7, gap, u);
    float rim = exp(-abs(u - gap) * 10.0) * step(0.001, gap);
    float wide = exp(-u * 3.6) * vFault.w;
    // it crackles: spots flare and die along it, fewer as it cools
    float beat = n(vec2(vFault.y * 3.1 + vFault.x, floor(uTime * 22.0) * 1.7));
    float hot = exp(-age * 1.5);
    float lit = (0.35 + 0.65 * hot) * (0.55 + 0.75 * smoothstep(0.35, 0.85, beat)) * exp(-age * 0.55) * (1.0 - vSlot.z);
    float k = clamp(rim * lit * 1.25 + core * hot * 0.7 * rag, 0.0, 1.0);
    float glow = k + wide * hot * 0.34 * (1.0 - vSlot.z);
    float dark = max(core, wide * 0.42 * rag * open); // soot and dust along its sides
    float a = clamp(max(dark * 0.94, k), 0.0, 1.0) * (1.0 - vSlot.z * vSlot.z);
    if (a < 0.01 && glow < 0.01) discard;
    vec3 c = vec3(0.022, 0.015, 0.01) * a + amber(k) * glow * 1.9;
    gl_FragColor = vec4(c, a);
  }`

/** What the picture of one fissure keeps: its broken ground, laid on the field once. */
interface Slot {
  id: number
  born: number
  /** where it began, and its way */
  x: number
  z: number
  yaw: number
  shards: Shard[]
  crown: Shard[]
  ground: Float32Array
  crownGround: Float32Array
  line: (along: number) => number
  /** metres it had come when last seen, and where the last clods flew off it */
  front: number
  shed: number
  /** how many times as big (a charged slam) */
  big: number
}

interface Ring {
  t: number
  x: number
  z: number
}

class Rocks {
  readonly mesh: THREE.InstancedMesh
  readonly tris: number
  private readonly look: THREE.InstancedBufferAttribute
  n = 0
  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, private readonly most: number) {
    this.tris = triangles(geo)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)
    this.look.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iStone', this.look)
    this.mesh = new THREE.InstancedMesh(geo, mat, most)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.visible = false
    scene.add(this.mesh)
  }
  put(m: THREE.Matrix4, hurt: number, shift: number, soil: number): void {
    if (this.n >= this.most) return
    m.toArray(this.mesh.instanceMatrix.array as Float32Array, this.n * 16)
    this.look.setXYZW(this.n++, hurt, shift, 0, soil)
  }
  flush(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (!this.n) return
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true
  }
}

export class SeismicSlamVisuals implements BendLook {
  private readonly slabs: Rocks
  private readonly spikes: Rocks
  private readonly mat: THREE.ShaderMaterial
  private readonly fault: THREE.Mesh
  private readonly ringMesh: THREE.Mesh
  private readonly faultPos = new Float32Array(SLOTS * VERTS * 3)
  private readonly faultLook = new Float32Array(SLOTS * VERTS * 4)
  private readonly ringPos = new Float32Array(RINGS * (RING.parts + 1) * 2 * 3)
  private readonly ringLook = new Float32Array(RINGS * (RING.parts + 1) * 2 * 4)
  private readonly slots: (Slot | null)[] = Array.from({ length: SLOTS }, () => null)
  private readonly rings: Ring[] = Array.from({ length: RINGS }, () => ({ t: 9, x: 0, z: 0 }))
  private share: number = SHARE.high
  private clears = 0
  private readonly made = { fissures: 0, slams: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)

  constructor(private readonly kit: BendKit) {
    const stone = stoneLook().mat
    this.slabs = new Rocks(kit.scene, lumpShape(), stone, SLOTS * 46)
    this.spikes = new Rocks(kit.scene, columnShape(), stone, SLOTS * 18)
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSlot: { value: Array.from({ length: SLOTS }, () => new THREE.Vector4(-1, 0, 1, 0)) } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    const strip = (index: number[], from: number, parts: number): void => {
      for (let i = 0; i < parts; i++) {
        const a = from + i * 2
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    const mesh = (pos: Float32Array, look: Float32Array, index: number[], order: number): THREE.Mesh => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
      g.setAttribute('aFault', new THREE.BufferAttribute(look, 4).setUsage(THREE.DynamicDrawUsage))
      g.setIndex(index)
      const m = new THREE.Mesh(g, this.mat)
      m.frustumCulled = false
      m.visible = false
      m.renderOrder = order
      m.userData.noAO = true
      kit.scene.add(m)
      return m
    }
    const lines: number[] = []
    for (let k = 0; k < SLOTS; k++) {
      strip(lines, k * VERTS, STEPS)
      for (let b = 0; b < FAULT.branches; b++) strip(lines, k * VERTS + (STEPS + 1) * 2 + b * (FAULT.limb + 1) * 2, FAULT.limb)
    }
    this.fault = mesh(this.faultPos, this.faultLook, lines, 1)
    const round: number[] = []
    for (let k = 0; k < RINGS; k++) strip(round, k * (RING.parts + 1) * 2, RING.parts)
    this.ringMesh = mesh(this.ringPos, this.ringLook, round, 2)
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.share = SHARE[tier]
  }

  clear(): void {
    this.clears++
    this.slots.fill(null)
    for (const r of this.rings) r.t = 9
    this.slabs.n = this.spikes.n = 0
    this.slabs.flush()
    this.spikes.flush()
    this.fault.visible = this.ringMesh.visible = false
  }

  info(): Record<string, number> {
    return { slams: this.made.slams, fissures: this.made.fissures, slabs: this.slabs.n, spikes: this.spikes.n, triangles: this.slabs.n * this.slabs.tris + this.spikes.n * this.spikes.tris, front: Math.max(0, ...this.slots.map((s) => s?.front ?? 0)) }
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    if (this.slots.some((s) => s)) return
    const mine = this.clears
    const all = [this.slabs, this.spikes]
    for (const r of all) {
      r.n = 0
      r.put(this.m.makeTranslation(0, -400, 0), 0, 0, 0)
      r.flush()
    }
    this.fault.visible = this.ringMesh.visible = true
    try {
      await renderer.compileAsync(scene, camera)
    } finally {
      if (mine === this.clears) this.clear()
    }
  }

  event(e: BendFx, _bodies: BendBodies): void {
    if (e.move !== SLAM_ID || e.kind !== 'fissure') return
    const g = surfaceAt(e.x, e.z)
    if (e.type === 'slam') {
      this.made.slams++
      const r = this.rings.reduce((a, b) => (a.t > b.t ? a : b))
      Object.assign(r, { t: 0, x: e.x, z: e.z })
      // (no shared element blast: its dust bowl would hide the fighter crouched over the fists)
      const sparks = Math.round(26 * this.share)
      for (let i = 0; i < sparks; i++) this.kit.fx.spark(e.x + rand(0.4), g + 0.15, e.z + rand(0.4), rand(5.5), 1.5 + Math.random() * 5, rand(5.5), g)
      this.kit.earth.chunksAt(e.x, g + 0.3, e.z, Math.round(8 * this.share), 0.16, 5.4, 5)
      this.kit.earth.grit(e.x, g + 0.2, e.z, 30, 6, 5.5)
    } else if (e.type === 'stomp' && e.n === 99) {
      this.kit.earth.chunksAt(e.x, g + 0.4, e.z, Math.round(12 * this.share), 0.3, 3.6, 6.4)
      this.kit.earth.dustBurst(e.x, e.z, Math.round(16 * this.share), 2.4, 1.3)
    }
  }

  sync(things: readonly BendThing[], _bodies: BendBodies, dt: number, time: number): void {
    this.slabs.n = this.spikes.n = 0
    this.mat.uniforms.uTime.value = time % 1000
    let open = false
    const uniforms = this.mat.uniforms.uSlot.value as THREE.Vector4[]
    for (const u of uniforms) u.set(-1, 0, 1, 0)
    for (let i = 0; i < SLOTS; i++) if (this.slots[i] && !things.some((t) => t.id === this.slots[i]!.id)) this.slots[i] = null
    for (const t of things) {
      if (t.kind !== 'fissure') continue
      let k = this.slots.findIndex((s) => s?.id === t.id)
      if (k < 0) k = this.lay(t, time)
      const s = this.slots[k]!
      open = true
      this.tearing(s, t)
      const run = t.vx || t.vz ? 0 : t.t - t.len / SLAM.wave.speed
      uniforms[k].set(t.len, Math.max(0, run), endShare(t), 0)
      this.stones(s, t)
    }
    this.slabs.flush()
    this.spikes.flush()
    this.fault.visible = open
    this.stepRings(dt)
  }

  /** The broken ground of a new fissure, laid on the field: the fault's strip and its side cracks, and every stone's foot. */
  private lay(t: BendThing, time: number): number {
    let k = this.slots.indexOf(null)
    if (k < 0) k = this.slots.reduce((a, s, i, all) => (s!.born < all[a]!.born ? i : a), 0)
    const sin = Math.sin(t.yaw)
    const cos = Math.cos(t.yaw)
    const x = t.x - sin * t.len
    const z = t.z - cos * t.len
    const line = fissureLine(t.seed)
    const big = t.boost?.size ?? 1
    const foot = (list: readonly Shard[], off: number): Float32Array => Float32Array.from(list, (p) => surfaceAt(x + p.across * big * cos + (p.along + off) * sin, z - p.across * big * sin + (p.along + off) * cos))
    const shards = fissureShards(t.seed)
    const crown = fissureCrown(t.seed)
    this.slots[k] = { id: t.id, born: time, x, z, yaw: t.yaw, shards, crown, ground: foot(shards, 0), crownGround: foot(crown, SLAM.wave.range), line, front: 0, shed: 0, big }
    this.made.fissures++
    const P = this.faultPos
    const L = this.faultLook
    let v = k * VERTS
    const put = (across: number, along: number, u: number, opens: number, thin: number): void => {
      const wx = x + across * cos + along * sin
      const wz = z - across * sin + along * cos
      P[v * 3] = wx
      P[v * 3 + 1] = surfaceAt(wx, wz) + 0.06
      P[v * 3 + 2] = wz
      L[v * 4] = u
      L[v * 4 + 1] = opens
      L[v * 4 + 2] = k
      L[v * 4 + 3] = thin
      v++
    }
    for (let i = 0; i <= STEPS; i++) {
      const d = Math.min(SLAM.wave.range, i * FAULT.step)
      const thin = Math.min(1, 0.45 + d * 0.3) * Math.min(1, (SLAM.wave.range - d) / 0.8)
      for (const u of [-1, 1]) put(line(d) + u * FAULT.half * big, d, u, d, thin)
    }
    for (let b = 0; b < FAULT.branches; b++) {
      // (its own numbers off the seed, so everybody sees the same ground)
      const r = (i: number): number => {
        const w = Math.sin((t.seed % 9973) + b * 12.9898 + i * 78.233) * 43758.5453
        return w - Math.floor(w)
      }
      let along = ((b + 0.2 + r(0) * 0.6) / FAULT.branches) * (SLAM.wave.range - 1)
      const side = b % 2 ? 1 : -1
      let across = line(along)
      const opens = along
      const step = 0.24 + r(1) * 0.2
      let a = side * (0.7 + r(2) * 0.6)
      for (let i = 0; i <= FAULT.limb; i++) {
        const thin = 0.75 * (1 - i / FAULT.limb)
        // across its own way: a side crack is a thin copy of the fault
        const nx = Math.cos(a) * FAULT.half * 0.6
        const nz = -Math.sin(a) * FAULT.half * 0.6
        put(across - nx, along - nz, -1, opens + i * 0.35, thin)
        put(across + nx, along + nz, 1, opens + i * 0.35, thin)
        across += Math.sin(a) * step
        along += Math.cos(a) * step
        a += (r(3 + i) - 0.5) * 1.5
      }
    }
    for (const n of ['position', 'aFault']) (this.fault.geometry.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true
    return k
  }

  /** What flies off the front as it tears on. */
  private tearing(s: Slot, t: BendThing): void {
    s.front = t.len
    const E = this.kit.earth
    const gap = 0.55 / Math.max(0.4, this.share)
    for (; s.shed + gap <= t.len; ) {
      s.shed += gap
      const a = s.line(s.shed)
      const x = s.x + a * Math.cos(s.yaw) + s.shed * Math.sin(s.yaw)
      const z = s.z - a * Math.sin(s.yaw) + s.shed * Math.cos(s.yaw)
      const g = surfaceAt(x, z)
      // (few and small: a full cloud would hide the glowing fault and its stones)
      E.dustBurst(x, z, 1, 1.5, 0.6)
      E.chunksAt(x, g + 0.2, z, 2, 0.15, 2.6, 5)
      E.grit(x, g + 0.1, z, 5, 3, 4.4)
      for (let i = 0; i < 3; i++) this.kit.fx.spark(x + rand(0.2), g + 0.1, z + rand(0.2), rand(2.4) + Math.sin(s.yaw) * 3, 2 + Math.random() * 3.6, rand(2.4) + Math.cos(s.yaw) * 3, g)
    }
  }

  private stones(s: Slot, t: BendThing): void {
    const gone = endShare(t)
    const sink = gone * gone
    const draw = (p: Shard, g: number, off: number, age: number, i: number): void => {
      const k = heave(age - p.wait) - sink * 1.25
      if (k <= 0) return
      const along = p.along + off
      const x = s.x + p.across * s.big * Math.cos(s.yaw) + along * Math.sin(s.yaw)
      const z = s.z - p.across * s.big * Math.sin(s.yaw) + along * Math.cos(s.yaw)
      // it is thrown open as it comes: from upright to the way it leans
      const lie = clamp((age - p.wait) / 0.16)
      this.q.setFromEuler(this.e.set(p.leanF * lie, s.yaw, -p.leanL * lie, 'YXZ')).multiply(this.q2.setFromAxisAngle(this.up, p.turn))
      if (p.kind) {
        this.m.compose(this.p.set(x, g - (1 - Math.min(1.1, k)) * p.high * s.big, z), this.q, this.s.set(p.wide, p.high, p.deep).multiplyScalar(s.big))
        this.spikes.put(this.m, 0.35, i * 1.7, 0)
      } else {
        this.m.compose(this.p.set(x, g + (k - 0.74) * p.high * s.big, z), this.q, this.s.set(p.deep, p.high, p.wide).multiplyScalar(s.big))
        this.slabs.put(this.m, 0.3, i * 2.3, 0.12)
      }
    }
    for (let i = 0; i < s.shards.length; i++) {
      const p = s.shards[i]
      if (p.along > t.len) continue
      if (this.share < 0.5 && !p.kind && i % 3 === 0) continue
      draw(p, s.ground[i], 0, t.t - p.along / SLAM.wave.speed, i)
    }
    if (!t.vx && !t.vz && t.len > 2.5) {
      const full = t.len > SLAM.wave.range - 0.1
      for (let i = 0; i < s.crown.length; i++) {
        const p = s.crown[i]
        const g = full ? s.crownGround[i] : surfaceAt(t.x, t.z)
        draw(p, g, t.len, t.t - t.len / SLAM.wave.speed, i + 50)
      }
    }
  }

  private stepRings(dt: number): void {
    let on = false
    const n = RING.parts + 1
    for (let k = 0; k < RINGS; k++) {
      const r = this.rings[k]
      if (r.t >= RING.time) {
        if (r.t < 9) this.ringLook.fill(0, k * n * 8, (k + 1) * n * 8)
        // (folded away to a point: nothing of it is drawn)
        if (r.t < 9) this.ringPos.fill(0, k * n * 6, (k + 1) * n * 6)
        r.t = 9
        continue
      }
      on = true
      const u = r.t / RING.time
      r.t += dt
      const out = RING.from + (RING.to - RING.from) * (1 - (1 - u) ** 2.2)
      const back = Math.max(0.05, out - RING.wide * (0.5 + u))
      for (let i = 0; i < n; i++) {
        const a = (i / RING.parts) * Math.PI * 2
        for (let j = 0; j < 2; j++) {
          const v = k * n * 2 + i * 2 + j
          const d = j ? out : back
          const x = r.x + Math.sin(a) * d
          const z = r.z + Math.cos(a) * d
          this.ringPos[v * 3] = x
          // the ground's own swell: its front edge stands up a little
          this.ringPos[v * 3 + 1] = surfaceAt(x, z) + 0.05 + (j ? 0.3 * (1 - u) : 0)
          this.ringPos[v * 3 + 2] = z
          this.ringLook[v * 4] = j ? 1 : -1
          this.ringLook[v * 4 + 1] = u
          this.ringLook[v * 4 + 2] = -1
          this.ringLook[v * 4 + 3] = 1
        }
      }
    }
    if (on) for (const n of ['position', 'aFault']) (this.ringMesh.geometry.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true
    this.ringMesh.visible = on
  }
}
