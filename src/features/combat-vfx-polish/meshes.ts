// What is drawn: one mesh for all sparks and ground marks, one for all trails. Two programs, no light, no texture of their
// own (the noise is the one the game's fire and wind share). Neither is drawn while it is empty.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { PLACES, STRIDE, type Pool } from './pool.ts'
import { MARK } from './rules.ts'
import { ROWS, makeStrip, type Trails } from './trails.ts'

const END = /* glsl */ `
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`

const BURST_VERTEX = /* glsl */ `
attribute vec4 aFrom;
attribute vec4 aGo;
attribute vec4 aKind;
uniform float uNow;
varying vec2 vP;
varying vec4 vHow; // age 0-1, kind, faction, chance
void main() {
  float t = uNow - aFrom.w;
  float age = t / max(aGo.w, 0.001);
  vP = position.xy;
  vHow = vec4(age, aKind.x, aKind.y, aKind.w);
  if (aGo.w <= 0.0 || age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (aKind.x < 0.5) {
    // a streak along the way it flies: slowed by the air, drawn down by its weight (stone falls, wind hardly)
    float drag = 5.0, slow = exp(-drag * t);
    float fall = aKind.y > 2.5 ? 1.0 : aKind.y > 1.5 ? 14.0 : 7.0;
    vec3 at = aFrom.xyz + aGo.xyz * (1.0 - slow) / drag - vec3(0.0, 0.5 * fall * t * t, 0.0);
    vec3 go = aGo.xyz * slow - vec3(0.0, fall * t, 0.0);
    vec4 eye = viewMatrix * vec4(at, 1.0);
    vec3 way = (viewMatrix * vec4(go, 0.0)).xyz;
    float len = clamp(length(go) * 0.05, 0.05, 0.5) * aKind.z;
    way /= max(length(way), 1e-4);
    vec3 side = cross(way, eye.xyz);
    side /= max(length(side), 1e-4);
    // (never thinner than about a pixel)
    float wide = max(0.016 * aKind.z * (1.0 - age * 0.7), -eye.z * 0.0011);
    eye.xyz += way * len * (position.y - 1.0) * 0.5 + side * wide * position.x;
    gl_Position = projectionMatrix * eye;
  } else {
    vec3 n = normalize(aGo.xyz);
    float turn = aKind.w * 6.2832;
    vec3 u = normalize(cross(n, vec3(sin(turn), 0.0, cos(turn))));
    vec3 v = cross(n, u);
    float grown = 1.0 - pow(1.0 - min(1.0, t / 0.16), 3.0);
    vec3 at = aFrom.xyz + n * 0.045 + (u * position.x + v * position.y) * aKind.z * mix(0.45, 1.0, grown);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
}`

const BURST_FRAGMENT = /* glsl */ `
uniform float uLit;
varying vec2 vP;
varying vec4 vHow;
${FLOW_GLSL}
void main() {
  float age = vHow.x, f = vHow.z, sd = vHow.w;
  float a, cover;
  vec3 c;
  if (vHow.y < 0.5) {
    // a spark: a hard bright head, a tail that thins out
    // (held within its edges: multisampling reads a little past them, and one root of less than nothing blacks out the bloom)
    float along = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
    float w = abs(vP.x) / max(0.08, sqrt(along));
    a = (1.0 - smoothstep(0.55, 1.0, w)) * along * (1.0 - age * age);
    float hot = clamp((1.0 - w * 0.6) * along * (1.25 - age), 0.0, 1.0);
    if (f < 0.5) { c = ebFire(0.45 + 0.55 * hot); cover = 0.35; }
    else if (f < 1.5) { c = mix(vec3(0.12, 0.55, 0.95), vec3(1.15, 1.35, 1.45), hot) * mix(uLit, 1.0, 0.5); cover = 0.7; }
    else if (f < 2.5) { c = mix(vec3(0.34, 0.23, 0.13) * uLit, vec3(1.5, 1.05, 0.5), hot * hot); cover = 0.85; }
    else { c = mix(vec3(0.55, 0.8, 0.72), vec3(1.15, 1.3, 1.22), hot) * mix(uLit, 1.0, 0.4); cover = 0.5; }
  } else {
    float r = length(vP);
    if (r > 1.0) discard;
    float ang = atan(vP.y, vP.x + 1e-5);
    vec4 n = ebNoise(vP * 0.21 + sd);
    vec4 fine = ebNoise(vP * 0.63 + sd * 3.0);
    float seen = 1.0 - smoothstep(${MARK.hold.toFixed(2)}, 1.0, age);
    if (f < 0.5) {
      // Flame: soot with a ragged edge, coals in it that go out first
      float soot = (1.0 - smoothstep(0.38, 0.9, r + (n.r - 0.5) * 0.7)) * (1.0 - smoothstep(0.72, 1.0, r));
      float coal = smoothstep(0.56, 0.72, fine.r) * (1.0 - smoothstep(0.2, 0.8, r)) * exp(-age * 4.5);
      c = mix(vec3(0.02, 0.015, 0.012), ebFire(0.35 + 0.5 * coal), coal);
      a = max(soot * 0.72, coal) * seen;
      cover = 1.0 - coal * 0.6;
    } else if (f < 1.5) {
      // Tide: frost that has shot outward in needles
      float q = ang * 3.50141 + sd * 40.0 + (n.r - 0.5) * 1.2; // (22 needles in the round)
      float point = 1.0 - abs(fract(q) * 2.0 - 1.0);
      float edge = 0.34 + (0.36 + 0.26 * sin(mod(floor(q), 22.0) * 2.4)) * point * point + (fine.r - 0.5) * 0.1;
      float body = 1.0 - smoothstep(edge - 0.05, edge, r);
      float vein = smoothstep(0.8, 0.97, point) + smoothstep(0.64, 0.7, fine.g) * 0.5;
      c = mix(vec3(0.16, 0.5, 0.85), vec3(0.85, 1.15, 1.35), clamp(vein, 0.0, 1.0)) * uLit;
      a = body * (0.42 + 0.45 * clamp(vein, 0.0, 1.0)) * seen;
      cover = 0.95;
    } else if (f < 2.5) {
      // Stone: cracks out from the blow, and a low ring of dust that runs off
      float turn = ang * 3.5 + sd * 30.0 + (n.r - 0.5) * 4.0 + r * 1.5;
      float crack = (1.0 - smoothstep(0.02, 0.05 + 0.04 * (1.0 - r), abs(sin(turn)) * r)) * (1.0 - smoothstep(0.55, 0.95, r + (fine.r - 0.5) * 0.3));
      float ring = 0.3 + 0.6 * (1.0 - pow(1.0 - min(1.0, age * 2.2), 2.0));
      float dust = (1.0 - smoothstep(0.0, 0.26, abs(r - ring))) * smoothstep(0.35, 0.65, n.r) * (1.0 - smoothstep(0.1, 0.6, age));
      c = mix(vec3(0.5, 0.41, 0.3) * uLit, vec3(0.03, 0.022, 0.016), clamp(crack * 1.4, 0.0, 1.0));
      a = max(crack * 0.85 * seen, dust * 0.5);
      cover = 1.0;
    } else {
      // Gale: dust swept round in long strokes, turning as it settles
      float curl = ang * 2.0 + r * 7.0 - 5.0 * (1.0 - exp(-age * 3.0)) + sd * 20.0;
      float stroke = smoothstep(0.35, 0.95, sin(curl) * 0.5 + 0.5 + (fine.r - 0.5) * 0.5);
      a = stroke * smoothstep(0.12, 0.4, r) * (1.0 - smoothstep(0.65, 1.0, r)) * 0.5 * seen;
      c = vec3(0.86, 0.84, 0.7) * uLit;
      cover = 0.9;
    }
  }
  if (a < 0.004) discard;
${END}`

const TRAIL_VERTEX = /* glsl */ `
attribute vec4 aWay;
attribute vec4 aLook;
varying vec4 vLook;
void main() {
  vLook = aLook;
  vec4 v = viewMatrix * vec4(position, 1.0);
  // broadside to the eye, whichever way the limb went
  vec3 side = cross((viewMatrix * vec4(aWay.xyz, 0.0)).xyz, v.xyz);
  v.xyz += side / max(length(side), 1e-5) * aWay.w;
  gl_Position = projectionMatrix * v;
}`

const TRAIL_FRAGMENT = /* glsl */ `
uniform float uLit;
uniform float uNow;
varying vec4 vLook; // age 0-1, across -1..1, alpha, faction
${FLOW_GLSL}
void main() {
  float u = clamp(vLook.x, 0.0, 1.0), off = min(1.0, abs(vLook.y)), f = vLook.w;
  // a clean edge at any distance, a thin bright thread down the middle
  float edge = 1.0 - smoothstep(1.0 - clamp(fwidth(vLook.y) * 1.5, 0.001, 0.5), 1.0, off);
  float thread = (1.0 - smoothstep(0.12, 0.34, off)) * (1.0 - u);
  float n = ebNoise(vec2(u * 0.6 - uNow * 0.9, vLook.y * 0.16 + f * 0.23)).r;
  float torn = smoothstep(0.0, 0.2, n + 0.55 - u * 0.8 - off * 0.35);
  vec3 c;
  float cover;
  if (f < 0.5) { c = ebFire(clamp(0.72 - u * 0.4 - off * 0.25 + thread * 0.4, 0.0, 1.0)); cover = 0.5; }
  else if (f < 1.5) { c = mix(vec3(0.04, 0.3, 0.6), vec3(1.0, 1.2, 1.3), max(thread, smoothstep(0.7, 0.95, off) * 0.6)) * uLit; cover = 0.8; }
  else if (f < 2.5) { c = mix(mix(vec3(0.16, 0.11, 0.07), vec3(0.44, 0.32, 0.2), n), vec3(1.1, 0.95, 0.7), thread) * uLit; cover = 0.9; }
  else { c = mix(vec3(0.5, 0.72, 0.66), vec3(1.1, 1.22, 1.16), thread) * uLit; torn *= 0.35 + 0.65 * max(thread, smoothstep(0.45, 0.62, n)); cover = 0.55; }
  float a = max(torn * 0.8, thread) * edge * clamp(vLook.z, 0.0, 1.0);
  if (a < 0.004) discard;
${END}`

function meshOf(name: string, g: THREE.BufferGeometry, m: THREE.ShaderMaterialParameters, order: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name, side: THREE.DoubleSide, ...OVER_AND_GLOW, ...m }))
  mesh.name = name
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = order
  // (in the scene from the start: `renderer.compile` takes hidden meshes too, so nothing is compiled at the first blow)
  mesh.visible = false
  return mesh
}

export class Pictures {
  readonly bursts: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly ribbons: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly buffer: THREE.InstancedInterleavedBuffer
  private readonly strip = makeStrip()
  private readonly attributes: readonly THREE.BufferAttribute[]
  private readonly ranges = [0, 1, 2].map(() => ({ start: 0, count: 0 }))
  private readonly lit = { value: 1 }
  private readonly time = { value: 0 }

  constructor(scene: THREE.Scene, pool: Pool) {
    const quad = new THREE.InstancedBufferGeometry()
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    quad.setIndex([0, 1, 2, 0, 2, 3])
    this.buffer = new THREE.InstancedInterleavedBuffer(pool.data, STRIDE).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer
    ;['aFrom', 'aGo', 'aKind'].forEach((n, i) => quad.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)))
    quad.instanceCount = PLACES
    this.bursts = meshOf('combat-vfx-bursts', quad, {
      vertexShader: BURST_VERTEX, fragmentShader: BURST_FRAGMENT, uniforms: { uNow: { value: 0 }, uLit: this.lit, uNoise: noiseUniform() },
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    }, 3)

    const { place, way, look } = this.strip
    const g = new THREE.BufferGeometry()
    this.attributes = [new THREE.BufferAttribute(place, 3), new THREE.BufferAttribute(way, 4), new THREE.BufferAttribute(look, 4)]
    ;['position', 'aWay', 'aLook'].forEach((n, i) => g.setAttribute(n, this.attributes[i].setUsage(THREE.DynamicDrawUsage)))
    const index = new Uint16Array((ROWS - 1) * 6)
    for (let i = 0; i < ROWS - 1; i++) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6)
    g.setIndex(new THREE.BufferAttribute(index, 1))
    g.setDrawRange(0, 0)
    this.ribbons = meshOf('combat-vfx-trails', g, {
      vertexShader: TRAIL_VERTEX, fragmentShader: TRAIL_FRAGMENT, uniforms: { uNow: this.time, uLit: this.lit, uNoise: noiseUniform() },
    }, 7)
    scene.add(this.bursts, this.ribbons)
  }

  /** How bright the day is, 0-1: dust, frost and wind are no brighter than it. */
  set daylight(v: number) {
    this.lit.value = v
  }

  draw(pool: Pool, trails: Trails, dt: number): void {
    this.bursts.visible = pool.live
    if (pool.live) {
      this.bursts.material.uniforms.uNow.value = pool.now
      if (pool.to >= pool.from) {
        this.buffer.clearUpdateRanges()
        this.buffer.addUpdateRange(pool.from * STRIDE, (pool.to - pool.from + 1) * STRIDE)
        this.buffer.needsUpdate = true
        pool.from = PLACES
        pool.to = -1
      }
    }
    const rows = trails.write(this.strip)
    this.ribbons.visible = rows > 0
    if (!rows) return
    this.time.value = (this.time.value + dt) % 200
    this.ribbons.geometry.setDrawRange(0, (rows - 1) * 6)
    for (let i = 0; i < this.attributes.length; i++) {
      const a = this.attributes[i]
      // (three.js would make a new range each frame: one an attribute does)
      this.ranges[i].count = rows * 2 * a.itemSize
      this.ranges[i].start = 0
      a.updateRanges[0] = this.ranges[i]
      a.updateRanges.length = 1
      a.needsUpdate = true
    }
  }

  hide(): void {
    this.bursts.visible = this.ribbons.visible = false
  }

  dispose(): void {
    for (const m of [this.bursts, this.ribbons]) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
