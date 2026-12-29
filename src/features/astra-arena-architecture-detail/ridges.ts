// The far ridges: two bands of wooded mountains all round an arena, far past its own country, as the reference shows
// them: a ragged treeline of firs along each crest, dark nearer, blue and pale with distance, mist in their valleys. Each
// band is one strip of quads round the eye drawn behind everything near (as `city-skyline-vistas` and the field day's hills
// are), the farther band behind the nearer. Light and air come from the sky's own uniform objects: nothing to do a frame.
import * as THREE from 'three'
import type { Air, Sky } from '../city-skyline-vistas/vista.ts'
import { RIDGE, ridgeCrest, type Tier } from './rules.ts'

/** How far below the horizon the strip reaches (a slope): the ground of the arena always covers its foot. */
const FOOT = -0.06

/** One band's strip: per step round two corners, its foot and above its highest treeline. */
export function layRidge(band: number, round: number): THREE.BufferGeometry {
  const b = RIDGE.bands[band]
  const pos = new Float32Array((round + 1) * 2 * 3)
  const way = new Float32Array((round + 1) * 2 * 2)
  const index: number[] = []
  for (let j = 0; j <= round; j++) {
    const a = (j / round) * Math.PI * 2
    const x = Math.sin(a)
    const z = Math.cos(a)
    const top = ridgeCrest(band, a) + b.trees * 1.6
    pos.set([x, FOOT, z, x, top, z], j * 6)
    way.set([a, FOOT, a, top], j * 4)
    if (j < round) {
      const p = j * 2
      index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aWay', new THREE.BufferAttribute(way, 2))
  g.setIndex(index)
  return g
}

const VERTEX = /* glsl */ `
attribute vec2 aWay; // angle round, slope over the horizon
varying vec2 vWay;
uniform float uAt;
void main() {
  vWay = aWay;
  vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  c.z = c.w * uAt;
  gl_Position = c;
}`

const FRAGMENT = /* glsl */ `
varying vec2 vWay;
uniform vec3 uSun, uHorizon, uMid, uZenith, uGlow;
uniform vec3 uFog;
uniform float uLight;
uniform vec4 uBand; // lowest crest, highest crest, -, seed
uniform vec3 uWaves; // whole waves a turn
uniform vec3 uLook; // haze, treeline height, tier detail 0..1
vec3 lin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// value noise that closes round the circle: n cells a turn
float ring(float a, float n, float seed) {
  float x = a / 6.2831853 * n, i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash(mod(i, n) + seed), hash(mod(i + 1.0, n) + seed), f);
}
float shape(float a) {
  float s = uBand.w;
  float v = 0.5 + 0.28 * sin(a * uWaves.x + s) + 0.14 * sin(a * uWaves.y + s * 1.7) + 0.08 * sin(a * uWaves.z + s * 2.9);
  return clamp(v, 0.0, 1.0);
}
float crest(float a) {
  // the same line as rules.ts ridgeCrest, with spurs and saddles worked into it
  float c = uBand.x + (uBand.y - uBand.x) * shape(a);
  c += (ring(a, 377.0, uBand.w * 7.0) - 0.5) * 0.008 + (ring(a, 1319.0, uBand.w) - 0.5) * 0.003 * uLook.z;
  return c;
}
void main() {
  float a = vWay.x, s = vWay.y;
  float c = crest(a);
  // the treeline: a row of fir tips along the crest, taller in the saddles where the wood is thick
  float trees = uLook.y;
  float cols = floor(640.0 + 480.0 * uLook.z);
  float t = a / 6.2831853 * cols;
  float cell = mod(floor(t), cols), x = fract(t);
  float tall = (0.45 + 0.55 * hash(cell + uBand.w * 31.0)) * (0.6 + 0.4 * smoothstep(0.012, -0.004, c - mix(uBand.x, uBand.y, 0.55)));
  float tip = c + trees * tall * (1.0 - abs(x - 0.5) * 2.0);
  float bare = smoothstep(0.62, 0.78, ring(a, 57.0, uBand.w * 3.0)) * step(0.0, c - mix(uBand.x, uBand.y, 0.72));
  float line = mix(max(tip, c + trees * 0.35), c, bare);
  if (s > line) discard;
  // slopes facing round towards the sun are lit, the others in shade; gullies run down from the crest
  float d1 = crest(a + 0.004) - crest(a - 0.004);
  vec3 out1 = vec3(sin(a), 0.0, cos(a));
  vec3 along = vec3(cos(a), 0.0, -sin(a));
  vec3 n = normalize(-out1 * 0.85 + along * clamp(d1 * 60.0, -1.0, 1.0) * 0.6 + vec3(0.0, 0.5, 0.0));
  float gully = ring(a, 880.0, 1.0) * 0.5 + ring(a + s * 3.0, 233.0, 2.0) * 0.5;
  float sun = smoothstep(-0.3, 0.9, dot(n, uSun)) * (0.75 + 0.5 * gully);
  // dark woods on the upper slopes, lighter meadow and rock below, the treeline darkest
  float below = clamp((c - s) / max(0.001, c - ${FOOT.toFixed(2)}), 0.0, 1.0);
  vec3 wood = lin(vec3(0.16, 0.27, 0.18));
  vec3 lower = lin(vec3(0.3, 0.4, 0.24));
  vec3 ground = mix(wood, lower, smoothstep(0.35, 0.95, below) * 0.6);
  ground = mix(ground, wood * 0.7, smoothstep(c - 0.002, c + trees * 0.4, s));
  vec3 fill = lin(mix(uMid, uZenith, 0.35)) * 0.3 + lin(uHorizon) * 0.34;
  vec3 col = ground * (fill + lin(uGlow) * sun * 0.6) * uLight;
  // far air: the band's own haze, more towards its foot where the valleys hold mist
  vec3 air = mix(lin(mix(uHorizon, uMid, 0.25)) * uLight, uFog, 0.35);
  float haze = clamp(uLook.x + (1.0 - uLook.x) * 0.55 * smoothstep(0.2, 1.0, below), 0.0, 0.97);
  col = mix(col, air, haze);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Both bands, farther first; shown wherever the arena is. */
export class Ridges {
  readonly group = new THREE.Group()
  readonly meshes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []
  private readonly looks: { value: THREE.Vector3 }[] = []

  constructor(sky: Sky, air: Air, tier: Tier) {
    const { uSun, uHorizon, uMid, uZenith, uGlow, uLight } = sky
    for (let band = 0; band < RIDGE.bands.length; band++) {
      const b = RIDGE.bands[band]
      const look = { value: new THREE.Vector3(b.haze, b.trees, 1) }
      this.looks.push(look)
      const mesh = new THREE.Mesh(layRidge(band, RIDGE.round[tier]), new THREE.ShaderMaterial({
        name: 'aad-ridge',
        uniforms: {
          uSun, uHorizon, uMid, uZenith, uGlow, uLight, uFog: air,
          uAt: { value: b.at }, uBand: { value: new THREE.Vector4(b.lo, b.hi, 0, b.seed) }, uWaves: { value: new THREE.Vector3(b.waves[0], b.waves[1], b.waves[2]) }, uLook: look,
        },
        vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
      }))
      mesh.name = `aad-ridge-${band}`
      // before the field day's hills (0.6), after the horizons that lie farther still (0.5)
      mesh.renderOrder = 0.55 + band * 0.01
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      mesh.raycast = () => undefined
      this.meshes.push(mesh)
      this.group.add(mesh)
    }
    this.group.name = 'aad-ridges'
    this.group.matrixAutoUpdate = false
    this.tier(tier)
  }

  /** The treeline's finest teeth only where there are pixels for them (a uniform: no new program). */
  tier(t: Tier): void {
    for (const l of this.looks) l.value.z = t === 'low' ? 0 : t === 'medium' ? 0.6 : 1
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of this.meshes) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
