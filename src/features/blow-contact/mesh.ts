// Draws every piece with one mesh: one program, one draw call (none while nothing lives), no light and no texture of its own
// (the noise is the one the game's fire and wind share). Dust, grit and water take the light of the scene; only Flame shines.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { PLACES, STRIDE, type ContactPool } from './pool.ts'

const VERTEX = /* glsl */ `
attribute vec4 aFrom; // where, and since when
attribute vec4 aGo; // speed, how long it lives
attribute vec4 aKind; // kind, look, size, chance
uniform float uNow;
varying vec2 vP;
varying vec4 vHow; // age 0-1, kind, look, chance
varying float vThin; // how much of its least width a piece really has
void main() {
  float t = uNow - aFrom.w, age = t / max(aGo.w, 0.001);
  vP = position.xy;
  vHow = vec4(age, aKind.x, aKind.y, aKind.w);
  vThin = 1.0;
  if (aGo.w <= 0.0 || age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bool puff = aKind.x < 0.5, sliver = aKind.x > 0.5 && aKind.x < 1.5, grain = aKind.x > 1.5 && aKind.x < 2.5;
  float drag = puff ? 5.0 : sliver ? 4.4 : 1.6, slow = exp(-drag * t);
  float fall = puff ? -0.25 : sliver ? (aKind.y > 2.5 ? 1.5 : 7.0) : grain ? 9.81 : 0.0;
  vec3 at = aFrom.xyz + aGo.xyz * (1.0 - slow) / drag - vec3(0.0, 0.5 * fall * t * t, 0.0);
  vec4 eye = viewMatrix * vec4(at, 1.0);
  // (a little nearer to the eye than it is: it is not lost in the chest it lands on)
  eye.xyz *= 1.0 - min(0.4, 0.34 / max(length(eye.xyz), 0.01));
  float px = -eye.z * 0.0013; // about half a pixel of a phone's page
  if (sliver) {
    vec3 go = aGo.xyz * slow - vec3(0.0, fall * t, 0.0);
    vec3 way = (viewMatrix * vec4(go, 0.0)).xyz;
    bool stone = aKind.y > 1.5 && aKind.y < 2.5;
    float len = clamp(length(go) * 0.034, 0.04, 0.34) * (stone ? 0.35 : 1.0);
    way /= max(length(way), 1e-4);
    vec3 side = cross(way, eye.xyz);
    side /= max(length(side), 1e-4);
    float real = aKind.z * (stone ? 1.7 : 1.0) * (1.0 - 0.6 * age), wide = max(real, px);
    vThin = clamp(real / wide, 0.45, 1.0);
    eye.xyz += way * len * (position.y - 1.0) * 0.5 + side * wide * position.x;
  } else {
    float size = puff ? aKind.z * mix(0.4, 1.0, 1.0 - pow(1.0 - age, 2.5)) : grain ? max(aKind.z, px) : aKind.z * (1.0 - 0.5 * age);
    float turn = aKind.w * 6.2832 + (grain ? t * (aKind.w - 0.5) * 30.0 : 0.0), s = sin(turn), c = cos(turn);
    eye.xy += mat2(c, s, -s, c) * position.xy * size * (grain ? vec2(1.0, 0.55 + 0.4 * aKind.w) : vec2(1.0));
  }
  gl_Position = projectionMatrix * eye;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uLight;
varying vec2 vP;
varying vec4 vHow;
varying float vThin;
${FLOW_GLSL}
void main() {
  // (held within its edges: multisampling reads a little past them)
  vec2 p = clamp(vP, -1.0, 1.0);
  float age = clamp(vHow.x, 0.0, 1.0), kind = vHow.y, f = vHow.z, own = clamp(vHow.w, 0.0, 1.0), a, cover;
  vec3 c;
  if (kind < 0.5) {
    // dust beaten out of cloth: torn at its edge, gone from the outside in
    float r = length(p);
    vec4 n = ebNoise(p * 0.16 + own * 3.0), fine = ebNoise(p * 0.45 - own * 2.0);
    float body = 1.0 - smoothstep(0.1, 1.0, r + (n.r - 0.5) * 0.9 + (fine.g - 0.5) * 0.35);
    a = body * (1.0 - smoothstep(0.86, 1.0, r)) * smoothstep(0.0, 0.1, age) * (1.0 - age) * (1.0 - age) * 0.75;
    vec3 dust = f < 0.5 ? vec3(0.34, 0.27, 0.23) : f < 1.5 ? vec3(0.6, 0.68, 0.74) : f < 2.5 ? vec3(0.5, 0.41, 0.3) : vec3(0.62, 0.58, 0.5);
    c = dust * uLight * (1.0 + 0.5 * fine.r);
    cover = 1.0;
  } else if (kind < 1.5) {
    // thin, brightest at its head, drawn out to nothing behind
    float y = p.y * 0.5 + 0.5, off = abs(p.x);
    a = (1.0 - off * off) * smoothstep(0.0, 0.75, y) * (1.0 - smoothstep(0.9, 1.0, y)) * (1.0 - age * age) * vThin;
    float hot = clamp(y * (1.3 - 1.6 * age), 0.0, 1.0);
    if (f < 0.5) { c = ebFire(0.4 + 0.55 * hot); cover = 0.35; }
    else if (f < 1.5) { c = mix(vec3(0.3, 0.52, 0.66), vec3(0.86, 0.95, 1.0), hot) * uLight; cover = 0.75; a *= 0.85; }
    else if (f < 2.5) { c = mix(vec3(0.24, 0.19, 0.14), vec3(0.62, 0.53, 0.4), step(0.5, own)) * uLight; cover = 1.0; }
    else if (f < 3.5) { c = vec3(0.86, 0.85, 0.78) * uLight; cover = 0.55; a *= 0.7; }
    else { c = vec3(0.6, 0.55, 0.47) * uLight; cover = 0.8; a *= 0.7; }
  } else if (kind < 2.5) {
    // grit and lint; Flame's are embers for a moment, Tide's drops
    a = (1.0 - smoothstep(0.7, 1.0, length(p))) * (1.0 - age * age * age);
    if (f < 0.5) { float e = max(0.0, 1.0 - age * 2.2) * step(0.35, own); c = mix(vec3(0.05, 0.043, 0.04) * uLight, ebFire(0.62), e); cover = 1.0; }
    else if (f < 1.5) { c = mix(vec3(0.36, 0.52, 0.62), vec3(0.95), step(0.6, p.y + 0.35)) * uLight; cover = 0.8; a *= 0.85; }
    else { c = mix(vec3(0.17, 0.135, 0.1), vec3(0.45, 0.38, 0.29), own) * uLight; cover = 1.0; }
  } else {
    float r = length(p);
    a = exp(-r * r * 6.0) * (1.0 - smoothstep(0.75, 1.0, r)) * (1.0 - age) * 0.55;
    c = f < 0.5 ? vec3(1.5, 0.85, 0.4) : vec3(1.0, 0.96, 0.88);
    cover = 0.25;
  }
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`

/** light that comes back off a white surface; and the sky's picture, which lights the game's materials beside its lamps */
const OFF = 1 / Math.PI
const FILL = 0.1

export class ContactMesh {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly pool: ContactPool
  private readonly buffer: THREE.InstancedInterleavedBuffer
  private readonly range = { start: 0, count: 0 }
  private readonly scene: THREE.Object3D
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null

  constructor(scene: THREE.Object3D, pool: ContactPool) {
    this.pool = pool
    this.scene = scene
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    this.buffer = new THREE.InstancedInterleavedBuffer(pool.data, STRIDE).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer
    // (ticks and pictures do not go in step: what is written stays marked until it has really gone to the card)
    ;(this.buffer as unknown as { onUploadCallback: () => void }).onUploadCallback = () => pool.sent()
    ;['aFrom', 'aGo', 'aKind'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)))
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'blow-contact', vertexShader: VERTEX, fragmentShader: FRAGMENT, ...OVER_AND_GLOW,
      uniforms: { uNow: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) }, uNoise: noiseUniform() },
      side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
    }))
    this.mesh.name = 'blow-contact'
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 3
    // (always in the scene and empty: its program is made behind the loading screen, and the card is asked for no draw)
    g.instanceCount = 0
    scene.add(this.mesh)
  }

  private light(): void {
    if (!this.sun?.parent || !this.sky?.parent) {
      this.sun = this.sky = null
      this.scene.traverse((o) => {
        const l = o as THREE.DirectionalLight
        // (a scene may have a second one behind the fighters: the sun is the stronger)
        if (l.isDirectionalLight && (!this.sun || l.intensity > this.sun.intensity)) this.sun = l
        else if ((o as THREE.HemisphereLight).isHemisphereLight) this.sky ??= o as THREE.HemisphereLight
      })
    }
    const c = this.mesh.material.uniforms.uLight.value as THREE.Color
    c.setScalar(FILL)
    const { sun, sky } = this
    // (what hangs in the air is lit from all sides: about half of the sun)
    if (sun?.visible) c.r += sun.color.r * sun.intensity * OFF * 0.55, c.g += sun.color.g * sun.intensity * OFF * 0.55, c.b += sun.color.b * sun.intensity * OFF * 0.55
    if (sky) c.r += sky.color.r * sky.intensity * OFF, c.g += sky.color.g * sky.intensity * OFF, c.b += sky.color.b * sky.intensity * OFF
  }

  /** After a blow was written, and after each step of the clock. */
  draw(struck: boolean): void {
    const { mesh, pool, buffer, range } = this
    mesh.geometry.instanceCount = pool.live ? PLACES : 0
    mesh.material.uniforms.uNow.value = pool.now
    if (struck) this.light()
    if (pool.to < pool.from) return
    range.start = pool.from * STRIDE
    range.count = (pool.to - pool.from + 1) * STRIDE
    buffer.updateRanges[0] = range
    buffer.updateRanges.length = 1
    buffer.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
