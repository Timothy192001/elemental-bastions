// What is seen of it, all on the ground of the field: a thin ring that closes on a still one round the player's feet as the
// move under way lets go, the moment to cast the next; it turns to ash after a press that came too soon. A cast in time runs
// out in petals: three for the second, six and a second ring for the finisher. One instanced mesh, one program, one draw call.
import * as THREE from 'three'
import { CHARGE_ELEMENTS, type ChargeElement } from '../../game/hold-charge.ts'
import { Ground } from '../combat-trails-sparks/ground.ts'
import { COLORS } from '../non-spam-elemental-combat/ring.ts'
import { CHAIN, type CastChain } from './rules.ts'

const BURSTS = 3
const COUNT = 1 + BURSTS
export const RING = {
  /** half width of the cue's quad (m), and the still ring as a share of it: it lies outside the flow's (1.26 m) */
  half: 2.3,
  still: 0.66,
  /** half width of a burst (m): link, finisher; and seconds */
  link: 2.4,
  finisher: 3.6,
  life: 0.5,
} as const

const VERT = /* glsl */ `
attribute vec4 aLine;
attribute vec4 aGlow;
attribute vec4 aTell;
varying vec2 vAt;
varying vec4 vLine;
varying vec4 vGlow;
varying vec4 vTell;
void main() {
  vAt = position.xy;
  vLine = aLine;
  vGlow = aGlow;
  vTell = aTell;
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
}`
// aLine: bright colour, strength; aGlow: body colour, petals (0: the cue);
// aTell: where the moving ring is, ripe 0..1, the finisher is next / this is one, -
const FRAG = /* glsl */ `
varying vec2 vAt;
varying vec4 vLine;
varying vec4 vGlow;
varying vec4 vTell;
float line(float r, float at, float w) {
  return 1.0 - smoothstep(w, w + fwidth(r) + 0.004, abs(r - at));
}
void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  float turn = atan(vAt.x, vAt.y) / 6.2831853 + 0.5;
  float a;
  float hot;
  if (vGlow.a < 0.5) {
    float still = line(r, ${RING.still.toFixed(2)}, 0.006 + 0.014 * vTell.y);
    float glow = exp(-30.0 * abs(r - ${RING.still.toFixed(2)})) * vTell.y * 0.6;
    float twin = line(r, ${(RING.still - 0.05).toFixed(2)}, 0.006) * vTell.z;
    float run = line(r, vTell.x, 0.008) * step(${RING.still.toFixed(2)} + 0.004, vTell.x) * smoothstep(1.0, 0.92, vTell.x);
    hot = max(still * vTell.y, run);
    a = max(max(still * (0.35 + 0.65 * vTell.y), glow), max(run * 0.8, twin * 0.7));
  } else {
    float wave = abs(fract(turn * vGlow.a) - 0.5) * 2.0;
    float at = vTell.x * (0.86 + 0.1 * (1.0 - wave));
    float w = 0.012 + 0.05 * (1.0 - wave) * (1.0 - vTell.x);
    float core = line(r, at, w);
    float inner = line(r, vTell.x * 0.6, 0.01) * vTell.z;
    hot = max(core, inner);
    a = max(max(core, inner * 0.8), exp(-14.0 * abs(r - at)) * 0.5);
  }
  a *= vLine.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vGlow.rgb, vLine.rgb, hot) * a, a * 0.75);
  #include <colorspace_fragment>
}`

const ASH = 0.34
const E = 0.7

export class ChainRing {
  readonly mesh: THREE.InstancedMesh
  /** bursts sent out so far, for checks */
  sent = 0
  private readonly line = new Float32Array(COUNT * 4)
  private readonly glow = new Float32Array(COUNT * 4)
  private readonly tell = new Float32Array(COUNT * 4)
  private readonly uploads: readonly THREE.BufferAttribute[]
  private readonly material: THREE.ShaderMaterial
  private readonly ground = new Ground()
  private readonly tint = new Float32Array(CHARGE_ELEMENTS.length * 6)
  private readonly spot = new Float32Array(3)
  /** the ground's height under the middle and to its four sides */
  private readonly high = new Float32Array(5)
  /** each burst's age (-1: none) and place */
  private readonly age = new Float32Array(BURSTS).fill(-1)
  private readonly place = new Float32Array(BURSTS * 2)
  private next = 0
  private shown = 0
  private ripe = 0
  private ash = 0

  constructor(scene: THREE.Object3D) {
    const g = new THREE.PlaneGeometry(2, 2)
    const own = (name: string, array: Float32Array): THREE.BufferAttribute => {
      const at = new THREE.InstancedBufferAttribute(array, 4).setUsage(THREE.DynamicDrawUsage)
      g.setAttribute(name, at)
      return at
    }
    const made = [own('aLine', this.line), own('aGlow', this.glow), own('aTell', this.tell)]
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    })
    const m = (this.mesh = new THREE.InstancedMesh(g, this.material, COUNT))
    m.name = 'cast-chain-ring'
    m.frustumCulled = false
    m.renderOrder = 3
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.instanceMatrix.array.fill(0)
    this.uploads = [...made, m.instanceMatrix]
    const c = new THREE.Color()
    CHARGE_ELEMENTS.forEach((el, i) => COLORS[el].forEach((hex, k) => c.setHex(hex).toArray(this.tint, i * 6 + k * 3)))
    m.visible = false // (compiled with the field all the same)
    scene.add(m)
  }

  /** A cast in time. */
  burst(el: ChargeElement, x: number, z: number, finisher: boolean): void {
    const n = this.next
    const i = (1 + n) * 4
    this.next = (n + 1) % BURSTS
    this.age[n] = 0
    this.place[n * 2] = x
    this.place[n * 2 + 1] = z
    this.colour(i, el, 0)
    this.glow[i + 3] = finisher ? 6 : 3
    this.tell[i + 2] = finisher ? 1 : 0
    this.sent++
  }

  private colour(i: number, el: ChargeElement, ash: number): void {
    const { line, glow, tint } = this
    const at = CHARGE_ELEMENTS.indexOf(el) * 6
    for (let k = 0; k < 3; k++) {
      line[i + k] = tint[at + k] * (1 - ash) + ASH * ash
      glow[i + k] = tint[at + 3 + k] * (1 - ash) + ASH * ash
    }
  }

  private look(k: number, x: number, z: number): void {
    const { spot } = this
    spot[0] = x
    spot[1] = 0
    spot[2] = z
    this.ground.lift(spot)
    this.high[k] = spot[1]
  }

  /** Flat on the ground as it lies there, `r` metres to each side. */
  private lay(i: number, x: number, z: number, r: number): void {
    const { high } = this
    this.look(0, x, z)
    this.look(1, x - E, z)
    this.look(2, x + E, z)
    this.look(3, x, z - E)
    this.look(4, x, z + E)
    const m = this.mesh.instanceMatrix.array
    const at = i * 16
    m[at] = r
    m[at + 1] = ((high[2] - high[1]) / (2 * E)) * r
    m[at + 5] = ((high[4] - high[3]) / (2 * E)) * r
    m[at + 6] = r
    m[at + 9] = 1
    m[at + 12] = x
    m[at + 13] = high[0] + 0.06
    m[at + 14] = z
    m[at + 15] = 1
  }

  /** A frame. `on`: the chain has something to tell; `calm` (Reduce Motion): nothing closes or runs out, it only fades. */
  update(dt: number, el: ChargeElement, x: number, z: number, on: boolean, chain: CastChain, calm: boolean): void {
    const { line, glow, tell, age, place } = this
    this.shown += ((on ? 1 : 0) - this.shown) * Math.min(1, dt * (on ? 18 : 12))
    this.ripe += ((on && chain.ripe ? 1 : 0) - this.ripe) * Math.min(1, dt * 30)
    this.ash += ((on && chain.hurried ? 1 : 0) - this.ash) * Math.min(1, dt * 18)
    let live = this.shown > 0.02
    if (live) {
      this.colour(0, el, this.ash)
      line[3] = this.shown * (1 - 0.5 * this.ash)
      glow[3] = 0
      const far = on && chain.at < 0 ? -chain.at / CHAIN.lead : 0
      tell[0] = calm ? 0 : RING.still + (1 - RING.still) * (far < 1 ? far : 1)
      tell[1] = this.ripe
      tell[2] = chain.count === CHAIN.length - 1 ? 1 : 0
      this.lay(0, x, z, RING.half)
    } else line[3] = 0
    for (let n = 0; n < BURSTS; n++) {
      if (age[n] < 0) continue
      const i = (1 + n) * 4
      const u = (age[n] += dt) / RING.life
      if (u >= 1) {
        age[n] = -1
        line[i + 3] = 0
        continue
      }
      live = true
      line[i + 3] = 1 - u * u
      tell[i] = calm ? 0.8 : 0.3 + 0.7 * (1 - (1 - u) * (1 - u))
      this.lay(1 + n, place[n * 2], place[n * 2 + 1], tell[i + 2] > 0 ? RING.finisher : RING.link)
    }
    if (this.mesh.visible !== live) this.mesh.visible = live
    if (live) for (let i = 0; i < this.uploads.length; i++) this.uploads[i].needsUpdate = true
  }

  /** (Another match may be on another map.) */
  clear(): void {
    this.age.fill(-1)
    this.line.fill(0)
    this.shown = this.ripe = this.ash = 0
    this.mesh.visible = false
    this.ground.clear()
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.material.dispose()
    this.mesh.dispose()
  }
}
