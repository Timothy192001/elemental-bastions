// Everything that drifts over the surfaces of one scene: embers and warm haze, spray, ribbons of dust, sheets of mist,
// streams of lit air. One pool of instanced cards, one material, one draw call; they move wholly in the vertex shader.
// A new map or view fills the pool again: no mesh and no shader is made for it.
import * as THREE from 'three'
import { OVER_AND_GLOW } from '../../game/element-glsl.ts'
import { WIND } from '../../game/wind.ts'
import { CARD, CARD_NAMES, CARDS } from './looks.ts'
import type { Spot } from './places.ts'
import type { ShimmerUniforms } from './surfaces.ts'

const n = (v: number): string => v.toFixed(4)
const table = (type: string, name: string, of: (c: (typeof CARDS)[keyof typeof CARDS]) => string): string =>
  `const ${type} ${name}[${CARD_NAMES.length}] = ${type}[${CARD_NAMES.length}](${CARD_NAMES.map((c) => of(CARDS[c])).join(', ')});`

const VERTEX = /* glsl */ `
uniform float fsTime;
uniform float uGiant;
attribute vec4 aAt;   // place, phase
attribute vec4 aCard; // which, half its height, half its length, 1: Giant City only
varying vec2 vP;
varying vec3 vSalt; // which, phase, level
varying float vHigh;
${table('vec4', 'GO', (c) => `vec4(${n(c.lasts)}, ${n(c.run)}, ${n(c.rise)}, ${n(c.alpha)})`)}
const vec3 WIND = vec3(${n(WIND.dirX)}, 0.0, ${n(WIND.dirZ)});
void main() {
  int which = int(aCard.x + 0.5);
  vec4 go = GO[which];
  float beat = fsTime / go.x + aAt.w;
  float life = fract(beat);
  float turn = fract(sin(floor(beat) * 12.9898 + aAt.w * 78.233) * 43758.5453);
  vec3 p = aAt.xyz + WIND * go.y * (life - 0.5);
  p.y += go.z * life;
  vP = position.xy;
  float level = smoothstep(0.0, 0.22, life) * (1.0 - smoothstep(0.62, 1.0, life));
  vec3 eye;
  if (which == ${CARD.dust} || which == ${CARD.stream}) {
    // a ribbon along the wind that sways as it goes, its flat side to the eye
    float s = position.x * aCard.z;
    float w = s * 0.9 - fsTime * 1.6 + aAt.w * 40.0;
    float sway = which == ${CARD.dust} ? 0.22 : 0.5;
    vec3 along = normalize(WIND + vec3(-WIND.z, 0.0, WIND.x) * cos(w) * sway * 0.9 + vec3(0.0, cos(w * 0.7 + 1.3) * sway * 0.25, 0.0));
    p += WIND * s + vec3(-WIND.z, 0.0, WIND.x) * (sin(w) * sway + (turn - 0.5) * 2.4) + vec3(0.0, sin(w * 0.7 + 1.3) * sway * 0.36, 0.0);
    vec3 side = normalize(cross(along, cameraPosition - p) + vec3(0.0, 1e-4, 0.0));
    p += side * position.y * aCard.y * (0.75 + 0.5 * turn);
    eye = (viewMatrix * vec4(p, 1.0)).xyz;
  } else {
    if (which == ${CARD.ember}) {
      float w = fsTime * (1.4 + turn) + aAt.w * 40.0;
      p += vec3(sin(w), 0.0, cos(w * 0.83)) * 0.3 * life;
    }
    // (a card stands on its spot)
    p.y += which == ${CARD.ember} ? 0.05 : aCard.y * 0.8;
    eye = (viewMatrix * vec4(p, 1.0)).xyz;
    float grow = which == ${CARD.ember} ? 1.0 - 0.6 * life : 0.8 + 0.4 * life;
    eye.xy += position.xy * vec2(aCard.z, aCard.y) * grow;
  }
  float d = length(eye);
  // a card right before the lens would cover the whole picture; a far one is not worth its pixels
  float near = which == ${CARD.mist} ? 7.0 : which == ${CARD.ember} ? 0.7 : 2.5;
  level *= smoothstep(near * 0.5, near, d) * (1.0 - smoothstep(which == ${CARD.mist} ? 85.0 : 45.0, which == ${CARD.mist} ? 120.0 : 65.0, d));
  level *= max(uGiant, 1.0 - aCard.w) * go.w;
  // how far over its ground this corner is: a card must not be cut off by it
  vHigh = which == ${CARD.spray} || which == ${CARD.haze} ? position.y : 1.0;
  vSalt = vec3(aCard.x, aAt.w, level);
  gl_Position = level > 0.002 ? projectionMatrix * vec4(eye, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`

const FRAGMENT = /* glsl */ `
uniform float fsTime;
uniform vec3 uLight;
varying vec2 vP;
varying vec3 vSalt;
varying float vHigh;
${table('vec4', 'HUE', (c) => `vec4(${c.color.map(n).join(', ')}, ${n(c.glow)})`)}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  int which = int(vSalt.x + 0.5);
  float r = length(vP);
  float a;
  vec4 hue = HUE[which];
  if (which == ${CARD.ember}) {
    a = 1.0 - smoothstep(0.1, 1.0, r);
    a *= 0.7 + 0.3 * sin(fsTime * 9.0 + vSalt.y * 60.0);
  } else if (which == ${CARD.haze}) {
    // hot air: wavering streaks that climb
    float x = vP.x + 0.22 * sin(vP.y * 5.0 - fsTime * 3.4 + vSalt.y * 30.0);
    a = (1.0 - smoothstep(0.2, 1.0, r)) * (0.35 + 0.65 * noise(vec2(x * 7.0, vP.y * 1.6 - fsTime * 1.3)));
  } else if (which == ${CARD.dust} || which == ${CARD.stream}) {
    float ends = 1.0 - smoothstep(0.35, 1.0, abs(vP.x));
    float across = 1.0 - vP.y * vP.y;
    a = ends * across * smoothstep(0.12, 0.7, noise(vec2(vP.x * 3.4 - fsTime * 0.9 + vSalt.y * 50.0, vP.y * 1.3)));
  } else {
    float torn = noise(vP * vec2(2.6, 1.5) + vec2(vSalt.y * 50.0 - fsTime * 0.13, 0.0)) * 0.65 + noise(vP * vec2(6.0, 3.6) + vec2(vSalt.y * 90.0 - fsTime * 0.2, 3.0)) * 0.35;
    a = (1.0 - smoothstep(0.15, 1.0, r)) * smoothstep(0.2, 0.75, torn);
  }
  a *= vSalt.z * smoothstep(-0.85, -0.25, vHigh);
  if (a < 0.003) discard;
  gl_FragColor = vec4(hue.rgb * mix(uLight, vec3(1.0), hue.a), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - hue.a));
}`

/** The strip every card is made of: ten pieces long, for the ribbons' sake. */
const PIECES = 10

export class ShimmerAir {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly most: number
  private filled = 0
  private readonly at: THREE.InstancedBufferAttribute
  private readonly card: THREE.InstancedBufferAttribute
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null
  private readonly scene: THREE.Scene
  private readonly shared: ShimmerUniforms

  constructor(scene: THREE.Scene, shared: ShimmerUniforms, most: number) {
    this.scene = scene
    this.shared = shared
    this.most = most
    const strip = new THREE.PlaneGeometry(2, 2, PIECES, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = strip.index
    g.setAttribute('position', strip.getAttribute('position'))
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)
    this.card = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)
    g.setAttribute('aAt', this.at)
    g.setAttribute('aCard', this.card)
    g.instanceCount = 0
    const m = new THREE.ShaderMaterial({
      name: 'surface-shimmer-air',
      uniforms: { fsTime: shared.fsTime, uGiant: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.DoubleSide,
      ...OVER_AND_GLOW,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'surface-shimmer-air'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 7
    this.mesh.userData.onTerrain = true
    this.mesh.userData.noAO = true
    // (read as it is drawn: another feature lights the city only for the length of a draw)
    this.mesh.onBeforeRender = () => this.read()
    scene.add(this.mesh)
  }

  fill(spots: readonly Spot[]): void {
    this.filled = Math.min(this.most, spots.length)
    for (let i = 0; i < this.filled; i++) {
      const s = spots[i]
      this.at.setXYZW(i, s.x, s.y, s.z, (i * 0.618034) % 1)
      this.card.setXYZW(i, CARD[s.card], s.wide, s.long, s.giant ? 1 : 0)
    }
    this.at.needsUpdate = this.card.needsUpdate = true
    this.share(1)
    this.sun = this.sky = null
  }

  /** So much of what there is is drawn. */
  share(k: number): void {
    this.mesh.geometry.instanceCount = Math.round(this.filled * Math.min(1, Math.max(0, k)))
  }

  /** In the Giant City what belongs to its plaza is there too. */
  set giant(on: boolean) {
    this.mesh.material.uniforms.uGiant.value = on ? 1 : 0
  }

  get count(): number {
    return this.mesh.geometry.instanceCount
  }

  /** The scene's own sun, sky and haze, as they are now. */
  read(): void {
    if (!this.sun || !this.sky) {
      for (const o of [this.scene, ...this.scene.children]) for (const c of o.children) {
        if (!this.sun && c instanceof THREE.DirectionalLight && (c.name === 'city-sun' || o === this.scene)) this.sun = c
        if (!this.sky && c instanceof THREE.HemisphereLight) this.sky = c
      }
    }
    const { sun, sky } = this
    const { fog } = this.scene
    if (fog) this.shared.fsSky.value.copy(fog.color)
    if (!sun || !sky) return
    const a = sun.intensity * 0.2
    const b = sky.intensity * 0.32
    const light = this.mesh.material.uniforms.uLight.value as THREE.Color
    light.setRGB(sun.color.r * a + sky.color.r * b, sun.color.g * a + sky.color.g * b, sun.color.b * a + sky.color.b * b)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
