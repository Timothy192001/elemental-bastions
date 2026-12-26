// Contact shadows (realism pass, Tim 13 Dec; sharper and truer 23 Dec: "never look pasted onto the ground"). The sun's
// shadow map is too coarse to darken the ground right where a boot meets it. So every full captain near the camera gets,
// laid on the slope they stand on: a boot-shaped shadow under each boot, crisp at the sole's edge, dark under the heel
// and the toes apart (a foot rolling off its toes lets go at the heel first) and opening as the boot lifts; a short bridge
// from the boot to where the sun's own shadow begins; and, when a body is down, soft ones under back, hips, head and
// hands. The numbers are in grounding.ts. One instanced mesh, one draw call, no texture.
import * as THREE from 'three'
import './shadow-read.ts' // (before any material is compiled)
import { GROUNDING, bootLook, bridgeLength, partDark, type BootLook } from './grounding.ts'

export const CONTACT = {
  /** most shapes a frame (touch phones / others): a standing fighter takes four, one lying down up to nine */
  max: [128, 256] as [number, number],
  /** fade out between these camera distances (m) */
  fade: [24, 34] as [number, number],
  /** lift above the ground (m) */
  lift: 0.015,
}

const VERT = /* glsl */ `
attribute vec4 aShape; // half width, half length, how far out it fades (m), -
attribute vec2 aDark; // at the back end, at the front end
varying vec2 vP;
varying vec3 vShape;
varying vec2 vDark;
void main() {
  vShape = aShape.xyz;
  vDark = aDark;
  vP = position.xz * 2.0 * (aShape.xy + aShape.z);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vP.x, 0.0, vP.y, 1.0);
}
`
const FRAG = /* glsl */ `
varying vec2 vP;
varying vec3 vShape;
varying vec2 vDark;
void main() {
  // a capsule along z, a little wider at the front (the ball of the foot)
  float run = max(0.0001, vShape.y - vShape.x);
  float along = clamp(vP.y / vShape.y * 0.5 + 0.5, 0.0, 1.0);
  float d = length(vec2(vP.x, vP.y - clamp(vP.y, -run, run))) - vShape.x * (0.9 + 0.16 * along);
  float u = clamp(d / vShape.z, 0.0, 1.0);
  // light creeps in fast at the edge and slowly further out, as under anything that touches the ground
  float k = exp(-3.0 * u) * (1.0 - u * u);
  float a = k * mix(vDark.x, vDark.y, smoothstep(0.1, 0.9, along));
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`

const _m = new THREE.Matrix4()
const _x = new THREE.Vector3()
const _z = new THREE.Vector3()
const _look: BootLook = { heel: 0, toe: 0, soft: 0 }

export class ContactShadows {
  readonly mesh: THREE.InstancedMesh
  private readonly shape: THREE.InstancedBufferAttribute
  private readonly dark: THREE.InstancedBufferAttribute
  private n = 0
  private cam = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  /** the way shadows fall on the ground, and how long the bridge to the sun's own shadow is (0: no sun shadow) */
  private sunX = 0
  private sunZ = 1
  private bridge = 0
  readonly cap: number

  constructor(scene: THREE.Scene, touch: boolean) {
    this.cap = CONTACT.max[touch ? 0 : 1]
    const g = new THREE.PlaneGeometry(1, 1)
    g.rotateX(-Math.PI / 2)
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4)
    this.dark = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 2), 2)
    this.shape.setUsage(THREE.DynamicDrawUsage)
    this.dark.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aShape', this.shape)
    g.setAttribute('aDark', this.dark)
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

  /** `sun`: unit vector toward it; `off`: how far its shadows stand off the ground (m; 0 = none are drawn). */
  begin(camera: THREE.Camera, sun: { x: number; y: number; z: number }, off: number): void {
    this.n = 0
    this.cam.setFromMatrixPosition(camera.matrixWorld)
    const flat = Math.hypot(sun.x, sun.z)
    this.bridge = off > 0 && flat > 0.05 ? bridgeLength(off, sun.y) : 0
    if (flat > 0.05) {
      this.sunX = -sun.x / flat
      this.sunZ = -sun.z / flat
    }
  }

  /** 0..1 by distance from the camera (0 = too far to bother). */
  near(x: number, z: number): number {
    const d = Math.hypot(x - this.cam.x, z - this.cam.z)
    const [a, b] = CONTACT.fade
    return d <= a ? 1 : d >= b ? 0 : 1 - (d - a) / (b - a)
  }

  /** The lie of the ground for what comes next: its rise per metre along x and z. */
  slope(dx: number, dz: number): void {
    this.up.set(-dx, 1, -dz).normalize()
  }

  /** One shape: its middle on the ground, which way it points, half width and length, fade (m), darkness back and front. */
  private put(x: number, y: number, z: number, dx: number, dz: number, half: number, long: number, soft: number, back: number, front: number): void {
    if (this.n >= this.cap || Math.max(back, front) < 0.01) return
    const { up } = this
    _x.crossVectors(up, _z.set(dx, 0, dz)).normalize()
    _z.crossVectors(_x, up)
    _m.makeBasis(_x, up, _z).setPosition(x + up.x * CONTACT.lift, y + up.y * CONTACT.lift, z + up.z * CONTACT.lift)
    this.mesh.setMatrixAt(this.n, _m)
    this.shape.setXYZW(this.n, half, long, soft, 0)
    this.dark.setXY(this.n, back, front)
    this.n++
  }

  /** A boot from its ankle and ball joints (world) and the ground's height under each. */
  boot(ankle: THREE.Vector3, ball: THREE.Vector3, groundA: number, groundB: number, fade: number, size = 1): void {
    const B = GROUNDING.boot
    const look = bootLook(ankle.y - groundA, ball.y - groundB, size, _look)
    if (look.heel < 0.01 && look.toe < 0.01) return
    let dx = ball.x - ankle.x
    let dz = ball.z - ankle.z
    const l = Math.hypot(dx, dz)
    if (l < 1e-3) return
    dx /= l
    dz /= l
    // the sole goes on behind the ankle and past the ball
    const from = -B.behind * size
    const to = l + B.past * size
    const mid = (from + to) / 2
    const x = ankle.x + dx * mid
    const z = ankle.z + dz * mid
    const y = groundA + (groundB - groundA) * Math.min(1, mid / l)
    this.put(x, y, z, dx, dz, B.half * size, (to - from) / 2, look.soft, look.heel * fade, look.toe * fade)
    if (this.bridge > 0) {
      const G = GROUNDING.bridge
      const on = Math.max(look.heel, look.toe) / B.dark
      const long = this.bridge * size
      const at = long * 0.5
      this.put(x + this.sunX * at, y - (this.up.x * this.sunX + this.up.z * this.sunZ) / this.up.y * at, z + this.sunZ * at, this.sunX, this.sunZ, G.half * size, long * 0.5 + G.half * size, look.soft * 0.9, G.dark * on * fade, G.dark * 0.55 * on * fade)
    }
  }

  /** A body part of radius `r` at (x, y, z) near the ground at height `ground`. */
  part(x: number, y: number, z: number, ground: number, r: number, fade: number): void {
    const a = partDark(y - ground, r) * fade
    if (a < 0.02) return
    this.put(x, ground, z, 0, 1, r * 0.75, r * 0.75, r * 1.5, a, a)
  }

  end(): void {
    this.mesh.count = this.n
    if (this.n === 0) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.shape.needsUpdate = true
    this.dark.needsUpdate = true
  }

  info(): { shown: number; cap: number; bridge: number } {
    return { shown: this.n, cap: this.cap, bridge: +this.bridge.toFixed(3) }
  }

  clear(): void {
    this.n = 0
    this.mesh.count = 0
  }
}
