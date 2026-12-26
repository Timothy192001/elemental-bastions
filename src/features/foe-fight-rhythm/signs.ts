// The signs on the ground: a foe's next blow, in the shape and colour of its faction, filling until it lands. All of them are
// one instanced mesh with one program: a single draw call while any shows, nothing at all otherwise, no light.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { SHAPES, SIGN_COLOUR, type SignShape } from './rhythm.ts'

const VERT = /* glsl */ `
attribute vec4 aLook;
attribute vec4 aTint;
varying vec2 vAt;
varying vec4 vLook;
varying vec4 vTint;
void main() {
  vAt = position.xz;
  vLook = aLook;
  vTint = aTint;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`

// aLook: shape (whole) and brightness (what is left), share filled, half angle (its sign: which way a sweep goes), size (m)
const FRAG = /* glsl */ `
uniform float uTime;
uniform float uCalm;
varying vec2 vAt;
varying vec4 vLook;
varying vec4 vTint;
float band(float x, float w) { return 1.0 - smoothstep(0.0, w, abs(x)); }
void main() {
  float shape = floor(vLook.x + 0.001);
  float glow = fract(vLook.x + 0.001) * 1.02;
  float fill = vLook.y;
  float wide = abs(vLook.z);
  float r = length(vAt);
  if (r > 1.0) discard;
  float m = r * vLook.w;
  float t = uTime * (1.0 - uCalm);
  // (0 straight ahead, the way the foe faces)
  float a = atan(vAt.x, vAt.y) * (vLook.z < 0.0 ? -1.0 : 1.0);
  float edge = 0.05 / vLook.w;
  float side = wide > 3.1 ? 1.0 : 1.0 - smoothstep(wide - 0.05, wide, abs(a));
  if (side <= 0.0) discard;
  float rim = band(r - 1.0 + edge * 1.6, edge * 1.6);
  float brink = wide > 3.1 ? 0.0 : band((wide - abs(a)) * m, 0.07) * smoothstep(0.25, 0.5, m);
  float lit = 0.0;
  float mark = 0.0;
  if (shape < 0.5) {
    // Tide: a wave that sweeps across from one side to the other
    float at = mix(-wide, wide, fill);
    lit = 1.0 - smoothstep(at - 0.04, at + 0.04, a);
    float crest = band(a - at, 0.22);
    mark = crest * 0.9 + lit * 0.45 * smoothstep(0.2, 1.0, sin(m * 5.5 - t * 6.0 + sin(a * 5.0) * 1.3));
  } else if (shape < 1.5) {
    // Stone: the ground breaks outward from its feet
    lit = 1.0 - smoothstep(fill - 0.03, fill + 0.03, r);
    float n = a * 1.7507 + sin(m * 4.0) * 0.28 + sin(m * 9.0 + 1.0) * 0.1;
    float crack = band(fract(n) - 0.5, 0.05 + 0.03 * (1.0 - r));
    mark = band(r - fill, 0.07) + crack * lit * 0.8;
  } else if (shape < 2.5) {
    // Flame: arrowheads racing down a narrow lane
    lit = 1.0 - smoothstep(fill - 0.03, fill + 0.03, r);
    float head = fract(m * 1.1 + abs(a) * 1.5 - t * 3.4);
    mark = lit * smoothstep(0.55, 0.62, head) * (1.0 - smoothstep(0.86, 1.0, head)) * 0.95;
  } else if (shape < 3.5) {
    // Gale: a whirl that winds in on its feet
    float in_ = 1.0 - fill;
    lit = smoothstep(in_ - 0.03, in_ + 0.03, r);
    float arm = sin(a * 3.0 + m * 4.2 + t * 9.0);
    mark = band(r - in_, 0.06) + lit * 0.7 * smoothstep(0.55, 0.95, arm);
  } else {
    // a raised guard: a bow of light before it
    rim = band(r - 0.86, 0.09);
    brink = 0.0;
  }
  // the last moment is the brightest: now
  float now = smoothstep(0.82, 1.0, fill) * (shape > 3.5 ? 0.0 : 1.0);
  float k = 0.13 + 0.12 * lit + 0.62 * clamp(mark, 0.0, 1.2) + 0.22 * now * lit;
  if (shape > 3.5) k = 0.0;
  vec3 colour = vTint.rgb;
  float line = max(rim, brink * 0.8);
  vec3 lined = mix(mix(colour, vec3(1.0), 0.25), vec3(1.0, 0.76, 0.23), vTint.w);
  float cover = clamp(k + line * 0.85, 0.0, 1.0) * side * glow;
  if (cover < 0.004) discard;
  vec3 c = mix(mix(colour, vec3(1.0), 0.18 * clamp(mark, 0.0, 1.0) + 0.3 * now), lined, clamp(line, 0.0, 1.0));
  // (premultiplied: it covers what is under it and shines a little on top, so it reads on pale stone and in the dark)
  // (the city draws straight to the screen, the match into a picture of its own: each has its colours)
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * cover * 1.15, cover * 0.82);
}`

export const SIGNS = {
  slots: 8,
  /** seconds a sign needs to go once the blow has landed, or was broken off */
  after: 0.2,
  gone: 0.12,
  up: 0.06,
  /** over the ground (m), against flicker and small bumps */
  lift: 0.06,
  /** the slope is looked at again after so far a step (m) */
  step: 0.35,
} as const

interface Sign {
  key: number
  on: boolean
  shape: number
  gold: number
  r: number
  g: number
  b: number
  size: number
  half: number
  bright: number
  t: number
  dur: number
  /** seconds of its going left (0: it stands), and whether it was broken off */
  going: number
  broken: boolean
  x: number
  z: number
  yaw: number
  lookX: number
  lookZ: number
  y: number
  nx: number
  ny: number
  nz: number
}

const tint = new THREE.Color()
const up = new THREE.Vector3(0, 1, 0)
const normal = new THREE.Vector3()
const lean = new THREE.Quaternion()
const turn = new THREE.Quaternion()
const place = new THREE.Vector3()
const size = new THREE.Vector3()
const matrix = new THREE.Matrix4()

export class Signs {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  /** counts, for checks */
  made = 0
  private readonly all: Sign[] = []
  private readonly look: THREE.InstancedBufferAttribute
  private readonly tints: THREE.InstancedBufferAttribute
  private readonly ground: (x: number, z: number) => number

  constructor(into: THREE.Object3D, ground: (x: number, z: number) => number) {
    this.ground = ground
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(SIGNS.slots * 4), 4)
    this.tints = new THREE.InstancedBufferAttribute(new Float32Array(SIGNS.slots * 4), 4)
    geo.setAttribute('aLook', this.look)
    geo.setAttribute('aTint', this.tints)
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      name: 'foe-fight-rhythm', vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uCalm: { value: 0 } },
      transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }), SIGNS.slots)
    this.mesh.name = 'foe-fight-rhythm'
    this.mesh.frustumCulled = false
    // (in the scene all along, with nothing in it: so its program is made with the field's own, behind the loading screen)
    this.mesh.count = 0
    for (let i = 0; i < SIGNS.slots; i++) this.all.push({ key: -1, on: false, shape: 0, gold: 0, r: 1, g: 1, b: 1, size: 1, half: 1, bright: 1, t: 0, dur: 1, going: 0, broken: false, x: 0, z: 0, yaw: 0, lookX: Infinity, lookZ: 0, y: 0, nx: 0, ny: 1, nz: 0 })
    into.add(this.mesh)
  }

  /** How many stand. */
  get live(): number {
    let n = 0
    for (const s of this.all) if (s.on) n++
    return n
  }

  has(key: number): boolean {
    return this.find(key) !== null
  }

  private find(key: number): Sign | null {
    for (const s of this.all) if (s.on && s.going === 0 && s.key === key) return s
    return null
  }

  /** A blow of `key`'s lands in `seconds` (Infinity: it just stands). A newer one takes the place of its last. */
  show(key: number, shape: SignShape, faction: FactionId, seconds: number, radius: number, half: number, gold: boolean, bright = 1): void {
    let s = this.find(key)
    // (the same blow told of twice, by the game and by a feature: its sign goes on from where it is)
    const done = s && s.shape === SHAPES[shape] && s.dur < Infinity && seconds < Infinity ? Math.min(0.7, s.t / s.dur) : 0
    for (let i = 0; i < this.all.length && !s; i++) if (!this.all[i].on) s = this.all[i]
    if (!s) return
    this.made++
    tint.setHex(SIGN_COLOUR[faction])
    s.key = key
    s.on = true
    s.shape = SHAPES[shape]
    s.gold = gold ? 1 : 0
    s.r = tint.r
    s.g = tint.g
    s.b = tint.b
    s.size = radius
    s.half = half
    s.bright = bright
    s.dur = seconds / (1 - done)
    s.t = s.dur * done
    s.going = 0
    s.broken = false
    s.lookX = Infinity
  }

  aim(key: number, x: number, z: number, yaw: number): void {
    const s = this.find(key)
    if (!s) return
    s.x = x
    s.z = z
    s.yaw = yaw
  }

  /** The blow has landed, or was broken off. */
  end(key: number, broken: boolean): void {
    const s = this.find(key)
    if (!s) return
    s.broken = broken
    s.going = broken ? SIGNS.gone : SIGNS.after
  }

  /** The game's own seconds: a sign stands still while the match does. */
  step(dt: number): void {
    for (const s of this.all) {
      if (!s.on) continue
      s.t += dt
      if (s.going > 0) {
        s.going -= dt
        if (s.going <= 0) s.on = false
      } else if (s.t >= s.dur) s.going = SIGNS.after
    }
  }

  /** Once a frame. */
  draw(dt: number, calm: boolean): void {
    const { mesh, look, tints } = this
    let n = 0
    for (const s of this.all) {
      if (!s.on) continue
      if (Math.abs(s.x - s.lookX) + Math.abs(s.z - s.lookZ) > SIGNS.step) {
        const { ground } = this
        s.lookX = s.x
        s.lookZ = s.z
        const w = s.size * 0.6
        s.y = ground(s.x, s.z)
        const nx = ground(s.x - w, s.z) - ground(s.x + w, s.z)
        const nz = ground(s.x, s.z - w) - ground(s.x, s.z + w)
        const l = Math.sqrt(nx * nx + 4 * w * w + nz * nz)
        s.nx = nx / l
        s.ny = (2 * w) / l
        s.nz = nz / l
      }
      const u = s.dur === Infinity ? 0 : Math.min(1, s.t / s.dur)
      const left = s.going > 0 ? s.going / (s.broken ? SIGNS.gone : SIGNS.after) : 1
      // (it springs a little wider as it lands)
      const wide = s.size * (s.going > 0 && !s.broken && !calm ? 1 + 0.12 * (1 - left) : 1)
      normal.set(s.nx, s.ny, s.nz)
      lean.setFromUnitVectors(up, normal)
      turn.setFromAxisAngle(up, s.yaw)
      lean.multiply(turn)
      place.set(s.x, s.y + SIGNS.lift, s.z)
      size.set(wide, 1, wide)
      mesh.setMatrixAt(n, matrix.compose(place, lean, size))
      const glow = Math.min(0.97, Math.min(1, (s.t + 0.01) / SIGNS.up) * left * s.bright)
      look.setXYZW(n, s.shape + Math.max(0, glow), u, s.half, s.size)
      tints.setXYZW(n, s.r, s.g, s.b, s.gold)
      n++
    }
    const u = mesh.material.uniforms
    u.uTime.value = (u.uTime.value + dt) % 600
    u.uCalm.value = calm ? 1 : 0
    if (n === 0 && mesh.count === 0) return
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = look.needsUpdate = tints.needsUpdate = true
  }

  clear(): void {
    for (const s of this.all) s.on = false
    this.mesh.count = 0
  }

  dispose(): void {
    this.clear()
    this.mesh.removeFromParent()
    this.mesh.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
