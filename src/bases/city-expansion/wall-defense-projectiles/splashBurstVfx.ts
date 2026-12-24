// What a shot from the wall looks like in the air and where it comes down, one look an element:
//   Flame  a ball of fire that rolls up, embers that bounce, a scorch whose cracks glow and cool
//   Tide   white water in jets, a crown of ice crystals round the splash, frost that feathers out and melts
//   Stone  slabs heaved up in a ring, rocks and clods, rolling dust, a cracked crater
//   Gale   a blast along the ground and a whirl over it, leaves carried round, a spiral scoured in the dust
// Three meshes for everything, written once and moved by the graphics card; soft fire, smoke and wind come from the game's
// own pool of cards. The front of every burst stops at the splash's radius: the rim the reticle showed.
import * as THREE from 'three'
import { Pool } from '../../../game/earth-debris.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import type { Plumes } from '../../../game/plume-visuals.ts'
import { plumes } from '../../../game/plumes.ts'
import { WATER_LIGHT } from '../../../game/water-visuals.ts'
import { type Rng, makeRng } from '../../core/index.ts'
import type { WallShotSpec } from './ammo.ts'
import { KIND, type LookTier, TIER_SHARE, Timed } from './looks.ts'
import { type Arc, type Vec3, arcAt } from './plungingArcSolver.ts'

export const SPLASH = {
  marks: 20,
  pieces: 320,
  /** Seconds the front takes to reach the rim, and a mark lies. */
  front: 0.32,
  mark: 7,
  /** The mark's square is this much wider than the splash. */
  past: 1.4,
} as const

const TAU = Math.PI * 2
const [LOOSE, STANDING, SHELL] = [0, 1, 2]

const PIECE_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 iA, iB, iC, iD; // place + born; throw (or the way it stands) + life; size, stretch, seed, kind; floor, pull, mode, spin
  varying vec3 vW, vO;
  varying vec4 vS; // kind, age 0..1, seed, mode
  mat3 basis(vec3 y) {
    vec3 x = normalize(cross(y, abs(y.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
    return mat3(x, y, cross(x, y));
  }
  mat3 spin(vec3 a, float t) {
    float s = sin(t), c = cos(t), o = 1.0 - c;
    return mat3(o * a.x * a.x + c, o * a.x * a.y + a.z * s, o * a.z * a.x - a.y * s,
                o * a.x * a.y - a.z * s, o * a.y * a.y + c, o * a.y * a.z + a.x * s,
                o * a.z * a.x + a.y * s, o * a.y * a.z - a.x * s, o * a.z * a.z + c);
  }
  void main() {
    float t = uTime - iA.w, k = t / max(iB.w, 1e-3), size = iC.x, seed = iC.z, g = iD.y;
    vec3 p, l = position * vec3(1.0, iC.y, 1.0) * size;
    if (iD.z > 0.5 && iD.z < 1.5) {
      // it bursts out of the ground, stands, and sinks back
      float u = 1.0 - pow(1.0 - clamp(t / 0.15, 0.0, 1.0), 3.0);
      u *= 1.0 - smoothstep(0.7, 1.0, k);
      l.xz *= mix(1.0, 0.22, position.y * 0.5 + 0.5);
      l = spin(vec3(0.0, 1.0, 0.0), seed * 40.0) * l;
      vec3 up = normalize(iB.xyz);
      p = iA.xyz + basis(up) * l + up * size * iC.y * mix(-1.15, 0.5, u);
    } else {
      vec3 axis = normalize(sin(vec3(seed * 91.0, seed * 57.0, seed * 33.0)) + 0.01);
      float air = t, roll = 0.0, hop = 0.0;
      if (iD.z < 0.5) {
        // it lands, hops once, and lies
        float rest = iD.x + size * 0.35, h = max(iA.y - rest, 0.0);
        float v = sqrt(iB.y * iB.y + 2.0 * g * h);
        float land = (iB.y + v) / g;
        air = min(t, land);
        float u = clamp(t - land, 0.0, 0.5 * v / g);
        hop = 0.25 * v * u - 0.5 * g * u * u;
        roll = 0.35 * u;
        l *= 1.0 - smoothstep(0.75, 1.0, k);
      }
      p = iA.xyz + iB.xyz * vec3(air + roll, air, air + roll) - vec3(0.0, 0.5 * g * air * air - hop, 0.0);
      if (iD.z > 1.5 && iC.w > 0.5 && iC.w < 1.5) {
        // a lance flies point first
        p += basis(normalize(iB.xyz - vec3(0.0, g * t, 0.0))) * (spin(vec3(0.0, 1.0, 0.0), t * iD.w) * l);
      } else p += spin(axis, seed * 6.28 + (air + roll) * iD.w) * l;
    }
    vW = p;
    vO = position;
    vS = vec4(iC.w, k, seed, iD.z);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    if (t < 0.0 || k >= 1.0 || iB.w <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  }`

const PIECE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunW, uSunCol, uSkyCol;
  varying vec3 vW, vO;
  varying vec4 vS;
  ${FLOW_GLSL}
  void main() {
    vec3 eye = normalize(cameraPosition - vW);
    vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
    N *= sign(dot(N, eye) + 1e-5);
    vec3 light = uSkyCol * (0.42 + 0.22 * N.y) + uSunCol * max(dot(N, uSunW), 0.0) * 0.9;
    vec4 n = ebNoise(vO.xy * 0.17 + vO.z * 0.13 + vS.z * 7.0);
    float shell = step(1.5, vS.w);
    if (vS.x < 0.5) {
      // coal: a crust with fire in its seams, brighter at its thin rim as a shell
      vec4 m = ebNoise(vO.xy * 0.3 + vO.zx * 0.2 + vec2(vS.z, -uTime * 0.5));
      float heat = shell > 0.5 ? 0.5 + 0.6 * m.r - 0.25 * n.b : (0.95 - vS.y * 1.15) * (0.6 + 0.6 * n.r);
      gl_FragColor = vec4(ebFire(clamp(heat, 0.0, 1.0)) + vec3(0.03, 0.02, 0.016) * light, 1.0);
      return;
    }
    if (vS.x < 1.5) {
      vec3 col = mix(vec3(0.16, 0.42, 0.62), vec3(0.82, 0.94, 1.0), n.r * 0.55 + 0.35 * smoothstep(0.6, 0.95, n.b));
      float rim = pow(1.0 - max(dot(N, eye), 0.0), 3.0);
      float glint = pow(max(dot(reflect(-eye, N), uSunW), 0.0), 30.0);
      gl_FragColor = vec4(col * (0.3 + light * 0.75) + uSkyCol * rim * 0.6 + uSunCol * glint, 1.0);
      return;
    }
    if (vS.x < 2.5) {
      vec3 col = mix(vec3(0.13, 0.105, 0.08), vec3(0.4, 0.36, 0.3), n.r * 0.7 + n.a * 0.3);
      gl_FragColor = vec4(col * light, 1.0);
      return;
    }
    if (shell < 0.5) {
      // leaves and straw off the ground
      gl_FragColor = vec4(mix(vec3(0.3, 0.23, 0.07), vec3(0.42, 0.42, 0.17), fract(vS.z * 13.0)) * light, 1.0);
      return;
    }
    // a knot of wind: streaks round a clear middle
    float a = smoothstep(0.35, 0.85, ebNoise(vec2(atan(vO.x, vO.z) / 6.28318 * 2.0 + vO.y * 0.4 - uTime * 1.6, vO.y * 0.3)).r);
    a = max(a * 0.8, pow(1.0 - abs(dot(normalize(vO), normalize(eye))), 2.0) * 0.5);
    if (a < 0.03) discard;
    gl_FragColor = vec4(ebWind(a) * (0.35 + 0.5 * light) * a * 1.4, a * 0.7);
  }`

const MARK_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 iA, iB, iC; // place + born; the way the ground faces + half its width; kind, seed, life
  varying vec2 vQ;
  varying vec4 vS; // kind, seed, seconds, age 0..1
  void main() {
    float t = uTime - iA.w, k = t / max(iC.z, 1e-3);
    vec3 n = normalize(iB.xyz);
    vec3 x = normalize(vec3(n.y, -n.x, 0.0));
    vec3 z = cross(x, n);
    vec3 p = iA.xyz + (x * position.x + z * position.y) * iB.w + n * 0.05;
    vQ = position.xy * ${SPLASH.past.toFixed(2)};
    vS = vec4(iC.x, iC.y, t, k);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    if (t < 0.0 || k >= 1.0 || iC.z <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  }`

const MARK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunCol, uSkyCol;
  varying vec2 vQ;
  varying vec4 vS;
  ${FLOW_GLSL}
  void over(inout vec4 c, vec3 col, float a) { c = vec4(col * a + c.rgb * (1.0 - a), a + c.a * (1.0 - a)); }
  void main() {
    float d = length(vQ), kind = vS.x, seed = vS.y, t = vS.z, age = vS.w;
    if (d > ${SPLASH.past.toFixed(2)}) discard;
    float turn = atan(vQ.x, vQ.y) / 6.28318 + 0.5;
    vec4 n = ebNoise(vQ * 0.16 + seed * 5.0);
    vec4 m = ebNoise(vQ * 0.45 - seed * 3.0);
    vec3 light = uSkyCol * 0.6 + uSunCol * 0.6;
    float u = clamp(t / ${SPLASH.front.toFixed(2)}, 0.0, 1.0);
    float front = 1.0 - (1.0 - u) * (1.0 - u);
    float gone = 1.0 - smoothstep(0.65, 1.0, age);
    float edge = d + (n.r - 0.5) * 0.35;                  // a torn rim
    float laid = 1.0 - smoothstep(0.0, 0.08, d - front);  // nothing lies past the front yet
    vec4 c = vec4(0.0);
    if (kind < 0.5) {
      float burnt = (1.0 - smoothstep(0.45, 0.95, edge)) * laid;
      over(c, vec3(0.03, 0.022, 0.018), burnt * (0.6 + 0.3 * m.g) * gone);
      float cool = exp(-t * 0.9);
      float seam = smoothstep(0.55, 0.95, n.b) + 0.5 * smoothstep(0.7, 1.0, m.b);
      c.rgb += ebFire(clamp(cool * (0.55 + 0.5 * m.r), 0.0, 1.0)) * seam * burnt * cool * 1.3;
    } else if (kind < 1.5) {
      float melt = smoothstep(0.3, 1.0, age);
      float feather = ebNoise(vec2(turn * 5.0 + seed, d * 0.35)).b;
      float ice = (1.0 - smoothstep(0.55, 1.02, d + (feather - 0.4) * -0.4 + melt * 0.9)) * laid;
      over(c, vec3(0.08, 0.1, 0.11), (1.0 - smoothstep(0.8, 1.05, edge)) * laid * 0.3 * gone);
      over(c, mix(vec3(0.42, 0.68, 0.84), vec3(0.93, 0.98, 1.0), clamp(feather + m.b * 0.5, 0.0, 1.0)) * light, ice * 0.8);
    } else if (kind < 2.5) {
      float jag = turn + (n.g - 0.5) * 0.05;
      float arm = abs(fract(jag * 9.0 + seed) - 0.5) * d * 0.9;
      float open = 0.055 * (1.0 - smoothstep(0.15, 1.0 + 0.3 * n.r, d));
      float crack = (1.0 - smoothstep(open * 0.5, open + 0.012, arm)) * step(0.001, open);
      crack = max(crack, smoothstep(0.86, 0.97, n.b) * (1.0 - smoothstep(0.5, 0.95, d)));
      float bowl = 1.0 - smoothstep(0.25, 0.8, edge);
      over(c, vec3(0.17, 0.125, 0.085) * light * (0.6 + 0.6 * m.r), bowl * laid * 0.72 * gone);
      over(c, vec3(0.025, 0.02, 0.016), crack * laid * 0.9 * gone);
    } else {
      float arm = ebNoise(vec2(turn * 3.0 - d * 0.75 + seed, d * 0.2)).r;
      float scour = smoothstep(0.5, 0.8, arm) * (1.0 - smoothstep(0.7, 1.05, d)) * smoothstep(0.05, 0.3, d) * laid;
      over(c, vec3(0.62, 0.55, 0.42) * light, scour * 0.55 * (1.0 - smoothstep(0.3, 0.8, age)));
    }
    // ---- the front itself: bright, thin, and dead at the rim
    float ring = exp(-abs(d - front) * mix(9.0, 20.0, u)) * (1.0 - u * u) * step(d, 1.04);
    vec3 hot = kind < 0.5 ? ebFire(0.75) : kind < 1.5 ? vec3(0.75, 0.95, 1.1) : kind < 2.5 ? vec3(0.62, 0.5, 0.36) * light : ebWind(1.0);
    c.rgb = c.rgb * (1.0 - ring * 0.5) + hot * ring;
    c.a = max(c.a, ring * 0.6);
    if (c.a + c.r + c.b < 0.01) discard;
    gl_FragColor = c;
  }`

/** A rough stone: a ball of 20 faces with its corners pushed in and out. */
function shard(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1)
  const p = g.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    // (by its place, so the corners faces share stay together)
    v.multiplyScalar(0.86 + 0.2 * Math.sin(v.x * 7.1 + v.y * 11.3 + v.z * 5.7))
    p.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

export class SplashBurstVfx {
  private readonly timed = new Timed()
  private readonly pieces: Pool
  private readonly marks: Pool
  private readonly rnd: Rng = makeRng(58)
  private readonly soft: () => Plumes | null
  private share = 1

  /** `soft`: the cards for fire, smoke and wind. Left out, it is the pool of the game that is running. */
  constructor(scene: THREE.Scene, soft: () => Plumes | null = plumes) {
    this.soft = soft
    const uniforms = { uTime: this.timed.uTime, uNoise: noiseUniform(), ...WATER_LIGHT }
    const piece = new THREE.ShaderMaterial({ uniforms, vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG, ...OVER_AND_GLOW, depthWrite: true })
    piece.customProgramCacheKey = () => 'eb-wall-shot-piece'
    const mark = new THREE.ShaderMaterial({
      uniforms, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, ...OVER_AND_GLOW, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    mark.customProgramCacheKey = () => 'eb-wall-shot-mark'
    this.marks = this.timed.add(new Pool(scene, new THREE.PlaneGeometry(2, 2), SPLASH.marks, mark, 2, ['iA', 'iB', 'iC']))
    this.pieces = this.timed.add(new Pool(scene, shard(), SPLASH.pieces, piece, 3, ['iA', 'iB', 'iC', 'iD']))
    this.marks.mesh.name = 'wall-shot-marks'
    this.pieces.mesh.name = 'wall-shot-pieces'
  }

  setTier(t: LookTier): void {
    this.share = TIER_SHARE[t]
  }

  private count(n: number): number {
    return Math.max(1, Math.round(n * this.share))
  }

  /** Lets a shell go along an arc: it flies the arc's own curve and is gone the moment it lands. */
  shell(spec: WallShotSpec, arc: Arc): void {
    const size = (spec.kind === 'cannon' ? 0.42 : 0.3) * (spec.faction === 'gale' ? 1.5 : spec.faction === 'tide' ? 0.6 : 1)
    this.timed.put(this.pieces, arc.time, [arc.from.x, arc.from.y, arc.from.z, 0], [arc.v.x, arc.v.y, arc.v.z, arc.time],
      [size, spec.faction === 'tide' ? 3.6 : 1, this.rnd(), KIND[spec.faction]], [0, arc.gravity, SHELL, spec.faction === 'stone' ? 6 : 9])
  }

  private readonly p: Vec3 = { x: 0, y: 0, z: 0 }

  /** What a shell trails between two moments of its flight. Gives back the metres not yet used up. */
  tail(spec: WallShotSpec, arc: Arc, t0: number, t1: number, due: number): number {
    const soft = this.soft()
    const speed = Math.hypot(arc.v.x, arc.v.y - arc.gravity * t1, arc.v.z)
    const every = 0.45 / this.share
    let left = due + speed * (t1 - t0)
    if (!soft) return left % every
    const s = spec.kind === 'cannon' ? 1.25 : 0.9
    const { p, rnd } = this
    const low = arc.point.y
    for (; left >= every; left -= every) {
      arcAt(arc, Math.max(t0, t1 - left / speed), p)
      const j = (): number => (rnd() - 0.5) * 0.8
      const vx = arc.v.x * 0.12, vz = arc.v.z * 0.12
      if (spec.faction === 'flame') {
        soft.flame(p.x, p.y, p.z, vx + j(), 0.4 + j(), vz + j(), 0.34, 0.75 * s, low, 1.3, 1.5)
        soft.smoke(p.x, p.y, p.z, j(), 0.5, j(), 0.8, 0.7 * s, low, 0x6a5e56, 0.2)
      } else if (spec.faction === 'tide') soft.smoke(p.x, p.y, p.z, vx + j(), j(), vz + j(), 0.5, 0.62 * s, low, 0xe2f2f8, 0.34, -0.6)
      else if (spec.faction === 'stone') soft.smoke(p.x, p.y, p.z, j(), j(), j(), 0.75, 0.75 * s, low, 0xa8957a, 0.26, 0)
      else soft.wisp(p.x + j(), p.y + j(), p.z + j(), arc.v.x * 0.3, (arc.v.y - arc.gravity * t1) * 0.3, arc.v.z * 0.3, 0.35, 0.6 * s, low, 5, 0xeaf4f6, 0.6)
    }
    return left
  }

  /** The burst where a shot came down. */
  burst(spec: WallShotSpec, arc: Pick<Arc, 'point' | 'normal' | 'hit' | 'v'>, ground: (x: number, z: number) => number): void {
    const { x, y, z } = arc.point
    const { timed, rnd } = this
    const kind = KIND[spec.faction]
    const wall = arc.hit === 'masonry'
    // a blow against a wall is smaller than one on open ground
    const r = spec.radius * (wall ? 0.5 : 1)
    const floor = wall ? ground(x + arc.normal.x, z + arc.normal.z) : y
    if (!wall) timed.put(this.marks, SPLASH.mark, [x, y, z, 0], [arc.normal.x, arc.normal.y, arc.normal.z, r * SPLASH.past], [kind, rnd(), SPLASH.mark, 0])

    // thrown on a little the way it came, or back off a wall
    const flat = Math.hypot(arc.v.x, arc.v.z) || 1
    const onX = wall ? arc.normal.x * 4 : (arc.v.x / flat) * 1.6
    const onZ = wall ? arc.normal.z * 4 : (arc.v.z / flat) * 1.6
    const fly = (n: number, size: number, stretch: number, out: number, up: number, life: number, pull = 16): void => {
      for (let i = this.count(n); i > 0; i--) {
        const a = rnd() * TAU
        const v = out * (0.35 + 0.65 * rnd()) * Math.sqrt(r / 3)
        timed.put(this.pieces, life, [x + Math.sin(a) * 0.3 + arc.normal.x * 0.3, y + 0.2, z + Math.cos(a) * 0.3 + arc.normal.z * 0.3, 0],
          [Math.sin(a) * v + onX, up * (0.45 + 0.75 * rnd()), Math.cos(a) * v + onZ, life * (0.7 + 0.3 * rnd())],
          [size * (0.5 + 0.9 * rnd()), stretch, rnd(), kind], [floor, pull, LOOSE, 4 + 9 * rnd()])
      }
    }
    const stand = (n: number, at: number, size: number, tall: number, lean: number, life: number): void => {
      const c = this.count(n)
      const turn = rnd() * TAU
      for (let i = 0; i < c && !wall; i++) {
        const a = turn + ((i + rnd() * 0.6) / c) * TAU
        const d = r * at * (0.85 + 0.25 * rnd())
        const px = x + Math.sin(a) * d
        const pz = z + Math.cos(a) * d
        // (each a moment after the front has passed under it)
        timed.put(this.pieces, life + 0.2, [px, ground(px, pz), pz, SPLASH.front * at * 0.5], [Math.sin(a) * lean, 1, Math.cos(a) * lean, life * (0.8 + 0.2 * rnd())],
          [size * (0.7 + 0.6 * rnd()), tall * (0.7 + 0.6 * rnd()), rnd(), kind], [0, 1, STANDING, 0])
      }
    }

    const soft = this.soft()
    const big = r / 2.8
    // (on a wall the cards stay at the blow, a little out from its face, and do not spread along the ground far below)
    const low = wall ? y - 0.6 : floor
    const sx = x + arc.normal.x * (wall ? 0.7 : 0)
    const sz = z + arc.normal.z * (wall ? 0.7 : 0)
    if (spec.faction === 'flame') {
      fly(22, 0.1, 1.2, 7, 9, 1.7, 13)
      soft?.fireball(sx, y + 0.5, sz, low, big, r < 1.8)
      soft?.glow(sx, y + 0.6, sz, 0.22, r * 2.2, 0xffc070, 0.8)
    } else if (spec.faction === 'tide') {
      stand(11, 0.62, 0.17 * Math.sqrt(r), 3.2, 0.65, 2.6)
      stand(6, 0.28, 0.14 * Math.sqrt(r), 2.6, 0.35, 2.2)
      fly(20, 0.13, 1.8, 6, 8, 1.8)
      soft?.burst(sx, y + 0.3, sz, low, big * 1.7, r < 1.8)
      // a column of white water stands up in the middle and falls back
      for (let i = soft ? this.count(9) : 0; i > 0; i--) {
        const u = rnd()
        soft?.smoke(sx + (rnd() - 0.5) * 0.7, y + 0.4, sz + (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 1.5, (5 + 8 * u) * Math.sqrt(big), (rnd() - 0.5) * 1.5,
          0.65 + 0.3 * u, r * (0.55 - 0.2 * u), low, i % 2 ? 0xf2f9fb : 0xb4d9e4, 0.6, -9)
      }
      soft?.glow(sx, y + 0.6, sz, 0.25, r * 1.6, 0x9fe4ff, 0.5)
    } else if (spec.faction === 'stone') {
      stand(10, 0.55, 0.3 * Math.sqrt(r), 1.9, 0.8, 3.4)
      fly(26, 0.2, 1, 5.5, 9.5, 3)
      for (let i = soft ? this.count(16) : 0; i > 0; i--) {
        const a = rnd() * TAU
        const v = r * (0.9 + 1.2 * rnd())
        const roll = i % 3 !== 0
        soft?.smoke(sx + Math.sin(a) * 0.5, y + 0.4, sz + Math.cos(a) * 0.5, Math.sin(a) * v * (roll ? 1 : 0.3), roll ? 0.7 : 4 + 4 * rnd(), Math.cos(a) * v * (roll ? 1 : 0.3),
          1.2 + rnd(), r * (0.4 + 0.3 * rnd()), low, roll ? 0xb39d7c : 0x7d6850, 0.5, 0.2)
      }
    } else {
      fly(24, 0.07, 1.8, 8, 7, 2.2, 5)
      soft?.gust(sx, sz, low, big)
      soft?.gust(sx, sz, low, big * 0.45)
    }
  }

  update(dt: number): void {
    this.timed.step(dt)
  }

  clear(): void {
    this.timed.clear()
  }

  dispose(): void {
    this.timed.dispose()
  }
}
