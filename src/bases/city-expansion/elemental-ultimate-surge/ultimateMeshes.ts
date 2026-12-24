// The bodies of the four ultimates: a sun, its corona and its prominences; a wave that turns to a glacier; rings of reared
// plates over split ground; a whirlwind. One mesh for each element however many are out, but two for tide and stone.
//
// Each is told only where a blast is (`Shot`); how far out it has got is ultimates.ts `blastFront`, the rules' own.
import * as THREE from 'three'
import { rockMaterial } from '../../../game/earth-visuals.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { FRACTURE, fractureMap } from '../../../game/fracture-map.ts'
import { WATER_LIGHT, waterMaterial } from '../../../game/water-visuals.ts'
import { clamp, makeRng } from '../../core/index.ts'
import { risen, smooth, type Blade, type Plate } from './ultimateLayout.ts'
import { ULTIMATES, blastFront, blastHalf } from './ultimates.ts'

/** Most of one element out at once; the oldest makes way. */
export const SLOTS = 2

/** One blast on screen. Before the blow `age` is minus: -1 = nothing gathered, 0 = about to go off (flame's sun). */
export interface Shot {
  on: boolean
  age: number
  x: number
  y: number
  z: number
  yaw: number
  sin: number
  cos: number
  reach: number
  seed: number
  /** how the ground rises along x and along z (m a metre) */
  tiltX: number
  tiltZ: number
}

type Ground = (x: number, z: number) => number

const f3 = (v: number): string => v.toFixed(3)

/** The game draws into a picture that is toned later (these lines then do nothing); a page that draws straight to the screen needs it done here. */
const PLAIN_END = '#include <tonemapping_fragment>\n#include <colorspace_fragment>'
const GLOW_END = /* glsl */ `
  float ebCover = clamp(max(gl_FragColor.a, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))), 1e-3, 1.0);
  gl_FragColor.rgb /= ebCover;
  ${PLAIN_END}
  gl_FragColor.rgb *= ebCover;`

/** Sheets of cells in one piece: position = (0..1 across, 0..1 up or along, which sheet). */
function sheets(list: readonly (readonly [cols: number, rows: number, count: number])[]): THREE.InstancedBufferGeometry {
  const pos: number[] = [], index: number[] = []
  let sheet = 0
  for (const [cols, rows, times] of list)
    for (let l = 0; l < times; l++, sheet++) {
      const base = pos.length / 3
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) pos.push(i / cols, j / rows, sheet)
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

const PLACE = /* glsl */ `
  uniform float uTime;
  attribute vec4 iAt;   // the ground struck, yaw
  attribute vec4 iGo;   // front (m), reach (m), age (s), seed
  attribute vec2 iTilt; // the ground's rise along x and z
  varying vec3 vQ;
  varying vec4 vGo;
  varying float vRim;
  varying float vNear;
  // round the blast: r metres out at angle a, up metres over the ground there
  vec3 ebRound(float a, float r, float up) {
    vec2 o = vec2(sin(a + iAt.w), cos(a + iAt.w)) * r;
    return vec3(iAt.x + o.x, iAt.y + up + dot(o, iTilt), iAt.z + o.y);
  }
  // what lies on the ground counts as a little nearer, so a rise in it does not cut holes
  vec4 ebNear(vec3 p, float by) {
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vec4 at = projectionMatrix * mv;
    mv.xyz *= 1.0 - min(0.4, by / length(mv.xyz));
    vec4 near = projectionMatrix * mv;
    at.z = near.z / near.w * at.w;
    return at;
  }
`

/** A body made in its shader, one instance a blast. */
export class Flow {
  readonly mesh: THREE.Mesh
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly go = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly tilt = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 2), 2).setUsage(THREE.DynamicDrawUsage)
  private readonly mat: THREE.ShaderMaterial

  constructor(name: string, private readonly faction: 'flame' | 'gale', private readonly geo: THREE.InstancedBufferGeometry, time: { value: number }, vert: string, frag: string) {
    geo.setAttribute('iAt', this.at)
    geo.setAttribute('iGo', this.go)
    geo.setAttribute('iTilt', this.tilt)
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uNoise: noiseUniform(), ...WATER_LIGHT },
      vertexShader: `${PLACE}${vert.replace('void main()', 'void body()')}
void main() { body(); vNear = smoothstep(0.6, 3.2, gl_Position.w); }`, fragmentShader: `uniform float uTime;\nvarying vec3 vQ;\nvarying vec4 vGo;\nvarying float vRim;\nvarying float vNear;\n${FLOW_GLSL}${frag}`,
      side: THREE.DoubleSide, ...OVER_AND_GLOW,
    })
    this.mat.customProgramCacheKey = () => name
    this.mesh = new THREE.Mesh(geo, this.mat)
    this.mesh.name = name
    this.mesh.frustumCulled = this.mesh.visible = false
    this.mesh.renderOrder = 5
    this.mesh.userData.noAO = true
  }

  draw(shots: readonly Shot[]): void {
    let n = 0
    for (const s of shots) {
      if (!s.on) continue
      this.at.setXYZW(n, s.x, s.y, s.z, s.yaw)
      this.go.setXYZW(n, blastFront(this.faction, s.age, s.reach), s.reach, s.age, s.seed)
      this.tilt.setXY(n++, s.tiltX, s.tiltZ)
    }
    this.geo.instanceCount = n
    this.mesh.visible = n > 0
    if (n) this.at.needsUpdate = this.go.needsUpdate = this.tilt.needsUpdate = true
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

// ---------------------------------------------------------------------------------------------- flame

/** Loops of fire thrown up off the sun and down to the ground, like the ones on the real one. */
const LOOPS = 9
/** Sheets: 0 burning ground, 1-2 the front's wall of flame, 3-4 the corona, 5 the sun, then the loops. */
export const eruption = (time: { value: number }): Flow => {
  const life = ULTIMATES.flame.life
  return new Flow('eb-surge-eruption', 'flame', sheets([[56, 9, 1], [56, 6, 2], [32, 12, 2], [20, 12, 1], [22, 2, LOOPS]]), time, /* glsl */ `
    void main() {
      float u = position.x, v = position.y, sheet = position.z, a = u * 6.283185, age = iGo.z;
      vQ = position;
      vGo = iGo;
      vRim = 0.0;
      vec4 none = vec4(3.0, 3.0, 3.0, 1.0);
      if (sheet > 4.5 && sheet < 5.5) {
        // gathered over the raised hands, then driven down into the ground
        float k = clamp(age + 1.0, 0.0, 1.0), down = smoothstep(-0.16, 0.0, age);
        float b = v * 3.141593, r = 0.08 + 0.42 * k * k;
        vec3 n = vec3(sin(b) * sin(a), cos(b), sin(b) * cos(a));
        vec3 mid = iAt.xyz + vec3(sin(iAt.w), 0.0, cos(iAt.w)) * 0.45 * down + vec3(0.0, mix(2.4, 0.5, down * down), 0.0);
        vec3 p = mid + n * r;
        vRim = dot(n, normalize(cameraPosition - p));
        gl_Position = age < 0.0 && k > 0.02 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : none;
        return;
      }
      if (age < 0.0) { gl_Position = none; return; }
      if (sheet < 0.5) {
        gl_Position = ebNear(ebRound(a, v * iGo.x, 0.05), 0.5);
      } else if (sheet < 2.5) {
        // it stands on the front, one leaf blown outward and one curling back
        float in1 = sheet - 1.0, high = (1.0 + 1.5 * smoothstep(0.0, 0.3, age)) * (1.0 - 0.35 * in1);
        float r = max(0.3, iGo.x - 0.5 * in1) + (in1 < 0.5 ? 0.5 : -0.4) * v * v;
        gl_Position = projectionMatrix * viewMatrix * vec4(ebRound(a, r, v * high - 0.15), 1.0);
      } else if (sheet < 4.5) {
        float in1 = sheet - 3.0, b = v * 1.65;
        float r = (0.6 + 3.6 * (1.0 - exp(-7.0 * age)) + 0.5 * age) * (1.0 - 0.25 * in1);
        vec3 n = vec3(sin(b) * sin(a), cos(b), sin(b) * cos(a));
        vec3 p = ebRound(a - iAt.w, sin(b) * r, cos(b) * r * 1.15);
        vRim = dot(n, normalize(cameraPosition - p));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      } else {
        // along the loop by u, across it by v; it grows out of the sun, lands, and lets go at its foot
        float i = sheet - 6.0, h = fract(sin(i * 12.99 + iGo.w * 40.0) * 437.58);
        float turn = (i + 0.6 * h) / ${LOOPS}.0 * 6.283185, late = 0.03 + 0.12 * h;
        float out1 = iGo.y * (0.42 + 0.4 * fract(h * 7.3)), high = 2.6 + 2.6 * fract(h * 3.1);
        float grown = smoothstep(0.0, 0.34, age - late), gone = smoothstep(0.42, 1.05, age - late);
        float s = mix(gone * 0.92, grown, u);
        vec3 p = ebRound(turn + 0.25 * sin(s * 3.14) * (h - 0.5), 0.9 + out1 * s, 4.0 * s * (1.0 - s) * high);
        float s2 = s + 0.02;
        vec3 q = ebRound(turn + 0.25 * sin(s2 * 3.14) * (h - 0.5), 0.9 + out1 * s2, 4.0 * s2 * (1.0 - s2) * high);
        vec3 side = normalize(cross(q - p, cameraPosition - p) + 1e-5);
        p += side * (v - 0.5) * (0.5 + 0.75 * sin(u * 3.14159)) * (1.0 + 0.5 * gone);
        vRim = 1.0 - gone;
        gl_Position = grown > 0.01 && gone < 0.99 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : none;
      }
    }`, /* glsl */ `
    void main() {
      float u = vQ.x, v = vQ.y, sheet = vQ.z, age = vGo.z, seed = vGo.w, k = clamp(age / ${f3(life)}, 0.0, 1.0);
      float a, heat, cover = 0.85;
      if (sheet < 0.5) {
        // the ground burns, hottest at the front, and goes out from the middle
        float r = v * vGo.x;
        vec2 p = vec2(sin(u * 6.283185), cos(u * 6.283185)) * r;
        vec2 w = ebNoise(p * 0.05 + seed).rg - 0.5;
        float n = ebNoise(p * 0.09 + w * 0.3 + seed + vec2(0.0, uTime * 0.05)).r, n2 = ebNoise(p * 0.21 - w * 0.4 - uTime * 0.09).g;
        float vein = ebNoise(p * 0.07 - w * 0.2).b;
        float body = n * 0.75 + n2 * 0.5 + 0.35 * v * v - 0.42 - smoothstep(0.2, 0.9, k) * 0.75;
        a = smoothstep(0.02, 0.4, body) * smoothstep(1.0, 0.9, v);
        heat = clamp(body * 0.62 + vein * 0.26 * (1.0 - k), 0.0, 1.0);
        cover = 0.75;
      } else if (sheet < 2.5) {
        float n = ebNoise(vec2(u * 5.0 + seed + sheet * 0.3, v * 0.34 - uTime * 1.3)).r;
        float n2 = ebNoise(vec2(u * 11.0 - seed, v * 0.7 - uTime * 2.2)).g;
        float body = 0.95 + (n - 0.5) * 1.5 + (n2 - 0.5) * 0.5 - v * 1.15 - smoothstep(0.2, 0.62, k) * 1.7;
        a = smoothstep(0.0, 0.35, body) * smoothstep(0.02, 0.16 + 0.2 * n2, v);
        heat = clamp(body * 0.52 + (n2 - 0.5) * 0.45, 0.0, 1.0);
        cover = 0.7;
      } else if (sheet < 4.5) {
        // the corona: a skin of fire, torn open from its crown as it swells
        // (whole numbers of tiles round it, so it has no seam)
        float up = v * 0.55 - age * 0.5 + seed + sheet * 0.21;
        vec2 w = ebNoise(vec2(u * 2.0, up * 0.6)).rg - 0.5;
        float n = ebNoise(vec2(u * 3.0 + w.x * 0.25, up * 1.4 + w.y * 0.25)).r, n2 = ebNoise(vec2(u * 7.0 - w.y * 0.4, up * 3.1)).g;
        float face = abs(vRim);
        float body = 0.5 + (n - 0.5) * 1.5 + (n2 - 0.5) * 0.6 - 0.2 * v - smoothstep(0.02, 0.42, age) * 1.2;
        a = smoothstep(0.0, 0.35, body) * (0.4 + 0.6 * (1.0 - face)) * smoothstep(1.0, 0.75, v);
        heat = clamp(body * 0.62 + 0.16 * (1.0 - face) + 0.3 * smoothstep(0.1, 0.0, age), 0.0, 1.0);
        cover = 0.7;
      } else if (sheet < 5.5) {
        // the sun itself: granules, dark spots, a bright limb
        float n = ebNoise(vec2(u + uTime * 0.12, v * 0.6 + seed)).r, n2 = ebNoise(vec2(u * 2.0 - uTime * 0.2, v * 1.3 + seed)).b;
        a = smoothstep(0.0, 0.3, vRim);
        heat = clamp(0.36 + 0.42 * n + 0.3 * n2 - 0.5 * smoothstep(0.62, 0.85, n) + 0.12 * vRim, 0.0, 1.0);
        cover = 0.95;
      } else {
        float d = abs(v - 0.5) * 2.0;
        float n = ebNoise(vec2(u * 0.8 - uTime * 1.1 + sheet * 0.37, v * 0.16 + seed)).r, n2 = ebNoise(vec2(u * 1.9 - uTime * 1.7, v * 0.3 + sheet * 0.19)).b;
        float body = 1.0 - d + (n - 0.5) * 1.1 + n2 * 0.2 - (1.0 - vRim) * 1.1;
        a = smoothstep(0.1, 0.5, body) * smoothstep(1.0, 0.7, d) * smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.94, u);
        heat = clamp(body * 0.5 + n2 * 0.2, 0.0, 1.0);
        cover = 0.6;
      }
      a *= vNear;
      if (a < 0.01) discard;
      gl_FragColor = vec4(ebFire(heat) * a, a * cover);
      ${GLOW_END}
    }`)
}

// ---------------------------------------------------------------------------------------------- gale

/** Sheets: 0-2 the funnel, one inside another; 3 what it sweeps off the ground; 4 the blast's wall of air. */
export const vortex = (time: { value: number }): Flow => {
  const { delay, life } = ULTIMATES.gale
  return new Flow('eb-surge-vortex', 'gale', sheets([[40, 18, 3], [48, 8, 1], [56, 5, 1]]), time, /* glsl */ `
    void main() {
      float u = position.x, h = position.y, sheet = position.z, a = u * 6.283185, age = iGo.z;
      vQ = position;
      vGo = iGo;
      vRim = 0.0;
      // it draws together, tightest just before it lets go
      float draw = smoothstep(0.0, ${f3(delay)}, age), loose = smoothstep(${f3(delay)}, ${f3(delay + 0.5)}, age);
      if (age < 0.0) { gl_Position = vec4(3.0, 3.0, 3.0, 1.0); return; }
      if (sheet < 2.5) {
        float foot = mix(iGo.y * 0.4, 0.85, draw) + loose * iGo.y * 0.45;
        float mouth = mix(iGo.y * 0.5, 3.3, draw) + loose * iGo.y * 0.4;
        float r = mix(foot, mouth, pow(h, 1.6)) * (1.0 - 0.24 * sheet);
        float tall = (2.0 + 7.0 * smoothstep(0.0, 0.65, age)) * (1.0 - 0.08 * sheet);
        // it leans and wanders, its foot always over the spot
        float way = h * 3.4 - uTime * 3.2 + iGo.w * 6.0;
        vec3 p = ebRound(a, r * (1.0 + 0.05 * sin(a * 3.0 + h * 7.0 + uTime * 9.0)), h * tall - 0.1) + vec3(sin(way), 0.0, cos(way)) * 0.55 * h * h;
        vec3 n = ebRound(a, 1.0, -0.35) - iAt.xyz;
        vRim = 1.0 - abs(dot(normalize(n), normalize(cameraPosition - p)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      } else if (sheet < 3.5) {
        gl_Position = ebNear(ebRound(a, iGo.y * h, 0.08), 0.6);
      } else {
        float r = iGo.x + 1.6 * loose;
        gl_Position = iGo.x > 0.05 ? projectionMatrix * viewMatrix * vec4(ebRound(a, r + 0.9 * h * h, 2.3 * h - 0.1), 1.0) : vec4(3.0, 3.0, 3.0, 1.0);
      }
    }`, /* glsl */ `
    uniform vec3 uSunCol, uSkyCol;
    void main() {
      float u = vQ.x, h = vQ.y, sheet = vQ.z, age = vGo.z, seed = vGo.w;
      float gone = smoothstep(${f3(delay)}, ${f3(life * 0.86)}, age);
      vec3 light = uSkyCol * 0.6 + uSunCol * 0.45;
      vec3 dust = vec3(0.52, 0.43, 0.31) * light;
      float a, k;
      vec3 c;
      if (sheet < 2.5) {
        // (only what goes round moves, so the streaks are true helices)
        float q = u + h * (0.9 + 0.4 * sheet) + uTime * (1.3 + 0.5 * sheet) + seed;
        vec2 air = ebStreak(vec2(q, 0.0), vec2(h * 0.8, sheet * 0.37 + seed));
        float line = smoothstep(0.7, 0.96, ebNoise(vec2(q * 2.0, h * 0.9 + sheet * 0.3)).b);
        // (thin where it is seen edge on: air has no outline)
        float soft = smoothstep(1.0, 0.55, vRim);
        float ends = smoothstep(0.0, 0.06, h) * smoothstep(1.0, 0.72, h);
        a = (0.03 + air.x * 0.46 + air.y * 0.34 + line * 0.34) * ends * soft * smoothstep(0.0, 0.25, age) * (1.0 - gone);
        a *= gl_FrontFacing ? 1.0 : 0.55;
        k = clamp(air.y * 0.75 + line * 0.6, 0.0, 1.0);
        c = mix(ebWind(k) * light, dust * (0.75 + 0.5 * k), smoothstep(0.42, 0.0, h) * 0.75);
      } else if (sheet < 3.5) {
        // arms of dust wind in to the foot, then are swept off by the blast
        float r = h * vGo.y;
        float q = u * 1.0 + log(max(r, 0.4)) * 0.42 + uTime * 0.5;
        float arm = ebNoise(vec2(q * 2.0, h * 0.3 + seed)).r * 0.65 + ebNoise(vec2(q * 5.0, h * 0.9 - seed)).g * 0.45;
        float swept = age > ${f3(delay)} ? smoothstep(vGo.x - 2.5, vGo.x, r) : 1.0;
        a = smoothstep(0.44, 0.82, arm) * 0.62 * smoothstep(1.0, 0.7, h) * smoothstep(0.0, 0.3, age) * (1.0 - gone) * swept;
        c = mix(dust, ebWind(0.8) * light, 0.35 * arm);
      } else {
        float n = ebNoise(vec2(u * 6.0 + seed, h * 0.3 - age * 0.9)).r, s = ebNoise(vec2(u * 14.0, h * 0.4 - age * 1.4)).b;
        float out1 = smoothstep(${f3(delay + 0.12)}, ${f3(delay + 0.55)}, age);
        a = clamp(1.05 - h * 1.1 + (n - 0.5) * 0.9 + s * 0.25 - out1 * 1.3, 0.0, 1.0) * 0.75 * smoothstep(0.0, 0.12, h);
        c = mix(dust * 1.1, ebWind(0.6 + 0.4 * s) * light, smoothstep(0.0, 0.6, h + (n - 0.5) * 0.5));
      }
      a *= vNear;
      if (a < 0.01) discard;
      a = min(a, 0.88);
      gl_FragColor = vec4(c * a, a * 0.92);
      ${GLOW_END}
    }`)
}

// ---------------------------------------------------------------------------------------------- tide

const COLS = 36
/** The wave across its crest, back foot to the lip that hangs over: ahead (of its height), up. The last four lean out as it curls. */
const WAVE: readonly (readonly [number, number])[] = [[-2, 0], [-1.45, 0.16], [-0.95, 0.4], [-0.52, 0.68], [-0.18, 0.89], [0.1, 1], [0.34, 0.97], [0.52, 0.84], [0.56, 0.66], [0.48, 0.5]]
const ROWS = WAVE.length

/** A crystal 1 m tall, about 1 m through, its foot at 0: six uneven faces, a slanting point. */
function crystal(): THREE.BufferGeometry {
  const rnd = makeRng(47)
  const turn = Array.from({ length: 6 }, (_, i) => ((i + (rnd() - 0.5) * 0.5) / 6) * Math.PI * 2)
  const wide = turn.map(() => 0.36 + rnd() * 0.16), neck = turn.map(() => 0.58 + rnd() * 0.24)
  const pos: number[] = []
  const at = (i: number, top: boolean): number[] => {
    const k = i % 6, r = wide[k] * (top ? 0.74 : 1)
    return [Math.cos(turn[k]) * r, top ? neck[k] : 0, Math.sin(turn[k]) * r]
  }
  for (let i = 0; i < 6; i++) {
    pos.push(...at(i, false), ...at(i, true), ...at(i + 1, false), ...at(i + 1, false), ...at(i, true), ...at(i + 1, true))
    pos.push(...at(i, true), 0.1, 1, -0.06, ...at(i + 1, true))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  g.computeVertexNormals()
  return g
}

const M = new THREE.Matrix4()
const P = new THREE.Vector3()
const S = new THREE.Vector3()
const Q = new THREE.Quaternion()
const TURN = new THREE.Quaternion()
const AXIS = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

/** Something standing at (x, z): leaning by `lean` toward (wx, wz), its foot `sunk` under the ground. */
function stand(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, wx: number, wz: number, lean: number, turn: number, sx: number, sy: number, sz: number): void {
  AXIS.set(wz, 0, -wx).normalize()
  Q.setFromAxisAngle(AXIS, lean).multiply(TURN.setFromAxisAngle(UP, turn))
  mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)))
}

const pool = (geo: THREE.BufferGeometry, mat: THREE.Material, most: number, name: string): THREE.InstancedMesh => {
  const m = new THREE.InstancedMesh(geo, mat, most)
  m.name = name
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  m.frustumCulled = m.visible = false
  m.count = 0
  return m
}

/** The Glacier Tidal Wave: a curling wave laid on the ground as it runs, and the ice it leaves. */
export class Glacier {
  static readonly MOST = 30
  readonly wave: THREE.Mesh
  readonly ice: THREE.InstancedMesh
  readonly blades: Blade[][] = Array.from({ length: SLOTS }, () => [])
  private readonly geo = new THREE.BufferGeometry()
  private readonly water = waterMaterial('water', true, true, 0.55)
  private readonly frozen = waterMaterial('ice', false, false, 0.78)
  private readonly pos: THREE.BufferAttribute
  private readonly alpha: THREE.BufferAttribute
  private readonly per = (COLS + 1) * ROWS

  constructor(private readonly time: { value: number }, private readonly ground: Ground) {
    const n = this.per * SLOTS
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.alpha = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage)
    const uv = new Float32Array(n * 2), index: number[] = []
    for (let s = 0; s < SLOTS; s++)
      for (let i = 0; i <= COLS; i++)
        for (let j = 0; j < ROWS; j++) {
          const o = s * this.per + i * ROWS + j
          uv.set([i / COLS, j / (ROWS - 1)], o * 2)
          if (i < COLS && j < ROWS - 1) index.push(o, o + 1, o + ROWS, o + 1, o + ROWS + 1, o + ROWS)
        }
    this.geo.setAttribute('position', this.pos)
    this.geo.setAttribute('aAlpha', this.alpha)
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    this.geo.setIndex(index)
    for (const m of [this.water, this.frozen]) {
      const f = m.fragmentShader
      m.fragmentShader = `${f.slice(0, f.lastIndexOf('}'))}\n${PLAIN_END}\n}`
    }
    this.wave = new THREE.Mesh(this.geo, this.water)
    this.wave.name = 'eb-surge-wave'
    this.wave.frustumCulled = this.wave.visible = false
    this.wave.renderOrder = 5
    // (it hides what is behind it, or the far blades would show through the near ones)
    this.frozen.depthWrite = true
    this.frozen.side = THREE.FrontSide
    this.ice = pool(crystal(), this.frozen, SLOTS * Glacier.MOST, 'eb-surge-ice')
    this.ice.renderOrder = 4
    this.wave.userData.noAO = this.ice.userData.noAO = true
  }

  /** How high the crest stands, `age` seconds after the blow (m). */
  static height(age: number): number {
    const { run } = ULTIMATES.tide
    return 3.3 * smooth(0, 0.3, age) * (1 - smooth(run * 0.86, run + 0.3, age)) ** 0.8
  }

  draw(shots: readonly Shot[]): void {
    let waves = false, n = 0
    shots.forEach((c, s) => {
      const base = s * this.per
      const high = c.on && c.age >= 0 ? Glacier.height(c.age) : 0
      if (high > 0.02) {
        waves = true
        this.lay(c, base, high)
      } else this.alpha.array.fill(0, base, base + this.per)
      if (!c.on || c.age < 0) return
      for (const b of this.blades[s]) {
        const up = risen(c.age - b.at, ULTIMATES.tide.life - c.age)
        if (up <= 0) continue
        const x = c.x + c.cos * b.left + c.sin * b.ahead, z = c.z - c.sin * b.left + c.cos * b.ahead
        const wx = c.sin * b.lean + c.cos * b.out, wz = c.cos * b.lean - c.sin * b.out
        stand(this.ice, n++, x, this.ground(x, z) - 0.12, z, wx, wz, Math.hypot(b.lean, b.out), b.turn, b.wide * (0.5 + 0.5 * up), (b.tall + 0.12) * up, b.wide * (0.5 + 0.5 * up))
      }
    })
    this.wave.visible = waves
    this.ice.count = n
    this.ice.visible = n > 0
    if (waves) this.pos.needsUpdate = this.alpha.needsUpdate = true
    if (n) this.ice.instanceMatrix.needsUpdate = true
    this.water.uniforms.uTime.value = this.frozen.uniforms.uTime.value = this.time.value
  }

  private lay(c: Shot, base: number, high: number): void {
    const front = Math.max(0.6, blastFront('tide', c.age, c.reach))
    const half = blastHalf('tide', front, c.reach)
    const curl = 0.3 + 1.05 * smooth(0.15, 0.8, c.age)
    const seen = smooth(0, 0.08, c.age) * smooth(0.02, 0.5, high)
    const t = this.time.value
    for (let i = 0; i <= COLS; i++) {
      const u = (i / COLS) * 2 - 1
      const full = Math.max(0, 1 - u * u) ** 0.5
      const h = high * full * (1 + 0.06 * Math.sin(u * 4 + c.seed * 9 + t * 5) + 0.03 * Math.sin(u * 12 - t * 8))
      const ahead = front - 1.1 * u * u - 0.5 * h * curl, left = u * half
      const gx = c.x + c.cos * left + c.sin * ahead, gz = c.z - c.sin * left + c.cos * ahead
      const floor = this.ground(gx, gz) + 0.02
      for (let j = 0; j < ROWS; j++) {
        const [a, up] = WAVE[j]
        // (its back never reaches behind the fighter)
        const out = Math.max((j > 5 ? a * curl : a) * h * 0.85, 0.4 - ahead)
        const o = base + i * ROWS + j
        this.pos.setXYZ(o, gx + c.sin * out, floor + up * h, gz + c.cos * out)
        this.alpha.setX(o, seen * Math.min(1, full * 1.6) * (j === 0 ? 0.25 : j === 1 ? 0.7 : 1))
      }
    }
  }

  dispose(): void {
    this.geo.dispose()
    this.water.dispose()
    this.ice.geometry.dispose()
    this.ice.dispose()
    this.frozen.dispose()
  }
}

// ---------------------------------------------------------------------------------------------- stone
/** A plate of broken ground 1 m each way, its foot at 0, its broad side toward z: a torn outline, split faces, soil at its foot. */
function plate(): THREE.BufferGeometry {
  const rnd = makeRng(83)
  const line: [number, number][] = [[-0.44, 0], [-0.5, 0.33], [-0.42, 0.68], [-0.27, 0.9], [-0.04, 0.84], [0.13, 1], [0.34, 0.8], [0.4, 0.5], [0.5, 0.24], [0.45, 0]]
  const pos: number[] = [], rock: number[] = []
  const face = (fresh: number, ...c: number[][]): void => {
    for (const p of c) {
      pos.push(...p)
      rock.push(0.2 * (1 - fresh), fresh, clamp(0.95 - p[1] * 2, 0, 1))
    }
  }
  const front = line.map(([x, y]) => [x * 0.96, y, 0.5 * (0.7 + rnd() * 0.3) * (1 - 0.45 * y)])
  const back = line.map(([x, y]) => [x, y * 0.97, -0.5 * (0.7 + rnd() * 0.3) * (1 - 0.45 * y)])
  // each broad side is broken over a crest off its middle
  const near = [0.07, 0.46, 0.5], far = [-0.09, 0.55, -0.48]
  for (let i = 0; i < line.length; i++) {
    const j = (i + 1) % line.length, fresh = rnd() < 0.45 ? 0.85 : 0.15
    face(fresh, front[j], front[i], near)
    face(fresh * 0.6, back[i], back[j], far)
    face(0.9, front[i], front[j], back[i])
    face(0.9, back[i], front[j], back[j])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aRock', new THREE.Float32BufferAttribute(rock, 3))
  g.computeVertexNormals()
  const uv = new Float32Array((pos.length / 3) * 2)
  for (let i = 0; i < uv.length / 2; i++) uv.set([pos[i * 3] + pos[i * 3 + 2], pos[i * 3 + 1]], i * 2)
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** The Tectonic Shatter: its plates, and the star of cracks they stand in. */
export class Shatter {
  static readonly MOST = 34
  readonly plates: THREE.InstancedMesh
  readonly cracks: THREE.InstancedMesh
  readonly rows: Plate[][] = Array.from({ length: SLOTS }, () => [])
  private readonly map: THREE.DataTexture
  private readonly mat: THREE.ShaderMaterial
  private readonly open = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 2), 2).setUsage(THREE.DynamicDrawUsage)

  constructor(private readonly ground: Ground) {
    this.plates = pool(plate(), rockMaterial(), SLOTS * Shatter.MOST, 'eb-surge-plates')
    this.plates.castShadow = this.plates.receiveShadow = true
    this.map = new THREE.DataTexture(fractureMap(), FRACTURE.size * 2, FRACTURE.size, THREE.RGBAFormat)
    this.map.generateMipmaps = true
    this.map.minFilter = THREE.LinearMipmapLinearFilter
    this.map.magFilter = THREE.LinearFilter
    this.map.anisotropy = 4
    this.map.needsUpdate = true
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: this.map }, ...WATER_LIGHT },
      vertexShader: /* glsl */ `
        attribute vec2 iOpen; // how far it has run (0..1), how much of it is left
        varying vec2 vP, vOpen;
        void main() {
          vP = position.xz;
          vOpen = iOpen;
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uSunCol, uSkyCol;
        varying vec2 vP, vOpen;
        // the star of the fracture map (its right half), turned and sized
        vec4 star(vec2 p, float turn, float size) {
          float s = sin(turn), c = cos(turn);
          vec2 q = mat2(c, s, -s, c) * p / size;
          if (max(abs(q.x), abs(q.y)) > 0.99) return vec4(0.0, 1.0, 0.0, 0.0);
          return texture2D(uMap, vec2(0.75 + q.x * 0.25, q.y * 0.5 + 0.5));
        }
        void main() {
          // a great star, and a finer one inside it so it does not look blown up
          vec4 a = star(vP, 0.0, 1.0), b = star(vP, 1.1, 0.52);
          float ra = smoothstep(a.g - 0.02, a.g + 0.1, vOpen.x * 1.12), rb = smoothstep(b.g * 0.5 - 0.02, b.g * 0.5 + 0.1, vOpen.x);
          float deep = max(smoothstep(0.6, 0.8, a.r) * ra, smoothstep(0.62, 0.84, b.r) * rb);
          float lip = max(smoothstep(0.25, 0.6, a.r) * ra, smoothstep(0.3, 0.62, b.r) * rb);
          float soil = max(a.a * ra, b.a * rb);
          float r = length(vP), bare = smoothstep(vOpen.x, vOpen.x - 0.3, r) * smoothstep(1.0, 0.4, r) * (0.28 + 0.3 * a.b);
          float cover = max(deep * 0.96, max(lip * 0.6, max(soil * 0.6, bare))) * vOpen.y;
          if (cover < 0.01) discard;
          vec3 earth = mix(vec3(0.15, 0.11, 0.07), vec3(0.23, 0.17, 0.115), a.b);
          gl_FragColor = vec4(mix(earth, vec3(0.01, 0.008, 0.006), deep) * (uSkyCol * 0.6 + uSunCol * 0.6), cover);
          ${PLAIN_END}
        }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    })
    this.mat.customProgramCacheKey = () => 'eb-surge-cracks'
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    flat.setAttribute('iOpen', this.open)
    this.cracks = pool(flat, this.mat, SLOTS, 'eb-surge-cracks')
    this.cracks.renderOrder = 1
    this.cracks.userData.noAO = true
  }

  draw(shots: readonly Shot[]): void {
    const { life } = ULTIMATES.stone
    let n = 0, k = 0
    shots.forEach((c, s) => {
      if (!c.on || c.age < 0) return
      for (const p of this.rows[s]) {
        const up = risen(c.age - p.at, life - c.age, 0.11)
        if (up <= 0) continue
        const a = c.yaw + p.angle, wx = Math.sin(a), wz = Math.cos(a)
        const x = c.x + wx * p.out, z = c.z + wz * p.out
        // it is levered up: flat in the ground at first, then standing at its own lean
        const lean = p.lean + (1 - Math.min(1, up)) * 0.7
        stand(this.plates, n++, x, this.ground(x, z) - 0.2 - (1 - up) * p.tall * 0.8, z, wx, wz, lean, a + p.twist, p.wide, p.tall + 0.25, p.thick)
      }
      const size = c.reach * 1.04
      P.set(1, c.tiltX, 0).normalize()
      AXIS.set(0, c.tiltZ, 1).normalize()
      S.crossVectors(AXIS, P).normalize()
      AXIS.crossVectors(P, S)
      M.makeBasis(P, S, AXIS).scale(UP.set(size, 1, size)).setPosition(c.x, c.y + 0.03, c.z)
      UP.set(0, 1, 0)
      this.cracks.setMatrixAt(k, M)
      this.open.setXY(k++, blastFront('stone', c.age, c.reach) / c.reach, 1 - smooth(life - 0.6, life, c.age))
    })
    this.plates.count = n
    this.cracks.count = k
    this.plates.visible = n > 0
    this.cracks.visible = k > 0
    if (k) this.plates.instanceMatrix.needsUpdate = this.cracks.instanceMatrix.needsUpdate = this.open.needsUpdate = true
  }

  dispose(): void {
    // (the rock's own material belongs to the game)
    this.plates.geometry.dispose()
    this.plates.dispose()
    this.cracks.geometry.dispose()
    this.cracks.dispose()
    this.mat.dispose()
    this.map.dispose()
  }
}
