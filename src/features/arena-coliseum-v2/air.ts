// What hangs in the air: a thin sheet of blown dust that follows the drawn ground, low drifts along the foot of the seats,
// and the flames in the bowls. One geometry, one draw call; the card moves everything, a frame writes a few numbers.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { STAND } from '../arena-crowd-atmosphere/rules.ts'
import { WIND } from '../../game/wind.ts'
import { FIRELIGHT_GLSL, type Fires } from './fire.ts'

type Height = (x: number, z: number) => number

export const DUST = {
  /** the sheet: how far out, over the ground (m), rings and spokes */
  to: STAND.from - 0.5,
  over: 0.13,
  rings: 16,
  spokes: 56,
  /** the drifts' ring */
  near: 25,
} as const

const SHEET = 0, DRIFT = 1, FLAME = 2

/** `aCard`: corner x y, half size, kind. `aOwn`: seed, place among its kind 0-1 (a tier leaves out the last ones), ground. */
export function airGeometry(ground: Height, drifts: number, flames: readonly { x: number; y: number; z: number; size: number }[]): THREE.BufferGeometry {
  const at: number[] = []
  const card: number[] = []
  const own: number[] = []
  const index: number[] = []
  const rnd = makeRng(4517)
  for (let i = 0; i <= DUST.rings; i++) for (let k = 0; k <= DUST.spokes; k++) {
    const r = (DUST.to * i) / DUST.rings
    const a = (k / DUST.spokes) * Math.PI * 2
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r]
    const y = ground(x, z)
    at.push(x, y + DUST.over, z)
    card.push(0, 0, 0, SHEET)
    own.push(0, 0, y)
  }
  for (let i = 0; i < DUST.rings; i++) for (let k = 0; k < DUST.spokes; k++) {
    const a = i * (DUST.spokes + 1) + k
    const b = a + DUST.spokes + 1
    if (i > 0) index.push(a, b, a + 1)
    index.push(b, b + 1, a + 1)
  }
  const put = (x: number, y: number, z: number, size: number, kind: number, seed: number, place: number, low: number): void => {
    const first = at.length / 3
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      at.push(x, y, z)
      card.push(cx, cy, size, kind)
      own.push(seed, place, low)
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  for (let i = 0; i < drifts; i++) {
    const a = ((i * 0.618) % 1) * Math.PI * 2
    const r = DUST.near + (DUST.to - DUST.near) * rnd()
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r]
    const y = ground(x, z)
    put(x, y + 0.35, z, 1.7 + 1.5 * rnd(), DRIFT, rnd(), i / drifts, y)
  }
  for (const f of flames) put(f.x, f.y + 1.05 * f.size, f.z, f.size * 1.6, FLAME, rnd(), 0, f.y)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4))
  g.setAttribute('aOwn', new THREE.Float32BufferAttribute(own, 3))
  g.setIndex(index)
  return g
}

const VERTEX = /* glsl */ `
attribute vec4 aCard;
attribute vec3 aOwn;
uniform float uFlow;
uniform float uShare;
uniform float uSheet;
varying vec3 vAt;
varying vec4 vCard; // corner, seed, kind
varying vec2 vOver; // height over its ground, how far off
varying float vThick;
void main() {
  vCard = vec4(aCard.xy, aOwn.x, aCard.w);
  vThick = 1.0;
  vec3 at = position;
  bool none = aCard.w < 0.5 ? uSheet < 0.5 : aCard.w < 1.5 && aOwn.y >= uShare;
  if (aCard.w > 0.5 && aCard.w < 1.5) {
    // carried some metres along by the wind, thin where it comes and where it goes
    float t = fract(uFlow * 0.05 + aOwn.x);
    at.xz += vec2(${WIND.dirX.toFixed(3)}, ${WIND.dirZ.toFixed(3)}) * (t - 0.5) * 7.0;
    vThick = sin(t * 3.14159);
  }
  vec4 v = viewMatrix * vec4(at, 1.0);
  vec2 off = aCard.xy * aCard.z;
  if (aCard.w > 0.5 && aCard.w < 1.5) off *= vec2(1.5, 0.55);
  if (aCard.w > 1.5) {
    // (a flame stands upright, whichever way the camera looks)
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    v.xyz += up * off.y;
    v.x += off.x * 0.75;
  } else v.xy += off;
  vAt = at;
  vOver = vec2(at.y - aOwn.z + off.y, -v.z);
  gl_Position = none ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
}`

const FRAGMENT = /* glsl */ `
uniform float uFlow;
uniform float uNow;
uniform float uStir;
uniform vec3 uSun;
uniform vec3 uSky;
varying vec3 vAt;
varying vec4 vCard;
varying vec2 vOver;
varying float vThick;
${FIRELIGHT_GLSL}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec4 c;
  if (vCard.w > 1.5) {
    vec2 p = vCard.xy;
    float up = p.y * 0.5 + 0.5;
    float t = uNow * 1.7 + vCard.z * 40.0;
    float n = noise(vec2(p.x * 2.6, up * 2.4 - t * 1.6) + vCard.z * 19.0) * 0.62 + noise(vec2(p.x * 6.0, up * 5.0 - t * 2.9)) * 0.38;
    float x = p.x + (n - 0.5) * 0.75 * up;
    float w = 0.5 * smoothstep(0.02, 0.22, up) * (1.0 - smoothstep(0.2, 0.88 + 0.1 * uBlaze, up + n * 0.22));
    float body = smoothstep(w, w * 0.25, abs(x)) * step(0.01, w);
    float heat = body * (1.15 - up) * (0.6 + 0.6 * n);
    vec3 fire = mix(vec3(3.0, 0.5, 0.05), vec3(7.5, 4.2, 1.3), smoothstep(0.2, 0.7, heat)) * body;
    float r = length(p * vec2(1.0, 0.85) + vec2(0.0, 0.25));
    fire += vec3(1.1, 0.4, 0.1) * pow(max(0.0, 1.0 - r), 2.5) * 0.55;
    c = vec4(fire * uBlaze, body * 0.55);
  } else {
    vec2 wind = vec2(${WIND.dirX.toFixed(3)}, ${WIND.dirZ.toFixed(3)});
    float along = dot(vAt.xz, wind);
    float across = dot(vAt.xz, vec2(-wind.y, wind.x));
    float a;
    float n;
    if (vCard.w < 0.5) {
      // long streaks that run before the wind; hardly any in the middle, where they fight
      vec2 p = vec2(along * 0.16 - uFlow * 0.42, across * 0.5);
      n = noise(p + noise(p * 0.6 + 7.0) * 1.3) * 0.65 + noise(p * vec2(2.1, 2.7) - vec2(uFlow * 0.25, 0.0)) * 0.35;
      float r = length(vAt.xz);
      a = smoothstep(0.44, 0.86, n) * mix(0.16, 0.42, smoothstep(6.0, 27.0, r)) * (1.0 - smoothstep(30.0, ${DUST.to.toFixed(1)}, r) * 0.6);
      a *= smoothstep(1.5, 6.0, vOver.y);
    } else {
      vec2 p = vCard.xy * vec2(1.6, 0.9) + vCard.z * 37.0 - vec2(uFlow * 0.1, 0.0);
      n = noise(p) * 0.6 + noise(p * 2.4 + 3.0) * 0.4;
      a = smoothstep(0.0, 0.7, 1.0 - length(vCard.xy) - (n - 0.4) * 0.7) * vThick * 0.2 * smoothstep(-0.05, 0.45, vOver.x) * smoothstep(1.5, 6.0, vOver.y);
    }
    a = min(a * (1.0 + 1.3 * uStir), 0.75);
    if (a < 0.004) discard;
    vec3 light = uSun * 0.5 + uSky + ebcvFirelight(vAt, vec3(0.0, 1.0, 0.0)) * 0.6;
    c = vec4(mix(vec3(0.42, 0.33, 0.23), vec3(0.58, 0.48, 0.355), n) * light * a, a);
  }
  // (tone-mapped as what it is, not as what is left of it after the fade)
  float k = vCard.w > 1.5 ? 1.0 : max(c.a, 1e-3);
  gl_FragColor = vec4(c.rgb / k, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * k, c.a);
}`

/** Light that comes back off a white surface, and what stands for the sky's picture (as the crowd's own dust has it). */
const OFF = 1 / Math.PI
const FILL = 0.12

export class Air {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly u
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null

  constructor(geometry: THREE.BufferGeometry, fires: Fires) {
    this.u = {
      ...fires.uniforms,
      uFlow: { value: 0 }, uNow: { value: 0 }, uStir: { value: 0 }, uShare: { value: 1 }, uSheet: { value: 1 },
      uSun: { value: new THREE.Color(0.6, 0.6, 0.6) }, uSky: { value: new THREE.Color(0.3, 0.3, 0.3) },
    }
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      name: 'coliseum-air', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.u,
      // premultiplied: dust covers, flames glow
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
    this.mesh.name = 'coliseum-air'
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 1
  }

  /** The scene's own sun and sky, read as numbers. Now and then: the time of day hardly ever changes in a fight. */
  light(scene: THREE.Object3D): void {
    if (!this.sun) for (const o of scene.children) {
      const l = o as THREE.DirectionalLight
      if (l.isDirectionalLight && (!this.sun || l.intensity > this.sun.intensity)) this.sun = l
      if ((o as THREE.HemisphereLight).isHemisphereLight) this.sky ??= o as THREE.HemisphereLight
    }
    if (this.sun) this.u.uSun.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * OFF)
    if (this.sky) this.u.uSky.value.copy(this.sky.color).lerp(this.sky.groundColor, 0.35).multiplyScalar(this.sky.intensity * OFF + FILL)
  }

  /** `share` of the drifts there are, and whether the sheet over the ground is drawn. */
  detail(share: number, sheet: boolean): void {
    this.u.uShare.value = share
    this.u.uSheet.value = sheet ? 1 : 0
  }

  update(dt: number, gust: number, stir: number): void {
    this.u.uNow.value += dt
    this.u.uFlow.value += dt * (0.5 + 1.1 * gust + 1.5 * stir)
    this.u.uStir.value = stir
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
