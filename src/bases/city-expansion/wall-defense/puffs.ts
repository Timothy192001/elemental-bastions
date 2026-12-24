// Smoke, flame, spray and dust: soft cards written once and moved on the graphics card. One mesh, one program, one draw
// call. Premultiplied, so a flame glows and smoke covers in the same mesh. No lights: the scene's light count never changes.
import * as THREE from 'three'

export interface Puff {
  x: number
  y: number
  z: number
  vx?: number
  vy?: number
  vz?: number
  size: number
  /** how much bigger it is at its end */
  grow?: number
  life: number
  color: THREE.Color
  /** 0 covers (smoke, dust, spray) .. 1 only glows (flame, sparks) */
  glow: number
  alpha?: number
  /** m/s2 up (heat) or down (weight) */
  lift?: number
  delay?: number
}

const VERT = /* glsl */ `
  attribute vec4 iFrom; attribute vec4 iMove; attribute vec4 iSize; attribute vec4 iTint;
  uniform float uTime;
  varying vec2 vUv; varying vec4 vTint; varying float vAge; varying float vSeed;
  void main() {
    float t = uTime - iFrom.w;
    float age = t / iMove.w;
    vUv = uv * 2.0 - 1.0; vAge = age; vTint = iTint; vSeed = fract(iFrom.w * 7.13 + iFrom.x * 1.7 + iFrom.z * 3.1);
    if (age < 0.0 || age >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    float drag = (1.0 - exp(-2.2 * t)) / 2.2;
    vec3 at = iFrom.xyz + iMove.xyz * drag + vec3(0.0, 0.5 * iSize.z * t * t, 0.0);
    float size = iSize.x * mix(1.0, iSize.y, sqrt(age));
    float a = vSeed * 6.28 + t * (vSeed - 0.5) * 1.6;
    vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * size;
    vec4 mv = viewMatrix * vec4(at, 1.0);
    mv.xy += q;
    vAge = age;
    gl_Position = projectionMatrix * mv;
  }`
const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv; varying vec4 vTint; varying float vAge; varying float vSeed;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    float d = length(clamp(vUv, -1.0, 1.0));
    vec2 p = vUv * 1.7 + vSeed * 40.0;
    float w = n(p + vAge) * 0.6 + n(p * 2.3 - vAge) * 0.4;
    // eaten away from its edge as it ages
    float body = smoothstep(1.0, 0.25, d + (0.5 - w) * 0.7 + vAge * 0.35);
    float glow = clamp(vTint.a, 0.0, 9.0);
    float isGlow = step(2.0, glow);
    float alpha = (glow - isGlow * 2.0) * body * smoothstep(0.0, 0.06, vAge) * (1.0 - vAge * vAge);
    vec3 lit = vTint.rgb * mix(0.42 + 0.42 * w + 0.16 * vUv.y, 1.2 + 1.6 * body * (1.0 - vAge), isGlow);
    gl_FragColor = vec4(max(lit, 0.0) * alpha, alpha * (1.0 - 0.8 * isGlow));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Puffs {
  readonly mesh: THREE.InstancedMesh
  readonly most: number
  private next = 0
  private time = 0
  private readonly at: Record<'iFrom' | 'iMove' | 'iSize' | 'iTint', THREE.InstancedBufferAttribute>
  private readonly uTime = { value: 0 }
  private dirty = false

  constructor(most: number) {
    this.most = most
    const g = new THREE.PlaneGeometry(1, 1)
    const make = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.at = { iFrom: make(), iMove: make(), iSize: make(), iTint: make() }
    for (const [k, a] of Object.entries(this.at)) g.setAttribute(k, a)
    for (let i = 0; i < most; i++) {
      this.at.iFrom.setW(i, -1e4)
      this.at.iMove.setW(i, 1)
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    })
    this.mesh = new THREE.InstancedMesh(g, mat, most)
    this.mesh.name = 'wall-defense-puffs'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
  }

  add(p: Puff): void {
    const i = this.next
    this.next = (i + 1) % this.most
    this.at.iFrom.setXYZW(i, p.x, p.y, p.z, this.time + (p.delay ?? 0))
    this.at.iMove.setXYZW(i, p.vx ?? 0, p.vy ?? 0, p.vz ?? 0, Math.max(0.05, p.life))
    this.at.iSize.setXYZW(i, p.size, p.grow ?? 2, p.lift ?? 0, 0)
    // glow is told by the alpha's whole part
    this.at.iTint.setXYZW(i, p.color.r, p.color.g, p.color.b, Math.min(1, p.alpha ?? 0.8) + (p.glow > 0.5 ? 2 : 0))
    this.dirty = true
  }

  update(dt: number): void {
    this.time += dt
    this.uTime.value = this.time
    if (this.dirty) for (const a of Object.values(this.at)) a.needsUpdate = true
    this.dirty = false
  }

  clear(): void {
    for (let i = 0; i < this.most; i++) this.at.iFrom.setW(i, -1e4)
    this.dirty = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }
}
