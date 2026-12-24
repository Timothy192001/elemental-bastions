// The bodies of the four finishers: a crescent of fire, a breaking wave with the lash that starts it, columns of bedrock and
// the ground they split, and a whirl of wind lying along the blow. One mesh each (the stone has two), however many are out.
//
// All of them are told only where a finisher is (`Cast`) and where its front has got to: finisherFront and finisherHalf.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { rockMaterial } from '../../../game/earth-visuals.ts'
import { FRACTURE, fractureMap } from '../../../game/fracture-map.ts'
import { WATER_LIGHT, waterMaterial } from '../../../game/water-visuals.ts'
import { clamp, makeRng } from '../../core/index.ts'
import { FINISHERS, finisherFront, finisherHalf } from './comboChains.ts'
import { TO_SCREEN } from './motes.ts'

/** One finisher that is out. */
export interface Cast {
  on: boolean
  age: number
  x: number
  /** the ground under the fighter */
  y: number
  z: number
  yaw: number
  /** the way ahead (sin, cos of yaw); the fighter's left is (cos, -sin) */
  sin: number
  cos: number
  /** where the blow came from (world) */
  hand: THREE.Vector3
  seed: number
}

/** Most of one element out at once; the oldest makes way. */
export const SLOTS = 3

const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** A sheet of `cols` x `rows` cells per layer: position = (0..1 across, 0..1 along, layer). */
function sheets(cols: number, rows: number, layers: number): THREE.InstancedBufferGeometry {
  const pos: number[] = [], index: number[] = []
  for (let l = 0; l < layers; l++) {
    const base = pos.length / 3
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) pos.push(i / cols, j / rows, l)
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const a = base + j * (cols + 1) + i, b = a + cols + 1
        index.push(a, a + 1, b, a + 1, b + 1, b)
      }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.instanceCount = 0
  return g
}

const PLACE_GLSL = /* glsl */ `
  uniform float uTime;
  attribute vec4 iAt; // the fighter's feet, yaw
  attribute vec4 iGo; // front (m), half width (m), age (0..1), seed
  vec3 ebPlace(float left, float up, float ahead) {
    float s = sin(iAt.w), c = cos(iAt.w);
    return vec3(iAt.x + c * left + s * ahead, iAt.y + up, iAt.z - s * left + c * ahead);
  }
`
/** (for the two that lay their colour on by plain cover) */
const SCREEN = '#include <tonemapping_fragment>\n#include <colorspace_fragment>'

/** A shader-made body, one instance a cast. */
class Flow {
  readonly mesh: THREE.Mesh
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4)
  private readonly go = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4)
  private readonly mat: THREE.ShaderMaterial

  constructor(name: string, private readonly geo: THREE.InstancedBufferGeometry, time: { value: number }, vert: string, frag: string) {
    this.at.setUsage(THREE.DynamicDrawUsage)
    this.go.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iAt', this.at)
    geo.setAttribute('iGo', this.go)
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uNoise: noiseUniform(), ...WATER_LIGHT },
      vertexShader: PLACE_GLSL + vert,
      fragmentShader: FLOW_GLSL + frag,
      side: THREE.DoubleSide,
      ...OVER_AND_GLOW,
    })
    this.mat.customProgramCacheKey = () => name
    this.mesh = new THREE.Mesh(geo, this.mat)
    this.mesh.name = name
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.visible = false
    this.mesh.userData.noAO = true
  }

  draw(casts: readonly Cast[], f: 'flame' | 'gale'): void {
    let n = 0
    for (const c of casts) {
      if (!c.on) continue
      const front = finisherFront(f, c.age)
      this.at.setXYZW(n, c.x, c.y, c.z, c.yaw)
      this.go.setXYZW(n++, front, finisherHalf(f, front), c.age / FINISHERS[f].life, c.seed)
    }
    this.geo.instanceCount = n
    this.mesh.visible = n > 0
    if (!n) return
    this.at.needsUpdate = this.go.needsUpdate = true
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

/** The Ember Crescent: a blade of fire that trails flame behind it, and flame standing on its edge. */
export const crescent = (time: { value: number }): Flow =>
  new Flow('eb-chain-crescent', sheets(40, 7, 3), time, /* glsl */ `
    varying vec3 vQ;
    varying vec2 vLife;
    void main() {
      float u = position.x * 2.0 - 1.0, v = position.y, sheet = position.z;
      float full = pow(max(0.0, 1.0 - u * u), 0.7);
      float th = u * 1.2, R = iGo.y / 0.932;
      // the blade trails behind its edge; two leaves of flame stand on it, one leaning ahead and one back
      float back = sheet < 0.5 ? v * 1.7 * full : (sheet < 1.5 ? 0.1 + 0.5 * v : 0.35 - 0.25 * v) * full;
      float up = sheet < 0.5 ? v * v * 0.25 : (v - 0.3) * 1.25 * full;
      // (at the hand it is short: none of it stands in the fighter)
      float r = R - back * clamp(iGo.x / 2.6, 0.1, 1.0);
      // the arm came up across the body: low on its own side, high on the other
      vec3 p = ebPlace(sin(th) * r, 1.15 + u * 0.6 + up + 0.25 * iGo.z, max(iGo.x - R + cos(th) * r, 0.55));
      vQ = vec3(u, v, sheet);
      vLife = iGo.zw;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    uniform float uTime;
    varying vec3 vQ;
    varying vec2 vLife;
    void main() {
      float u = vQ.x, v = vQ.y, k = vLife.x, seed = vLife.y;
      vec2 w = ebNoise(vec2(u * 0.7 + seed, v * 0.3 - uTime * 0.9)).rg - 0.5;
      float n = ebNoise(vec2(u * 1.3 + w.x * 0.25 + seed, v * 0.42 - uTime * 1.5)).r;
      float n2 = ebNoise(vec2(u * 3.1 + w.y * 0.2, v * 0.9 - uTime * 2.4 + seed)).g;
      float full = pow(max(0.0, 1.0 - u * u), 0.5);
      float d = vQ.z < 0.5 ? v : (v < 0.3 ? (0.3 - v) * 2.6 : (v - 0.3) * 1.35);
      float body = full * 1.08 - d + (n - 0.5) * 1.1 * (0.25 + d) + (n2 - 0.5) * 0.35 * d - smoothstep(0.42, 1.0, k) * 1.5;
      float a = smoothstep(0.0, 0.22, body) * smoothstep(0.0, 0.1, k);
      if (a < 0.01) discard;
      // white-gold along the cutting edge, crimson where it tears off
      float heat = clamp(body * 0.8 + 0.34 * smoothstep(0.16, 0.0, d) + (n2 - 0.5) * 0.4 - k * 0.25, 0.0, 1.0);
      gl_FragColor = vec4(ebFire(heat) * a * (vQ.z < 0.5 ? 1.0 : 0.75), a * (vQ.z < 0.5 ? 0.8 : 0.45));
      ${TO_SCREEN}
    }`)

/** The Cyclone Palm: a whirl lying along the blow, tight at the palm, wide at its mouth. */
export const cyclone = (time: { value: number }): Flow =>
  new Flow('eb-chain-cyclone', sheets(32, 14, 3), time, /* glsl */ `
    varying vec3 vQ;
    varying vec2 vLife;
    varying float vRim;
    void main() {
      float a = position.x * 6.28318, h = position.y, shell = position.z;
      float len = min(iGo.x, 3.8);
      float r = iGo.y * (0.16 + 0.84 * pow(h, 1.5)) * (1.0 - 0.3 * shell) * (1.0 + 0.5 * iGo.z);
      float ahead = iGo.x - len * (1.0 - h) * (1.0 - 0.12 * shell);
      // it wanders a little round its own line, and never dips under the ground
      float sway = (1.0 - h) * 0.16;
      vec2 mid = vec2(sin(h * 5.0 - uTime * 9.0 + iGo.w * 6.0) * sway, max(1.3 + cos(h * 5.0 - uTime * 9.0) * sway, r * 0.96));
      vec3 p = ebPlace(mid.x + cos(a) * r, mid.y + sin(a) * r, ahead);
      vec3 n = ebPlace(cos(a), sin(a), 0.4) - iAt.xyz;
      vRim = 1.0 - abs(dot(normalize(n), normalize(cameraPosition - p)));
      vQ = vec3(position.x, h, shell);
      vLife = iGo.zw;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    uniform float uTime;
    uniform vec3 uSunCol, uSkyCol;
    varying vec3 vQ;
    varying vec2 vLife;
    varying float vRim;
    void main() {
      float h = vQ.y, k = vLife.x;
      // (only what goes round moves, so the streaks are true helices)
      float q = vQ.x + h * (1.1 + 0.5 * vQ.z) - uTime * (1.5 + 0.6 * vQ.z) + vLife.y;
      vec2 air = ebStreak(vec2(q, 0.0), vec2(h * 0.5, vQ.z * 0.37 + vLife.y));
      float line = smoothstep(0.66, 0.95, ebNoise(vec2(q * 2.0, h * 0.7 + vQ.z * 0.3)).b);
      float mouth = smoothstep(0.72, 0.92, h) * smoothstep(1.0, 0.95, h);
      float ends = smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.93, h);
      float a = (0.05 + air.x * 0.4 + air.y * 0.3 + line * 0.4 + mouth * 0.18 + vRim * vRim * 0.25) * ends;
      a *= smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.45, 1.0, k + 0.3 * (1.0 - h) * k)) * (gl_FrontFacing ? 1.0 : 0.6);
      if (a < 0.01) discard;
      a = min(a, 0.9);
      vec3 c = ebWind(clamp(air.y * 0.7 + line * 0.6 + mouth * 0.4, 0.0, 1.0)) * (uSkyCol * 0.6 + uSunCol * 0.45);
      gl_FragColor = vec4(c * a, a * 0.85);
      ${TO_SCREEN}
    }`)

// ---------------------------------------------------------------------------------------------- tide

const COLS = 30
/** The wave across its crest, back foot to the lip that hangs over: ahead (of its height), up. The last three lean out as it curls. */
const WAVE: readonly (readonly [number, number])[] = [[-1.5, 0], [-1.05, 0.2], [-0.68, 0.48], [-0.36, 0.76], [-0.08, 0.95], [0.18, 1], [0.38, 0.92], [0.48, 0.76], [0.45, 0.6]]
const ROWS = WAVE.length
const LASH = 24
const ROUND = 7

/** The Breaker Lash: a rope of water that cracks down over the shoulder, and the wave that goes up where it lands. */
export class Breaker {
  readonly mesh: THREE.Mesh
  private readonly geo = new THREE.BufferGeometry()
  private readonly mat = waterMaterial('water', true, true, 0.5)
  private readonly pos: THREE.BufferAttribute
  private readonly alpha: THREE.BufferAttribute
  private readonly rope = new Float32Array((LASH + 1) * 3)
  private readonly per = (COLS + 1) * ROWS + (LASH + 1) * (ROUND + 1)

  constructor(private readonly time: { value: number }, private readonly ground: (x: number, z: number) => number) {
    const n = this.per * SLOTS
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.alpha = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage)
    const uv = new Float32Array(n * 2)
    const index: number[] = []
    const grid = (base: number, a: number, b: number): void => {
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
        const p = base + i * (b + 1) + j, q = p + b + 1
        index.push(p, p + 1, q, p + 1, q + 1, q)
      }
    }
    for (let s = 0; s < SLOTS; s++) {
      const base = s * this.per, rope = base + (COLS + 1) * ROWS
      for (let i = 0; i <= COLS; i++) for (let j = 0; j < ROWS; j++) uv.set([i / COLS, j / (ROWS - 1)], (base + i * ROWS + j) * 2)
      for (let i = 0; i <= LASH; i++) for (let j = 0; j <= ROUND; j++) uv.set([i / LASH, 0.35 + 0.55 * (i / LASH)], (rope + i * (ROUND + 1) + j) * 2)
      grid(base, COLS, ROWS - 1)
      grid(rope, LASH, ROUND)
    }
    this.geo.setAttribute('position', this.pos)
    this.geo.setAttribute('aAlpha', this.alpha)
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    this.geo.setIndex(index)
    // (the game draws into a picture that is toned later; a page that draws straight to the screen needs it done here)
    const f = this.mat.fragmentShader
    this.mat.fragmentShader = `${f.slice(0, f.lastIndexOf('}'))}\n${SCREEN}\n}`
    this.mesh = new THREE.Mesh(this.geo, this.mat)
    this.mesh.name = 'eb-chain-breaker'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.visible = false
    this.mesh.userData.noAO = true
  }

  /** How high the crest stands, `age` seconds in (m). */
  static height(age: number): number {
    const { life } = FINISHERS.tide
    return 1.95 * smooth(0.03, 0.24, age) * (1 - smooth(0.55, life, age)) ** 0.8
  }

  draw(casts: readonly Cast[]): void {
    let any = false
    casts.forEach((c, s) => {
      const base = s * this.per
      if (!c.on) {
        this.alpha.array.fill(0, base, base + this.per)
        return
      }
      any = true
      this.wave(c, base)
      this.lash(c, base + (COLS + 1) * ROWS)
    })
    this.mesh.visible = any
    if (!any) return
    this.pos.needsUpdate = this.alpha.needsUpdate = true
    this.mat.uniforms.uTime.value = this.time.value
  }

  private wave(c: Cast, base: number): void {
    const { life } = FINISHERS.tide
    const front = Math.max(0.5, finisherFront('tide', c.age))
    const half = finisherHalf('tide', front)
    const high = Breaker.height(c.age)
    const curl = 0.35 + 1.1 * smooth(0.1, 0.6, c.age)
    const seen = smooth(0.03, 0.12, c.age) * (1 - smooth(0.6 * life, life, c.age))
    for (let i = 0; i <= COLS; i++) {
      const u = (i / COLS) * 2 - 1
      const full = Math.max(0, 1 - u * u) ** 0.55
      // the crest is never level: two slow swells run along it
      const h = high * full * (1 + 0.05 * Math.sin(u * 4 + c.seed * 9 + this.time.value * 5) + 0.025 * Math.sin(u * 11 - this.time.value * 8))
      const ahead = front - 1.1 * u * u - 0.45 * high * curl
      const left = u * half
      const gx = c.x + c.cos * left + c.sin * ahead, gz = c.z - c.sin * left + c.cos * ahead
      const floor = this.ground(gx, gz) + 0.02
      for (let j = 0; j < ROWS; j++) {
        const [a, up] = WAVE[j]
        const out = (j > 5 ? a * curl : a) * h * 0.85
        const o = base + i * ROWS + j
        this.pos.setXYZ(o, gx + c.sin * out, floor + up * h, gz + c.cos * out)
        this.alpha.setX(o, seen * Math.min(1, full * 1.6) * (j === 0 ? 0.3 : j === 1 ? 0.75 : 1))
      }
    }
  }

  private lash(c: Cast, base: number): void {
    const seen = 1 - smooth(0.16, 0.36, c.age)
    if (seen <= 0) {
      this.alpha.array.fill(0, base, base + (LASH + 1) * (ROUND + 1))
      return
    }
    const r = this.rope
    const long = 2.9 / LASH
    let ahead = 0, up = 0
    for (let i = 0; i <= LASH; i++) {
      // the turn runs out along the rope: the hand is round first, the tip comes last and quickest
      const s = i / LASH
      const a = -0.5 + 2.35 * smooth(0, 0.17, c.age + 0.09 - s * 0.08)
      if (i) {
        ahead += Math.sin(a) * long
        up += Math.cos(a) * long
      }
      const x = c.hand.x + c.sin * ahead, z = c.hand.z + c.cos * ahead
      r[i * 3] = x
      r[i * 3 + 1] = Math.max(c.hand.y + up, this.ground(x, z) + 0.08)
      r[i * 3 + 2] = z
    }
    for (let i = 0; i <= LASH; i++) {
      const s = i / LASH, p = Math.max(0, i - 1) * 3, q = Math.min(LASH, i + 1) * 3
      const along = (r[q] - r[p]) * c.sin + (r[q + 2] - r[p + 2]) * c.cos, rise = r[q + 1] - r[p + 1]
      const l = Math.hypot(along, rise) || 1
      const w = (0.025 + 0.1 * Math.sin(Math.min(1, s * 1.15) * Math.PI) ** 0.7) * (1 + 0.18 * Math.sin(s * 17 - this.time.value * 30))
      for (let j = 0; j <= ROUND; j++) {
        const a = (j / ROUND) * Math.PI * 2
        const side = Math.cos(a) * w, off = Math.sin(a) * w
        const o = base + i * (ROUND + 1) + j
        this.pos.setXYZ(o, r[i * 3] + c.cos * side - c.sin * (rise / l) * off, r[i * 3 + 1] + (along / l) * off, r[i * 3 + 2] - c.sin * side - c.cos * (rise / l) * off)
        this.alpha.setX(o, seen)
      }
    }
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

// ---------------------------------------------------------------------------------------------- stone

/** A column of split bedrock, 1 m wide at most and 1 m tall, its foot at 0: six uneven sides, broken ledges, a torn head. */
function column(): THREE.BufferGeometry {
  const rnd = makeRng(71)
  const sides = 6, rings = 5
  const turn = Array.from({ length: sides }, (_, i) => ((i + (rnd() - 0.5) * 0.45) / sides) * Math.PI * 2)
  const wide = turn.map(() => 0.4 + rnd() * 0.1)
  const at = (i: number, j: number): [number, number, number] => {
    const k = i % sides, h = j / rings
    const r = makeRng(j * 31 + k * 7 + 3)
    const d = wide[k] * (1.05 - 0.34 * h) * (0.9 + r() * 0.2)
    const y = j === 0 ? 0 : j === rings ? 0.86 + r() * 0.14 + 0.1 * Math.sin(turn[k]) : h * 0.86 + (r() - 0.5) * 0.08
    return [Math.cos(turn[k]) * d, y, Math.sin(turn[k]) * d]
  }
  const pos: number[] = [], rock: number[] = []
  const face = (a: number[], b: number[], c: number[], fresh: number): void => {
    for (const p of [a, b, c]) {
      pos.push(...p)
      rock.push(0.25 * (1 - fresh), fresh, clamp(0.9 - p[1] * 2.2, 0, 1))
    }
  }
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < sides; i++) {
      const fresh = rnd() < 0.3 ? 0.8 : 0.15
      face(at(i, j), at(i, j + 1), at(i + 1, j), fresh)
      face(at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), fresh)
    }
  for (let i = 0; i < sides; i++) face(at(i, rings), [0.05, 0.97, -0.04], at(i + 1, rings), 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aRock', new THREE.Float32BufferAttribute(rock, 3))
  g.computeVertexNormals()
  const uv = new Float32Array((pos.length / 3) * 2)
  for (let i = 0; i < uv.length / 2; i++) uv.set([Math.atan2(pos[i * 3 + 2], pos[i * 3]) / 3, pos[i * 3 + 1]], i * 2)
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

export interface Pillar {
  ahead: number
  left: number
  tall: number
  wide: number
  /** when it breaks through (s after the blow) */
  at: number
  turn: number
  lean: number
}

/** The row of columns: small ones first, to either side of the line in turn, and a great one with its shards at the end. */
export function pillarRow(count: number, seed: number): Pillar[] {
  const rnd = makeRng(Math.floor(seed * 1e6) + 1)
  const { reach, run } = FINISHERS.stone
  const row = count - 3
  const out: Pillar[] = []
  const add = (ahead: number, left: number, tall: number, wide: number, lean: number): void => {
    // when the front gets there: finisherFront the other way round
    const at = run * (1 - (1 - Math.min(1, ahead / reach)) ** (1 / 1.25))
    out.push({ ahead, left, tall, wide, at, turn: rnd() * Math.PI * 2, lean })
  }
  for (let i = 0; i < row; i++) {
    const u = (i + 0.5) / row
    const side = i % 2 ? 1 : -1
    add(0.9 + u * 3, side * (0.12 + 0.3 * rnd()), 0.55 + 0.75 * u + rnd() * 0.25, 0.5 + 0.25 * u + rnd() * 0.12, 0.2 + rnd() * 0.2)
  }
  add(reach - 0.75, 0, 2.5, 1.15, 0.12)
  add(reach - 1.05, 0.75, 1.5 + rnd() * 0.3, 0.75, 0.3)
  add(reach - 0.95, -0.8, 1.3 + rnd() * 0.3, 0.7, 0.34)
  return out
}

/** How much of a column stands over the ground, `t` seconds after it broke through: up in a tenth, past its height and back. */
export function pillarRise(t: number, left: number): number {
  if (t <= 0) return 0
  const up = Math.min(1, t / 0.11)
  const rise = up < 1 ? 1.08 * (1 - (1 - up) ** 2) : 1 + 0.08 * Math.exp(-(t - 0.11) * 16)
  return rise * smooth(0, 0.55, left)
}

export const MOST_PILLARS = 11
const M = new THREE.Matrix4()
const P = new THREE.Vector3()
const S = new THREE.Vector3()
const Q = new THREE.Quaternion()
const TURN = new THREE.Quaternion()
const AXIS = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
const V = new THREE.Vector3()

/** The Bedrock Surge: columns in one instanced mesh, and the split ground under them in another. */
export class Bedrock {
  readonly columns: THREE.InstancedMesh
  readonly cracks: THREE.InstancedMesh
  readonly rows: Pillar[][] = Array.from({ length: SLOTS }, () => [])
  private readonly map: THREE.DataTexture
  private readonly crackMat: THREE.ShaderMaterial
  private readonly open: THREE.InstancedBufferAttribute

  constructor(private readonly ground: (x: number, z: number) => number) {
    this.columns = new THREE.InstancedMesh(column(), rockMaterial(), SLOTS * MOST_PILLARS)
    this.columns.name = 'eb-chain-columns'
    this.columns.castShadow = this.columns.receiveShadow = true
    this.map = new THREE.DataTexture(fractureMap(), FRACTURE.size * 2, FRACTURE.size, THREE.RGBAFormat)
    this.map.generateMipmaps = true
    this.map.minFilter = THREE.LinearMipmapLinearFilter
    this.map.magFilter = THREE.LinearFilter
    this.map.anisotropy = 4
    this.map.needsUpdate = true
    this.crackMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: this.map }, ...WATER_LIGHT },
      vertexShader: /* glsl */ `
        attribute vec3 iOpen; // how far it has run, how much of it is left, which picture
        varying vec2 vUv;
        varying vec3 vOpen;
        void main() {
          vUv = uv;
          vOpen = iOpen;
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uSunCol, uSkyCol;
        varying vec2 vUv;
        varying vec3 vOpen;
        void main() {
          vec4 m = texture2D(uMap, vec2((vUv.x + vOpen.z) * 0.5, vUv.y));
          // the split runs out from the blow (picture 0), the star from its middle (picture 1)
          float when = vOpen.z < 0.5 ? vUv.y : m.g;
          float here = smoothstep(when - 0.02, when + 0.12, vOpen.x * 1.14);
          float deep = smoothstep(0.62, 0.86, m.r) * here, rim = smoothstep(0.25, 0.6, m.r) * here;
          float soil = m.a * here;
          float a = max(deep * 0.95, max(rim * 0.45, soil * 0.55)) * vOpen.y;
          if (a < 0.01) discard;
          vec3 c = mix(vec3(0.17, 0.12, 0.075), vec3(0.012, 0.009, 0.007), deep) * (uSkyCol * 0.6 + uSunCol * 0.6);
          gl_FragColor = vec4(c, a);
          ${SCREEN}
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
    this.crackMat.customProgramCacheKey = () => 'eb-chain-cracks'
    // (u to the left, v ahead)
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI)
    this.open = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage)
    flat.setAttribute('iOpen', this.open)
    this.cracks = new THREE.InstancedMesh(flat, this.crackMat, SLOTS * 2)
    this.cracks.name = 'eb-chain-cracks'
    this.cracks.renderOrder = 1
    this.cracks.userData.noAO = true
    for (const m of [this.columns, this.cracks]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false
      m.count = 0
      m.visible = false
    }
  }

  draw(casts: readonly Cast[]): void {
    const { life, reach, run } = FINISHERS.stone
    let n = 0, k = 0
    casts.forEach((c, s) => {
      if (!c.on) return
      for (const p of this.rows[s]) {
        const up = pillarRise(c.age - p.at, life - c.age)
        if (up <= 0) continue
        const x = c.x + c.cos * p.left + c.sin * p.ahead, z = c.z - c.sin * p.left + c.cos * p.ahead
        // it leans the way the blow went, and out to its own side
        AXIS.set(c.cos - c.sin * p.left * -0.8, 0, -c.sin - c.cos * p.left * 0.8).normalize()
        Q.setFromAxisAngle(AXIS, p.lean).multiply(TURN.setFromAxisAngle(UP, p.turn))
        // (all of it is there from the start, sunk; its foot stays 0.15 m down)
        this.columns.setMatrixAt(n++, M.compose(P.set(x, this.ground(x, z) - 0.15 - (1 - up) * (p.tall + 0.1), z), Q, S.set(p.wide, p.tall + 0.15, p.wide)))
      }
      const gone = 1 - smooth(life - 0.5, life, c.age)
      this.lay(k, c, reach / 2, 3, reach * 1.05)
      this.open.setXYZ(k++, finisherFront('stone', c.age) / reach, gone, 0)
      this.lay(k, c, reach - 0.8, 4, 4)
      this.open.setXYZ(k++, smooth(run * 0.7, run + 0.12, c.age), gone, 1)
    })
    this.columns.count = n
    this.cracks.count = k
    this.columns.visible = n > 0
    this.cracks.visible = k > 0
    if (!k) return
    this.columns.instanceMatrix.needsUpdate = this.cracks.instanceMatrix.needsUpdate = this.open.needsUpdate = true
  }

  /** A picture on the ground, `ahead` of the fighter, tilted as the ground is there. */
  private lay(i: number, c: Cast, ahead: number, wide: number, long: number): void {
    const x = c.x + c.sin * ahead, z = c.z + c.cos * ahead
    const l = long / 2, w = wide / 2
    const rise = (this.ground(x + c.sin * l, z + c.cos * l) - this.ground(x - c.sin * l, z - c.cos * l)) / long
    const bank = (this.ground(x + c.cos * w, z - c.sin * w) - this.ground(x - c.cos * w, z + c.sin * w)) / wide
    P.set(c.cos, bank, -c.sin).normalize()
    V.set(c.sin, rise, c.cos).normalize()
    AXIS.crossVectors(V, P).normalize()
    V.crossVectors(P, AXIS)
    M.makeBasis(P, AXIS, V)
    M.scale(S.set(wide, 1, long)).setPosition(x, this.ground(x, z) + 0.02, z)
    this.cracks.setMatrixAt(i, M)
  }

  dispose(): void {
    this.columns.geometry.dispose()
    this.columns.dispose()
    this.cracks.geometry.dispose()
    this.cracks.dispose()
    this.crackMat.dispose()
    this.map.dispose()
  }
}
