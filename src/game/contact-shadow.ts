// Contact shadows (realism pass, Tim 13 Dec: "toes all the way to the neck ... as realistic as" a real survival
// game). The sun's shadow map is too coarse to darken the ground right where a boot meets it, so feet looked
// stuck on rather than standing. Every fighter near the camera gets a soft dark oval under the body, and each
// foot of a full captain its own small one that fades and spreads as the foot lifts. One instanced mesh, one
// draw call, no texture; laid on the drawn ground by the caller.
import * as THREE from 'three'

export const CONTACT = {
  /** most ovals a frame (touch phones / others) */
  max: [96, 192] as [number, number],
  /** feet: oval length / width (m), how far ahead of the ankle it sits, darkness, fully gone at this lift (m) */
  foot: { len: 0.52, wide: 0.32, ahead: 0.05, alpha: 0.7, gone: 0.32, ankle: 0.085 },
  /** under the body: radius (m), darkness, gone at this height above the ground (m) */
  body: { r: 0.55, alpha: 0.4, gone: 1.6 },
  /** fade out between these camera distances (m) */
  fade: [24, 34] as [number, number],
  /** lift above the ground (m) */
  lift: 0.025,
}

const VERT = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vA;
void main() {
  vUv = uv;
  vA = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`
const FRAG = /* glsl */ `
varying vec2 vUv;
varying float vA;
void main() {
  float d = length(vUv * 2.0 - 1.0);
  // dark through the middle (most of it is under the boot or body), still dark a few centimetres past its edge
  float k = 1.0 - smoothstep(0.1, 1.0, d);
  gl_FragColor = vec4(0.0, 0.0, 0.0, vA * k);
}
`

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

export class ContactShadows {
  readonly mesh: THREE.InstancedMesh
  private alpha: THREE.InstancedBufferAttribute
  private n = 0
  private cam = new THREE.Vector3()
  readonly cap: number

  constructor(scene: THREE.Scene, touch: boolean) {
    this.cap = CONTACT.max[touch ? 0 : 1]
    const g = new THREE.PlaneGeometry(1, 1)
    g.rotateX(-Math.PI / 2)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(this.cap), 1)
    this.alpha.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aAlpha', this.alpha)
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      // pulled a hair toward the camera so slopes between ground vertices never cut it
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.mesh = new THREE.InstancedMesh(g, mat, this.cap)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.count = 0
    this.mesh.name = 'contact-shadows'
    scene.add(this.mesh)
  }

  begin(camera: THREE.Camera): void {
    this.n = 0
    this.cam.setFromMatrixPosition(camera.matrixWorld)
  }

  /** 0..1 by distance from the camera (0 = too far to bother). */
  near(x: number, z: number): number {
    const d = Math.hypot(x - this.cam.x, z - this.cam.z)
    const [a, b] = CONTACT.fade
    return d <= a ? 1 : d >= b ? 0 : 1 - (d - a) / (b - a)
  }

  private put(x: number, y: number, z: number, yaw: number, sx: number, sz: number, a: number): void {
    if (this.n >= this.cap || a < 0.01) return
    _p.set(x, y + CONTACT.lift, z)
    _q.setFromAxisAngle(_up, yaw)
    _s.set(sx, 1, sz)
    this.mesh.setMatrixAt(this.n, _m.compose(_p, _q, _s))
    this.alpha.setX(this.n, a)
    this.n++
  }

  /** A soft oval under a body standing on ground height `gy`, its feet `above` m over it. */
  body(x: number, gy: number, z: number, above: number, fade: number, size = 1): void {
    const k = Math.max(0, 1 - above / CONTACT.body.gone)
    const r = CONTACT.body.r * size * (1 + 0.6 * (1 - k))
    this.put(x, gy, z, 0, r * 2, r * 2, CONTACT.body.alpha * k * k * fade)
  }

  /** A foot: ankle at (x, y, z), the boot pointing along `yaw`, ground height `gy`. */
  foot(x: number, y: number, z: number, yaw: number, gy: number, fade: number, size = 1): void {
    const f = CONTACT.foot
    const lift = Math.max(0, y - gy - f.ankle * size)
    const k = Math.max(0, 1 - lift / f.gone)
    const spread = 1 + 1.2 * (1 - k)
    const ax = x + Math.sin(yaw) * f.ahead * size
    const az = z + Math.cos(yaw) * f.ahead * size
    this.put(ax, gy, az, yaw, f.wide * size * spread, f.len * size * spread, f.alpha * k * k * fade)
  }

  end(): void {
    this.mesh.count = this.n
    if (this.n === 0) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.alpha.needsUpdate = true
  }

  info(): { shown: number; cap: number } {
    return { shown: this.n, cap: this.cap }
  }

  clear(): void {
    this.n = 0
    this.mesh.count = 0
  }
}
