// One city's weather: flakes and low veils, an instanced draw call each, moved wholly on the graphics card. They live in
// the air before the camera and go along with it, so nothing is drawn where nobody looks; between two events nothing is drawn
// at all. A frame writes a few numbers and allocates nothing. No light, no texture of its own, no shader made on the way.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import { AIR, BUDGET, CALM, countFor, FrameKeeper, gustAt, LOOKS, shareOf, SPREAD, WeatherClock, type FlakeShape, type WeatherQuality } from './rules.ts'

const SHAPE: Readonly<Record<FlakeShape, number>> = { ash: 0, snow: 1, mote: 2, leaf: 3 }

// where a card is in the air before the camera (`AIR`), how near its side, and whether its rank is there yet
const place = ({ wide, high, ahead }: { wide: number; high: number; ahead: number }): string => /* glsl */ `
attribute vec3 aHome;
attribute vec4 aSalt; // which kind, two for its own way, rank 0..1
uniform float uTime;
uniform float uFill;
uniform float uFogK;
const vec3 box = vec3(${wide.toFixed(1)}, ${high.toFixed(1)}, ${wide.toFixed(1)});
float there() { return smoothstep(aSalt.w, aSalt.w + ${(SPREAD - 1).toFixed(2)}, uFill * ${SPREAD.toFixed(2)}); }
vec2 middle() {
  vec2 to = -vec2(viewMatrix[0][2], viewMatrix[2][2]);
  return cameraPosition.xz + to / max(length(to), 0.05) * ${ahead.toFixed(1)};
}
// (seen from the middle; at the sides, where one comes in again across, it is faded out)
vec3 wrap(vec3 p) {
  p.xz = mod(p.xz - middle() + box.xz * 0.5, box.xz) - box.xz * 0.5;
  p.y = mod(p.y, box.y);
  return p;
}
float side(vec3 p) { return 1.0 - smoothstep(0.36, 0.49, max(abs(p.x) / box.x, abs(p.z) / box.z)); }
float haze(float d) { return exp(-uFogK * uFogK * d * d); }
`

const FLAKE_VERTEX = /* glsl */ `
${place(AIR.flakes)}
uniform vec3 uGoA;
uniform vec3 uGoB;
uniform vec4 uSize; // smallest and largest of either kind
uniform float uOther;
uniform float uSway;
uniform vec2 uGlow;
varying vec2 vP;
varying float vOther;
varying float vSalt;
varying float vLevel;
varying float vTurn;
varying float vGlow;
void main() {
  vP = position.xy;
  vSalt = aSalt.y;
  vOther = step(aSalt.x, uOther);
  vGlow = mix(uGlow.x, uGlow.y, vOther);
  float w = uTime * (0.6 + aSalt.y * 0.8) + aSalt.z * 6.28;
  vec3 p = aHome * box + mix(uGoA, uGoB, vOther) * (0.7 + 0.6 * aSalt.y) + vec3(sin(w), 0.35 * sin(w * 1.3 + 2.0), cos(w * 0.8)) * uSway;
  p = wrap(p);
  float high = p.y / box.y;
  float edge = side(p);
  vec2 size = mix(uSize.xy, uSize.zw, vOther);
  p.xz += middle();
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = length(mv.xyz);
  vec2 card = position.xy;
  float a = 0.0;
  vTurn = 1.0;
#if SHAPE == 0 || SHAPE == 3
  // tumbling: turned in the picture, and seen from ever another side
  a = w * 1.6;
  vTurn = cos(uTime * (1.5 + aSalt.y * 2.0) + aSalt.z * 9.0);
  card.x *= mix(0.3 + 0.7 * abs(vTurn), 1.0, SHAPE == 0 ? vOther : 0.0);
#endif
  mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * card * mix(size.x, size.y, aSalt.z);
  vLevel = there() * edge * smoothstep(0.0, 0.04, high) * (1.0 - smoothstep(0.75, 0.98, high)) * haze(d) * smoothstep(1.2, 2.8, d);
#if SHAPE == 0
  vLevel *= mix(1.0, 0.55 + 0.45 * sin(uTime * (3.0 + aSalt.y * 5.0) + aSalt.z * 40.0), vOther);
#elif SHAPE == 2
  vLevel *= mix(0.55 + 0.45 * sin(uTime * (0.7 + aSalt.y) + aSalt.z * 40.0), 1.0, vOther);
#endif
  gl_Position = vLevel > 0.004 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
}`

// laid over what is behind it, or added to it as far as it shines
const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

const FLAKE_FRAGMENT = /* glsl */ `
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uLight;
uniform float uAlpha;
varying vec2 vP;
varying float vOther;
varying float vSalt;
varying float vLevel;
varying float vTurn;
varying float vGlow;
void main() {
  float r = length(vP);
  vec3 c = mix(uColorA, uColorB, vOther);
  float spot;
#if SHAPE == 0
  // a torn flake, or a spark that is white-hot in the middle
  float torn = r * (1.0 + 0.17 * sin(atan(vP.y, vP.x) * 3.0 + vSalt * 20.0) + 0.14 * sin(atan(vP.y, vP.x) * 7.0 + vSalt * 9.0));
  float spark = 1.0 - smoothstep(0.1, 1.0, r);
  spot = mix(1.0 - smoothstep(0.55, 0.75, torn), spark * spark, vOther);
  c = mix(c * (0.35 + 0.5 * vSalt), c + vec3(0.9, 0.55, 0.2) * (1.0 - smoothstep(0.0, 0.45, r)), vOther);
#elif SHAPE == 1
  // most are too far off for more than a soft spot; the large ones have arms
  float arms = 0.5 + 0.5 * cos(6.0 * atan(vP.y, vP.x) + vSalt * 6.0);
  spot = mix(1.0 - smoothstep(0.25, 1.0, r), 1.0 - smoothstep(0.25 + 0.4 * arms, 0.5 + 0.5 * arms, r), vOther);
#elif SHAPE == 2
  float soft = 1.0 - smoothstep(0.0, 1.0, r);
  spot = mix(soft * soft * 1.3, 1.0 - smoothstep(0.5, 0.9, r * (0.8 + 0.4 * vSalt)), vOther);
#else
  // a petal with a notch, or a pointed leaf with its rib
  float petal = length(vec2(vP.x * 1.25, vP.y + 0.25 * vP.x * vP.x)) + 0.35 * smoothstep(0.25, 0.0, abs(vP.x)) * smoothstep(0.3, 1.0, vP.y);
  float leaf = abs(vP.x) * 2.1 + vP.y * vP.y;
  spot = 1.0 - smoothstep(0.78, 0.98, mix(petal, leaf, vOther));
  c *= (0.8 + 0.2 * vTurn) * (1.0 - 0.25 * vOther * (1.0 - smoothstep(0.0, 0.1, abs(vP.x)))) * (0.8 + 0.4 * vSalt);
#endif
  float a = min(1.0, spot) * vLevel * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * mix(uLight, vec3(1.7), vGlow), 1.0);
${OUT}
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vGlow * 0.9));
}`

const VEIL_VERTEX = /* glsl */ `
${place(AIR.veils)}
uniform vec3 uGoA;
uniform vec2 uWide;
varying vec2 vP;
varying float vSalt;
varying float vLevel;
void main() {
  vP = position.xy;
  vSalt = aSalt.y * 7.0 + aSalt.z;
  vec3 p = wrap(aHome * box + vec3(uGoA.x, 0.0, uGoA.z) * (0.45 + 0.3 * aSalt.y));
  float edge = side(p);
  vec2 size = uWide * (0.7 + 0.6 * aSalt.z);
  p.xz += middle();
  // upright on the ground, its face to the camera
  vec2 to = cameraPosition.xz - p.xz;
  float d = max(length(to), 0.01);
  p.xz += vec2(to.y, -to.x) / d * position.x * size.x;
  p.y = (position.y * 0.5 + 0.5) * size.y * 2.0 - 0.2;
  // (never in one's face: a veil that is near covers the whole picture, and costs it)
  vLevel = there() * edge * haze(d) * smoothstep(6.0, 12.0, d);
  gl_Position = vLevel > 0.004 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`

const VEIL_FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uColorA;
uniform vec3 uLight;
uniform float uAlpha;
uniform float uTime;
varying vec2 vP;
varying float vSalt;
varying float vLevel;
void main() {
  vec2 at = vec2(vP.x * 0.3 + vSalt * 0.37, vP.y * 0.13 + vSalt * 0.61);
  float n = texture2D(uNoise, at + vec2(uTime * 0.013, -uTime * 0.006)).r * 0.65 + texture2D(uNoise, at * 2.1 - vec2(uTime * 0.021, 0.0)).g * 0.35;
  float body = (1.0 - vP.x * vP.x) * (1.0 - smoothstep(-0.5, 1.0, vP.y)) * smoothstep(-1.0, -0.72, vP.y);
  float a = body * smoothstep(0.22, 0.8, n) * vLevel * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColorA * uLight, 1.0);
${OUT}
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`

type Cards = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

function cards(name: string, most: number, seed: number, material: THREE.ShaderMaterial): Cards {
  const rnd = makeRng(seed)
  const home = new Float32Array(most * 3)
  const salt = new Float32Array(most * 4)
  for (let i = 0; i < most; i++) {
    home.set([rnd(), rnd(), rnd()], i * 3)
    // (the first is spread evenly over the ranks, so that a mood's share holds however many are drawn)
    salt.set([(0.03 + i * 0.618034) % 1, rnd(), rnd(), i / most], i * 4)
  }
  const plane = new THREE.PlaneGeometry(2, 2)
  const g = new THREE.InstancedBufferGeometry()
  g.index = plane.index
  g.setAttribute('position', plane.getAttribute('position'))
  g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 3))
  g.setAttribute('aSalt', new THREE.InstancedBufferAttribute(salt, 4))
  g.instanceCount = 0
  const mesh = new THREE.Mesh(g, material)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}

const blend = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const

export interface WeatherOptions {
  faction: FactionId
  quality: WeatherQuality
  /** another one, another course of the weather */
  seed: number
  /** the drawer's share of the particles, 0..1 */
  particles: number
  /** Reduce motion */
  calm: boolean
  on: boolean
}

export class CityWeather {
  readonly clock: WeatherClock
  readonly keeper = new FrameKeeper()
  readonly flakes: Cards
  readonly veils: Cards
  private readonly scene: THREE.Scene
  private readonly o: WeatherOptions
  private readonly most: { flakes: number; veils: number }
  private readonly sun: THREE.Object3D | undefined
  private readonly sky: THREE.Object3D | undefined
  private readonly goA = new THREE.Vector3()
  private readonly goB = new THREE.Vector3()
  private readonly u = {
    uTime: { value: 0 }, uFill: { value: 0 }, uFogK: { value: 0.006 }, uLight: { value: new THREE.Color(1, 1, 1) },
    uGoA: { value: this.goA }, uGoB: { value: this.goB },
  }
  private readonly other = { value: 0 }
  private readonly thick = { value: 0 }
  private fill = 0
  private event = 0

  constructor(scene: THREE.Scene, o: WeatherOptions) {
    this.scene = scene
    this.o = { ...o }
    this.clock = new WeatherClock(o.seed)
    this.sun = scene.getObjectByName('city-sun')
    this.sky = scene.getObjectByName('city-sky')
    const most = (this.most = BUDGET[o.quality])
    const { shape, kinds: [a, b], sway, alpha, veil } = LOOKS[o.faction]
    this.flakes = cards('city-weather-flakes', most.flakes, o.seed + 401, new THREE.ShaderMaterial({
      ...blend, name: 'city-weather-flakes', defines: { SHAPE: SHAPE[shape] }, vertexShader: FLAKE_VERTEX, fragmentShader: FLAKE_FRAGMENT,
      uniforms: {
        ...this.u, uOther: this.other, uSway: { value: sway }, uAlpha: { value: alpha },
        uSize: { value: new THREE.Vector4(...a.size, ...b.size) }, uGlow: { value: new THREE.Vector2(a.glow, b.glow) },
        uColorA: { value: new THREE.Color(a.color) }, uColorB: { value: new THREE.Color(b.color) },
      },
    }))
    this.veils = cards('city-weather-veils', most.veils, o.seed + 877, new THREE.ShaderMaterial({
      ...blend, name: 'city-weather-veils', side: THREE.DoubleSide, vertexShader: VEIL_VERTEX, fragmentShader: VEIL_FRAGMENT,
      uniforms: { ...this.u, uNoise: noiseUniform(), uAlpha: this.thick, uWide: { value: new THREE.Vector2(...veil.size) }, uColorA: { value: new THREE.Color(veil.color) } },
    }))
    this.veils.renderOrder = 7
    this.flakes.renderOrder = 9
    this.veils.onBeforeRender = this.flakes.onBeforeRender = this.read
    // in the scene from the start: the city compiles its shaders behind its loading screen, also of what is not shown yet
    scene.add(this.veils, this.flakes)
  }

  /** The city's light and haze, during its draw (another feature puts its own on for just that long). */
  private readonly read = (): void => {
    const { sun, sky, scene: { fog }, u } = this
    if (sun instanceof THREE.DirectionalLight && sky instanceof THREE.HemisphereLight) {
      const a = sun.intensity * 0.22
      const b = sky.intensity * 0.32
      u.uLight.value.setRGB(sun.color.r * a + sky.color.r * b, sun.color.g * a + sky.color.g * b, sun.color.b * a + sky.color.b * b)
    }
    if (fog instanceof THREE.FogExp2) u.uFogK.value = fog.density
  }

  /** The city was taken down (that empties its scene). */
  get over(): boolean {
    return this.flakes.parent !== this.scene
  }

  /** The switch in Settings. On again, the weather sets out at once: one sees what one has switched on. */
  setOn(on: boolean): void {
    if (on === this.o.on) return
    this.o.on = on
    if (on) this.clock.hasten()
  }

  /** The drawer's Particles. */
  setParticles(share: number): void {
    this.o.particles = share
  }

  /** `dt`: the city's own step. `fair`: weather has its place now (not while the walls are defended). */
  update(dt: number, fair: boolean): void {
    const { clock, keeper, o, u, goA, goB, flakes, veils, most } = this
    clock.step(dt, o.on && fair)
    if (clock.phase === 'clear') {
      if (flakes.visible) keeper.rest()
      flakes.visible = veils.visible = false
      this.fill = 0
      return
    }
    const { kinds, moods, veil } = LOOKS[o.faction]
    const mood = moods[clock.mood]
    if (clock.events !== this.event) {
      // the numbers start small again: a phone's half floats lose the fine part of large ones
      this.event = clock.events
      u.uTime.value = 0
      goA.setScalar(0)
      goB.setScalar(0)
      this.other.value = mood.other
      this.thick.value = veil.alpha * mood.veil
    }
    keeper.frame(dt)
    const step = dt * (o.calm ? CALM.pace : 1)
    u.uTime.value += step
    const wind = step * mood.wind * (o.calm ? 1 : 0.7 + 1.1 * gustAt(u.uTime.value))
    this.blow(goA, kinds[0].go, wind, step)
    this.blow(goB, kinds[1].go, wind, step)
    // what the drawer or the keeper takes goes softly, not in one frame
    const want = shareOf(o.particles, o.calm) * keeper.share
    this.fill = this.fill ? this.fill + (want - this.fill) * Math.min(1, dt * 2) : want
    const fill = (u.uFill.value = this.fill * clock.level)
    flakes.geometry.instanceCount = countFor(fill, most.flakes)
    veils.geometry.instanceCount = countFor(fill, most.veils)
    flakes.visible = veils.visible = fill > 0
  }

  /** Wind carries along; how fast something falls or climbs is its own. */
  private blow(at: THREE.Vector3, go: readonly [number, number, number], wind: number, step: number): void {
    at.x += go[0] * wind
    at.y += go[1] * step
    at.z += go[2] * wind
  }

  /** For checks. */
  info() {
    const { clock, o, flakes, veils, keeper } = this
    const shown = flakes.visible
    return {
      on: o.on, faction: o.faction, quality: o.quality, phase: clock.phase, mood: LOOKS[o.faction].moods[clock.mood].name, level: clock.level, events: clock.events,
      flakes: shown ? flakes.geometry.instanceCount : 0, veils: shown ? veils.geometry.instanceCount : 0, kept: keeper.share,
    }
  }

  dispose(): void {
    for (const m of [this.flakes, this.veils]) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
