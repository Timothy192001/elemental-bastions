// The two draws. Everything else in a fight glows, and a glow adds nothing to ground that is nearly white already. These
// two cover what is behind them instead: a dark rim, a full colour inside it, a hard edge. They are drawn before the glows, which
// then lie on something they show against. Two programs, no light, no texture of their own.
import * as THREE from 'three'
import { FLOW_GLSL, noiseUniform } from '../../game/element-glsl.ts'
import { PLACES, STRIDE, type Pool } from '../combat-trails-sparks/pool.ts'
import { ROWS, makeStrip, type Ribbons } from '../combat-trails-sparks/ribbons.ts'
import { RING } from '../combat-trails-sparks/rules.ts'
import { INK } from './rules.ts'

/** Faction colours in linear light. `rim` stands dark against pale stone, `full` is what the eye takes the element from,
 *  `keen` is the bright heart of a spark or a needle of frost. */
const COLOURS = /* glsl */ `
uniform float uDay;
vec3 rimOf(float f) { return f < 0.5 ? vec3(0.085, 0.008, 0.002) : f < 1.5 ? vec3(0.002, 0.026, 0.085) : f < 2.5 ? vec3(0.034, 0.02, 0.01) : vec3(0.003, 0.055, 0.05); }
vec3 fullOf(float f) { return f < 0.5 ? vec3(0.9, 0.1, 0.006) : f < 1.5 ? vec3(0.006, 0.2, 0.52) : f < 2.5 ? vec3(0.27, 0.145, 0.055) : vec3(0.02, 0.3, 0.25); }
vec3 keenOf(float f) { return f < 0.5 ? vec3(1.9, 0.72, 0.08) : f < 1.5 ? vec3(0.62, 1.15, 1.35) : f < 2.5 ? vec3(0.95, 0.66, 0.34) : vec3(0.72, 1.28, 1.08); }
// (flame shines by itself, the rest is no brighter than the day)
vec3 litOf(float f, vec3 c) { return c * (f < 0.5 ? 1.0 : mix(0.4, 1.0, uDay)); }
float inkOf() { return mix(${INK.night.toFixed(2)}, 1.0, uDay); }
`

const END = /* glsl */ `
  if (a < 0.004) discard;
  gl_FragColor = vec4(clamp(c, 0.0, 4.0), clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const PIECE_VERTEX = /* glsl */ `
attribute vec4 aFrom; // place, born
attribute vec4 aGo; // speed (a mark: the ground's normal), life
attribute vec4 aKind; // 0 spark / 1 mark, faction, size, chance
uniform float uNow;
uniform float uCalm;
varying vec2 vP;
varying vec4 vHow; // age 0-1, kind, faction, chance
varying float vRun;
void main() {
  float t = uNow - aFrom.w;
  float age = t / max(aGo.w, 0.001);
  vP = position.xy;
  vHow = vec4(age, aKind.x, aKind.y, aKind.w);
  vRun = 1.0;
  if (aGo.w <= 0.0 || age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (aKind.x < 0.5) {
    float drag = 5.0, slow = exp(-drag * t);
    float fall = aKind.y > 2.5 ? 0.6 : aKind.y > 1.5 ? 15.0 : 7.0;
    vec3 at = aFrom.xyz + aGo.xyz * (1.0 - slow) / drag - vec3(0.0, 0.5 * fall * t * t, 0.0);
    vec3 go = aGo.xyz * slow - vec3(0.0, fall * t, 0.0);
    vec4 eye = viewMatrix * vec4(at, 1.0);
    vec3 way = (viewMatrix * vec4(go, 0.0)).xyz;
    float stone = 1.0 - step(0.5, abs(aKind.y - 2.0));
    float len = clamp(length(go) * 0.075, 0.12, 0.7) * aKind.z * mix(1.0, 0.45, stone);
    way /= max(length(way), 1e-4);
    vec3 side = cross(way, eye.xyz);
    side /= max(length(side), 1e-4);
    // (its rim is never thinner than about a pixel, or a phone shows a pale scratch)
    float wide = max(mix(0.05, 0.085, stone) * aKind.z * (1.0 - age * 0.5), -eye.z * 0.0042);
    eye.xyz += way * len * (position.y - 1.0) * 0.5 + side * wide * position.x;
    gl_Position = projectionMatrix * eye;
  } else {
    vec3 n = normalize(aGo.xyz);
    float turn = aKind.w * 6.2832;
    vec3 u = normalize(cross(n, vec3(sin(turn), 0.0, cos(turn))));
    vec3 v = cross(n, u);
    // (with Reduce Motion it is there whole, and only fades)
    vRun = max(uCalm, 1.0 - pow(1.0 - min(1.0, t / 0.16), 3.0));
    gl_Position = projectionMatrix * viewMatrix * vec4(aFrom.xyz + n * 0.05 + (u * position.x + v * position.y) * aKind.z, 1.0);
  }
}`

const PIECE_FRAGMENT = /* glsl */ `
uniform float uCalm;
varying vec2 vP;
varying vec4 vHow;
varying float vRun;
${COLOURS}
${FLOW_GLSL}
void main() {
  float age = clamp(vHow.x, 0.0, 1.0), f = vHow.z, sd = vHow.w;
  float a;
  vec3 c;
  if (vHow.y < 0.5) {
    float along = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0), off = min(1.0, abs(vP.x));
    bool stone = f > 1.5 && f < 2.5;
    // a chip with corners, or a needle with a hard head and a drawn out tail
    float shape = stone ? 1.0 - 0.6 * abs(along * 2.0 - 1.0) : min(1.0, along * 1.4) * (along > 0.84 ? (1.0 - along) / 0.16 : 1.0);
    float px = clamp(fwidth(vP.x) * 1.1, 0.01, 0.5);
    a = 1.0 - smoothstep(shape - px, shape, off);
    float heart = 1.0 - smoothstep(shape * 0.62 - px, shape * 0.62, off);
    // (the rim is ink: weaker at night. The heart is there day and night)
    c = mix(rimOf(f), litOf(f, mix(fullOf(f), keenOf(f), smoothstep(0.1, 0.7, along) * (1.0 - age * age))), heart);
    a *= mix(inkOf() * 0.92, 1.0, heart) * (1.0 - age * age * age);
  } else {
    float r = length(vP);
    if (r > 1.0) discard;
    float ang = atan(vP.y, vP.x + 1e-5);
    vec4 n = ebNoise(vP * 0.23 + sd);
    vec4 fine = ebNoise(vP * 0.7 + sd * 3.0);
    float px = clamp(fwidth(r) * 1.2, 0.004, 0.2);
    float seen = 1.0 - smoothstep(${RING.hold.toFixed(2)}, 1.0, age);
    float at = mix(0.3, 1.0, vRun);
    float q = r / at; // (it opens from the middle, with all that is in it)
    float dark = 0.0, light = 0.0;
    if (f < 0.5) {
      // Flame: a star of soot with a hard ragged edge, and embers in its cracks that go out first
      vec2 out_ = vP / max(r, 1e-3);
      float reach = 0.42 + 0.34 * ebNoise(out_ * 0.17 + sd * 5.0).r + 0.3 * ebNoise(out_ * 0.6 + sd * 9.0).g - 0.1 * fine.r;
      dark = (1.0 - smoothstep(reach - 0.05 - px, reach, q)) * (0.6 + 0.4 * smoothstep(0.1, 0.45, q));
      // (beads along the cracks, not whole lines: dull red at their edges)
      float bead = smoothstep(0.84, 0.97, fine.b) * smoothstep(0.42, 0.62, fine.a);
      light = bead * dark * smoothstep(0.1, 0.3, q) * exp(-age * 4.0);
      c = mix(vec3(0.016, 0.01, 0.008) * (0.7 + 1.6 * n.g), mix(fullOf(f), keenOf(f), light), smoothstep(0.0, 0.35, light));
      a = max(dark * 0.86 * inkOf(), light);
    } else if (f < 1.5) {
      // Tide: a plate of deep blue ice; white needles on it, each with its dark edge
      float turn = ang * 2.228 + sd * 40.0 + (n.r - 0.5) * 0.9; // (14 needles in the round)
      float point = 1.0 - abs(fract(turn) * 2.0 - 1.0);
      float reach = 0.5 + 0.46 * point * (0.72 + 0.28 * sin(mod(floor(turn), 14.0) * 2.4));
      dark = 1.0 - smoothstep(reach - 0.02 - px, reach, q);
      float edge = smoothstep(reach - 0.15, reach - 0.04, q);
      float vein = smoothstep(0.7 - px, 0.8, point) * smoothstep(0.1, 0.22, q);
      light = max(vein, smoothstep(0.66, 0.74, fine.b) * 0.7) * (1.0 - edge);
      c = litOf(f, mix(mix(fullOf(f), rimOf(f), edge), keenOf(f), light));
      a = dark * mix(mix(0.58, 0.85, edge) * inkOf(), 0.96, light);
    } else if (f < 2.5) {
      // Stone: ground struck in: seven cracks with a sunlit lip on one side, chips round a sunken middle
      float turn = ang * 1.1141 + sd * 30.0 + (n.r - 0.5) * 0.7 + (fine.r - 0.5) * 0.16;
      float off = (fract(turn) - 0.5) * r * 5.6;
      float thick = 0.085 * (1.0 - smoothstep(0.35, 0.94, q));
      float crack = (1.0 - smoothstep(thick, thick + px * 1.5, abs(off))) * step(0.001, thick) * step(q, 0.94);
      float lip = (1.0 - smoothstep(thick * 0.7, thick * 0.7 + px * 1.5, abs(off - thick * 1.6))) * step(0.001, thick) * step(q, 0.9);
      float bowl = 1.0 - smoothstep(0.16, 0.34 + 0.12 * n.g, q);
      float ring = (1.0 - smoothstep(0.02, 0.05 + px, abs(q - 0.48 - (fine.r - 0.5) * 0.18))) * step(0.42, n.g);
      dark = max(crack, max(bowl * 0.7, ring * 0.85));
      light = lip * (1.0 - crack);
      c = litOf(f, mix(rimOf(f), keenOf(f), light));
      a = max(dark * 0.9 * inkOf(), light * 0.8);
    } else {
      // Gale: ground swept in long curved strokes, each a dark one and a pale one side by side
      float curl = ang * 3.0 + q * 6.5 - (1.0 - uCalm) * 3.0 * (1.0 - exp(-age * 3.0)) + sd * 20.0;
      float wave = sin(curl) + (fine.r - 0.5) * 0.7;
      float band = smoothstep(0.2, 0.42, q) * (1.0 - smoothstep(0.72, 0.98, q + (n.r - 0.5) * 0.3));
      dark = smoothstep(0.5, 0.62 + px, wave) * band;
      light = smoothstep(0.5, 0.62 + px, -wave) * band;
      c = litOf(f, mix(mix(rimOf(f), fullOf(f), 0.35), keenOf(f), light));
      a = max(dark * 0.78 * inkOf(), light * 0.62);
    }
    a *= seen;
  }
${END}`

const TRAIL_VERTEX = /* glsl */ `
attribute vec4 aWay;
attribute vec4 aLook;
varying vec4 vLook;
void main() {
  vLook = aLook;
  vec4 v = viewMatrix * vec4(position, 1.0);
  vec3 side = cross((viewMatrix * vec4(aWay.xyz, 0.0)).xyz, v.xyz);
  // wider than the ribbon that glows on it, by a rim that is still there far off; drawn to a point with it
  float half_ = abs(aWay.w);
  float front = sqrt(clamp(aLook.x * 9.0, 0.0, 1.0)); // (round where it meets what flies, not cut off)
  float wide = half_ == 0.0 ? 0.0 : sign(aWay.w) * front * (half_ * ${INK.wider.toFixed(2)} + max(${INK.more.toFixed(2)}, -v.z * 0.0026) * (1.0 - aLook.x));
  v.xyz += side / max(length(side), 1e-5) * wide;
  gl_Position = projectionMatrix * v;
}`

const TRAIL_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec4 vLook; // age 0-1, across -1..1, alpha, faction
${COLOURS}
${FLOW_GLSL}
void main() {
  float u = clamp(vLook.x, 0.0, 1.0), v = clamp(vLook.y, -1.0, 1.0), off = abs(v), f = vLook.w;
  float px = clamp(fwidth(vLook.y) * 1.2, 0.002, 0.5);
  float n = ebNoise(vec2(u * 0.7 - uTime * 0.8, v * 0.12 + f * 0.23)).r;
  // how far out it goes here, how much of that is rim, and how much covers inside
  float reach = 1.0, rim = 0.2, inside = 0.78;
  if (f < 0.5) reach = 1.0 - (0.12 + 0.75 * u) * n; // tongues
  else if (f < 1.5) { reach = 1.0 - 0.3 * u * n; rim = 0.16; inside = 0.62; }
  else if (f < 2.5) { // slabs that fall out one by one
    vec2 slab = vec2(u * 9.0, v * 1.5 + 8.0);
    slab.x += 0.5 * mod(floor(slab.y), 2.0);
    float stays = fract(sin(dot(floor(slab), vec2(12.99, 78.23))) * 4375.5);
    reach = step(u * 1.1, stays + 0.15);
    inside = 0.86;
  } else { rim = 0.24; inside = 0.3; } // two dark lines, hardly anything between them
  float a = 1.0 - smoothstep(reach - px, reach, off);
  float edge = smoothstep(reach - rim - px, reach - rim, off);
  vec3 c = mix(litOf(f, fullOf(f)), rimOf(f), edge);
  a *= mix(inside, 0.9, edge) * (1.0 - u * u) * clamp(vLook.z, 0.0, 1.0) * inkOf();
${END}`

/** a range three.js leaves alone (with 0 it would still ask for a draw of nothing) */
const NONE = -1

type Draw = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

function meshOf(name: string, g: THREE.BufferGeometry, m: THREE.ShaderMaterialParameters): Draw {
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false, ...m }))
  mesh.name = name
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  // over the ground's own marks (1), under every glow (3 and up)
  mesh.renderOrder = 2
  mesh.visible = false
  return mesh
}

export class Pictures {
  readonly pieces: Draw
  readonly trails: Draw
  readonly day = { value: 1 }
  /** 1 with Reduce Motion */
  readonly calm = { value: 0 }
  private readonly time = { value: 0 }
  private readonly now = { value: 0 }
  private readonly buffer: THREE.InstancedInterleavedBuffer
  private readonly quad: THREE.InstancedBufferGeometry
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
    this.pieces = meshOf('daylight-pieces', quad, {
      vertexShader: PIECE_VERTEX, fragmentShader: PIECE_FRAGMENT, uniforms: { uNow: this.now, uCalm: this.calm, uDay: this.day, uNoise: noiseUniform() },
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    })

    const { place, way, look } = this.strip
    const g = new THREE.BufferGeometry()
    this.attributes = [new THREE.BufferAttribute(place, 3), new THREE.BufferAttribute(way, 4), new THREE.BufferAttribute(look, 4)]
    ;['position', 'aWay', 'aLook'].forEach((n, i) => g.setAttribute(n, this.attributes[i].setUsage(THREE.DynamicDrawUsage)))
    const index = new Uint16Array((ROWS - 1) * 6)
    for (let i = 0; i < ROWS - 1; i++) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6)
    g.setIndex(new THREE.BufferAttribute(index, 1))
    this.trails = meshOf('daylight-trails', g, { vertexShader: TRAIL_VERTEX, fragmentShader: TRAIL_FRAGMENT, uniforms: { uTime: this.time, uDay: this.day, uNoise: noiseUniform() } })
    this.quad = quad
    this.hide()
    scene.add(this.pieces, this.trails)
  }

  /**
   * In a match both are always there, empty while nothing shows: three.js then makes a program ready for the match's own lights
   * behind the loading screen, and asks the card for no draw. Hidden ones were made again at the first throw.
   */
  stay(match: boolean): void {
    this.pieces.visible = this.trails.visible = match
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

  drawPieces(pool: Pool): void {
    this.quad.instanceCount = pool.live ? PLACES : 0
    if (!pool.live) return
    this.now.value = pool.now
    if (pool.to < pool.from) return
    this.send(this.buffer, 3, pool.from * STRIDE, (pool.to - pool.from + 1) * STRIDE)
    pool.from = PLACES
    pool.to = -1
  }

  drawTrails(ribbons: Ribbons, dt: number): void {
    const rows = ribbons.write(this.strip)
    this.trails.geometry.setDrawRange(0, rows ? (rows - 1) * 6 : NONE)
    if (!rows) return
    this.time.value = (this.time.value + dt) % 200
    for (let i = 0; i < 3; i++) this.send(this.attributes[i], i, 0, rows * 2 * this.attributes[i].itemSize)
  }

  hide(): void {
    this.quad.instanceCount = 0
    this.trails.geometry.setDrawRange(0, NONE)
  }

  dispose(): void {
    for (const m of [this.pieces, this.trails]) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
