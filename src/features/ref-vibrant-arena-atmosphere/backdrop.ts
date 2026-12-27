// The far country: rolling green hills and round white clouds, one mesh and one instanced mesh. Both stand round the eye
// and behind everything, as `city-skyline-vistas` draws its horizons, and take light and air from the uniforms of the sky
// they stand before, the very same objects: whatever hour it is there, they are right with nothing to do in a frame.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/util.ts'
import type { Air, Sky } from '../city-skyline-vistas/vista.ts'
import { CLOUDS, HILLS, type Tier } from './rules.ts'

const smooth = (t: number): number => t * t * (3 - 2 * t)
function lattice(x: number, z: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1274126177)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Soft lumps, 0..1, `wide` metres across. */
function lumps(x: number, z: number, wide: number, seed: number): number {
  const u = x / wide + 512
  const v = z / wide + 512
  const i = Math.floor(u)
  const j = Math.floor(v)
  const a = smooth(u - i)
  const b = smooth(v - j)
  const low = lattice(i, j, seed) * (1 - a) + lattice(i + 1, j, seed) * a
  const high = lattice(i, j + 1, seed) * (1 - a) + lattice(i + 1, j + 1, seed) * a
  return low * (1 - b) + high * b
}

/** How high the country rolls at a spot round the eye (m over the arena's floor). */
export function hillAt(x: number, z: number, seed: number): number {
  const r = Math.sqrt(x * x + z * z)
  const k = Math.min(1, Math.max(0, (r - HILLS.from) / (HILLS.to - HILLS.from)))
  const roll = 0.68 * lumps(x, z, 250 + 170 * k, seed) + 0.25 * lumps(x, z, 118, seed + 7) + 0.07 * lumps(x, z, 52, seed + 13)
  const foot = Math.min(1, k * 9)
  return foot * (HILLS.near + (HILLS.far - HILLS.near) * k) * Math.max(0, roll * 1.4 - 0.18)
}

/** The country as one mesh, its far rings first: what stands nearer is drawn over what lies behind it. */
export function layHills(tier: Tier, seed: number): THREE.BufferGeometry {
  const rings = HILLS.rings[tier]
  const round = HILLS.round[tier]
  const pos: number[] = []
  const normal: number[] = []
  const tone: number[] = []
  const index: number[] = []
  const n = new THREE.Vector3()
  for (let i = 0; i <= rings; i++) {
    const k = i / rings
    const r = HILLS.from * Math.pow(HILLS.to / HILLS.from, k)
    for (let j = 0; j <= round; j++) {
      const a = ((j % round) / round) * Math.PI * 2
      const x = Math.sin(a) * r
      const z = Math.cos(a) * r
      const h = hillAt(x, z, seed)
      const e = 9
      n.set(hillAt(x - e, z, seed) - hillAt(x + e, z, seed), 2 * e, hillAt(x, z - e, seed) - hillAt(x, z + e, seed)).normalize()
      // (its foot reaches down behind the scene's own ground, also from the top of a tower)
      pos.push(x, i === 0 ? -HILLS.from * 0.3 : h - HILLS.eye, z)
      normal.push(n.x, n.y, n.z)
      // forest in patches, and how far off it is
      tone.push(lumps(x, z, 150, seed + 31) * 0.7 + lumps(x, z, 46, seed + 37) * 0.3, k)
    }
  }
  const w = round + 1
  for (let i = rings - 1; i >= 0; i--) for (let j = 0; j < round; j++) {
    const p = i * w + j
    index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 2))
  g.setIndex(index)
  return g
}

const PLACE = /* glsl */ `
  vec4 behind(vec3 p, float at) {
    vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
    c.z = c.w * at;
    return c;
  }`

const AIR = /* glsl */ `
  uniform vec3 uSun, uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade;
  uniform vec3 uFog;
  uniform float uTime, uLight;
  vec3 lin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }`

const HILL_VERTEX = /* glsl */ `
attribute vec2 aTone;
varying vec3 vN, vWay;
varying vec2 vTone;
${PLACE}
void main() {
  vN = normal;
  vTone = aTone;
  vWay = position;
  // (nearer than the clouds, which float behind the ridges, and each ridge nearer than the next one behind it)
  gl_Position = behind(position, mix(0.9999, 0.99998, aTone.y));
}`

const HILL_FRAGMENT = /* glsl */ `
varying vec3 vN, vWay;
varying vec2 vTone;
uniform sampler2D uNoise;
uniform float uDay;
${AIR}
void main() {
  vec3 n = normalize(vN), d = normalize(vWay);
  float far = clamp(vTone.y, 0.0, 1.0);
  float grain = texture2D(uNoise, vWay.xz * 0.0021).r;
  // meadow with soft woods in the folds
  float wood = smoothstep(0.5, 0.64, vTone.x + (grain - 0.5) * 0.24);
  vec3 grass = mix(lin(vec3(0.53, 0.7, 0.27)), lin(vec3(0.72, 0.82, 0.36)), smoothstep(0.25, 0.8, grain));
  vec3 ground = mix(grass, lin(vec3(0.3, 0.52, 0.25)), wood * 0.85);
  // wide soft light: a hill turns from the sun, it never goes black
  float sun = smoothstep(-0.25, 0.95, dot(n, uSun));
  vec3 fill = lin(mix(uMid, uZenith, 0.3)) * 0.24 + lin(uHorizon) * 0.36;
  vec3 col = ground * (fill + lin(uGlow) * sun * mix(0.14, 0.82, uDay)) * uLight; // (a low red sun would burn green hills brown)
  // clean air: only the farthest go pale, in the colour the sky has there
  vec3 air = mix(lin(mix(uHorizon, uMid, 0.2)) * uLight, uFog, smoothstep(0.02, -0.04, d.y));
  col = mix(col, air, 0.05 + 0.66 * smoothstep(0.1, 1.0, far));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const PUFFS = 6
const CLOUD_VERTEX = /* glsl */ `
attribute vec4 aSpot; // angle, height, half as wide, how high
attribute vec2 aKind; // drift, chance
uniform float uTime;
varying vec2 vUv;
// (the very same number for every pixel: the heads are drawn by lot from it)
flat varying float vChance;
varying float vToward;
${PLACE}
uniform vec3 uSun;
void main() {
  vUv = position.xy;
  vChance = aKind.y;
  float a = aSpot.x + aKind.x * uTime;
  vec3 out1 = vec3(sin(a), 0.0, cos(a)), along = vec3(cos(a), 0.0, -sin(a));
  vToward = dot(along, uSun);
  gl_Position = behind(out1 + along * position.x * aSpot.z + vec3(0.0, aSpot.y + position.y * aSpot.w, 0.0), 0.99999);
}`

const CLOUD_FRAGMENT = /* glsl */ `
varying vec2 vUv;
flat varying float vChance;
varying float vToward;
uniform sampler2D uNoise;
uniform float uDay;
${AIR}
float chance(float n) { return fract(sin(n * 12.9898 + vChance * 78.233) * 43758.5453); }
void main() {
  // round heads heaped on a flat foot; the highest stands somewhere near the middle
  vec4 fluff = texture2D(uNoise, vUv * vec2(0.085, 0.05) + vChance);
  vec2 p = vUv + (fluff.rg - 0.5) * vec2(0.07, 0.13);
  float top = 0.0;
  vec3 n = vec3(0.0, 0.0, 0.001);
  for (int i = 0; i < ${PUFFS}; i++) {
    float f = float(i), x = (f + 0.5) / ${PUFFS}.0 * 1.5 - 0.75 + (chance(f) - 0.5) * 0.2;
    float r = (0.2 + 0.2 * chance(f + 9.0)) * (1.15 - 0.75 * x * x);
    vec2 q = (p - vec2(x, 0.05 + r * 0.6)) * vec2(1.0, 0.78) / r;
    float in1 = 1.0 - dot(q, q);
    if (in1 > 0.0) {
      float w = in1 * in1;
      n += vec3(q, sqrt(in1)) * w;
      top = max(top, sqrt(in1));
    }
  }
  float a = smoothstep(0.0, 0.5, top) * smoothstep(0.0, 0.16, p.y);
  if (a < 0.004) discard;
  n = normalize(n);
  float light = 0.52 + 0.42 * n.y + 0.2 * n.x * vToward + 0.1 * (fluff.g - 0.5);
  light *= smoothstep(-0.12, 0.4, p.y) * 0.5 + 0.5;
  vec3 col = lin(mix(mix(uMid, uCloudShade, 0.72), uCloudLit, smoothstep(0.28, 0.86, light))) * uLight;
  gl_FragColor = vec4(col * 0.94, a * uDay * 0.96);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** The clouds' places: no two beside each other at one height, small ones low and far. */
export function layClouds(n: number, seed: number): { spot: Float32Array; kind: Float32Array } {
  const rng = makeRng(seed * 77 + 5)
  const spot = new Float32Array(n * 4)
  const kind = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const low = i % 2
    const wide = low ? 0.13 + 0.09 * rng() : 0.24 + 0.16 * rng()
    spot[i * 4] = ((i + 0.6 * rng()) / n) * Math.PI * 2
    spot[i * 4 + 1] = low ? 0.13 + 0.06 * rng() : 0.27 + 0.2 * rng()
    spot[i * 4 + 2] = wide
    spot[i * 4 + 3] = wide * (0.62 + 0.2 * rng())
    kind[i * 2] = 0.0011 + 0.0009 * rng()
    kind[i * 2 + 1] = rng()
  }
  return { spot, kind }
}

export class Backdrop {
  readonly group = new THREE.Group()
  readonly hills: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly clouds: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly day = { value: 1 }

  constructor(sky: Sky, air: THREE.Color, tier: Tier, seed: number) {
    const fog: Air = { value: air }
    const { uSun, uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade, uNoise, uTime, uLight } = sky
    const uniforms = { uSun, uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade, uNoise, uTime, uLight, uFog: fog }
    this.hills = new THREE.Mesh(layHills(tier, seed), new THREE.ShaderMaterial({
      name: 'vibrant-hills', uniforms: { ...uniforms, uDay: this.day }, vertexShader: HILL_VERTEX, fragmentShader: HILL_FRAGMENT, side: THREE.DoubleSide,
    }))
    // after the horizons that lie farther still (0.5), which it covers up to its ridges
    this.hills.renderOrder = 0.6
    const n = CLOUDS[tier]
    const { spot, kind } = layClouds(n, seed)
    const card = new THREE.InstancedBufferGeometry()
    card.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
    card.setIndex([0, 1, 2, 0, 2, 3])
    card.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spot, 4))
    card.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 2))
    card.instanceCount = n
    this.clouds = new THREE.Mesh(card, new THREE.ShaderMaterial({
      name: 'vibrant-clouds', uniforms: { ...uniforms, uDay: this.day }, vertexShader: CLOUD_VERTEX, fragmentShader: CLOUD_FRAGMENT,
      side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
    }))
    this.clouds.renderOrder = -6
    this.group.name = 'vibrant-backdrop'
    for (const m of [this.hills, this.clouds]) {
      m.frustumCulled = false
      m.raycast = () => undefined
      this.group.add(m)
    }
  }

  /** 0..1: the round clouds come with the day. The hills stay: a city's country does not leave at night. */
  show(day: number): void {
    this.day.value = day
    this.clouds.visible = day > 0.02
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.hills, this.clouds]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
