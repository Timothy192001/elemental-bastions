// Rings of pressed air, fire and sparks that run out from a blow: flat on the ground, or facing the way it went. One
// instanced mesh for all of them (one draw call, one program), in the scene from the start and empty until one is asked for.
import * as THREE from 'three'
import { VfxPool } from './vfx-pool.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import { surfaceAt } from './terrain.ts'

const MAX = 48
export const [SHOCK_FIRE, SHOCK_AIR, SHOCK_SPARK] = [0, 1, 2]

export interface Shock {
  el: number
  x: number
  y: number
  z: number
  /** lying on the ground, or upright across `yaw` */
  flat: boolean
  yaw: number
  r0: number
  r1: number
  life: number
  k: number
  /** 0 a ring that runs out, 1 light lying on the ground */
  glow: boolean
  /** seconds before it starts */
  wait: number
}

const VERT = /* glsl */ `
  attribute vec4 aLook; // element, brightness, seed, glow
  attribute float aAge;
  attribute float aLay; // how much nearer than it is it counts as (m)
  varying vec2 vP;
  varying vec4 vL;
  varying float vAge;
  void main() {
    vP = position.xy;
    vL = aLook;
    vAge = aAge;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    // what lies on the ground is a flat disc and the ground is not: it is measured a little nearer than it is, so a rise
    // in the ground does not cut it off
    mv.xyz *= 1.0 - min(0.5, aLay / length(mv.xyz));
    vec4 near = projectionMatrix * mv;
    gl_Position.z = near.z / near.w * gl_Position.w;
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vP;
  varying vec4 vL;
  varying float vAge;
  ${FLOW_GLSL}
  void main() {
    float r = length(vP);
    float aa = clamp(fwidth(r), 0.004, 0.06);
    if (r > 1.0) discard;
    float el = vL.x;
    if (vL.w > 0.5) {
      float g = (1.0 - r) * (1.0 - r);
      vec3 c = el > 1.5 ? vec3(0.22, 0.75, 1.5) : vec3(1.25, 0.42, 0.07);
      gl_FragColor = vec4(c * g * vL.y, 0.0);
      return;
    }
    float ang = atan(vP.y, vP.x + 1e-6) * 0.159155;
    vec4 a = ebNoise(vec2(ang * 2.0 + vL.z, r * 0.35 - vAge * 0.5));
    vec4 b = ebNoise(vec2(ang * 3.0 - vL.z, r * 0.9 - vAge * 1.4 + 0.37));
    float left = 1.0 - vAge;
    // the front: thin and hard outside, dragging a tail behind it that thins out with age
    bool wind = el > 0.5 && el < 1.5;
    float front = 0.86 - (a.r - 0.5) * (wind ? 0.07 : 0.2) - (wind ? 0.0 : (b.g - 0.5) * 0.22);
    float back = front - r;
    float cut = smoothstep(-aa, aa, back);
    float line = cut * (1.0 - smoothstep(0.0, (wind ? 0.13 : 0.09) * left + 0.02, back));
    float tail = cut * (1.0 - smoothstep(0.0, 0.62, back)) * smoothstep(0.42, 0.8, b.r * 0.6 + a.g * 0.6 - vAge * 0.15);
    if (el < 0.5) {
      // no drawn line: fire that runs along the ground, breaking up as it spreads (the tongues on it are plume-visuals.ts)
      float lit = cut * (1.0 - smoothstep(0.0, 0.34, back)) * smoothstep(0.3, 0.75, b.r * 0.75 + a.g * 0.45 - vAge * 0.35);
      float k = clamp(lit * (0.35 + b.g * 0.6) * (0.45 + 0.55 * left), 0.0, 1.0);
      // Cinders skitter behind the advancing front.
      float coal = smoothstep(0.72, 0.93, b.a) * smoothstep(0.58, 0.8, a.g) * cut;
      k = max(k, coal);
      float al = clamp(lit + tail * 0.35 + coal, 0.0, 1.0) * left * vL.y;
      gl_FragColor = vec4(ebFire(k) * al, al * 0.45);
    } else if (el < 1.5) {
      // pressed air: one thin crisp edge that comes and goes along it, and the haze it drags behind it
      float edge = cut * (1.0 - smoothstep(0.0, 0.045 * left + 0.012, back)) * smoothstep(0.25, 0.7, a.r);
      float haze = cut * (1.0 - smoothstep(0.0, 0.5, back)) * smoothstep(0.35, 0.85, b.r * 0.55 + a.g * 0.55);
      float coil = abs(back - 0.16 - 0.063 * sin(ang * 18.84956 + vAge * 9.0));
      float echo = 1.0 - smoothstep(0.004, aa + 0.025, coil);
      float al = clamp(edge * 0.78 + haze * 0.28 + echo * b.g * 0.64, 0.0, 1.0) * left * vL.y;
      gl_FragColor = vec4(ebWind(clamp(edge + haze * 0.5, 0.0, 1.0)) * al, al * 0.8);
    } else {
      float vein = smoothstep(0.7, 0.97, ebNoise(vec2(ang * 3.0, r * 0.5 + floor(uTime * 24.0) * 0.193)).b) * cut * (1.0 - smoothstep(0.0, 0.8, back));
      line *= 0.3 * smoothstep(0.35, 0.8, b.r);
      float k = clamp(line + vein, 0.0, 1.0);
      float al = clamp(line + vein * 0.8 + tail * 0.2, 0.0, 1.0) * left * vL.y;
      gl_FragColor = vec4(ebBolt(k) * al, al * 0.6);
    }
  }`

export class ShockRings {
  readonly mesh: THREE.InstancedMesh
  private readonly mat: THREE.ShaderMaterial
  private readonly look: THREE.InstancedBufferAttribute
  private readonly age: THREE.InstancedBufferAttribute
  private readonly lay: THREE.InstancedBufferAttribute
  private readonly list = new VfxPool<Shock & { t: number; seed: number }>(MAX, () => ({
    el: 0, x: 0, y: 0, z: 0, flat: false, yaw: 0, r0: 0, r1: 0, life: 0, k: 0, glow: false, wait: 0, t: 0, seed: 0,
  }))
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly n = new THREE.Vector3()
  private readonly ahead = new THREE.Vector3(0, 0, 1)
  private readonly held = new VfxPool(16, () => ({ el: 0, x: 0, z: 0, r: 0, k: 0 }))
  private time = 0

  constructor(scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uNoise: noiseUniform() },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      ...OVER_AND_GLOW,
    })
    const geo = new THREE.PlaneGeometry(2, 2)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.age = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aLook', this.look)
    this.lay = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aAge', this.age)
    geo.setAttribute('aLay', this.lay)
    this.mesh = new THREE.InstancedMesh(geo, this.mat, MAX)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.renderOrder = 2
    scene.add(this.mesh)
  }

  private push(el: number, x: number, y: number, z: number, flat: boolean, yaw: number,
    r0: number, r1: number, life: number, k: number, glow: boolean, wait: number): void {
    const s = this.list.acquire()
    s.el = el
    s.x = x
    s.y = y
    s.z = z
    s.flat = flat
    s.yaw = yaw
    s.r0 = r0
    s.r1 = r1
    s.life = life
    s.k = k
    s.glow = glow
    s.wait = wait
    s.t = -wait
    s.seed = Math.random() * 7
  }

  /** A ring over the ground round (x, z), out to `r`. */
  ground(el: number, x: number, z: number, r: number, k = 1, life = 0.45, wait = 0): void {
    this.push(el, x, surfaceAt(x, z) + 0.12, z, true, 0, r * 0.15, r, life, k, false, wait)
  }

  /** A ring standing across `yaw`, as a blast leaves the hands or meets something. */
  facing(el: number, x: number, y: number, z: number, yaw: number, r: number, k = 1, life = 0.32, wait = 0): void {
    this.push(el, x, y, z, false, yaw, r * 0.2, r, life, k, false, wait)
  }

  /** Light that lies on the ground for a moment, on every tier (a real light only reaches some). */
  light(el: number, x: number, z: number, r: number, k = 1, life = 0.35): void {
    this.push(el, x, surfaceAt(x, z) + 0.09, z, true, 0, r, r, life, k, true, 0)
  }

  /** Light that lies on the ground under something burning: ask again every frame. */
  hold(el: number, x: number, z: number, r: number, k = 1): void {
    if (this.held.length >= this.held.slots.length) return
    const h = this.held.acquire()
    h.el = el
    h.x = x
    h.z = z
    h.r = r
    h.k = k
  }

  private put(n: number, el: number, x: number, y: number, z: number, r: number, k: number, seed: number, glow: boolean, age: number, lay: number): void {
    this.q.setFromUnitVectors(this.ahead, this.n)
    this.mesh.setMatrixAt(n, this.m.compose(this.p.set(x, y, z), this.q, this.s.set(r, r, r)))
    this.look.setXYZW(n, el, k, seed, glow ? 1 : 0)
    this.age.setX(n, age)
    this.lay.setX(n, lay)
  }

  /** The way the ground faces under a disc of `r` m. */
  private lie(x: number, z: number, r: number): void {
    const e = Math.max(0.6, r * 0.6)
    this.n.set(surfaceAt(x - e, z) - surfaceAt(x + e, z), 2 * e, surfaceAt(x, z - e) - surfaceAt(x, z + e)).normalize()
  }

  update(dt: number): void {
    this.time = (this.time + dt) % 600
    this.mat.uniforms.uTime.value = this.time
    let n = 0
    for (let i = 0; i < this.held.length; i++) {
      const h = this.held.slots[i]
      this.lie(h.x, h.z, h.r)
      const beat = 0.86 + 0.14 * Math.sin(this.time * 31 + h.x * 3) * Math.sin(this.time * 19 + h.z)
      this.put(n++, h.el, h.x, surfaceAt(h.x, h.z) + 0.09, h.z, h.r, h.k * beat, 0, true, 0, 0.25 + h.r * 0.12)
    }
    this.held.length = 0
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list.slots[i]
      s.t += dt
      if (s.t >= s.life) {
        this.list.release(i)
        continue
      }
      if (s.t < 0 || n >= MAX) continue
      const u = s.t / s.life
      const r = s.r0 + (s.r1 - s.r0) * (1 - (1 - u) ** 2.4)
      if (s.flat) this.lie(s.x, s.z, r)
      else this.n.set(Math.sin(s.yaw), 0, Math.cos(s.yaw))
      this.put(n, s.el, s.x, s.y, s.z, r, s.k * (s.glow ? (1 - u) ** 1.5 : 1), s.seed, s.glow, u, s.flat ? 0.25 + r * 0.12 : 0)
      n++
    }
    if (n || this.mesh.count) this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = this.age.needsUpdate = this.lay.needsUpdate = true
    this.mesh.count = n
  }

  clear(): void {
    this.list.length = this.held.length = 0
    this.mesh.count = 0
  }

  get live(): number {
    return this.list.length
  }
}
