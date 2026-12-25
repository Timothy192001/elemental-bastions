// Fire in the braziers, with its halo and the light it throws on the ground, and a small pool of sparks and motes: two draw
// calls, no light source, and nothing at all is drawn while neither shows.
import * as THREE from 'three'
import { BRAZIERS, SIZE } from './places.ts'

const N = BRAZIERS.length
/** Each brazier's cards: [kind, half size]; 0 a tongue of flame, 1 the halo, 2 the light on the ground. */
const CARDS = [[0, 0.44], [0, 0.34], [0, 0.26], [1, 1.25], [2, 3.4]] as const
const BLEND = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const

const FIRE_VERTEX = /* glsl */ `
attribute vec4 aAt;   // the coals, phase
attribute vec3 aCard; // which brazier, kind, half size
uniform float uTime, uFlicker, uFogK;
uniform float uLit[${N}];
varying vec2 vP;
varying float vKind, vLevel, vPhase, vHaze;
void main() {
  vP = position.xy;
  vKind = aCard.y;
  vPhase = aAt.w;
  float lit = uLit[int(aCard.x + 0.5)];
  float t = uTime + aAt.w * 5.1;
  float waver = 1.0 + (sin(t * 2.9) * 0.4 + sin(t * 6.7 + 1.7) * 0.35 + sin(t * 12.1 + aAt.w) * 0.25) * 0.2 * uFlicker;
  vLevel = min(lit, 1.0) * waver;
  float s = lit > 0.0 ? aCard.z * (vKind < 0.5 ? 0.35 + 0.65 * lit : 1.0) : 0.0;
  vec4 mv;
  if (vKind < 0.5) {
    // tongues stand a little apart and lean each its own way
    vec3 base = aAt.xyz + vec3(sin(aAt.w * 2.3), 0.0, cos(aAt.w * 2.3)) * 0.1;
    mv = viewMatrix * vec4(base, 1.0);
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec3 across = normalize(cross(up, normalize(-mv.xyz)));
    float h = position.y * 0.5 + 0.5;
    mv.xyz += across * (position.x * 0.66 + sin(t * 3.3 + h * 3.0) * 0.14 * h * uFlicker) * s + up * (h * 2.3 * waver - 0.16) * s;
  } else if (vKind < 1.5) {
    mv = viewMatrix * vec4(aAt.xyz + vec3(0.0, 0.25, 0.0), 1.0);
    mv.xyz += vec3(position.xy * s, 0.0) + normalize(-mv.xyz) * 0.4;
  } else mv = viewMatrix * vec4(aAt.x + position.x * s, 0.13, aAt.z + position.y * s, 1.0);
  float d = uFogK * length(mv.xyz);
  vHaze = exp(-d * d);
  gl_Position = projectionMatrix * mv;
}`

const FIRE_FRAGMENT = /* glsl */ `
uniform float uTime, uFlicker;
uniform vec3 uFire;
varying vec2 vP;
varying float vKind, vLevel, vPhase, vHaze;
void main() {
  vec3 c = uFire;
  float a;
  float glow = 1.0;
  if (vKind < 0.5) {
    float h = vP.y * 0.5 + 0.5;
    float t = uTime * mix(0.3, 1.0, uFlicker) + vPhase * 3.7;
    float n = sin(h * 7.0 - t * 7.1 + vP.x * 3.0) * 0.5 + sin(h * 13.0 - t * 10.7 - vP.x * 5.0 + 1.3) * 0.3;
    float wide = mix(0.86, 0.05, pow(h, 0.85)) * smoothstep(-0.02, 0.18, h);
    float heat = 1.0 - abs(vP.x + n * 0.24 * h) / max(wide, 0.02) + n * 0.25 * h;
    a = smoothstep(0.0, 0.4, heat) * smoothstep(1.0, 0.7, h) * 0.9;
    c = mix(uFire * 1.4, uFire * 0.6 + vec3(0.95, 0.84, 0.62), smoothstep(0.3, 1.0, heat) * (1.0 - h * 0.75));
    glow = 0.7;
  } else {
    float r = max(0.0, 1.0 - length(vP));
    if (vKind > 1.5) c = mix(uFire, vec3(1.0, 0.8, 0.55) * max(uFire.r, max(uFire.g, uFire.b)), 0.3);
    a = vKind < 1.5 ? pow(r, 2.4) * 0.42 : r * r * (3.0 - 2.0 * r) * 0.3;
  }
  a = min(a * vLevel * vHaze, 1.0);
  if (a < 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));
}`

const quad = (): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

export class Fires {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  /** 0 cold; it flares over 1 as it catches and settles at 1 */
  readonly level = new Array<number>(N).fill(0)
  private readonly age = new Array<number>(N).fill(-1)
  private readonly u: Record<string, THREE.IUniform>

  constructor(fire: string, calm: boolean) {
    this.u = { uTime: { value: 0 }, uFogK: { value: 0 }, uFlicker: { value: calm ? 0.2 : 1 }, uFire: { value: new THREE.Color(fire) }, uLit: { value: this.level } }
    const g = quad()
    const at: number[] = []
    const card: number[] = []
    BRAZIERS.forEach((b, i) => CARDS.forEach(([kind, half], k) => {
      at.push(b.x, SIZE.bowl.y - 0.02, b.z, i * 1.9 + k * 0.91)
      card.push(i, kind, half)
    }))
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4))
    g.setAttribute('aCard', new THREE.InstancedBufferAttribute(new Float32Array(card), 3))
    g.instanceCount = N * CARDS.length
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'ambient-fire', uniforms: this.u, vertexShader: FIRE_VERTEX, fragmentShader: FIRE_FRAGMENT,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...BLEND,
    }))
    this.mesh.name = 'ambient-fire'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.visible = false
  }

  light(i: number): void {
    if (this.age[i] < 0) this.age[i] = 0
    this.mesh.visible = true
  }

  update(dt: number, fog: number): void {
    if (!this.mesh.visible) return
    this.u.uTime.value = (this.u.uTime.value + dt) % 7200
    this.u.uFogK.value = fog
    for (let i = 0; i < N; i++) {
      if (this.age[i] < 0) continue
      const t = (this.age[i] = Math.min(this.age[i] + dt, 9))
      this.level[i] = Math.min(1, t / 0.5) + 0.45 * Math.max(0, Math.sin(Math.min(1, t / 0.9) * Math.PI))
    }
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

const MOTE_VERTEX = /* glsl */ `
attribute vec4 aFrom;  // place, born
attribute vec4 aGo;    // metres a second, how long it lives
attribute vec4 aColor; // colour, half size (below 0: a spark that falls)
uniform float uTime, uFogK;
varying vec2 vP;
varying vec3 vC;
varying float vA;
void main() {
  float age = uTime - aFrom.w;
  float u = age / max(aGo.w, 0.001);
  float on = step(0.0, age) * step(u, 1.0);
  float falls = step(aColor.w, 0.0);
  vec3 p = aFrom.xyz + aGo.xyz * age * mix(1.0 - 0.45 * u, 1.0, falls) - vec3(0.0, falls * 2.6 * age * age, 0.0);
  p.x += (1.0 - falls) * sin(age * 4.0 + aFrom.w * 9.0) * 0.05;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * abs(aColor.w) * on * (1.0 - 0.5 * u);
  float d = uFogK * length(mv.xyz);
  vP = position.xy;
  vC = aColor.rgb;
  vA = on * (1.0 - u * u) * exp(-d * d);
  gl_Position = projectionMatrix * mv;
}`
const MOTE_FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec3 vC;
varying float vA;
void main() {
  float r = max(0.0, 1.0 - length(vP));
  float a = vA * min(1.0, r * r * 2.6);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vC + r * r * 0.6, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.25);
}`

/** Sparks and motes at once; a new one takes the oldest one's place. */
export const MOTES = 48

export class Motes {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly from = new THREE.InstancedBufferAttribute(new Float32Array(MOTES * 4).fill(-99), 4)
  private readonly go = new THREE.InstancedBufferAttribute(new Float32Array(MOTES * 4), 4)
  private readonly color = new THREE.InstancedBufferAttribute(new Float32Array(MOTES * 4), 4)
  private readonly u = { uTime: { value: 0 }, uFogK: { value: 0 } }
  private next = 0
  /** s until the last of them is gone */
  private left = 0

  constructor() {
    const g = quad()
    g.setAttribute('aFrom', this.from)
    g.setAttribute('aGo', this.go)
    g.setAttribute('aColor', this.color)
    g.instanceCount = MOTES
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'ambient-motes', uniforms: this.u, vertexShader: MOTE_VERTEX, fragmentShader: MOTE_FRAGMENT, ...BLEND }))
    this.mesh.name = 'ambient-motes'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    this.mesh.visible = false
  }

  /** `size` below 0: a spark, which falls. */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: THREE.Color, size: number): void {
    const i = this.next
    this.next = (i + 1) % MOTES
    this.from.setXYZW(i, x, y, z, this.u.uTime.value)
    this.go.setXYZW(i, vx, vy, vz, life)
    this.color.setXYZW(i, color.r, color.g, color.b, size)
    this.from.needsUpdate = this.go.needsUpdate = this.color.needsUpdate = true
    this.left = Math.max(this.left, life)
    this.mesh.visible = true
  }

  update(dt: number, fog: number): void {
    if (!this.mesh.visible) return
    this.u.uTime.value += dt
    this.u.uFogK.value = fog
    this.left -= dt
    if (this.left <= 0) this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
