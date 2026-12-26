// Draws the shields, the ring of the counter window and the sparks: two meshes, two programs, no light. Both are in the
// scene from the start of a fight (so nothing is compiled at the first blow) and draw nothing while there is nothing.
import * as THREE from 'three'
import { makeRng, toElement, type FactionId } from '../../bases/core/index.ts'
import { teamHex, type TeamColors } from '../../game/palette.ts'
import { SEEN_GLSL, pixelsPerMetre } from '../combat-hit-sparks-debris/legible.ts'
import { FACTIONS, SHIELD, SPARK, SPARKS, type Grade } from './rules.ts'

/** Whoever it is laid on; the shield goes with them. `y`: their feet. */
export interface Spot { x: number; y: number; z: number }

interface Shield { on: boolean; at: Spot; yaw: number; faction: number; grade: Grade; age: number }

const RING = 1
/** Rings of the counter window, asked for anew each frame. */
const RINGS = 4
const SLOTS = SHIELD.most + RINGS

const SHELL_VERTEX = /* glsl */ `
attribute vec4 aWhat; // 0 shield / 1 ring, faction, 0-1 of its life (a ring: how much of the window is left), rings
attribute vec4 aTint; // colour, brightness
varying vec4 vWhat;
varying vec4 vTint;
varying vec2 vAt; // metres from where the blow landed; a ring: round it, across it
void main() {
  vWhat = aWhat;
  vTint = aTint;
  vec3 p;
  if (aWhat.x < 0.5) {
    float turn = (uv.x - 0.5) * 2.1;
    float up = (uv.y - 0.5) * 1.9;
    vAt = vec2(turn * ${SHIELD.reach.toFixed(2)}, up);
    // a bowl round the front of the body that gives under the blow and springs back
    float dent = exp(-dot(vAt, vAt) * 5.0) * 0.16 * sin(aWhat.z * 9.0) * (1.0 - aWhat.z);
    float r = (${SHIELD.reach.toFixed(2)} - dent) * (1.0 - 0.16 * up * up) * (1.0 + 0.12 * aWhat.z);
    p = vec3(sin(turn) * r, ${SHIELD.chest.toFixed(2)} + up, cos(turn) * r);
  } else {
    float turn = uv.x * 6.2831853;
    float r = 0.42 + 0.5 * aWhat.z + (uv.y - 0.5) * 0.22;
    vAt = vec2(uv.x, uv.y - 0.5);
    p = vec3(sin(turn) * r, 0.09, cos(turn) * r);
  }
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
}`

const SHELL_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec4 vWhat;
varying vec4 vTint;
varying vec2 vAt;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// x: how far to the nearest edge between two facets, y: the facet's own chance
vec2 facets(vec2 p) {
  vec2 i = floor(p);
  float a = 9.0;
  float b = 9.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(float(x), float(y));
    float d = length(c + 0.15 + 0.7 * vec2(hash(c), hash(c + 7.3)) - p);
    if (d < a) { b = a; a = d; id = hash(c + 3.1); } else if (d < b) b = d;
  }
  return vec2(b - a, id);
}
void main() {
  vec3 hot = mix(vTint.rgb, vec3(1.0), 0.65);
  float t = vWhat.z;
  float light = 0.0; // of the faction's colour
  vec3 skin = vec3(0.0); // what the shield itself is made of
  float core = 0.0; // nearly white
  float cover = 0.0; // of what is behind it
  if (vWhat.x > 0.5) {
    // the counter window: a thin ring that closes in; its last quarter flickers
    float line = 1.0 - smoothstep(0.1, 0.5, abs(vAt.y));
    float beat = t < 0.25 ? 0.55 + 0.45 * sin(uTime * 45.0) : 1.0;
    float dash = 0.55 + 0.45 * step(0.35, fract(vAt.x * 12.0 + uTime * 0.6));
    light = line * dash * beat * 0.8;
    core = line * line * line * 0.1 * beat;
    cover = 0.6 * light;
  } else {
    float d = length(vAt);
    float round = atan(vAt.y, vAt.x);
    float body = 0.0;
    float width = 0.075;
    if (vWhat.y < 0.5) {
      // Flame: a barrier of tongues licking up
      float n = 0.62 * noise(vec2(vAt.x * 7.0, vAt.y * 3.0 - uTime * 7.0)) + 0.38 * noise(vec2(vAt.x * 17.0, vAt.y * 6.0 - uTime * 12.0));
      d += (n - 0.5) * 0.3;
      body = smoothstep(0.35, 0.8, n + 0.05 - 0.28 * vAt.y);
      skin = mix(vec3(0.75, 0.06, 0.01), vec3(1.6, 0.8, 0.2), body * body);
      width = 0.1;
      cover = 0.25;
    } else if (vWhat.y < 1.5) {
      // Tide: ice in facets, lit one by one, bright along the cracks
      vec2 f = facets(vAt * 4.2);
      d += (f.y - 0.5) * 0.16;
      float crack = 1.0 - smoothstep(0.02, 0.1, f.x);
      body = 0.28 + 0.35 * f.y + 0.8 * crack;
      skin = vTint.rgb;
      core = crack * 0.35;
      cover = 0.5;
    } else if (vWhat.y < 2.5) {
      // Stone: a round buckler of plates in two rows about a boss, dark seams between them
      float row = floor(d / 0.3);
      float plates = 4.0 + 4.0 * row;
      float at = fract((round / 6.2831853 + 0.5) * plates + row * 0.5);
      float seam = min(min(at, 1.0 - at) * 6.2831853 * max(d, 0.08) / plates, min(fract(d / 0.3), 1.0 - fract(d / 0.3)) * 0.3);
      float grain = noise(vAt * 22.0);
      body = 0.12 + smoothstep(0.006, 0.03, seam) * (0.5 + 0.8 * grain);
      skin = mix(vec3(0.3, 0.21, 0.13), vec3(0.4, 0.33, 0.22), hash(vec2(floor((round / 6.2831853 + 0.5) * plates + row * 0.5), row)));
      body *= 1.0 - smoothstep(0.84, 0.88, d);
      cover = 0.95 * (1.0 - smoothstep(0.84, 0.88, d));
    } else {
      // Gale: wind that is turned aside in a whirl
      float arm = sin(round * 5.0 + d * 11.0 - uTime * 22.0);
      body = smoothstep(0.45, 1.0, arm) * smoothstep(0.08, 0.3, d);
      skin = vTint.rgb * 0.8;
      d += arm * 0.035;
      width = 0.055;
      cover = 0.16;
    }
    // the ripples run out from the blow, each a little after the one before
    float ripple = 0.0;
    for (int i = 0; i < 3; i++) {
      float from = float(i) * 0.17;
      if (float(i) >= vWhat.w || t < from) continue;
      float u = t - from;
      float off = (d - (0.08 + 1.55 * (1.0 - (1.0 - u) * (1.0 - u)))) / width;
      ripple += exp(-off * off) * (1.0 - u);
    }
    // the shield itself shows where the first one has been, and thins out
    float reached = 1.0 - smoothstep(0.0, 0.25, d - 2.2 * t - 0.1);
    float fade = (1.0 - t) * (1.0 - t);
    float edge = (1.0 - smoothstep(0.72, 1.0, abs(vAt.x) / 1.17)) * (1.0 - smoothstep(0.65, 1.0, abs(vAt.y) / 0.95));
    skin *= body * reached * fade * edge;
    light = ripple * 1.1 * edge;
    core = (core * reached * fade + ripple * ripple * 0.3 + exp(-d * d * 60.0) * max(0.0, 1.0 - t * 5.0) * 1.5) * edge;
    cover *= min(1.0, light + body * reached * sqrt(fade)) * edge;
  }
  vec3 c = (skin + vTint.rgb * light + hot * core) * vTint.a;
  if (c.r + c.g + c.b < 0.004) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = clamp(cover, 0.0, 1.0);
}`

const SPARK_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uPx; // pixels a metre is, seen from one metre off
${SEEN_GLSL}
attribute vec4 aFrom; // where, and when
attribute vec4 aWay; // how fast, and seconds it lives
attribute vec4 aAir; // fall, drag, half width, streak
attribute vec3 aHue;
varying vec3 vHue;
varying vec2 vOn;
varying float vAge;
vec3 at(float t) {
  t = max(t, 0.0);
  return aFrom.xyz + aWay.xyz * ((1.0 - exp(-aAir.y * t)) / aAir.y) - vec3(0.0, 0.5 * aAir.x * t * t, 0.0);
}
void main() {
  float t = uTime - aFrom.w;
  vAge = t / aWay.w;
  vHue = aHue;
  vOn = position.xy;
  if (t < 0.0 || vAge >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  // a ribbon from where it is to where it was, its flat side to the eye
  vec3 head = (viewMatrix * vec4(at(t), 1.0)).xyz;
  vec3 tail = (viewMatrix * vec4(at(t - aAir.w), 1.0)).xyz;
  vec3 along = head - tail;
  float len = length(along);
  along = len > 1e-4 ? along / len : vec3(0.0, 1.0, 0.0);
  vec3 side = cross(along, normalize(-head));
  float s = length(side);
  side = s > 1e-3 ? side / s : vec3(1.0, 0.0, 0.0);
  float w = aAir.z * (1.0 - 0.6 * vAge);
  // (on a phone no thinner than can be seen)
  w *= ebSeen(w * uPx / max(0.2, -head.z), ${SPARK.seen.toFixed(1)});
  vec3 p = mix(tail - along * w, head + along * w, position.y * 0.5 + 0.5) + side * position.x * w;
  gl_Position = projectionMatrix * vec4(p, 1.0);
}`

const SPARK_FRAGMENT = /* glsl */ `
varying vec3 vHue;
varying vec2 vOn;
varying float vAge;
void main() {
  // white-hot at the head, the faction's colour behind it
  float a = (1.0 - vOn.x * vOn.x) * smoothstep(-1.0, 0.7, vOn.y) * (1.0 - vAge * vAge);
  vec3 c = mix(vHue, vec3(1.0), clamp(vOn.y * 0.6 + 0.35 - vAge, 0.0, 0.9)) * (2.4 - 1.4 * vAge);
  gl_FragColor = vec4(c * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = a * 0.4;
}`

function material(name: string, vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name, vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide,
    // light that is added, over a share of what is behind it: it reads at noon as well as at night
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
}

/** What the next shell is: kind, faction, 0-1 of its life, rings, brightness, the way it looks. */
const ROW = new Float64Array(6)

export class GuardLooks {
  readonly shells: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  readonly sparks: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  /** for tests and scripts */
  readonly made = { shields: 0, sparks: 0 }
  private readonly time = { value: 0 }
  private readonly shields: Shield[] = Array.from({ length: SHIELD.most }, () => ({ on: false, at: { x: 0, y: 0, z: 0 }, yaw: 0, faction: 0, grade: 0, age: 0 }))
  private readonly what: THREE.InstancedBufferAttribute
  private readonly tint: THREE.InstancedBufferAttribute
  private readonly from: THREE.InstancedBufferAttribute
  private readonly way: THREE.InstancedBufferAttribute
  private readonly air: THREE.InstancedBufferAttribute
  private readonly hue: THREE.InstancedBufferAttribute
  private readonly colours: readonly THREE.Color[]
  private readonly rnd = makeRng(8251)
  /** the row the next spark takes; the clock at which the last one is out */
  private next = 0
  private out = 0
  private rows = 0

  constructor(scene: THREE.Object3D, colours: TeamColors) {
    this.colours = FACTIONS.map((f) => new THREE.Color(teamHex(toElement(f), colours)))
    const own = (n: number, size: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage)
    const shell = new THREE.PlaneGeometry(1, 1, 24, 10)
    shell.deleteAttribute('normal')
    shell.setAttribute('aWhat', (this.what = own(SLOTS, 4)))
    shell.setAttribute('aTint', (this.tint = own(SLOTS, 4)))
    this.shells = new THREE.InstancedMesh(shell, material('elemental-guard-shell', SHELL_VERTEX, SHELL_FRAGMENT, { uTime: this.time }), SLOTS)
    this.shells.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.shells.count = 0

    const quad = new THREE.InstancedBufferGeometry()
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    quad.setIndex([0, 1, 2, 0, 2, 3])
    quad.setAttribute('aFrom', (this.from = own(SPARK.most, 4)))
    quad.setAttribute('aWay', (this.way = own(SPARK.most, 4)))
    quad.setAttribute('aAir', (this.air = own(SPARK.most, 4)))
    quad.setAttribute('aHue', (this.hue = own(SPARK.most, 3)))
    quad.instanceCount = 0
    const uPx = { value: 600 }
    this.sparks = new THREE.Mesh(quad, material('elemental-guard-spark', SPARK_VERTEX, SPARK_FRAGMENT, { uTime: this.time, uPx }))
    this.sparks.onBeforeRender = (renderer, _scene, camera) => {
      uPx.value = pixelsPerMetre(renderer, camera)
    }

    for (const [m, name, order] of [[this.shells, 'elemental-guard-shell', 7], [this.sparks, 'elemental-guard-spark', 8]] as const) {
      m.name = name
      m.renderOrder = order
      m.frustumCulled = false
      m.matrixAutoUpdate = false
      scene.add(m)
    }
  }

  /** A blow met on the guard of whoever stands at `at` (kept: the shield goes with them), from the way `yaw` looks. */
  shield(faction: FactionId, grade: Grade, at: Spot, yaw: number): void {
    let s = this.shields[0]
    for (const o of this.shields) {
      if (!o.on) {
        s = o
        break
      }
      if (o.age > s.age) s = o
    }
    s.on = true
    s.at = at
    s.yaw = yaw
    s.faction = FACTIONS.indexOf(faction)
    s.grade = grade
    s.age = 0
    this.made.shields++
  }

  /** `n` sparks at (x, y, z), fanned out across the blow and a little back along (dx, dz), a unit vector. */
  throw(faction: FactionId, n: number, x: number, y: number, z: number, dx: number, dz: number): void {
    const k = SPARKS[faction]
    const c = this.colours[FACTIONS.indexOf(faction)]
    const { rnd } = this
    const now = this.time.value
    // (written straight into the arrays: every fraction handed to a function may be put on the heap)
    const from = this.from.array
    const way = this.way.array
    const air = this.air.array
    const hue = this.hue.array
    for (let j = 0; j < n; j++) {
      const i = this.next
      this.next = (i + 1) % SPARK.most
      this.rows = Math.max(this.rows, i + 1)
      const turn = (rnd() * 2 - 1) * 1.45
      const v = k.speed * (0.45 + 0.55 * rnd())
      const cos = Math.cos(turn)
      const sin = Math.sin(turn)
      const life = k.life * (0.6 + 0.4 * rnd())
      const p = i * 4
      from[p] = x
      from[p + 1] = y
      from[p + 2] = z
      from[p + 3] = now
      way[p] = (dx * cos + dz * sin) * v
      way[p + 1] = k.speed * k.up * (rnd() * 1.6 - 0.4)
      way[p + 2] = (dz * cos - dx * sin) * v
      way[p + 3] = life
      air[p] = k.fall
      air[p + 1] = k.drag
      air[p + 2] = k.width * (0.7 + 0.6 * rnd())
      air[p + 3] = k.streak
      hue[i * 3] = c.r
      hue[i * 3 + 1] = c.g
      hue[i * 3 + 2] = c.b
      this.out = Math.max(this.out, now + life)
    }
    this.made.sparks += n
    this.sparks.geometry.instanceCount = this.rows
    this.from.needsUpdate = this.way.needsUpdate = this.air.needsUpdate = this.hue.needsUpdate = true
  }

  /** Once a frame, before the rings are asked for. */
  step(dt: number): void {
    this.time.value += dt
    this.shells.count = 0
    for (const s of this.shields) {
      if (!s.on) continue
      s.age += dt
      const u = s.age / SHIELD.life[s.grade]
      if (u >= 1) s.on = false
      else {
        ROW[0] = 0
        ROW[1] = s.faction
        ROW[2] = u
        ROW[3] = SHIELD.rings[s.grade]
        ROW[4] = SHIELD.glow[s.grade]
        ROW[5] = s.yaw
        this.lay(s.at)
      }
    }
    if (this.rows && this.time.value >= this.out) this.rows = this.next = this.sparks.geometry.instanceCount = 0
    // (the clock starts again whenever nothing is on, so it stays exact on a phone's card)
    if (!this.rows && !this.shells.count) this.time.value = this.out = 0
  }

  /** The counter window round whoever stands open, for this frame; `left` 0-1 of it. */
  ring(faction: FactionId, at: Spot, left: number): void {
    ROW[0] = RING
    ROW[1] = FACTIONS.indexOf(faction)
    ROW[2] = Math.max(0, Math.min(1, left))
    ROW[3] = 0
    ROW[4] = 1.1
    ROW[5] = 0
    this.lay(at)
  }

  /** One more shell, as `ROW` says, on whoever stands at `at`. */
  private lay(at: Spot): void {
    const i = this.shells.count
    if (i >= SLOTS) return
    this.shells.count = i + 1
    const c = Math.cos(ROW[5])
    const s = Math.sin(ROW[5])
    const m = this.shells.instanceMatrix.array
    m.fill(0, i * 16, i * 16 + 16)
    m[i * 16] = m[i * 16 + 10] = c
    m[i * 16 + 2] = -s
    m[i * 16 + 8] = s
    m[i * 16 + 5] = m[i * 16 + 15] = 1
    m[i * 16 + 12] = at.x
    m[i * 16 + 13] = at.y
    m[i * 16 + 14] = at.z
    const hue = this.colours[ROW[1]]
    const what = this.what.array
    const tint = this.tint.array
    for (let k = 0; k < 4; k++) what[i * 4 + k] = ROW[k]
    tint[i * 4] = hue.r
    tint[i * 4 + 1] = hue.g
    tint[i * 4 + 2] = hue.b
    tint[i * 4 + 3] = ROW[4]
    this.shells.instanceMatrix.needsUpdate = this.what.needsUpdate = this.tint.needsUpdate = true
  }

  get live(): number {
    return this.shells.count + this.rows
  }

  dispose(): void {
    for (const m of [this.shells, this.sparks]) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
    this.shells.dispose()
  }
}
