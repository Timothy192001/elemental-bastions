// The things turrets throw, the trails behind them, the marks they leave and the pieces they break into: fixed pools of
// plain numbers, each drawn in one call. A trail needs no history: a shot's way is a parabola, so the graphics card works
// it out backwards from where the shot is now.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { WATER_LIGHT } from '../../../game/water-visuals.ts'
import type { FactionId } from '../../core/index.ts'
import { IMPACTS, LIMITS, SHOTS } from './rules.ts'

export const KINDS: readonly FactionId[] = ['flame', 'stone', 'tide', 'gale']
export const KIND_ID: Readonly<Record<FactionId, number>> = { flame: 0, stone: 1, tide: 2, gale: 3 }

const f = (v: number): string => v.toFixed(3)

/** One row of numbers per copy, in one buffer. */
class Rows {
  readonly geo = new THREE.InstancedBufferGeometry()
  readonly mesh: THREE.Mesh
  private readonly attrs: THREE.InstancedBufferAttribute[] = []

  constructor(scene: THREE.Object3D, shape: THREE.BufferGeometry, max: number, mat: THREE.ShaderMaterial, names: readonly string[], order: number) {
    this.geo.setIndex(shape.index)
    this.geo.setAttribute('position', shape.attributes.position)
    for (const n of names) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(n, a)
      this.attrs.push(a)
    }
    this.geo.instanceCount = 0
    this.mesh = new THREE.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
    this.mesh.userData.noAO = true
    scene.add(this.mesh)
  }

  set(attr: number, i: number, x: number, y: number, z: number, w: number): void {
    const a = this.attrs[attr].array
    a[i * 4] = x
    a[i * 4 + 1] = y
    a[i * 4 + 2] = z
    a[i * 4 + 3] = w
  }

  upload(count: number): void {
    this.geo.instanceCount = count
    for (const a of this.attrs) a.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.geo.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}

// ---- trails ----

const TRAIL_STEPS = 14

const TRAIL_VERT = /* glsl */ `
  attribute vec4 iA, iB, iC, iD; // head, flown s; speed now, pull; kind, since it landed (-1: flying), seed, width; join offset, join s
  varying vec4 vT; // along 0..1, across -1..1, kind, strength
  varying vec3 vMore; // seed, seconds back, edge-on
  const vec4 LEN = vec4(${KINDS.map((k) => f(SHOTS[k].trail)).join(', ')});
  const vec4 LINGER = vec4(${KINDS.map((k) => f(SHOTS[k].linger)).join(', ')});
  float pick(vec4 v, float k) { return k < 0.5 ? v.x : k < 1.5 ? v.y : k < 2.5 ? v.z : v.w; }
  void main() {
    float kind = iC.x, len = pick(LEN, kind), since = max(iC.y, 0.0);
    float s = min(position.x * len, iA.w);
    vec3 p = iA.xyz - iB.xyz * s;
    p.y -= 0.5 * iB.w * s * s;
    p += iD.xyz * (1.0 - smoothstep(0.0, iD.w, iA.w - s));
    vec3 v = iB.xyz;
    v.y += iB.w * s;
    vec3 way = normalize(v + vec3(0.0, 1e-4, 0.0));
    vec3 eye = normalize(cameraPosition - p);
    vec3 side = cross(way, eye);
    float across = length(side);
    side /= max(across, 1e-3);
    float grow = kind < 0.5 ? 1.0 - 0.45 * position.x : kind > 2.5 ? 1.0 - 0.7 * position.x : 0.75 + 0.6 * position.x;
    grow *= 1.0 + since * 1.5;
    p += side * position.y * iC.w * 0.5 * grow;
    // (a puff that is left hanging goes with the wind of its own heat)
    p.y += kind < 0.5 ? s * s * 1.6 : 0.0;
    float left = 1.0 - clamp(since / pick(LINGER, kind), 0.0, 1.0);
    vT = vec4(position.x, position.y, kind, left * smoothstep(0.0, 0.05, iA.w - s + (position.x < 0.01 ? 0.05 : 0.0)));
    vMore = vec3(iC.z, s, smoothstep(0.05, 0.4, across));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`

const TRAIL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunCol, uSkyCol;
  varying vec4 vT;
  varying vec3 vMore;
  ${FLOW_GLSL}
  void main() {
    float u = vT.x, x = vT.y, kind = vT.z, seed = vMore.x;
    float edge = 1.0 - x * x;
    float a;
    vec3 c;
    vec3 day = uSkyCol * 0.6 + uSunCol * 0.6;
    if (kind < 0.5) {
      // a tail of flame that tears off into sparks
      vec2 q = vec2(x * 0.11 + seed, u * 0.55 - uTime * 1.5);
      float n = ebNoise(q).r, m = ebNoise(q * 2.6 + 0.3).g;
      float body = edge * 1.1 - u * 0.95 + (n - 0.5) * (0.7 + u) + (m - 0.5) * 0.5;
      a = smoothstep(0.0, 0.35, body) * vT.w;
      c = ebFire(clamp(body * 0.85 + 0.12, 0.0, 1.0));
      gl_FragColor = vec4(c * a, a * 0.75);
    } else if (kind < 1.5) {
      // dust shaken off the boulder
      float n = ebNoise(vec2(x * 0.16 + seed, u * 0.4 - uTime * 0.25)).r;
      a = edge * edge * smoothstep(0.25, 0.8, n + 0.25 - u * 0.4) * (1.0 - u) * 0.5 * vT.w * vMore.z;
      c = vec3(0.42, 0.33, 0.22) * day * (0.7 + 0.6 * n);
      gl_FragColor = vec4(c * a, a);
    } else if (kind < 2.5) {
      // a breath of frost with glitter in it
      float n = ebNoise(vec2(x * 0.15 + seed, u * 0.5 - uTime * 0.5)).r;
      float spark = smoothstep(0.82, 0.98, ebNoise(vec2(x * 0.7 - seed, u * 2.3 - uTime * 0.7)).a) * edge;
      a = edge * smoothstep(0.2, 0.75, n + 0.3 - u * 0.4) * (1.0 - u) * 0.62 * vT.w;
      c = mix(vec3(0.34, 0.66, 0.9), vec3(0.86, 0.96, 1.0), n) * day;
      gl_FragColor = vec4(c * a + vec3(0.7, 1.1, 1.3) * spark * (1.0 - u) * vT.w, a * 0.7);
    } else {
      // the line a bolt cuts in the air
      float core = smoothstep(0.55, 0.0, abs(x));
      float n = ebNoise(vec2(x * 0.2 + seed, u * 1.6 - uTime * 2.0)).b;
      a = (core * 0.75 + edge * n * 0.5) * (1.0 - u * 0.75) * vT.w * vT.w;
      gl_FragColor = vec4(ebWind(clamp(core + n * 0.3, 0.0, 1.0)) * a * 1.15, a * 0.6);
    }
    if (gl_FragColor.a < 0.004) discard;
  }`

export class Trails {
  private readonly rows: Rows
  private readonly time = { value: 0 }
  private n = 0

  constructor(scene: THREE.Object3D) {
    const pos: number[] = [], idx: number[] = []
    for (let i = 0; i <= TRAIL_STEPS; i++) {
      pos.push(i / TRAIL_STEPS, 1, 0, i / TRAIL_STEPS, -1, 0)
      if (i < TRAIL_STEPS) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uNoise: noiseUniform(), uSunCol: WATER_LIGHT.uSunCol, uSkyCol: WATER_LIGHT.uSkyCol },
      vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, side: THREE.DoubleSide, ...OVER_AND_GLOW,
    })
    mat.customProgramCacheKey = () => 'eb-siege-trail'
    this.rows = new Rows(scene, g, LIMITS.shots, mat, ['iA', 'iB', 'iC', 'iD'], 3)
  }

  begin(time: number): void {
    this.time.value = time
    this.n = 0
  }

  put(kind: FactionId, x: number, y: number, z: number, flown: number, vx: number, vy: number, vz: number, pull: number, since: number, seed: number, ox: number, oy: number, oz: number, join: number): void {
    const i = this.n++
    this.rows.set(0, i, x, y, z, flown)
    this.rows.set(1, i, vx, vy, vz, pull)
    this.rows.set(2, i, KIND_ID[kind], since, seed, SHOTS[kind].width)
    this.rows.set(3, i, ox, oy, oz, join)
  }

  end(): void {
    if (this.n || this.rows.geo.instanceCount) this.rows.upload(this.n)
  }

  dispose(): void {
    this.rows.dispose()
  }
}

// ---- marks ----

/** How long the ring of a fresh impact runs (s), and how far past the mark it goes. */
const RING = { time: 0.42, reach: 2.4 }

const MARK_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 iA, iB, iC; // place, born; the way the surface faces, life; radius, kind, seed, turn
  varying vec2 vP; // in mark radii
  varying vec4 vM; // age s, share of life, kind, seed
  varying vec3 vN;
  varying float vFar;
  void main() {
    float age = uTime - iA.w;
    vec3 n = normalize(iB.xyz);
    vec3 a = normalize(cross(abs(n.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), n));
    vec3 b = cross(n, a);
    float c = cos(iC.w), s = sin(iC.w);
    vec2 q = mat2(c, s, -s, c) * position.xy * (age < ${f(RING.time)} ? ${f(RING.reach)} : 1.25);
    vP = q;
    vM = vec4(age, age / max(iB.w, 1e-3), iC.y, iC.z);
    vN = n;
    vec4 mv = viewMatrix * vec4(iA.xyz + (a * q.x + b * q.y) * iC.x + n * 0.03, 1.0);
    vFar = -mv.z;
    gl_Position = projectionMatrix * mv;
    // it is flat and the ground is not quite: it counts as a little nearer, so a rise does not cut it off
    mv.xyz *= 1.0 - min(0.4, (0.12 + iC.x * 0.12) / length(mv.xyz));
    vec4 near = projectionMatrix * mv;
    gl_Position.z = near.z / near.w * gl_Position.w;
    if (age < 0.0 || vM.y >= 1.0 || iB.w <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  }`

const MARK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunW, uSunCol, uSkyCol;
  varying vec2 vP;
  varying vec4 vM;
  varying vec3 vN;
  varying float vFar;
  ${FLOW_GLSL}
  void main() {
    float R = length(vP), ang = atan(vP.y, vP.x) * 0.159155;
    float age = vM.x, kind = vM.z;
    vec2 at = vP * 0.19 + vM.w;
    vec4 n = ebNoise(at), m = ebNoise(at * 2.7 + 0.41);
    vec3 day = uSkyCol * 0.62 + uSunCol * max(dot(vN, uSunW), 0.0) * 0.95;
    float old = smoothstep(0.65, 1.0, vM.y);
    float a = 0.0;
    vec3 c = vec3(0.0), glow = vec3(0.0);
    float rough = (n.r - 0.5) * 0.7 + (m.g - 0.5) * 0.35;
    if (kind < 0.5) {
      // scorched, thickest in the middle; its cracks glow and cool
      float burnt = smoothstep(1.05, 0.25, R + rough);
      a = burnt * 0.9;
      c = vec3(0.022, 0.017, 0.014) * (0.6 + n.g) * day;
      float hot = smoothstep(0.55, 0.95, m.b * 0.75 + n.b * 0.4) * smoothstep(0.95, 0.1, R + rough * 0.6);
      float cool = exp(-age * 0.55);
      glow = ebFire(clamp(hot * cool * (0.8 + 0.2 * sin(uTime * 5.0 + n.r * 20.0)), 0.0, 1.0)) * hot * cool * 1.3;
    } else if (kind < 1.5) {
      // a crater: a dark broken bowl, cracks running out of it, pale crushed stone about its lip
      float spoke = ebNoise(vec2(ang * 2.0 + vM.w, 0.13 + R * 0.05)).b;
      float bowl = smoothstep(0.62, 0.2, R + rough * 0.6);
      float crack = smoothstep(0.62, 0.9, spoke) * smoothstep(1.15, 0.3, R + (n.g - 0.5) * 0.4);
      crack = max(crack, smoothstep(0.7, 0.92, m.b) * smoothstep(0.85, 0.3, R));
      float lip = smoothstep(1.1, 0.55, R + rough) * (0.45 + 0.5 * m.r);
      float dark = max(bowl * 0.75, crack);
      a = max(lip * 0.7, dark * 0.9);
      c = mix(vec3(0.33, 0.27, 0.19) * (0.55 + 0.8 * m.r), vec3(0.035, 0.028, 0.022), dark) * day;
    } else if (kind < 2.5) {
      // frost that creeps out in feathers, and melts back from its edge
      float out1 = mix(0.35, 1.0, 1.0 - exp(-age * 7.0)) * (1.0 - 0.6 * smoothstep(0.5, 1.0, vM.y));
      float quill = abs(fract(ang * 9.0 + n.r * 0.7) - 0.5) * 2.0;
      float reach = out1 * (0.62 + 0.36 * quill * quill + (m.r - 0.5) * 0.35);
      float ice = smoothstep(reach, reach - 0.22, R);
      float vein = smoothstep(0.55, 0.9, m.b);
      a = ice * (0.62 + 0.25 * vein);
      c = mix(vec3(0.3, 0.6, 0.84), vec3(0.88, 0.96, 1.0), clamp(vein * 0.7 + n.g * 0.6, 0.0, 1.0)) * day;
      glow = vec3(0.7, 0.95, 1.1) * smoothstep(0.86, 1.0, ebNoise(vP * 1.1 + vM.w).a) * ice * 0.7 * uSunCol;
    } else {
      // scoured: swept lines turning out of a small deep hole
      float swirl = ebNoise(vec2(ang * 3.0 + R * 0.35 + vM.w, R * 0.12)).b;
      float hole = smoothstep(0.24, 0.1, R);
      float sweep = smoothstep(0.45, 0.85, swirl) * smoothstep(1.0, 0.3, R + rough * 0.5);
      a = max(sweep * 0.55, hole * 0.9);
      c = mix(vec3(0.5, 0.45, 0.36), vec3(0.03, 0.026, 0.022), hole) * day;
    }
    a *= (1.0 - old) * smoothstep(0.0, 0.05, age);
    glow *= 1.0 - old;
    vec4 o = vec4(c * a + glow, a);
    // the ring that runs out as it lands
    float t = age / ${f(RING.time)};
    if (t < 1.0) {
      float r = ${f(RING.reach)} * (1.0 - (1.0 - t) * (1.0 - t));
      float back = r * (0.97 - (n.r - 0.5) * 0.12) - R;
      float ring = smoothstep(0.0, 0.05, back) * smoothstep(0.5, 0.0, back) * pow(1.0 - t, 1.5) * smoothstep(${f(RING.reach)}, ${f(RING.reach - 0.2)}, R);
      vec3 rc = kind < 0.5 ? ebFire(0.5 + 0.5 * ring) : kind < 1.5 ? vec3(0.55, 0.45, 0.31) * day : kind < 2.5 ? vec3(0.62, 0.92, 1.2) : ebWind(ring);
      float ra = ring * (kind > 2.5 ? 0.6 : 0.85);
      o = vec4(o.rgb * (1.0 - ra * 0.8) + rc * ra, o.a + ra * 0.8 * (1.0 - o.a));
    }
    o *= 1.0 - smoothstep(110.0, 160.0, vFar);
    if (max(o.a, o.r + o.b) < 0.006) discard;
    gl_FragColor = o;
  }`

export class Marks {
  private readonly rows: Rows
  private readonly time = { value: 0 }
  private next = 0
  private until = -1
  private fresh = false
  /** Laid so far. */
  made = 0

  constructor(scene: THREE.Object3D) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uNoise: noiseUniform(), uSunW: WATER_LIGHT.uSunW, uSunCol: WATER_LIGHT.uSunCol, uSkyCol: WATER_LIGHT.uSkyCol },
      vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, side: THREE.DoubleSide, ...OVER_AND_GLOW,
    })
    mat.customProgramCacheKey = () => 'eb-siege-mark'
    this.rows = new Rows(scene, new THREE.PlaneGeometry(2, 2), LIMITS.decals, mat, ['iA', 'iB', 'iC'], 1)
  }

  add(kind: FactionId, x: number, y: number, z: number, nx: number, ny: number, nz: number, radius: number): void {
    const i = this.next
    this.next = (i + 1) % LIMITS.decals
    const life = IMPACTS[kind].stays
    this.rows.set(0, i, x, y, z, this.time.value)
    this.rows.set(1, i, nx, ny, nz, life)
    this.rows.set(2, i, radius, KIND_ID[kind], Math.random(), Math.random() * Math.PI * 2)
    this.until = Math.max(this.until, this.time.value + life)
    this.fresh = true
    this.made++
  }

  update(time: number): void {
    this.time.value = time
    if (this.fresh) this.rows.upload(LIMITS.decals)
    this.fresh = false
    // (with none left there is nothing to draw)
    if (time > this.until) this.rows.geo.instanceCount = 0
  }

  clear(): void {
    for (let i = 0; i < LIMITS.decals; i++) this.rows.set(1, i, 0, 1, 0, 0)
    this.rows.upload(0)
    this.until = -1
    this.next = 0
  }

  dispose(): void {
    this.rows.dispose()
  }
}

// ---- pieces ----

const PIECE = 11 // x y z, vx vy vz, age, life, size, spin, floor

/** Broken rock or ice in flight: thrown, falls, bounces once or twice, lies, sinks away. */
export class Pieces {
  readonly mesh: THREE.InstancedMesh
  private readonly at = new Float32Array(LIMITS.pieces * PIECE)
  private readonly axis = new Float32Array(LIMITS.pieces * 3)
  private next = 0
  private readonly a = new THREE.Vector3()
  live = 0

  constructor(scene: THREE.Object3D, shape: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) {
    this.mesh = new THREE.InstancedMesh(shape, mat, LIMITS.pieces)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = shadow
    this.mesh.count = 0
    scene.add(this.mesh)
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number): void {
    const i = this.next
    this.next = (i + 1) % LIMITS.pieces
    const o = i * PIECE, d = this.at
    d[o] = x; d[o + 1] = y; d[o + 2] = z
    d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz
    d[o + 6] = 0; d[o + 7] = life; d[o + 8] = size; d[o + 9] = Math.random() * 6; d[o + 10] = floor
    this.a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().toArray(this.axis, i * 3)
  }

  update(dt: number): void {
    const d = this.at, out = this.mesh.instanceMatrix.array, ax = this.axis
    let n = 0
    for (let i = 0; i < LIMITS.pieces; i++) {
      const o = i * PIECE
      if (d[o + 7] <= 0) continue
      d[o + 6] += dt
      if (d[o + 6] >= d[o + 7]) {
        d[o + 7] = 0
        continue
      }
      const size = d[o + 8], rest = d[o + 10] + size * 0.4
      if (d[o + 1] > rest || d[o + 4] > 0) {
        d[o + 4] -= 16 * dt
        for (let k = 0; k < 3; k++) d[o + k] += d[o + 3 + k] * dt
        d[o + 9] += Math.sqrt(d[o + 3] * d[o + 3] + d[o + 4] * d[o + 4] + d[o + 5] * d[o + 5]) * dt * 1.6
        if (d[o + 1] < rest) {
          d[o + 1] = rest
          d[o + 4] = d[o + 4] < -1.6 ? d[o + 4] * -0.32 : 0
          d[o + 3] *= 0.5
          d[o + 5] *= 0.5
        }
      }
      // its matrix, turned about its own axis (written out: hundreds of these a tick)
      const left = Math.min(1, (d[o + 7] - d[o + 6]) / 0.5), r = size * left
      const x = ax[i * 3], y = ax[i * 3 + 1], z = ax[i * 3 + 2]
      const c = Math.cos(d[o + 9]), s = Math.sin(d[o + 9]), t = 1 - c, m = n++ * 16
      out[m] = (t * x * x + c) * r; out[m + 1] = (t * x * y + s * z) * r; out[m + 2] = (t * x * z - s * y) * r; out[m + 3] = 0
      out[m + 4] = (t * x * y - s * z) * r; out[m + 5] = (t * y * y + c) * r; out[m + 6] = (t * y * z + s * x) * r; out[m + 7] = 0
      out[m + 8] = (t * x * z + s * y) * r; out[m + 9] = (t * y * z - s * x) * r; out[m + 10] = (t * z * z + c) * r; out[m + 11] = 0
      out[m + 12] = d[o]; out[m + 13] = d[o + 1] - (1 - left) * size * 0.8; out[m + 14] = d[o + 2]; out[m + 15] = 1
    }
    if (n || this.mesh.count) this.mesh.instanceMatrix.needsUpdate = true
    this.live = this.mesh.count = n
  }

  clear(): void {
    this.at.fill(0)
    this.live = this.mesh.count = 0
  }
}

/** The burning core of a cinder: a black crust, split by fire. */
export function cinderMaterial(time: { value: number }): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uNoise: noiseUniform() },
    vertexShader: /* glsl */ `
      varying vec3 vQ;
      varying float vF;
      void main() {
        vQ = position;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vF = abs(dot(normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vQ;
      varying float vF;
      ${FLOW_GLSL}
      void main() {
        vec2 p = vQ.xz * 0.2 + vQ.yy * vec2(0.17, 0.23);
        vec4 n = ebNoise(p), m = ebNoise(p * 2.3 + 0.2 - uTime * 0.02);
        float hot = smoothstep(0.42, 0.95, n.b * 0.6 + m.b * 0.5) + (1.0 - vF) * 0.3 + (m.r - 0.5) * 0.35;
        gl_FragColor = vec4(ebFire(clamp(0.1 + hot * 0.72, 0.0, 1.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  m.customProgramCacheKey = () => 'eb-siege-cinder'
  return m
}
