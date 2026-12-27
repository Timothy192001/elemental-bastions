// What is drawn: one mesh for all sparks and rings, one for all ribbons. Two programs, no light, no texture of their own (the
// noise is the one the game's fire and wind share). Neither is drawn while it is empty.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { PLACES, STRIDE, type Pool } from './pool.ts'
import { ROWS, makeStrip, type Ribbons } from './ribbons.ts'
import { RING } from './rules.ts'

/** (What a fragment works out is held within its bounds: multisampling reads a little past an edge, and one pixel that is
 *  less than nothing or far too bright blacks out or whitens the bloom round it.) */
const END = /* glsl */ `
  if (a < 0.004) discard;
  gl_FragColor = vec4(clamp(c, 0.0, 4.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`

const BURST_VERTEX = /* glsl */ `
attribute vec4 aFrom;
attribute vec4 aGo;
attribute vec4 aKind;
uniform float uNow;
uniform float uCalm;
varying vec2 vP;
varying vec4 vHow; // age 0-1, kind, faction, chance
varying float vRun; // how far a ring has run, 0-1
void main() {
  float t = uNow - aFrom.w;
  float age = t / max(aGo.w, 0.001);
  vP = position.xy;
  vHow = vec4(age, aKind.x, aKind.y, aKind.w);
  vRun = 1.0;
  if (aGo.w <= 0.0 || age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (aKind.x < 0.5) {
    // a needle along the way it flies: slowed by the air, drawn down by its weight (stone falls, wind hardly)
    float drag = 5.0, slow = exp(-drag * t);
    float fall = aKind.y > 2.5 ? 0.6 : aKind.y > 1.5 ? 15.0 : 7.0;
    vec3 at = aFrom.xyz + aGo.xyz * (1.0 - slow) / drag - vec3(0.0, 0.5 * fall * t * t, 0.0);
    vec3 go = aGo.xyz * slow - vec3(0.0, fall * t, 0.0);
    vec4 eye = viewMatrix * vec4(at, 1.0);
    vec3 way = (viewMatrix * vec4(go, 0.0)).xyz;
    float stone = 1.0 - step(0.5, abs(aKind.y - 2.0));
    float len = clamp(length(go) * 0.08, 0.07, 0.75) * aKind.z * mix(1.0, 0.5, stone);
    way /= max(length(way), 1e-4);
    vec3 side = cross(way, eye.xyz);
    side /= max(length(side), 1e-4);
    // (never thinner than about a pixel)
    float wide = max(mix(0.018, 0.03, stone) * aKind.z * (1.0 - age * 0.6), -eye.z * 0.0011);
    eye.xyz += way * len * (position.y - 1.0) * 0.5 + side * wide * position.x;
    gl_Position = projectionMatrix * eye;
  } else {
    // a ring lies on the slope and runs outward (with Reduce Motion it is there whole, and only fades)
    vec3 n = normalize(aGo.xyz);
    float turn = aKind.w * 6.2832;
    vec3 u = normalize(cross(n, vec3(sin(turn), 0.0, cos(turn))));
    vec3 v = cross(n, u);
    vRun = max(uCalm, 1.0 - pow(1.0 - min(1.0, t / 0.32), 3.0));
    vec3 at = aFrom.xyz + n * 0.045 + (u * position.x + v * position.y) * aKind.z;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
}`

const BURST_FRAGMENT = /* glsl */ `
uniform float uLit;
uniform float uCalm;
varying vec2 vP;
varying vec4 vHow;
varying float vRun;
${FLOW_GLSL}
void main() {
  float age = clamp(vHow.x, 0.0, 1.0), f = vHow.z, sd = vHow.w;
  float a, cover;
  vec3 c;
  if (vHow.y < 0.5) {
    float along = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0), off = min(1.0, abs(vP.x));
    bool stone = f > 1.5 && f < 2.5;
    // a hard head and a tail drawn out to a point (stone: a chip with corners)
    float half_ = stone ? 1.0 - 0.55 * abs(along * 2.0 - 1.0) : min(1.0, along * 1.25) * (along > 0.86 ? (1.0 - along) / 0.14 : 1.0);
    a = 1.0 - smoothstep(half_ - 0.22, half_ + 0.02, off);
    a *= (stone ? 1.0 : 0.25 + 0.75 * along) * (1.0 - age * age);
    float hot = clamp((1.0 - off * 0.7) * along * (1.3 - age), 0.0, 1.0);
    if (f < 0.5) { c = ebFire(0.5 + 0.5 * hot); cover = 0.3; }
    else if (f < 1.5) { c = mix(vec3(0.05, 0.5, 0.75), vec3(1.2, 1.4, 1.45), hot) * mix(uLit, 1.0, 0.5); cover = 0.7; }
    else if (f < 2.5) { c = mix(vec3(0.3, 0.24, 0.13) * uLit, vec3(1.45, 1.1, 0.55), hot * hot * (1.0 - age)); cover = 0.95; }
    else { c = mix(vec3(0.5, 0.74, 0.95), vec3(1.2, 1.28, 1.32), hot) * mix(uLit, 1.0, 0.4); cover = 0.45; }
  } else {
    float r = length(vP);
    if (r > 1.0) discard;
    float ang = atan(vP.y, vP.x + 1e-5);
    vec4 n = ebNoise(vP * 0.23 + sd);
    vec4 fine = ebNoise(vP * 0.7 + sd * 3.0);
    float seen = 1.0 - smoothstep(${RING.hold.toFixed(2)}, 1.0, age);
    // the front: a thin line that runs out and is gone, and what it leaves lies only where it has been
    float at = mix(0.25, 0.9, vRun);
    float front = (1.0 - smoothstep(0.015, 0.05, abs(r - at + (n.r - 0.5) * 0.05))) * (1.0 - smoothstep(0.12, 0.3, age)) * (1.0 - uCalm);
    float been = 1.0 - smoothstep(at - 0.08, at + 0.02, r);
    // the ring itself: clear in the middle, ragged at the rim
    float band = smoothstep(0.3, 0.62, r + (n.r - 0.5) * 0.3) * (1.0 - smoothstep(0.76, 0.96, r + (fine.r - 0.5) * 0.22));
    if (f < 0.5) {
      // Flame: a scorched band, coals along it that go out first
      float coal = smoothstep(0.6, 0.74, fine.r) * band * exp(-age * 5.0);
      c = mix(vec3(0.02, 0.015, 0.012), ebFire(0.5 + 0.4 * coal), max(coal, front));
      a = max(max(band * 0.55, coal) * seen * been, front * 0.9);
      cover = 1.0 - 0.7 * max(coal, front);
    } else if (f < 1.5) {
      // Tide: frost grown outward in needles
      float q = ang * 4.13803 + sd * 40.0 + (n.r - 0.5) * 1.4; // (26 needles in the round)
      float point = 1.0 - abs(fract(q) * 2.0 - 1.0);
      float reach = 0.55 + 0.38 * point * (0.6 + 0.4 * sin(mod(floor(q), 26.0) * 2.4));
      float frost = smoothstep(0.24, 0.5, r) * (1.0 - smoothstep(reach - 0.04, reach, r));
      float vein = clamp(smoothstep(0.78, 0.97, point) + smoothstep(0.64, 0.7, fine.g) * 0.4, 0.0, 1.0);
      c = mix(vec3(0.3, 0.62, 0.8), vec3(0.95, 1.18, 1.25), max(vein, front)) * uLit;
      a = max(frost * (0.28 + 0.42 * vein) * seen * been, front * 0.8);
      cover = 0.9;
    } else if (f < 2.5) {
      // Stone: sand thrown into a ring, short cracks under it
      float crack = (1.0 - smoothstep(0.012, 0.045, abs(sin(ang * 3.5 + sd * 30.0 + (n.r - 0.5) * 4.0)) * r)) * (1.0 - smoothstep(0.4, 0.72, r)) * smoothstep(0.05, 0.16, r);
      c = mix(vec3(0.6, 0.48, 0.32) * uLit * (0.75 + 0.5 * fine.r), vec3(0.03, 0.024, 0.017), crack * (1.0 - front));
      a = max(max(band * 0.42 * smoothstep(0.3, 0.6, n.g), crack * 0.7) * seen * been, front * 0.65);
      cover = 1.0;
    } else {
      // Gale: dust swept round in long thin strokes
      float curl = ang * 2.0 + r * 8.0 - (1.0 - uCalm) * 4.0 * (1.0 - exp(-age * 3.0)) + sd * 20.0;
      float stroke = smoothstep(0.62, 0.95, sin(curl) * 0.5 + 0.5 + (fine.r - 0.5) * 0.35);
      c = mix(vec3(0.84, 0.82, 0.72), vec3(1.0, 1.1, 1.18), front) * uLit;
      a = max(stroke * band * 0.45 * seen * been, front * 0.6);
      cover = 0.85;
    }
  }
${END}`

const RIBBON_VERTEX = /* glsl */ `
attribute vec4 aWay;
attribute vec4 aLook;
varying vec4 vLook;
void main() {
  vLook = aLook;
  vec4 v = viewMatrix * vec4(position, 1.0);
  // broadside to the eye, whichever way it went, and never thinner than about a pixel
  vec3 side = cross((viewMatrix * vec4(aWay.xyz, 0.0)).xyz, v.xyz);
  float wide = aWay.w == 0.0 ? 0.0 : sign(aWay.w) * max(abs(aWay.w), -v.z * 0.0009);
  v.xyz += side / max(length(side), 1e-5) * wide;
  gl_Position = projectionMatrix * v;
}`

const RIBBON_FRAGMENT = /* glsl */ `
uniform float uLit;
uniform float uTime;
varying vec4 vLook; // age 0-1, across -1..1, alpha, faction
${FLOW_GLSL}
void main() {
  float u = clamp(vLook.x, 0.0, 1.0), v = clamp(vLook.y, -1.0, 1.0), off = abs(v), f = vLook.w;
  // clean lines at any distance: every edge below is one pixel soft
  float px = clamp(fwidth(vLook.y) * 1.2, 0.002, 0.5);
  float edge = 1.0 - smoothstep(1.0 - px, 1.0, off);
  float core = 1.0 - smoothstep(0.15, 0.15 + px, off);
  float n = ebNoise(vec2(u * 0.55 - uTime * 0.9, v * 0.15 + f * 0.23)).r;
  float a, cover;
  vec3 c;
  if (f < 0.5) {
    // Flame: a white-hot line in tongues that burn away from the edges
    float body = smoothstep(0.0, 0.07, n + 0.52 - u * 0.95 - off * 0.42);
    core *= 1.0 - u;
    c = ebFire(clamp(0.78 - u * 0.5 - off * 0.22 + core * 0.4, 0.0, 1.0));
    a = max(body * 0.9, core);
    cover = 0.5;
  } else if (f < 1.5) {
    // Tide: clear teal between two rims of foam that break up toward the tail
    float rim = smoothstep(0.74 - px, 0.74, off) * smoothstep(0.0, 0.1, n + 0.45 - u * 0.8);
    float light = max(rim, core * (1.0 - u) * 0.8);
    c = mix(vec3(0.03, 0.36, 0.5), vec3(1.05, 1.25, 1.28), light) * uLit;
    a = max(light, 0.5 * (1.0 - u));
    cover = 0.85;
  } else if (f < 2.5) {
    // Stone: a band of sand broken into slabs, a bright line where it was struck
    vec2 slab = vec2(u * 9.0, v * 1.5 + 8.0);
    slab.x += 0.5 * mod(floor(slab.y), 2.0);
    vec2 in_ = fract(slab);
    float gone = fract(sin(dot(floor(slab), vec2(12.99, 78.23))) * 4375.5);
    float chip = step(u * 1.15, gone + 0.12) * step(0.08, in_.x) * step(0.1, in_.y);
    core *= 0.8 * (1.0 - smoothstep(0.1, 0.55, u));
    c = mix(mix(vec3(0.13, 0.09, 0.05), vec3(0.5, 0.35, 0.18), gone * 0.7 + n * 0.3), vec3(0.9, 0.62, 0.32), core) * uLit;
    a = max(chip * 0.9, core);
    cover = 0.95;
  } else {
    // Gale: three thin lines with hardly anything between them
    float line = 1.0 - smoothstep(0.1, 0.1 + px, abs(off - 0.72));
    float light = max(core, line * smoothstep(0.0, 0.12, n + 0.35 - u * 0.7));
    c = mix(vec3(0.42, 0.68, 0.92), vec3(1.12, 1.2, 1.24), light) * uLit;
    a = max(light * (1.0 - u * 0.6), 0.14 * (1.0 - u));
    cover = 0.6;
  }
  a *= edge * clamp(vLook.z, 0.0, 1.0);
${END}`

type Draw = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

function meshOf(name: string, g: THREE.BufferGeometry, m: THREE.ShaderMaterialParameters, order: number): Draw {
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name, side: THREE.DoubleSide, forceSinglePass: true, ...OVER_AND_GLOW, ...m }))
  mesh.name = name
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = order
  // (in the scene from the start: `renderer.compile` takes hidden meshes too, so nothing is compiled at the first blow)
  mesh.visible = false
  return mesh
}

export class Pictures {
  readonly bursts: Draw
  readonly ribbons: Draw
  /** How bright the day is, 0-1: sand, frost and wind are no brighter than it. */
  readonly lit = { value: 1 }
  /** 1 with Reduce Motion: rings do not run and dust does not turn. */
  readonly calm = { value: 0 }
  private readonly time = { value: 0 }
  private readonly now = { value: 0 }
  private readonly buffer: THREE.InstancedInterleavedBuffer
  private readonly strip = makeStrip()
  private readonly attributes: readonly THREE.BufferAttribute[]
  /** what goes to the card of each buffer: made once (three.js's own way makes one a frame each) */
  private readonly ranges = [0, 1, 2, 3].map(() => ({ start: 0, count: 0 }))

  constructor(scene: THREE.Scene, pool: Pool) {
    const quad = new THREE.InstancedBufferGeometry()
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    quad.setIndex([0, 1, 2, 0, 2, 3])
    this.buffer = new THREE.InstancedInterleavedBuffer(pool.data, STRIDE).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer
    ;['aFrom', 'aGo', 'aKind'].forEach((n, i) => quad.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)))
    quad.instanceCount = PLACES
    this.bursts = meshOf('combat-trails-bursts', quad, {
      vertexShader: BURST_VERTEX, fragmentShader: BURST_FRAGMENT, uniforms: { uNow: this.now, uCalm: this.calm, uLit: this.lit, uNoise: noiseUniform() },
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
    this.ribbons = meshOf('combat-trails-ribbons', g, {
      vertexShader: RIBBON_VERTEX, fragmentShader: RIBBON_FRAGMENT, uniforms: { uTime: this.time, uLit: this.lit, uNoise: noiseUniform() },
    }, 7)
    scene.add(this.bursts, this.ribbons)
  }

  /** Has the card take `count` numbers from `start` on of one buffer, without making anything. */
  private send(a: THREE.BufferAttribute | THREE.InstancedInterleavedBuffer, i: number, start: number, count: number): void {
    const range = this.ranges[i]
    range.start = start
    range.count = count
    a.updateRanges[0] = range
    a.updateRanges.length = 1
    a.needsUpdate = true
  }

  drawBursts(pool: Pool): void {
    this.bursts.visible = pool.live
    if (!pool.live) return
    this.now.value = pool.now
    if (pool.to < pool.from) return
    this.send(this.buffer, 3, pool.from * STRIDE, (pool.to - pool.from + 1) * STRIDE)
    pool.from = PLACES
    pool.to = -1
  }

  drawRibbons(ribbons: Ribbons, dt: number): void {
    const rows = ribbons.write(this.strip)
    this.ribbons.visible = rows > 0
    if (!rows) return
    this.time.value = (this.time.value + dt) % 200
    this.ribbons.geometry.setDrawRange(0, (rows - 1) * 6)
    for (let i = 0; i < 3; i++) this.send(this.attributes[i], i, 0, rows * 2 * this.attributes[i].itemSize)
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
