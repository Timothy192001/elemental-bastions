// The element round both fists while a move charges, and what is let go. One instanced mesh of four soft bodies (two hands,
// the release, its wake) and one program for all four elements: one draw call, no light, nothing made in a frame.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import type { ChargeElement } from '../../game/hold-charge.ts'
import { AURA, TECHNIQUES } from './rules.ts'
import { DROP, type Release } from './release.ts'
import { kindOf } from './seam.ts'

const VERT = `
attribute vec4 aLook; // kind (0 stone, 1 flame, 2 tide, 3 gale), how much shows, heat, shape (0 ball, 1 lance, 2 crescent)
uniform float uTime;
varying vec3 vP;
varying vec3 vN;
varying vec3 vM;
varying vec4 vLook;
// one face struck off a block
vec3 cut(vec3 p, vec3 n, float d) { return p - n * max(0.0, dot(p, n) - d); }
void main() {
  vec3 p = position;
  vec3 n = position;
  if (aLook.x < 0.5) {
    p = cut(p, vec3(0.80, 0.53, 0.27), 0.66);
    p = cut(p, vec3(-0.62, 0.70, 0.35), 0.70);
    p = cut(p, vec3(0.10, 0.60, -0.79), 0.64);
    p = cut(p, vec3(-0.83, -0.24, -0.50), 0.68);
    p = cut(p, vec3(0.45, -0.60, 0.66), 0.70);
    p = cut(p, vec3(-0.30, 0.10, 0.95), 0.67);
    p = cut(p, vec3(0.85, -0.35, -0.39), 0.72);
    p = cut(p, vec3(-0.10, -0.99, -0.05), 0.72);
    p = cut(p, vec3(0.12, 0.97, 0.20), 0.76);
  } else {
    p += n * (aLook.x < 1.5 ? 0.16 * sin(p.y * 7.0 - uTime * 11.0 + p.x * 3.0) * (0.5 + 0.5 * p.y)
      : aLook.x < 2.5 ? 0.07 * sin(p.x * 5.0 + uTime * 6.0) * sin(p.y * 5.0 - uTime * 5.0 + p.z * 3.0)
      : 0.08 * sin(atan(p.z, p.x) * 3.0 + p.y * 6.0 - uTime * 13.0));
  }
  vP = p;
  if (aLook.w > 1.5) p.z -= p.x * p.x * 1.6;
  else if (aLook.w > 0.5) p.xy *= mix(0.12, 1.0, smoothstep(-1.0, 0.6, p.z));
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  // (for a stretched ball: the normal goes the other way than the size)
  mat3 m = mat3(instanceMatrix);
  vec3 s = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  vN = normalize(normalMatrix * (m * (n / max(s, vec3(1e-6)))));
  vM = mv.xyz;
  vLook = aLook;
  gl_Position = projectionMatrix * mv;
}`
const FRAG = `
uniform float uTime;
varying vec3 vP;
varying vec3 vN;
varying vec3 vM;
varying vec4 vLook;
${FLOW_GLSL}
void main() {
  float f = clamp(dot(normalize(vN), -normalize(vM)), 0.0, 1.0);
  float heat = vLook.z;
  vec3 c;
  float a;
  // round it and along it: what flies lies along z, what the hands hold stands up
  bool flies = vLook.w > 0.5;
  float round = (flies ? atan(vP.y, vP.x) : atan(vP.z, vP.x)) / 6.2831853;
  float along = flies ? vP.z : vP.y;
  if (vLook.x < 0.5) {
    // a struck block: each face its own light, grain, and ember light in a few thin seams as the charge grows
    vec3 n = normalize(cross(dFdx(vM), dFdy(vM)));
    vec2 q = vP.xy * 0.3 + vP.z * vec2(0.19, 0.23);
    float grain = ebNoise(q * 2.0).r * 0.6 + ebNoise(q * 5.0).a * 0.4;
    float seam = smoothstep(0.93, 1.0, ebNoise(q + 0.3).b);
    c = mix(vec3(0.045, 0.034, 0.024), vec3(0.2, 0.15, 0.1), clamp(n.y * 0.55 + n.x * 0.2 + 0.45, 0.0, 1.0)) * (0.55 + 0.8 * grain);
    c += vec3(1.5, 0.62, 0.16) * seam * heat;
    a = 1.0;
  } else if (vLook.x < 1.5) {
    float n = ebNoise(vec2(round * 2.0, along * 0.3 - uTime * (flies ? -1.6 : 0.9))).r;
    float k = clamp(f * 0.95 + (n - 0.5) * 0.9 + heat * 0.12, 0.0, 1.0);
    c = ebFire(k);
    a = smoothstep(0.12, 0.5, k);
  } else if (vLook.x < 2.5) {
    // clear water with a lit edge, foam only where the run tears it
    float rim = pow(1.0 - f, 2.0);
    float v = along * (flies ? 0.22 : 0.4) - uTime * (flies ? 1.5 : 0.5);
    float n = ebNoise(vec2(round * 2.0 + 0.3 * along, v)).r * 0.6 + ebNoise(vec2(round * 5.0, v * 2.3)).a * 0.4;
    float foam = smoothstep(0.62, 0.82, n);
    c = mix(vec3(0.03, 0.27, 0.5), vec3(0.16, 0.62, 0.86), n);
    c = mix(c, vec3(0.86, 1.0, 1.06), clamp(rim * 0.8 + foam * 0.7, 0.0, 1.0));
    a = (0.4 + 0.35 * rim + 0.4 * foam) * smoothstep(0.0, 0.22, f);
  } else {
    vec2 w = ebStreak(vec2(round * 2.0 - uTime * 1.3, 0.0), vec2(along * 0.5, uTime * 0.15));
    c = ebWind(w.y * 0.8 + 0.2);
    a = (0.14 + 0.45 * w.x + 0.65 * w.y) * (0.4 + 0.6 * (1.0 - f)) * smoothstep(0.0, 0.25, f) * (0.8 + 0.4 * heat);
  }
  if (flies) a *= smoothstep(-1.0, -0.1, along);
  a = clamp(a, 0.0, 1.0) * vLook.y;
  if (a < 0.01) discard;
  gl_FragColor = vec4(c * a, a * (vLook.x < 0.5 ? 1.0 : vLook.x < 1.5 ? 0.5 : 0.8));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const SHAPE = { stone: 0, flame: 1, tide: 1, gale: 2 } as const satisfies Record<ChargeElement, number>
const HANDS = ['l', 'r'] as const
const COUNT = 4
const UP = new THREE.Vector3(0, 1, 0)

export class TechniqueLooks {
  readonly mesh: THREE.InstancedMesh
  /** what the hands show now, 0..1 */
  shown = 0
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4)
  private readonly time = { value: 0 }
  private readonly hands: THREE.Object3D[] = []
  private root: THREE.Object3D | null = null
  private el: ChargeElement = 'stone'
  private level = 0
  /** drawn once with nothing to see, so that its program is there before the first charge */
  private drawn = false
  private readonly m = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly s = new THREE.Vector3()

  constructor() {
    const geo = new THREE.IcosahedronGeometry(1, 4)
    geo.setAttribute('aLook', this.look)
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uNoise: noiseUniform() }, vertexShader: VERT, fragmentShader: FRAG, ...OVER_AND_GLOW,
    }), COUNT)
    this.mesh.name = 'charged-techniques'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.look.setUsage(THREE.DynamicDrawUsage)
    this.mesh.onBeforeRender = () => { this.drawn = true }
    for (let i = 0; i < COUNT; i++) this.hide(i)
  }

  stand(scene: THREE.Object3D): void {
    if (this.mesh.parent === scene) return
    scene.add(this.mesh)
    // (another scene may have another renderer)
    this.drawn = false
    this.mesh.visible = true
  }

  /** Whose fists they are. */
  body(root: THREE.Object3D | null): void {
    if (root === this.root) return
    this.root = root
    this.hands.length = 0
    if (!root) return
    for (const h of HANDS) {
      const o = root.getObjectByName(`middle_01_${h}`) ?? root.getObjectByName(`hand_${h}`)
      if (o) this.hands.push(o)
    }
  }

  clear(): void {
    this.body(null)
    this.shown = 0
  }

  update(dt: number, on: boolean, el: ChargeElement, level: number, r: Release, ground: (x: number, z: number) => number, calm: boolean): void {
    this.time.value = (this.time.value + dt * (calm ? 0.35 : 1)) % 512
    if (on) {
      this.el = el
      this.level = level
    }
    this.shown = on ? Math.min(1, this.shown + dt / AURA.into) : Math.max(0, this.shown - dt / AURA.out)
    const show = this.shown > 0 && this.hands.length === 2
    if (!show && !r.on) {
      // (one look more, empty, then no draw call at all)
      for (let i = 0; i < COUNT; i++) this.hide(i)
      this.mesh.visible = !this.drawn
      this.flush()
      return
    }
    this.mesh.visible = true
    const size = (AURA.small + (AURA.big - AURA.small) * this.level) * (calm ? 1 : 1 + 0.06 * Math.sin(this.time.value * 17) * this.level)
    for (let i = 0; i < 2; i++) {
      if (!show) {
        this.hide(i)
        continue
      }
      const hand = this.hands[i]
      hand.updateWorldMatrix(true, false)
      this.p.setFromMatrixPosition(hand.matrixWorld)
      this.q.setFromAxisAngle(UP, this.time.value * (i ? -2.4 : 2.4))
      this.put(i, kindOf(this.el), this.shown * (0.55 + 0.45 * this.level), this.level, 0, size, size, size)
    }
    if (!r.on) {
      this.hide(2)
      this.hide(3)
    } else {
      const o = TECHNIQUES[r.el].size
      const g = 0.7 + 0.5 * r.k
      const kind = kindOf(r.el)
      const low = r.fall ? o[1] * g * 0.6 : 0
      this.p.set(r.x, ground(r.x, r.z) + Math.max(r.y, low), r.z)
      this.q.setFromAxisAngle(UP, r.yaw)
      if (r.fall) {
        this.put(2, kind, 1, r.k, 0, o[0] * g, o[1] * g, o[2] * g)
        // its place on the ground, seen before it comes down
        this.p.y = ground(r.x, r.z) + 0.06
        const u = 1 - r.y / DROP
        this.put(3, kind, 0.25 + 0.35 * u, 1, 0, r.half * (0.5 + 0.5 * u), 0.03, r.half * (0.5 + 0.5 * u))
      } else {
        // its front is where it strikes; it is never longer than its way so far, so nothing of it lies behind the hero
        const way = r.gone + 0.7
        const len = Math.min(o[2] * g, way / 2)
        const grow = Math.min(1, 0.4 + r.t * 7)
        const sin = Math.sin(r.yaw)
        const cos = Math.cos(r.yaw)
        this.p.x -= sin * len
        this.p.z -= cos * len
        this.put(2, kind, 1, r.k, SHAPE[r.el], o[0] * g * grow, o[1] * g * grow, len)
        const tail = Math.min(o[2] * g * 2.4, way / 2)
        this.p.x -= sin * (tail - len)
        this.p.z -= cos * (tail - len)
        this.put(3, kind, 0.45, r.k, 1, o[0] * g * 0.8 * grow, o[1] * g * 0.8 * grow, tail)
      }
    }
    this.flush()
  }

  private put(i: number, kind: number, alpha: number, heat: number, shape: number, x: number, y: number, z: number): void {
    this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.set(x, y, z)))
    this.look.setXYZW(i, kind, alpha, heat, shape)
  }

  private hide(i: number): void {
    this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0))
    this.look.setXYZW(i, 0, 0, 0, 0)
  }

  private flush(): void {
    if (!this.mesh.visible) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.look.needsUpdate = true
  }

  dispose(): void {
    this.clear()
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }
}
