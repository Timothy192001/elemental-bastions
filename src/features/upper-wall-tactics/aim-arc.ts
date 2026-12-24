// The aiming arc as it is seen: one ribbon as wide on a phone's screen as on a desk's, dark at its edges so it reads
// against snow and sky, and a disc where it comes down. Solid means it can go; broken means it cannot, so nobody has to
// tell two colours apart. Four meshes, two programs, in the scene from the raid's first frame: nothing compiles in a fight.
import * as THREE from 'three'
import { flightAt } from '../../bases/city-expansion/wall-defense/index.ts'
import type { AimState } from './aim-rules.ts'
import type { Point } from './assault.ts'

const STEPS = 48
/** half the ribbon's width for a metre of distance (about 7 px across on a phone held sideways) */
const WIDE = 0.013
const LOCK = 0xffd56a
const NOT = 0xe8b9a4

const LINE_VERT = /* glsl */ `
attribute vec2 aAt;
varying vec2 vAt;
void main() { vAt = aAt; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`
const LINE_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uAlpha, uTime, uLong, uBroken;
varying vec2 vAt;
void main() {
  float side = abs(vAt.y);
  float core = 1.0 - smoothstep(0.55, 0.7, side);
  float edge = 1.0 - smoothstep(0.8, 1.0, side);
  float m = vAt.x * uLong;
  // light that runs along it, or gaps that stand still
  float run = 0.72 + 0.28 * smoothstep(0.55, 1.0, fract(m / 3.0 - uTime * 1.4));
  float gap = mix(1.0, step(0.45, fract(m / 1.3)), uBroken);
  float a = edge * gap * uAlpha * smoothstep(0.0, 0.06, vAt.x);
  gl_FragColor = vec4(mix(vec3(0.02), uColor * run, core), a * mix(0.45, 1.0, core));
  #include <colorspace_fragment>
}`
const DISC_VERT = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const DISC_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uAlpha, uTime, uBroken, uHit, uRadius;
varying vec2 vP;
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float w = clamp(0.13 / max(uRadius, 0.5), 0.04, 0.16);
  float ring = smoothstep(1.0 - w * 1.4, 1.0 - w, r);
  float turn = fract(atan(vP.x, vP.y) / 6.28318 * 8.0 + uTime * 0.1 * (1.0 - uBroken));
  ring *= mix(1.0, step(0.4, turn), uBroken);
  float dot_ = 1.0 - smoothstep(w * 0.8, w * 1.2, r);
  // on a mark: a second ring draws in
  float in_ = 0.35 + 0.5 * fract(-uTime * 0.9);
  float pull = uHit * (1.0 - smoothstep(w * 0.4, w * 0.8, abs(r - in_)));
  float a = max(max(ring, dot_), max(pull * 0.8, 0.16 + 0.1 * r));
  gl_FragColor = vec4(uColor, a * uAlpha);
  #include <colorspace_fragment>
}`

export interface ArcLook {
  from: Point
  v: Point
  gravity: number
  time: number
  point: Point
  radius: number
  state: AimState
  /** nobody is aiming: it only says where a throw would go */
  idle: boolean
}

export class AimArc {
  readonly group = new THREE.Group()
  private readonly line = new THREE.BufferGeometry()
  private readonly disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  private readonly mats: THREE.ShaderMaterial[] = []
  private readonly discs: THREE.Mesh[] = []
  private readonly u = {
    uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uLong: { value: 1 }, uBroken: { value: 0 }, uHit: { value: 0 }, uRadius: { value: 1 },
  }
  private readonly good: THREE.Color
  private readonly lock = new THREE.Color(LOCK)
  private readonly not = new THREE.Color(NOT)
  private readonly pos: THREE.BufferAttribute
  private readonly p: Point = { x: 0, y: 0, z: 0 }
  private readonly side = new THREE.Vector3()
  private readonly eye = new THREE.Vector3()
  /** 0..1: it comes and goes, it never pops */
  private shown = 0

  constructor(color: number) {
    this.group.name = 'upper-wall-aim'
    this.good = new THREE.Color(color)
    const n = (STEPS + 1) * 2
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const at = new Float32Array(n * 2)
    const index: number[] = []
    for (let i = 0; i <= STEPS; i++) {
      at.set([i / STEPS, 1, i / STEPS, -1], i * 4)
      if (i < STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    this.line.setAttribute('position', this.pos)
    this.line.setAttribute('aAt', new THREE.BufferAttribute(at, 2))
    this.line.setIndex(index)
    const make = (g: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, behind: boolean): THREE.Mesh => {
      // (behind a merlon it still shows, faintly: an aim is never lost)
      const m = new THREE.ShaderMaterial({
        vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
        depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth, uniforms: { ...this.u, uAlpha: { value: 0 } },
      })
      m.name = behind ? 'eb-wall-aim-behind' : 'eb-wall-aim'
      const mesh = new THREE.Mesh(g, m)
      mesh.frustumCulled = false
      mesh.renderOrder = 6
      this.mats.push(m)
      this.group.add(mesh)
      return mesh
    }
    for (const behind of [false, true]) {
      make(this.line, LINE_VERT, LINE_FRAG, behind)
      this.discs.push(make(this.disc, DISC_VERT, DISC_FRAG, behind))
    }
  }

  /** Once a frame; null: nothing to aim. */
  update(dt: number, a: ArcLook | null, eye: Point): void {
    const want = a ? (a.idle ? 0.7 : 1) : 0
    this.shown += (want - this.shown) * (1 - Math.exp(-14 * dt))
    if (this.shown < 0.01 && !a) this.shown = 0
    this.group.visible = this.shown > 0
    this.mats.forEach((m, i) => (m.uniforms.uAlpha.value = this.shown * (i > 1 ? 0.28 : 0.95)))
    this.u.uTime.value = (this.u.uTime.value + dt) % 600
    if (!a) return
    const broken = a.state === 'far' || a.state === 'blocked' || a.state === 'wait'
    this.u.uColor.value.copy(broken ? this.not : a.state === 'hit' ? this.lock : this.good)
    this.u.uBroken.value = broken ? 1 : 0
    this.u.uHit.value = a.state === 'hit' ? 1 : 0
    this.u.uRadius.value = a.radius
    for (const d of this.discs) {
      d.position.set(a.point.x, a.point.y + 0.08, a.point.z)
      d.scale.set(a.radius, 1, a.radius)
    }
    let long = 0
    let [bx, by, bz] = [a.from.x, a.from.y, a.from.z]
    const wide = WIDE * (a.idle ? 0.75 : 1)
    for (let i = 0; i <= STEPS; i++) {
      const t = (a.time * i) / STEPS
      const p = flightAt(a.from, a.v, a.gravity, t, this.p)
      long += Math.hypot(p.x - bx, p.y - by, p.z - bz)
      ;[bx, by, bz] = [p.x, p.y, p.z]
      this.eye.set(eye.x - p.x, eye.y - p.y, eye.z - p.z)
      const w = wide * Math.max(2, this.eye.length())
      this.side.set(a.v.x, a.v.y - a.gravity * t, a.v.z).cross(this.eye).normalize().multiplyScalar(w)
      this.pos.setXYZ(i * 2, p.x + this.side.x, p.y + this.side.y, p.z + this.side.z)
      this.pos.setXYZ(i * 2 + 1, p.x - this.side.x, p.y - this.side.y, p.z - this.side.z)
    }
    this.u.uLong.value = Math.max(1, long)
    this.pos.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    this.line.dispose()
    this.disc.dispose()
    for (const m of this.mats) m.dispose()
  }
}
