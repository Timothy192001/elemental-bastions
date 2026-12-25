// Draws the dust: every puff a card that faces the camera, all in one instanced draw, and none while the air is clear. The
// card's place comes from its age alone (dust-pool.ts `puffAt` is the same sum), so only a new plume sends anything.
import * as THREE from 'three'
import { DRAG, DustPool, LIFT, PUFF } from './dust-pool.ts'

const VERTEX = /* glsl */ `
attribute vec4 aFrom;
attribute vec4 aGo;
attribute vec4 aPuff; // size, seed, the ground's height, how thick
uniform float uNow;
varying vec2 vAt;
varying vec3 vPuff; // seed, how thick now, age 0-1
varying vec2 vOver; // height over the ground, and how far off
void main() {
  float age = uNow - aFrom.w;
  float t = age / aGo.w;
  if (age < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 at = aFrom.xyz + aGo.xyz * ((1.0 - exp(-${DRAG.toFixed(2)} * age)) / ${DRAG.toFixed(2)});
  at.y += ${LIFT.toFixed(2)} * age;
  float size = aPuff.x * (0.45 + 1.75 * sqrt(t));
  vec4 v = viewMatrix * vec4(at, 1.0);
  v.xy += position.xy * size;
  vAt = position.xy;
  vPuff = vec3(aPuff.y, aPuff.w * smoothstep(0.0, 0.06, t) * (1.0 - t) * (1.0 - t * 0.5), t);
  vec3 up = vec3(viewMatrix[1][0], viewMatrix[1][1], viewMatrix[1][2]);
  vOver = vec2(at.y - aPuff.z + dot(up.xy, position.xy) * size, -v.z);
  gl_Position = projectionMatrix * v;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSunWay;
uniform vec3 uSky;
uniform vec3 uEarth;
varying vec2 vAt;
varying vec3 vPuff;
varying vec2 vOver;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vAt);
  if (r >= 1.0) discard;
  float a = vPuff.x * 6.283 + vPuff.z * 0.8 * (vPuff.x - 0.5);
  vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * vAt * 2.1 + vPuff.x * 37.0;
  float n = noise(p) * 0.62 + noise(p * 2.3 + 5.0) * 0.38;
  // billows eat into it from its edge; it thins where it meets the ground, and before the camera's own eye
  float body = smoothstep(0.0, 0.55, 1.0 - r - (n - 0.35) * 0.75);
  float alpha = body * vPuff.y * smoothstep(-0.05, 0.5, vOver.x) * smoothstep(0.8, 3.0, vOver.y);
  if (alpha < 0.004) discard;
  vec3 round = normalize(vec3(vAt + (n - 0.5) * 0.5, sqrt(max(0.05, 1.0 - r * r))));
  vec3 sun = normalize((viewMatrix * vec4(uSunWay, 0.0)).xyz);
  vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vec3 light = uSun * (0.32 + 0.45 * dot(round, sun)) + mix(uEarth, uSky, dot(round, up) * 0.5 + 0.5);
  gl_FragColor = vec4(mix(vec3(0.4, 0.31, 0.215), vec3(0.56, 0.46, 0.34), n) * light, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Light that comes back off a white surface under it; and what stands for the sky's picture, which lights the game's own. */
const OFF = 1 / Math.PI
const FILL = 0.12

export class Dust {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly pool: DustPool
  private readonly rows: THREE.InstancedInterleavedBuffer
  private readonly scene: THREE.Object3D
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null

  constructor(most: number, scene: THREE.Object3D) {
    this.scene = scene
    this.pool = new DustPool(most)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    this.rows = new THREE.InstancedInterleavedBuffer(this.pool.data, PUFF, 1)
    this.rows.setUsage(THREE.DynamicDrawUsage)
    ;['aFrom', 'aGo', 'aPuff'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.rows, 4, i * 4)))
    g.instanceCount = 0
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'arena-dust', vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      uniforms: { uNow: { value: 0 }, uSun: { value: new THREE.Color() }, uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uSky: { value: new THREE.Color() }, uEarth: { value: new THREE.Color() } },
    }))
    this.mesh.name = 'arena-dust'
    // (in the scene from the start: its program is made behind the loading screen, not at the first blow)
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 2
  }

  /** The scene's own sun and sky, read as numbers: no light is added and no other material changes. */
  private light(): void {
    if (!this.sun) this.scene.traverse((o) => {
      if ((o as THREE.DirectionalLight).isDirectionalLight) {
        // (there may be a second one behind the fighters: the sun is the stronger)
        const l = o as THREE.DirectionalLight
        if (!this.sun || l.intensity > this.sun.intensity) this.sun = l
      } else if ((o as THREE.HemisphereLight).isHemisphereLight) this.sky ??= o as THREE.HemisphereLight
    })
    const { uSun, uSunWay, uSky, uEarth } = this.mesh.material.uniforms
    if (this.sun) {
      uSun.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * OFF)
      uSunWay.value.copy(this.sun.position).sub(this.sun.target.position).normalize()
    } else uSun.value.setScalar(0.6)
    const k = (this.sky?.intensity ?? 1) * OFF + FILL
    if (this.sky) {
      uSky.value.copy(this.sky.color).multiplyScalar(k)
      uEarth.value.copy(this.sky.groundColor).multiplyScalar(k)
    } else {
      uSky.value.setScalar(0.35)
      uEarth.value.setScalar(0.2)
    }
  }

  /** Once a frame, `t` in the feature's own seconds. */
  draw(t: number): void {
    const { pool, mesh, rows } = this
    mesh.material.uniforms.uNow.value = t
    mesh.geometry.instanceCount = pool.live(t) ? pool.max : 0
    if (!pool.count) return
    this.light()
    // only the new rows go to the card: in two pieces when they run round the end
    const end = pool.from + pool.count
    rows.clearUpdateRanges()
    rows.addUpdateRange(pool.from * PUFF, (Math.min(end, pool.max) - pool.from) * PUFF)
    if (end > pool.max) rows.addUpdateRange(0, (end - pool.max) * PUFF)
    rows.needsUpdate = true
    pool.count = 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
