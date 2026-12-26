// The rally rings on the ground: laid over it point by point, a sign in the middle and a thin light over each so that it is
// found from afar. One mesh, one program, one draw call; in the scene from the battle's start with nothing to draw.
import * as THREE from 'three'
import { RING_KINDS, VIEW, type Ring } from './rules.ts'

export const BEACON = {
  /** rings that fade beside those that stand */
  slots: VIEW.rings + 4,
  /** squares along a ring's patch of ground */
  grid: 10,
  /** m over the ground, and how high the light stands */
  lift: 0.08,
  light: 5,
  /** a ring is laid anew once its place moved this far or its size changed so much (m), and is another one past `other` */
  moved: 0.6,
  grown: 0.4,
  other: 4,
  /** seconds to come and to go; how much is left of it once everybody stands there */
  fade: 0.4,
  quiet: 0.45,
} as const

const SIDE = BEACON.grid + 1
const POINTS = SIDE * SIDE + 4
const INDEX = (BEACON.grid * BEACON.grid + 1) * 6

const VERT = /* glsl */ `
  attribute vec2 aHere; // metres from the ring's middle, +y the way it looks
  attribute vec4 aLook; // kind, radius, slot, 1: the light over it
  uniform vec2 uLit[${BEACON.slots}];
  varying vec2 vP;
  varying vec3 vLook;
  varying vec2 vLit;
  varying float vFar;
  void main() {
    vP = aHere;
    vLook = aLook.xyw;
    vLit = uLit[int(aLook.z + 0.5)];
    vec3 at = position;
    vFar = smoothstep(7.0, 16.0, distance(cameraPosition, position)); // (up close the light would only be in the way)
    if (aLook.w > 0.5) at += vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) * aHere.x * 0.5 + vec3(0.0, aHere.y * ${BEACON.light.toFixed(1)}, 0.0);
    gl_Position = vLit.x > 0.0 ? projectionMatrix * viewMatrix * vec4(at, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
  }
`
const FRAG = /* glsl */ `
  uniform vec3 uColor[3];
  uniform float uTime;
  varying vec2 vP;
  varying vec3 vLook;
  varying vec2 vLit;
  varying float vFar;
  float chevron(vec2 p, float w) { return max(abs(p.y + abs(p.x) * 0.7 - 0.2) - 0.17, abs(p.x) - w); }
  void main() {
    vec3 c = vLook.x < 0.5 ? uColor[0] : vLook.x < 1.5 ? uColor[1] : uColor[2];
    float going = 1.0 - vLit.y;
    if (vLook.z > 0.5) {
      float a = pow(max(0.0, 1.0 - abs(vP.x)), 2.5) * (1.0 - vP.y) * (0.15 + 0.4 * going) * vLit.x * vFar;
      if (a < 0.01) discard;
      gl_FragColor = vec4(c, a);
    } else {
      float r = vLook.y;
      float at = length(vP);
      // the ring: dashes that go round while they are on their way, whole once they stand there
      float d = abs(at - r) - 0.1;
      float turn = atan(vP.x, vP.y) * 1.909859 + uTime * 0.6; // twelve dashes
      float gap = mix(1.0, smoothstep(0.0, 0.06, abs(fract(turn) - 0.5) - 0.12), going);
      // the sign, as large as the ring: a shield, two chevrons ahead, or one from each side
      vec2 p = vP * ${VIEW.ring.toFixed(1)} / r;
      float sgn;
      if (vLook.x < 0.5) sgn = abs(max(abs(p.x) - 0.75, max(p.y - 0.75, -p.y * 0.7 + abs(p.x) * 0.72 - 0.72))) - 0.1;
      else if (vLook.x < 1.5) sgn = min(chevron(p - vec2(0.0, 0.45), 0.85), chevron(p + vec2(0.0, 0.45), 0.85));
      else {
        vec2 q = vec2(abs(p.x) - 0.85, p.y);
        sgn = chevron(vec2(q.x + q.y, q.y - q.x) * 0.707, 0.6);
      }
      float px = max(fwidth(at), 0.004);
      float a = max((1.0 - smoothstep(0.0, px, d)) * gap, 1.0 - smoothstep(0.0, px, sgn));
      // a dark rim, for pale stone in the sun; and a little of its colour inside
      float rim = max((1.0 - smoothstep(0.0, 0.16, d)) * gap, 1.0 - smoothstep(0.0, 0.14, sgn)) * 0.45;
      float inside = (1.0 - smoothstep(r - 0.1, r, at)) * 0.1;
      float edge = max(a, rim);
      float cover = max(edge, inside) * vLit.x * mix(1.0, ${BEACON.quiet.toFixed(2)}, vLit.y);
      if (cover < 0.01) discard;
      gl_FragColor = vec4(c * (edge > inside ? mix(0.12, 1.0, a / edge) : 1.0), cover);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** By kind: hold blue, push amber, flank green (apart in the usual colour blindness too, and the signs differ). */
const COLORS: readonly number[] = [0x8fd0ff, 0xffb63d, 0x6fe0a0]

interface Slot {
  ring: Ring | null
  /** laid for this place */
  x: number
  z: number
  r: number
  kind: number
  lit: number
  there: number
}

export class Beacons {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly slots: Slot[] = Array.from({ length: BEACON.slots }, () => ({ ring: null, x: 0, z: 0, r: 0, kind: -1, lit: 0, there: 0 }))
  private readonly lit = Array.from({ length: BEACON.slots }, () => new THREE.Vector2())
  private readonly at = new THREE.BufferAttribute(new Float32Array(BEACON.slots * POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly here = new THREE.BufferAttribute(new Float32Array(BEACON.slots * POINTS * 2), 2).setUsage(THREE.DynamicDrawUsage)
  private readonly look = new THREE.BufferAttribute(new Float32Array(BEACON.slots * POINTS * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly ground: (x: number, z: number) => number

  /** `ground`: how high the ground is drawn there. */
  constructor(ground: (x: number, z: number) => number) {
    this.ground = ground
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', this.at)
    g.setAttribute('aHere', this.here)
    g.setAttribute('aLook', this.look)
    const index: number[] = []
    for (let s = 0; s < BEACON.slots; s++) {
      const o = s * POINTS
      for (let i = 0; i < BEACON.grid; i++) for (let k = 0; k < BEACON.grid; k++) {
        const a = o + i * SIDE + k
        index.push(a, a + 1, a + SIDE, a + 1, a + SIDE + 1, a + SIDE)
      }
      const b = o + SIDE * SIDE
      index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
    }
    g.setIndex(index)
    g.setDrawRange(0, 0)
    const material = new THREE.ShaderMaterial({
      name: 'siege-order-beacons', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uLit: { value: this.lit }, uColor: { value: COLORS.map((c) => new THREE.Color(c)) }, uTime: { value: 0 } },
    })
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.name = 'siege-order-beacons'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  /** Rings that show, those that fade out too. */
  get shown(): number {
    let n = 0
    for (const s of this.slots) if (s.lit > 0) n++
    return n
  }

  /** The rings that should be there now. */
  set(rings: readonly Ring[]): void {
    const { slots } = this
    const left = [...rings]
    for (const s of slots) {
      if (!s.ring) continue
      const i = left.findIndex((r) => RING_KINDS.indexOf(r.kind) === s.kind && Math.hypot(r.x - s.x, r.z - s.z) < BEACON.other)
      s.ring = i < 0 ? null : left.splice(i, 1)[0]
      if (s.ring && (Math.hypot(s.ring.x - s.x, s.ring.z - s.z) > BEACON.moved || Math.abs(s.ring.r - s.r) > BEACON.grown)) this.lay(s, s.ring)
    }
    for (const r of left) {
      let free: Slot | null = null
      for (const s of slots) if (!s.ring && (!free || s.lit < free.lit)) free = s
      if (!free) return
      free.ring = r
      free.lit = 0
      free.there = r.there ? 1 : 0
      this.lay(free, r)
    }
  }

  private lay(s: Slot, r: Ring): void {
    const n = this.slots.indexOf(s)
    s.x = r.x
    s.z = r.z
    s.r = r.r
    s.kind = RING_KINDS.indexOf(r.kind)
    const half = r.r + 0.35
    const sin = Math.sin(r.yaw)
    const cos = Math.cos(r.yaw)
    let i = n * POINTS
    for (let a = 0; a < SIDE; a++) for (let b = 0; b < SIDE; b++, i++) {
      const u = (a / BEACON.grid - 0.5) * 2 * half
      const v = (b / BEACON.grid - 0.5) * 2 * half
      const x = r.x + u * cos + v * sin
      const z = r.z - u * sin + v * cos
      this.at.setXYZ(i, x, this.ground(x, z) + BEACON.lift, z)
      this.here.setXY(i, u, v)
      this.look.setXYZW(i, s.kind, r.r, n, 0)
    }
    const y = this.ground(r.x, r.z)
    for (let k = 0; k < 4; k++, i++) {
      this.at.setXYZ(i, r.x, y, r.z)
      this.here.setXY(i, k % 2 ? 1 : -1, k > 1 ? 1 : 0)
      this.look.setXYZW(i, s.kind, r.r, n, 1)
    }
    this.at.needsUpdate = this.here.needsUpdate = this.look.needsUpdate = true
  }

  /** Once a frame. `still`: nothing turns (Reduce motion). */
  update(dt: number, still: boolean): void {
    const step = dt / BEACON.fade
    let any = false
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      s.lit = s.ring ? Math.min(1, s.lit + step) : Math.max(0, s.lit - step)
      if (s.ring) s.there = s.ring.there ? Math.min(1, s.there + step) : Math.max(0, s.there - step)
      this.lit[i].set(s.lit, s.there)
      if (s.lit > 0) any = true
    }
    if (!still) this.mesh.material.uniforms.uTime.value = (this.mesh.material.uniforms.uTime.value + dt) % 1000
    this.mesh.geometry.setDrawRange(0, any ? BEACON.slots * INDEX : 0)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
