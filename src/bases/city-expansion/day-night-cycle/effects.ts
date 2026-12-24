// What fire looks like and what it lights: flames, sparks, the glow in the air round a lamp, and its light on ground
// and wall. Four instanced draws a lamp set, moved on the graphics card.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'

export interface FireShared {
  uTime: { value: number }
  /** A lamp's light against the light already there: small by day, large at night. */
  uPool: { value: number }
  /** How far the wind pushes flames, metres at the tip. */
  uWind: { value: THREE.Vector2 }
  uSparks: { value: number }
}

/** One place with fire or lamplight. */
export interface FireSpot {
  x: number
  y: number
  z: number
  size: number
  seed: number
}

/** A patch of light laid on the ground or a wall. */
export interface PoolSpot {
  /** Index of the lamp it belongs to. */
  lamp: number
  matrix: THREE.Matrix4
  strength: number
}

export const SPARKS_EACH = 7

const v3 = (c: readonly number[]): THREE.Vector3 => new THREE.Vector3(c[0], c[1], c[2])

/** A quad whose instances carry `rows`; `aLit` is filled in every frame. */
function cards(rows: Record<string, { size: number; data: number[] }>, count: number, each = 1): { geometry: THREE.InstancedBufferGeometry; lit: THREE.InstancedBufferAttribute } {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  for (const [name, { size, data }] of Object.entries(rows)) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size))
  const lit = new THREE.InstancedBufferAttribute(new Float32Array(count / each), 1, false, each)
  lit.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('aLit', lit)
  g.instanceCount = count
  return { geometry: g, lit }
}

const bounds = (g: THREE.InstancedBufferGeometry, spots: readonly { x: number; y: number; z: number }[], pad: number): void => {
  const box = new THREE.Box3()
  for (const s of spots) box.expandByPoint(new THREE.Vector3(s.x, s.y, s.z))
  g.boundingSphere = spots.length ? box.getBoundingSphere(new THREE.Sphere()) : new THREE.Sphere()
  g.boundingSphere.radius += pad
}

/** Covers what is behind it a little and glows on top of it, so fire reads against a bright sky too. */
const FIRE_BLEND = {
  transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const

const FINISH = '#include <tonemapping_fragment>\n#include <colorspace_fragment>'

export type FireLayer = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> & { userData: { lit: THREE.InstancedBufferAttribute } }

function layer(name: string, made: ReturnType<typeof cards>, material: THREE.ShaderMaterial, order: number): FireLayer {
  const mesh = new THREE.Mesh(made.geometry, material) as unknown as FireLayer
  mesh.name = name
  mesh.renderOrder = order
  mesh.userData.lit = made.lit
  mesh.raycast = () => {}
  return mesh
}

const FLAME_VERT = `attribute vec4 aAt;
attribute float aSeed;
attribute float aLit;
uniform vec2 uWind;
varying vec2 vUv;
varying float vSeed;
varying float vLit;
void main() {
  vUv = vec2(position.x, position.y);
  vSeed = aSeed;
  vLit = aLit;
  vec4 at = modelMatrix * vec4(aAt.xyz, 1.0);
  vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) + vec3(1e-5, 0.0, 0.0));
  float grow = aAt.w * mix(0.35, 1.0, min(aLit, 1.0)) * (0.82 + 0.18 * min(aLit, 2.0));
  vec3 p = at.xyz + side * position.x * grow * 0.52 + vec3(0.0, (position.y * 1.5 - 0.1) * grow, 0.0);
  p.xz += uWind * position.y * position.y * grow;
  gl_Position = aLit <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const FLAME_FRAG = `uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uEdge;
uniform vec3 uMid;
uniform vec3 uHeart;
varying vec2 vUv;
varying float vSeed;
varying float vLit;
void main() {
  float y = vUv.y;
  float t = uTime + vSeed * 17.0;
  vec2 q = vec2(vUv.x * 0.16 + vSeed, y * 0.26 - t * 0.42);
  float a = texture2D(uNoise, q).r - 0.5;
  float b = texture2D(uNoise, q * 2.3 + vec2(0.37, -t * 0.31)).g - 0.5;
  // the whole flame sways, its tip breaks into tongues
  float x = vUv.x + (a * 1.5 + b * 0.5) * y * 1.15;
  float wide = 0.62 * pow(max(1.0 - y, 0.0), 0.72) * smoothstep(-0.06, 0.2, y);
  float tongue = abs(fract(x * 1.6 + a * 0.8 + 0.5) - 0.5) * 2.0;
  float body = wide - abs(x) - tongue * y * 0.16 + b * 0.36 * y;
  float cover = smoothstep(0.0, 0.17, body);
  if (cover < 0.004) discard;
  float heat = clamp(body * 2.4 + (0.42 - y) * 0.75, 0.0, 1.0);
  vec3 col = mix(uEdge, uMid, smoothstep(0.0, 0.42, heat));
  col = mix(col, uHeart, smoothstep(0.42, 0.95, heat));
  // clear and dim right over the fuel, as gas before it burns
  col *= mix(0.45, 1.0, smoothstep(0.0, 0.16, y));
  float fade = cover * (1.0 - smoothstep(0.72, 1.0, y)) * min(vLit, 1.0);
  gl_FragColor = vec4(col * fade * mix(0.8, 1.15, min(vLit, 2.0) * 0.5), fade * 0.55);
  ${FINISH}
}`

export function makeFlames(spots: readonly FireSpot[], colors: readonly [readonly number[], readonly number[], readonly number[]], shared: FireShared, noise: THREE.Texture): FireLayer {
  const made = cards({ aAt: { size: 4, data: spots.flatMap((s) => [s.x, s.y, s.z, s.size]) }, aSeed: { size: 1, data: spots.map((s) => s.seed) } }, spots.length)
  bounds(made.geometry, spots, 2)
  const material = new THREE.ShaderMaterial({
    ...FIRE_BLEND, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, side: THREE.DoubleSide,
    uniforms: { uNoise: { value: noise }, uTime: shared.uTime, uWind: shared.uWind, uEdge: { value: v3(colors[0]) }, uMid: { value: v3(colors[1]) }, uHeart: { value: v3(colors[2]) } },
  })
  return layer('city-flames', made, material, 12)
}

const SPARK_VERT = `attribute vec4 aAt;
attribute vec4 aWay;
attribute float aLit;
uniform float uTime;
uniform float uSparks;
uniform vec2 uWind;
varying vec2 vUv;
varying float vHot;
void main() {
  vUv = vec2(position.x, position.y * 2.0 - 1.0);
  float life = fract(uTime * aWay.z + aWay.w);
  float turn = floor(uTime * aWay.z + aWay.w);
  // most rounds are empty: a spark is a thing that happens now and then
  float show = step(fract(turn * 0.618 + aWay.x * 5.3), uSparks) * step(0.4, aLit);
  vHot = show * (1.0 - life) * min(1.0, life * 12.0);
  float rise = life * (1.7 - 0.6 * life) * (1.3 + aWay.y);
  vec3 p = (modelMatrix * vec4(aAt.xyz, 1.0)).xyz;
  p.x += sin(aWay.x * 6.283) * aAt.w * 0.22 + sin(life * 9.0 + aWay.x * 30.0) * 0.1 * life + uWind.x * rise * 1.4;
  p.z += cos(aWay.x * 6.283) * aAt.w * 0.22 + cos(life * 7.0 + aWay.w * 40.0) * 0.1 * life + uWind.y * rise * 1.4;
  p.y += 0.15 + rise * aAt.w * 1.5;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float r = max(0.011, -mv.z * 0.0011);
  mv.xy += vUv * r * vec2(1.0, 1.7);
  gl_Position = vHot <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}`

const SPARK_FRAG = `uniform vec3 uHeart;
uniform vec3 uEdge;
varying vec2 vUv;
varying float vHot;
void main() {
  float d = max(0.0, 1.0 - dot(vUv, vUv));
  gl_FragColor = vec4(mix(uEdge, uHeart, vHot) * d * vHot * 1.4, 0.0);
  ${FINISH}
}`

export function makeSparks(spots: readonly FireSpot[], colors: readonly [readonly number[], readonly number[], readonly number[]], shared: FireShared, seed: number): FireLayer {
  const r = makeRng(seed)
  const at: number[] = []
  const way: number[] = []
  for (const s of spots)
    for (let i = 0; i < SPARKS_EACH; i++) {
      at.push(s.x, s.y, s.z, s.size)
      way.push(r(), r(), 0.35 + r() * 0.4, r())
    }
  const made = cards({ aAt: { size: 4, data: at }, aWay: { size: 4, data: way } }, spots.length * SPARKS_EACH, SPARKS_EACH)
  bounds(made.geometry, spots, 5)
  const material = new THREE.ShaderMaterial({
    ...FIRE_BLEND, vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG,
    uniforms: { uTime: shared.uTime, uSparks: shared.uSparks, uWind: shared.uWind, uHeart: { value: v3(colors[2]) }, uEdge: { value: v3(colors[0]) } },
  })
  return layer('city-sparks', made, material, 13)
}

/** The soft ball of light round a lamp in the evening air. */
export function makeHalos(spots: readonly FireSpot[], colors: readonly THREE.Color[], shared: FireShared): FireLayer {
  const made = cards({ aAt: { size: 4, data: spots.flatMap((s) => [s.x, s.y, s.z, s.size]) }, aColor: { size: 3, data: colors.flatMap((c) => [c.r, c.g, c.b]) } }, spots.length)
  bounds(made.geometry, spots, 3)
  const material = new THREE.ShaderMaterial({
    ...FIRE_BLEND,
    uniforms: { uPool: shared.uPool },
    vertexShader: `attribute vec4 aAt;
attribute vec3 aColor;
attribute float aLit;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = vec2(position.x, position.y * 2.0 - 1.0);
  vColor = aColor * aLit;
  vec4 mv = viewMatrix * modelMatrix * vec4(aAt.xyz, 1.0);
  // nearer than it is, so posts and walls do not cut it
  mv.xyz *= 1.0 - min(0.4, aAt.w * 0.5 / max(-mv.z, 0.1));
  mv.xy += vUv * aAt.w;
  gl_Position = aLit <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}`,
    fragmentShader: `uniform float uPool;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float d = max(0.0, 1.0 - length(vUv));
  gl_FragColor = vec4(vColor * (d * d * d * 0.26 + pow(d, 9.0) * 0.4) * min(uPool, 1.0), 0.0);
  ${FINISH}
}`,
  })
  return layer('city-halos', made, material, 14)
}

/**
 * Lamplight on ground and walls without a light: a patch that makes what is under it brighter (it multiplies, so
 * paving stays paving and joints stay dark), by as much as the lamp outshines moon and sky.
 */
export function makePools(spots: readonly PoolSpot[], colors: readonly THREE.Color[], shared: FireShared): FireLayer {
  const cols: number[][] = [[], [], [], []]
  for (const s of spots) for (let c = 0; c < 4; c++) cols[c].push(...s.matrix.elements.slice(c * 4, c * 4 + 3), c === 3 ? s.strength : 0)
  const made = cards(
    { aX: { size: 4, data: cols[0] }, aY: { size: 4, data: cols[1] }, aN: { size: 4, data: cols[2] }, aAt: { size: 4, data: cols[3] }, aColor: { size: 3, data: colors.flatMap((c) => [c.r, c.g, c.b]) } },
    spots.length,
  )
  bounds(made.geometry, spots.map((s) => ({ x: s.matrix.elements[12], y: s.matrix.elements[13], z: s.matrix.elements[14] })), 6)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide,
    uniforms: { uPool: shared.uPool },
    vertexShader: `attribute vec4 aX;
attribute vec4 aY;
attribute vec4 aN;
attribute vec4 aAt;
attribute vec3 aColor;
attribute float aLit;
varying vec2 vUv;
varying vec3 vLight;
void main() {
  vUv = vec2(position.x, position.y * 2.0 - 1.0);
  vLight = aColor * aLit * aAt.w;
  vec3 p = aAt.xyz + aX.xyz * vUv.x + aY.xyz * vUv.y;
  gl_Position = aLit <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: `uniform float uPool;
varying vec2 vUv;
varying vec3 vLight;
void main() {
  // falls off as light from a lamp a third of the patch above it does, and ends before the edge
  float d2 = dot(vUv, vUv);
  float k = max(0.0, 1.0 - d2);
  float lit = k * k / pow(1.0 + d2 * 7.0, 1.5);
  gl_FragColor = vec4(vLight * lit * uPool, 1.0);
}`,
  })
  return layer('city-pools', made, material, 3)
}
