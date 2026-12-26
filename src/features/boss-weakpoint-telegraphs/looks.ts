// What is seen of a weak point: a core of the champion's element glowing at its breast, with a clock round it, and a ring on
// the ground: how far its stance is worn down, and an edge that closes in as the time runs out. Two meshes, two draw calls
// while it is open and none otherwise; no light, nothing on the page. Nothing is made while it runs.
import * as THREE from 'three'
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { WEAK, type WeakPoint } from './rules.ts'

export const LOOK = {
  /** the core's radius (m), and the least it may be on the page (CSS pixels), so that it can be found on a phone */
  core: 0.3,
  least: 9,
  /** the ring's points round and across; it lies on the ground's own shape */
  round: 64,
  across: 4,
  lift: 0.07,
} as const

const KIND: Readonly<Record<FactionId, number>> = { tide: 0, stone: 1, flame: 2, gale: 3 }
/** "Strike now": the gold that a champion's own bar has while its stance is broken. */
const GOLD = 'vec3(1.0, 0.62, 0.12)'

const CORE_VERT = /* glsl */ `
attribute float aHalo;
uniform float uTime, uLeast, uPull, uShow, uFlash, uKind;
varying vec2 vAt; varying vec3 vN; varying vec3 vSee; varying float vHalo;
void main() {
  vHalo = aHalo; vAt = position.xy;
  vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float size = max(${LOOK.core.toFixed(3)}, uLeast * -at.z * 2.0 / projectionMatrix[1][1]) * (0.35 + 0.65 * uShow) * (1.0 + 0.35 * uFlash);
  // (out of the armour towards the eye: it stays where it is on the page, and a wall still hides it)
  at.xyz -= normalize(at.xyz) * min(uPull, -at.z * 0.5);
  vec3 p = position, n = normal;
  if (aHalo < 0.5) {
    float a = uTime * (uKind > 2.5 ? 3.2 : 0.9);
    mat3 turn = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a));
    p = normalMatrix * (turn * p); n = normalMatrix * (turn * n);
  }
  at.xyz += p * size;
  vN = n; vSee = -at.xyz;
  gl_Position = projectionMatrix * at;
}`

const CORE_FRAG = /* glsl */ `
uniform float uTime, uKind, uShow, uLeft, uFlash, uBroken; uniform vec3 uGlow;
varying vec2 vAt; varying vec3 vN; varying vec3 vSee; varying float vHalo;
void main() {
  vec3 col; float cover;
  if (vHalo < 0.5) {
    float edge = 1.0 - abs(dot(normalize(vN), normalize(vSee)));
    col = mix(vec3(1.0, 0.98, 0.92) * 1.25, uGlow * 1.5, smoothstep(0.1, 0.75, edge));
    cover = 1.0;
  } else {
    float r = length(vAt), a = atan(vAt.x, vAt.y);
    float px = max(fwidth(r), 1e-4);
    float rays;
    if (uKind < 0.5) rays = pow(abs(cos(a * 3.0)), 14.0);
    else if (uKind < 1.5) rays = step(0.55, abs(cos(a * 2.0 + 0.785)));
    else if (uKind < 2.5) rays = pow(0.5 + 0.5 * sin(a * 7.0 + sin(r * 5.0 - uTime * 9.0) * 1.3), 2.0);
    else rays = smoothstep(0.35, 0.95, sin(a * 3.0 + r * 4.5 - uTime * 7.0));
    float soft = exp(-r * r * 0.85);
    float out_ = 1.0 - smoothstep(2.0, 2.45, r);
    col = uGlow * (soft * 0.9 + rays * out_ * 0.55 * smoothstep(0.8, 1.4, r));
    // the clock: gold, from the top both ways round, on a dark bed so that it reads against the sky
    float line = 1.0 - smoothstep(0.17, 0.17 + px * 1.5, abs(r - 2.75));
    float bed = 1.0 - smoothstep(0.3, 0.3 + px * 1.5, abs(r - 2.75));
    float lit = 1.0 - smoothstep(uLeft - 0.01, uLeft + 0.01, 1.0 - abs(a) / 3.14159265);
    col += ${GOLD} * line * lit * 1.05;
    cover = max(bed * 0.75, soft * 0.35);
  }
  col += (uGlow + 0.25) * uFlash * (vHalo < 0.5 ? 0.6 : exp(-dot(vAt, vAt) * 0.6) * 0.45);
  col = mix(col, col * vec3(1.15, 0.95, 0.6), uBroken * 0.5);
  gl_FragColor = vec4(col, cover) * uShow;
  if (gl_FragColor.a + gl_FragColor.r + gl_FragColor.g + gl_FragColor.b < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const RING_VERT = /* glsl */ `
attribute vec2 aAt;
varying vec2 vAt; varying float vAcross;
void main() {
  vAt = aAt; vAcross = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

/** `vAt`: metres from its middle, +y before it. `vAcross`: 0 at the inner edge, 1 at the outer. */
const RING_FRAG = /* glsl */ `
uniform float uTime, uKind, uShow, uLeft, uStrain, uFlash, uBroken, uBurst; uniform vec3 uGlow;
varying vec2 vAt; varying float vAcross;
void main() {
  float turn = abs(atan(vAt.x, vAt.y)) / 3.14159265;
  float w = max(fwidth(vAcross), 1e-3);
  #define LINE(at, half_) (1.0 - smoothstep(half_, half_ + w, abs(vAcross - (at))))
  // its stance: fills from before it both ways round; closed, it breaks
  float full = uBroken > 0.5 ? 1.0 : uStrain;
  float lit = 1.0 - smoothstep(full - 0.012, full + 0.012, turn);
  float band = LINE(0.2, 0.13), bed = LINE(0.2, 0.19);
  // quarters, so that it can be read at a glance
  float notch = smoothstep(0.012, 0.02, abs(fract(turn * 4.0 + 0.5) - 0.5) * 0.25);
  // the time: a gold edge that runs in from the rim
  float edge = 0.4 + 0.55 * uLeft;
  float clock = LINE(edge, 0.035);
  float field = smoothstep(0.36, 0.42, vAcross) * (1.0 - smoothstep(edge - w, edge + w, vAcross));
  float a = atan(vAt.x, vAt.y), r = length(vAt), grain;
  if (uKind < 0.5) grain = pow(abs(cos(a * 9.0)), 10.0);
  else if (uKind < 1.5) grain = step(0.5, fract(a * 2.5465 + step(0.68, vAcross) * 0.5));
  else if (uKind < 2.5) grain = pow(0.5 + 0.5 * sin(a * 16.0 + sin(r * 3.0 - uTime * 6.0) * 1.5), 2.0);
  else grain = smoothstep(0.3, 1.0, sin(a * 8.0 + r * 3.0 - uTime * 5.0));
  vec3 fill = mix(uGlow, ${GOLD}, max(uBroken, smoothstep(0.75, 1.0, full)));
  vec3 col = fill * band * lit * notch * (1.0 + 0.5 * uFlash) + uGlow * band * (1.0 - lit) * 0.12;
  col += ${GOLD} * clock * 1.05 + uGlow * field * (0.08 + 0.24 * grain);
  float cover = max(bed * 0.75, max(field * 0.2, clock * 0.8));
  // (as it breaks a wave runs out over it)
  float wave = exp(-pow((vAcross - uBurst * 1.1) * 7.0, 2.0)) * (1.0 - uBurst);
  col += (${GOLD} + 0.3) * wave * 1.4;
  gl_FragColor = vec4(col, cover) * uShow;
  if (gl_FragColor.a + gl_FragColor.r + gl_FragColor.g + gl_FragColor.b < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** The pale glows (Tide, Gale) would be white on a bright field: the same hue, fuller. */
const deep = (c: THREE.Color): THREE.Color => c.setRGB(c.r ** 1.7, c.g ** 1.7, c.b ** 1.7)

/** The halo's square and, over it, the element's own shape. */
function coreGeometry(faction: FactionId): THREE.BufferGeometry {
  const shapes: THREE.BufferGeometry[] = faction === 'tide' ? [new THREE.OctahedronGeometry(1).scale(0.62, 1.25, 0.62)]
    : faction === 'stone' ? [new THREE.DodecahedronGeometry(0.95)]
      : faction === 'flame' ? [new THREE.ConeGeometry(0.75, 1.5, 6).translate(0, 0.45, 0), new THREE.IcosahedronGeometry(0.78).translate(0, -0.3, 0)]
        : [new THREE.TorusGeometry(0.9, 0.14, 5, 18), new THREE.TorusGeometry(0.9, 0.14, 5, 18).rotateY(Math.PI / 2), new THREE.IcosahedronGeometry(0.42)]
  const position: number[] = []
  const normal: number[] = []
  const halo: number[] = []
  const add = (g: THREE.BufferGeometry, is: number): void => {
    const flat = g.index ? g.toNonIndexed() : g
    flat.computeVertexNormals()
    // (one at a time: a long list of arguments is one too many somewhere)
    for (const v of flat.getAttribute('position').array) position.push(v)
    for (const v of flat.getAttribute('normal').array) normal.push(v)
    for (let i = flat.getAttribute('position').count; i > 0; i--) halo.push(is)
    if (flat !== g) flat.dispose()
    g.dispose()
  }
  add(new THREE.PlaneGeometry(6.4, 6.4), 1)
  for (const g of shapes) add(g, 0)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geo.setAttribute('aHalo', new THREE.Float32BufferAttribute(halo, 1))
  return geo
}

function ringGeometry(): THREE.BufferGeometry {
  const { round, across } = LOOK
  const n = (round + 1) * across
  const uv = new Float32Array(n * 2)
  const index: number[] = []
  for (let j = 0, k = 0; j < across; j++) for (let i = 0; i <= round; i++, k++) {
    uv[k * 2] = i / round
    uv[k * 2 + 1] = j / (across - 1)
    if (i < round && j < across - 1) index.push(k, k + 1, k + round + 1, k + 1, k + round + 2, k + round + 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  geo.setAttribute('aAt', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(index)
  return geo
}

/** (premultiplied: it covers a little and shines on top, so it is seen by day too) */
const OVER: THREE.ShaderMaterialParameters = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
}

export class WeakLooks {
  readonly faction: FactionId
  readonly root = new THREE.Group()
  readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  /** drawn once, if only with nothing on it: its two programs are there */
  primed = false
  private time = 0
  private readonly size = new THREE.Vector2()
  private readonly u

  constructor(faction: FactionId) {
    this.faction = faction
    this.u = {
      uTime: { value: 0 }, uLeast: { value: 0 }, uPull: { value: 1 }, uShow: { value: 0 }, uLeft: { value: 0 }, uFlash: { value: 0 },
      uStrain: { value: 0 }, uBroken: { value: 0 }, uBurst: { value: 1 }, uKind: { value: KIND[faction] },
      uGlow: { value: deep(new THREE.Color(SIEGE_BOSSES[faction].glow)) },
    }
    this.core = new THREE.Mesh(coreGeometry(faction), new THREE.ShaderMaterial({ ...OVER, name: 'boss-weakpoint', uniforms: this.u, vertexShader: CORE_VERT, fragmentShader: CORE_FRAG }))
    this.ring = new THREE.Mesh(ringGeometry(), new THREE.ShaderMaterial({
      ...OVER, name: 'boss-stagger-ring', uniforms: this.u, vertexShader: RING_VERT, fragmentShader: RING_FRAG,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }))
    this.core.name = 'boss-weakpoint'
    this.ring.name = 'boss-stagger-ring'
    // (over the marked ground and its scars; under the champion's bar)
    this.ring.renderOrder = 6
    this.core.renderOrder = 7
    for (const m of [this.core, this.ring]) m.frustumCulled = false
    this.core.onBeforeRender = (renderer) => {
      this.primed = true
      this.u.uLeast.value = LOOK.least / Math.max(1, renderer.getSize(this.size).y)
    }
    this.root.name = 'boss-weakpoint-telegraphs'
    this.root.add(this.ring, this.core)
    this.root.visible = false
  }

  /** Into the scene, drawn with nothing on it until its programs are made. */
  prime(parent: THREE.Object3D): void {
    if (this.root.parent !== parent) parent.add(this.root)
    if (!this.primed) this.root.visible = true
  }

  /** The ring laid on the ground round (x, z): once a window, for a champion stands still in it. */
  lay(x: number, z: number, yaw: number, radius: number, ground: (x: number, z: number) => number): void {
    const { round, across, lift } = LOOK
    const at = this.ring.geometry.getAttribute('position') as THREE.BufferAttribute
    const flat = this.ring.geometry.getAttribute('aAt') as THREE.BufferAttribute
    for (let j = 0, k = 0; j < across; j++) {
      const r = radius + WEAK.gap + (WEAK.wide * j) / (across - 1)
      for (let i = 0; i <= round; i++, k++) {
        // (the seam lies behind it)
        const a = Math.PI + (i / round) * Math.PI * 2
        const px = x + Math.sin(yaw + a) * r
        const pz = z + Math.cos(yaw + a) * r
        at.setXYZ(k, px, ground(px, pz) + lift, pz)
        flat.setXY(k, Math.sin(a) * r, Math.cos(a) * r)
      }
    }
    at.needsUpdate = flat.needsUpdate = true
  }

  /** Once a tick. `core.position` is set by whoever knows the body; `calm`: nothing spins, swells or runs out. */
  update(dt: number, w: WeakPoint, strain: number, calm: boolean): void {
    const on = w.show > 0
    const seen = on || !this.primed
    if (this.root.visible !== seen) this.root.visible = seen
    const { u } = this
    u.uShow.value = w.show
    if (!on) return
    if (!calm) this.time += dt
    u.uTime.value = this.time
    u.uLeft.value = w.left
    u.uStrain.value = strain
    u.uBroken.value = w.broken ? 1 : 0
    u.uFlash.value = calm ? w.flash * 0.3 : w.flash
    u.uBurst.value = calm ? 1 : w.burst
  }

  pull(m: number): void {
    this.u.uPull.value = m
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const m of [this.core, this.ring]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
