// What gathers round a hero who charges a move: motes of the element drawn in from all round, a ring on the ground that
// closes and brightens, and a flash as the charge is full. Two draw calls and two small programs for all four elements, no
// light of its own; everything moves on the graphics card, a frame here sets a handful of numbers.
import * as THREE from 'three'
import { CHARGE_ELEMENTS, type ChargeElement, type ChargeView } from '../../game/hold-charge.ts'
import { GLOW, GLOW_COLORS, seeds } from './rules.ts'

// kinds: 0 stone, 1 flame, 2 tide, 3 gale
const MOTE_VERT = `
attribute vec4 aSeed;
uniform float uTime, uKind, uH, uLevel, uShow, uBurst;
varying float vA;
varying float vMix;
varying float vSpin;
void main() {
  float t = fract(aSeed.x + uTime * (0.55 + 0.35 * aSeed.w) * (0.7 + 0.8 * uLevel));
  float a = aSeed.y * 6.2832;
  float far = mix(1.5, 2.5, aSeed.z);
  float r, y, s;
  if (uKind < 0.5) {
    // chips of rock lift out of the ground and circle over the hands
    a += uTime * 0.5 + t * 1.2;
    r = mix(far * 0.85, 0.5, t * t); y = mix(0.03, 1.0 + 1.25 * uLevel, t * t); s = 0.085 + 0.07 * aSeed.w;
  } else if (uKind < 1.5) {
    // embers and tongues, sucked in and up
    a += t * 2.6 + uTime * 0.4;
    r = mix(far, 0.28, sqrt(t)); y = mix(0.05, 1.25 + 0.5 * aSeed.w, t); s = 0.17 * (1.0 - 0.6 * t);
  } else if (uKind < 2.5) {
    // drops on two tilted rings that tighten
    a += uTime * 2.2 + t * 3.0;
    r = mix(far, 0.6, t); y = 1.05 + sin(a + aSeed.z * 2.0) * 0.42 * (aSeed.w > 0.5 ? 1.0 : -1.0) - 0.9 * (1.0 - t) * (1.0 - t); s = 0.075 + 0.04 * aSeed.w;
  } else {
    // streaks of a whirl that winds up from the feet
    a -= uTime * (4.0 + 3.0 * uLevel) + t * 4.0;
    r = mix(1.25, 0.55, t) * (0.8 + 0.4 * aSeed.z); y = 0.08 + 2.0 * t; s = 0.34;
  }
  vA = smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.82, 1.0, t)) * step(aSeed.w, 0.3 + 0.75 * uLevel) * uShow;
  // let go, or full: they fly apart
  r += uBurst * (1.2 + aSeed.z);
  s *= 0.75 + 0.6 * uLevel;
  vMix = aSeed.z;
  vSpin = aSeed.y * 6.2832 + uTime * (aSeed.z - 0.5) * 5.0;
  vec4 mv = modelViewMatrix * vec4(sin(a) * r, y, cos(a) * r, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(72.0, s * uH * 0.5 * projectionMatrix[1][1] / max(0.2, -mv.z));
}`
const MOTE_FRAG = `
uniform float uKind, uLevel;
uniform vec3 uPale, uDeep;
varying float vA;
varying float vMix;
varying float vSpin;
void main() {
  if (vA < 0.01) discard;
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float a, core;
  vec3 c;
  if (uKind < 0.5) {
    vec2 q = mat2(cos(vSpin), -sin(vSpin), sin(vSpin), cos(vSpin)) * p;
    a = 1.0 - smoothstep(0.58, 0.68, max(abs(q.x * 0.95 + q.y * 0.4), abs(q.y - q.x * 0.35)));
    core = 0.35 + 0.5 * step(0.0, q.x + q.y * 0.5);
    c = mix(uDeep, uPale, core * (0.7 + 0.3 * vMix));
  } else {
    if (uKind > 2.5) a = max(0.0, 1.0 - length(p * vec2(1.0, 7.0)));
    else if (uKind < 1.5) a = max(0.0, 1.0 - length(p * vec2(1.5, 1.0 + 0.4 * p.y)));
    else a = max(0.0, 1.0 - length(p));
    core = a * a;
    a = clamp(a * 1.6, 0.0, 1.0);
    c = mix(uDeep, uPale, clamp(core + vMix * 0.3, 0.0, 1.0));
  }
  a *= vA;
  if (a < 0.01) discard;
  // (covers part of what is behind it, so that it also reads by day)
  gl_FragColor = vec4(c * a * (uKind < 0.5 ? 0.95 : 1.3 + 0.5 * uLevel), a * (uKind < 0.5 ? 1.0 : 0.62));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const RING_VERT = `
varying vec2 vP;
void main() {
  vP = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const RING_FRAG = `
uniform float uTime, uKind, uLevel, uShow, uBurst;
uniform vec3 uPale, uDeep;
varying vec2 vP;
void main() {
  float r = length(vP);
  float w = atan(vP.y, vP.x);
  float at = mix(0.62, 0.36, uLevel);
  float rough = uKind < 0.5 ? 0.02 * sin(floor(w * 3.82) * 2.4) : uKind < 1.5 ? 0.03 * sin(w * 9.0 + uTime * 5.0) + 0.018 * sin(w * 17.0 - uTime * 7.0) : uKind < 2.5 ? 0.014 * sin(w * 6.0 + uTime * 4.0) : 0.0;
  float line = 1.0 - smoothstep(0.0, 0.05, abs(r - at - rough));
  // waves of it run in from outside
  float f = fract(uTime * (0.8 + uLevel));
  line += 0.7 * f * (1.0 - smoothstep(0.0, 0.045, abs(r - mix(0.95, at, f) - rough)));
  if (uKind > 2.5) { float s = fract((w + uTime * 5.0) * 0.47746 + r); line *= 0.35 + 0.9 * s * s; }
  float glow = (1.0 - smoothstep(0.0, at, r)) * 0.35 * uLevel;
  // the full charge: one bright front out over the ground
  float front = uBurst > 0.0 ? (1.0 - uBurst) * (1.0 - smoothstep(0.0, 0.09, abs(r - mix(0.3, 0.98, uBurst)))) : 0.0;
  float a = clamp((line * 0.8 + glow) * uShow + front, 0.0, 1.0) * (1.0 - smoothstep(0.9, 1.0, r));
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uDeep, uPale, clamp(line * 0.55 + front, 0.0, 1.0)) * a * (1.05 + 0.6 * uLevel), a * 0.6);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class ChargeGlow {
  readonly group = new THREE.Group()
  private readonly uniforms = {
    uTime: { value: 0 }, uLevel: { value: 0 }, uShow: { value: 0 }, uBurst: { value: 0 }, uKind: { value: 0 }, uH: { value: 720 },
    uPale: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() },
  }
  private readonly motes: THREE.Points
  private readonly ring: THREE.Mesh
  private el: ChargeElement | null = null
  private full = false
  private burst = 1
  /** drawn once with nothing to see: the programs are then there before the first charge */
  private drawn = false

  constructor() {
    const look = {
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    } as const
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GLOW.motes.high * 3), 3))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds(GLOW.motes.high), 4))
    this.motes = new THREE.Points(geo, new THREE.ShaderMaterial({ ...look, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG }))
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(GLOW.ring, GLOW.ring).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ ...look, vertexShader: RING_VERT, fragmentShader: RING_FRAG, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    )
    this.ring.position.y = 0.05
    const view = new THREE.Vector4()
    this.motes.onBeforeRender = (r) => {
      this.uniforms.uH.value = r.getCurrentViewport(view).w
      this.drawn = true
    }
    // (their real places are only known to the graphics card, and the first picture of them must not be left out)
    this.motes.frustumCulled = this.ring.frustumCulled = false
    this.motes.renderOrder = 4
    this.ring.renderOrder = 3
    this.group.name = 'hold-charge-glow'
    this.group.add(this.ring, this.motes)
  }

  /** Into the scene the hero stands in. Another scene may have another renderer: its programs are made there and then. */
  stand(scene: THREE.Object3D, x: number, y: number, z: number): void {
    if (this.group.parent !== scene) {
      scene.add(this.group)
      this.drawn = false
    }
    this.group.position.set(x, y, z)
  }

  /** The slope under the boots. */
  lean(normal: THREE.Vector3): void {
    this.ring.quaternion.setFromUnitVectors(UP, normal)
  }

  setTier(tier: string): void {
    this.motes.geometry.setDrawRange(0, GLOW.motes[tier as keyof typeof GLOW.motes] ?? GLOW.motes.medium)
  }

  update(dt: number, v: ChargeView, calm: boolean): void {
    const u = this.uniforms
    if (v.on && v.el !== this.el) {
      this.el = v.el
      u.uKind.value = CHARGE_ELEMENTS.indexOf(v.el)
      u.uPale.value.setHex(GLOW_COLORS[v.el][0])
      u.uDeep.value.setHex(GLOW_COLORS[v.el][1])
    }
    const full = v.on && v.level >= 1
    if (full && !this.full) this.burst = 0
    this.full = full
    this.burst = Math.min(1, this.burst + dt / GLOW.burst)
    if (v.on) u.uLevel.value = v.level
    u.uShow.value = Math.min(1, Math.max(0, u.uShow.value + (v.on ? dt / GLOW.into : -dt / GLOW.out)))
    u.uBurst.value = this.burst < 1 && !calm ? this.burst : 0
    // (wraps after a good hour, before a phone's half floats would tell)
    u.uTime.value = (u.uTime.value + dt * (calm ? 0.4 : 1)) % 4096
    this.group.visible = !this.drawn || u.uShow.value > 0 || u.uBurst.value > 0
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.motes, this.ring]) {
      o.geometry.dispose()
      ;(o.material as THREE.Material).dispose()
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0)
