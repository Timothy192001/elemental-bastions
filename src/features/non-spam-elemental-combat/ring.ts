// What is seen of it, all of it on the ground of the field: a ring round the player's feet in three arcs, one for each step
// of the flow, whose rim lights up while a press is in time and turns to ash while the hands are hot; and rings that run
// out from a parry, a broken guard, a blow knocked out of somebody's hands and a full flow. One instanced mesh, one
// program, one draw call; in the scene from the start, so it is made ready behind the loading screen.
import * as THREE from 'three'
import type { ChargeElement } from '../../game/hold-charge.ts'

/** The player's ring first, then the ones that run out. */
export const PULSES = 8
const COUNT = 1 + PULSES
const ROW = 16

export type Pulse = 'parry' | 'break' | 'stop' | 'full' | 'loose'
interface Look {
  /** seconds, and metres from the middle as it begins and ends */
  readonly life: number
  readonly from: number
  readonly to: number
  /** width of the line at the end, as a share of the ring */
  readonly line: number
  /** 0 = a plain ring; above: broken into so many pieces */
  readonly teeth: number
}
export const PULSE: Readonly<Record<Pulse, Look>> = {
  parry: { life: 0.42, from: 0.5, to: 2.3, line: 0.12, teeth: 0 },
  break: { life: 0.55, from: 0.4, to: 2.7, line: 0.22, teeth: 9 },
  stop: { life: 0.4, from: 1.7, to: 0.5, line: 0.16, teeth: 4 },
  full: { life: 0.5, from: 0.8, to: 2.9, line: 0.1, teeth: 3 },
  loose: { life: 0.36, from: 0.6, to: 2, line: 0.14, teeth: 0 },
}

/** bright line and body of the light, per element (sRGB) */
export const COLORS: Readonly<Record<ChargeElement, readonly [number, number]>> = {
  stone: [0xffe2ae, 0xb9823f],
  flame: [0xffe0a0, 0xff5a18],
  tide: [0xe4faff, 0x2a94de],
  gale: [0xffffff, 0x8fd0c8],
}
/** the half width of its quad (m): the line runs just outside the ring that marks every fighter (0.74 to 0.92, samurai.ts) */
const OUTSIDE = 1.26
const ASH = [0.36, 0.34, 0.33] as const

const VERT = /* glsl */ `
attribute vec4 aHot;
attribute vec4 aBody;
varying vec2 vAt;
varying vec4 vHot;
varying vec4 vBody;
void main() {
  vAt = position.xy;
  vHot = aHot;
  vBody = aBody;
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
}`
// aHot: colour, level (the player's ring: 0..3; else 10 + teeth); aBody: colour, strength.
const FRAG = /* glsl */ `
varying vec2 vAt;
varying vec4 vHot;
varying vec4 vBody;
float line(float r, float at, float w) {
  float soft = fwidth(r) + 0.004;
  return 1.0 - smoothstep(w, w + soft, abs(r - at));
}
void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  float turn = atan(vAt.x, vAt.y) / 6.2831853 + 0.5;
  float a;
  vec3 col;
  if (vHot.a < 9.5) {
    float arc = turn * 3.0;
    float part = fract(arc);
    float edge = fwidth(arc);
    float gap = part < edge * 2.0 || part > 1.0 - edge * 2.0 ? 0.0 : smoothstep(0.03, 0.05, part) * (1.0 - smoothstep(0.95, 0.97, part));
    float lit = step(floor(arc) + 0.5, vHot.a);
    float thin = line(r, 0.88, 0.012) * 0.5;
    float full = line(r, 0.88, 0.05);
    float glow = exp(-24.0 * abs(r - 0.88)) * 0.4;
    a = gap * max(thin, lit * max(full, glow));
    col = mix(vBody.rgb, vHot.rgb, lit * full);
  } else {
    float teeth = vHot.a - 10.0;
    float w = 0.05 + 0.1 * vBody.a;
    float bite = teeth < 0.5 ? 1.0 : smoothstep(0.08, 0.16, abs(fract(turn * teeth) - 0.5));
    float core = line(r, 0.86, w * 0.35);
    a = bite * max(core, exp(-16.0 * abs(r - 0.86)) * 0.6);
    col = mix(vBody.rgb, vHot.rgb, core);
  }
  a *= vBody.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col * a, a * 0.75);
  #include <colorspace_fragment>
}`

const c = new THREE.Color()
type Ground = (x: number, z: number) => number

export class FlowRing {
  readonly mesh: THREE.InstancedMesh
  /** rings sent out so far, for checks */
  readonly made: Record<Pulse, number> = { parry: 0, break: 0, stop: 0, full: 0, loose: 0 }
  private readonly hot: THREE.InstancedBufferAttribute
  private readonly body: THREE.InstancedBufferAttribute
  private readonly material: THREE.ShaderMaterial
  private readonly ground: Ground
  private readonly tint: Float32Array
  /** the ones that run out: age (-1 = none), place, kind */
  private readonly age = new Float32Array(PULSES).fill(-1)
  private readonly px = new Float32Array(PULSES)
  private readonly pz = new Float32Array(PULSES)
  private readonly kinds: Pulse[] = new Array<Pulse>(PULSES).fill('parry')
  private next = 0
  /** the player's ring as drawn: eased */
  private shown = 0
  private rim = 0
  private ash = 0
  private turnTo = 0

  constructor(scene: THREE.Object3D, ground: Ground) {
    this.ground = ground
    const g = new THREE.PlaneGeometry(2, 2)
    this.hot = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.body = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aHot', this.hot)
    g.setAttribute('aBody', this.body)
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    })
    const m = (this.mesh = new THREE.InstancedMesh(g, this.material, COUNT))
    m.name = 'flow-ring'
    m.frustumCulled = false
    m.renderOrder = 3
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.instanceMatrix.array.fill(0)
    // (hot and body colour of each element, in the renderer's own linear numbers)
    this.tint = new Float32Array(24)
    const els: readonly ChargeElement[] = ['stone', 'flame', 'tide', 'gale']
    for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) c.setHex(COLORS[els[i]][k]).toArray(this.tint, i * 6 + k * 3)
    m.visible = false // (compiled with the field all the same)
    scene.add(m)
  }

  /** A ring runs out from (x, z). */
  pulse(kind: Pulse, el: ChargeElement, x: number, z: number): void {
    const i = this.next
    this.next = (i + 1) % PULSES
    this.age[i] = 0
    this.px[i] = x
    this.pz[i] = z
    this.kinds[i] = kind
    this.colour(1 + i, el, 0, 1)
    this.hot.array[(1 + i) * 4 + 3] = 10 + PULSE[kind].teeth
    this.made[kind]++
  }

  private colour(i: number, el: ChargeElement, ash: number, rim: number): void {
    const at = (el === 'stone' ? 0 : el === 'flame' ? 1 : el === 'tide' ? 2 : 3) * 6
    const hot = this.hot.array
    const body = this.body.array
    for (let k = 0; k < 3; k++) {
      hot[i * 4 + k] = (this.tint[at + k] * (1 - ash) + ASH[k] * ash) * rim
      body[i * 4 + k] = this.tint[at + 3 + k] * (1 - ash) + ASH[k] * ash
    }
  }

  /** Flat on the ground as it lies there, `r` metres round. */
  private lay(i: number, x: number, z: number, r: number, turn: number): void {
    const { ground } = this
    const e = 0.6
    const y = ground(x, z)
    const nx = (ground(x - e, z) - ground(x + e, z)) / (2 * e)
    const nz = (ground(x, z - e) - ground(x, z + e)) / (2 * e)
    const m = this.mesh.instanceMatrix.array
    const at = i * ROW
    const sin = Math.sin(turn) * r
    const cos = Math.cos(turn) * r
    // the ring's own right and ahead, each lifted as the ground lifts along it
    m[at] = cos
    m[at + 1] = -nx * cos + nz * sin
    m[at + 2] = -sin
    m[at + 4] = sin
    m[at + 5] = -nx * sin - nz * cos
    m[at + 6] = cos
    m[at + 9] = 1
    m[at + 12] = x
    m[at + 13] = y + 0.05
    m[at + 14] = z
    m[at + 15] = 1
  }

  /**
   * A frame. `level` 0..3 and `hot` 0..3: the flow's; `timed`: a press would be in time now; `on`: there is something to
   * tell; `calm`: Reduce Motion (nothing runs out, it only fades).
   */
  update(dt: number, el: ChargeElement, x: number, z: number, on: boolean, level: number, hot: number, timed: boolean, calm: boolean): void {
    this.shown += ((on ? 1 : 0) - this.shown) * Math.min(1, dt * (on ? 16 : 7))
    this.rim += ((timed ? 1 : 0) - this.rim) * Math.min(1, dt * 28)
    this.ash += ((hot ? 0.55 + 0.15 * hot : 0) - this.ash) * Math.min(1, dt * 12)
    const seen = this.shown > 0.02
    let live = seen
    if (seen) {
      if (!calm) this.turnTo = (this.turnTo + dt * (0.35 + 0.35 * level) * (1 - this.ash)) % (Math.PI * 2)
      this.colour(0, el, this.ash, 1 + 0.7 * this.rim)
      this.hot.array[3] = level
      this.body.array[3] = this.shown * (0.55 + 0.45 * this.rim)
      this.lay(0, x, z, OUTSIDE + 0.06 * this.rim, this.turnTo)
    } else this.mesh.instanceMatrix.array[15] = this.mesh.instanceMatrix.array[0] = this.mesh.instanceMatrix.array[2] = this.body.array[3] = 0
    for (let i = 0; i < PULSES; i++) {
      if (this.age[i] < 0) continue
      const o = PULSE[this.kinds[i]]
      const u = (this.age[i] += dt) / o.life
      if (u >= 1) {
        this.age[i] = -1
        this.body.array[(1 + i) * 4 + 3] = 0
        continue
      }
      live = true
      const out = 1 - (1 - u) * (1 - u)
      this.body.array[(1 + i) * 4 + 3] = (1 - u * u) * 0.95
      this.lay(1 + i, this.px[i], this.pz[i], calm ? (o.from + o.to) / 2 : o.from + (o.to - o.from) * out, i)
    }
    if (this.mesh.visible !== live) this.mesh.visible = live
    if (!live) return
    this.mesh.instanceMatrix.needsUpdate = this.hot.needsUpdate = this.body.needsUpdate = true
  }

  /** Rings running out now. */
  get running(): number {
    let n = 0
    for (let i = 0; i < PULSES; i++) if (this.age[i] >= 0) n++
    return n
  }

  clear(): void {
    this.age.fill(-1)
    this.body.array.fill(0)
    this.shown = this.rim = this.ash = 0
    this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.material.dispose()
    this.mesh.dispose()
  }
}
