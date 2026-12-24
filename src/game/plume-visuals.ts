// The body of every flame, roll of smoke, breath of wind and bank of spray: soft cards that turn to the camera, each
// written once when it is let go and moved by the graphics card from then on. One pool, one mesh, one shader and one
// draw call for the lot, however many moves are on the field.
//
// What makes them read as the real thing and not as a sprite is that none has an outline of its own:
//   flame  a tongue that is pushed about by a rolling noise and eaten away from its tip: white-gold where it is thick,
//          orange, then a sooty crimson that is already smoke
//   smoke  (and dust, steam, spray) a billow whose noise gives it a lit side and a dark side in the scene's own sun; the
//          young ones are lit from below by the fire they come out of
//   wisp   a ribbon of moving air: thin, streaked along its length, never white for its whole width
//   coil   the same ribbon laid round an upright axis and turning about it: the wake of a whirlwind
//   glow   the light a flash leaves in the air
//
// `fx.ts` sends its smoke, mist and dust here, so every older move has them too.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import { elementNoise } from './element-noise.ts'
import { Pool } from './earth-debris.ts'
import { setPlumes } from './plumes.ts'
import { WATER_LIGHT } from './water-visuals.ts'
import { WIND } from './wind.ts'

export const PLUMES = {
  /** most cards alive at once; the oldest goes first */
  most: { low: 130, medium: 280, high: 460 },
  /** share of a burst's cards that are let go */
  share: { low: 0.45, medium: 0.75, high: 1 },
} as const

type Tier = 'low' | 'medium' | 'high'
const [FLAME, SMOKE, WISP, COIL, GLOW] = [0, 1, 2, 3, 4]

const TAU = Math.PI * 2
const f = (v: number): string => v.toFixed(3)

const VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 iA, iB, iC, iD; // place + born; throw + life; size, stretch, seed, kind; colour, floor, lift, strength
  varying vec2 vQ;    // across -1..1, along 0..1
  varying vec4 vS;    // age 0..1, seed, strength, size
  varying vec3 vCol;
  varying vec3 vMore; // kind, m above the ground, age (s)
  varying vec2 vAx;   // which way the card's own up lies on the screen
  void main() {
    float t = uTime - iA.w, k = t / max(iB.w, 1e-3), kind = iC.w;
    float along = position.y + 0.5, across = position.x * 2.0;
    float size = iC.x;
    vec3 p, dir, mid;
    float wide, len;
    if (kind > 2.5 && kind < 3.5) {
      // a coil: iB is spin (rad/s), rise (m/s) and radius (m); the ribbon lies along the way it goes
      float turn = iC.z * 6.2832 + iB.x * t - sign(iB.x) * (1.0 - along) * iC.y;
      float r = iB.z * (1.0 + iD.z * t) * (1.0 + 0.06 * sin(turn * 3.0 + iC.z * 40.0));
      mid = p = iA.xyz + vec3(sin(turn) * r, iB.y * t - (1.0 - along) * (0.12 * r + 0.1) * iC.y, cos(turn) * r);
      dir = vec3(cos(turn), 0.12, -sin(turn)) * sign(iB.x);
      wide = size * (0.6 + 0.8 * k);
      len = 0.0;
    } else {
      float drag = kind < 0.5 ? 2.0 : kind < 1.5 ? 2.4 : 1.3;
      float e = (1.0 - exp(-drag * t)) / drag;
      mid = iA.xyz + iB.xyz * e;
      mid.y += iD.z * t * t / (1.0 + 0.8 * t);
      if (kind > 0.5 && kind < 1.5) mid.xz += vec2(${f(WIND.dirX)}, ${f(WIND.dirZ)}) * t * t * 0.3 / (1.0 + 0.25 * t);
      vec3 v = iB.xyz * exp(-drag * t);
      // a flame leans the way it is thrown and stands up as it slows; a ribbon lies along its flight
      dir = kind < 0.5 ? v + vec3(0.0, 1.6 + iD.z * t, 0.0) : kind < 1.5 ? vec3(0.0, 1.0, 0.0) : iB.xyz;
      float grow = kind < 0.5 ? 0.62 + 0.62 * sqrt(max(k, 0.0)) : kind < 1.5 ? 0.5 + 0.75 * sqrt(max(k, 0.0)) + 0.35 * k : 0.7 + 0.6 * k;
      if (kind > 3.5) grow = 0.8 + 0.4 * k;
      wide = size * grow;
      len = wide * iC.y;
      p = mid;
    }
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vec3 d = mat3(viewMatrix) * normalize(dir + vec3(0.0, 1e-4, 0.0));
    float flat2 = length(d.xy);
    vec2 ax = flat2 > 0.02 ? d.xy / flat2 : vec2(0.0, 1.0);
    if (kind > 0.5 && kind < 1.5) {
      // a billow turns slowly as it rolls
      float w = iC.z * 6.2832 + t * (fract(iC.z * 7.3) - 0.5) * 1.1;
      ax = vec2(sin(w), cos(w));
    }
    // seen from its end a flame or a gust is as wide as it is long
    float l = len > 0.0 ? mix(wide, len, kind > 1.5 ? flat2 : clamp(flat2 * 1.3, 0.0, 1.0)) : 0.0;
    mv.xy += vec2(ax.y, -ax.x) * across * wide * 0.5 + ax * (along - (kind < 0.5 ? 0.3 : 0.5)) * l;
    vAx = ax;
    vQ = vec2(across, along);
    float up = dot(vec2(ax.y, -ax.x) * across * wide * 0.5 + ax * (along - 0.5) * l, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy);
    vMore = vec3(kind, mid.y - iD.y + up, t);
    // a big card at the lens would hide the fight
    float near = smoothstep(0.7 + size * 0.3, 2.0 + size * 0.9, -mv.z);
    vS = vec4(k, iC.z, iD.w * near * (1.0 - smoothstep(70.0, 130.0, -mv.z)), size);
    float c = iD.x;
    vCol = vec3(floor(c / 65536.0), mod(floor(c / 256.0), 256.0), mod(c, 256.0)) / 255.0;
    vCol *= vCol;
    gl_Position = projectionMatrix * mv;
    if (t < 0.0 || k >= 1.0 || iB.w <= 0.0 || vS.z < 0.004) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uBump;
  uniform vec3 uSunW, uSunCol, uSkyCol, uGndCol;
  varying vec2 vQ;
  varying vec4 vS;
  varying vec3 vCol;
  varying vec3 vMore;
  varying vec2 vAx;
  ${FLOW_GLSL}
  void main() {
    float kind = vMore.x, age = vS.x, seed = vS.y, t = vMore.z, h = vQ.y;
    float a;
    vec3 col;
    if (kind < 0.5) {
      // ---- flame
      float sc = 0.75 + 0.22 * min(vS.w, 4.0);
      vec2 s = vec2(vQ.x * 0.085, h * 0.17) * sc + vec2(seed * 7.0, seed * 3.0);
      vec2 w = ebNoise(s * 0.7 - vec2(0.0, t * 0.3)).rg - 0.5;
      vec4 n = ebNoise(s + w * 0.13 - vec2(0.0, t * 0.52));
      vec4 m = ebNoise(s * 2.6 - w * 0.2 - vec2(0.03, t * 1.05));
      vec4 f = ebNoise(s * 5.7 + w * 0.3 - vec2(0.0, t * 1.7));
      // the whole tongue is swayed, the more the higher
      float x = vQ.x + (w.x * 1.5 + (n.g - 0.5) * 0.7) * h * h + (m.g - 0.5) * 0.3 * h;
      float wide = 1.6 * pow(h + 0.012, 0.4) * pow(max(0.0, 1.0 - h), 0.7);
      float body = min(1.0, 1.0 - abs(x) / max(wide, 0.02)) * 0.9;
      // eaten into by the noise: big bites first, then its fine grain, and more of both toward the tip and with age
      float bite = (n.r - 0.5) * (0.9 + 1.5 * h) + (m.r - 0.5) * (0.5 + 0.5 * h) + (f.g - 0.5) * 0.3;
      body += bite - age * age * 1.2 - h * 0.3;
      body *= smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.75, abs(vQ.x));
      a = smoothstep(0.0, 0.3 + 0.4 * age, body);
      // thin bright licks where the noise folds over itself
      float lick = smoothstep(0.6, 0.95, m.b) * smoothstep(0.1, 0.5, body) * 0.22;
      float heat = body * 0.8 + (m.r - 0.5) * 0.5 + (f.r - 0.5) * 0.22 + lick - h * 0.26 - age * 0.5 + 0.17;
      // A glowing shear layer wraps the dark folds. Fine grains ride the
      // updraft, leaving hot flecks behind as the main column burns out.
      float seam = 1.0 - smoothstep(0.0, 0.14, abs(body - 0.26));
      float sparks = smoothstep(0.78, 0.95, f.a) * smoothstep(0.5, 0.82, m.b);
      col = ebFire(clamp(heat + seam * n.g * 0.32, 0.0, 1.0));
      col += vec3(2.5, 1.2, 0.24) * sparks * (1.0 - age);
      // what has burnt out is soot, and hides what is behind it; a fresh flame has none, only a thin red edge
      float soot = smoothstep(0.2, 0.0, heat) * smoothstep(0.3, 0.75, age + h * 0.25);
      col = mix(col, vec3(0.06, 0.036, 0.026), soot * 0.8);
      a *= (1.0 - 0.75 * soot) * smoothstep(0.0, 0.06, age) * smoothstep(1.0, 0.72, age) * vS.z;
      a *= smoothstep(-0.12, 0.12, vMore.y);
      a = min(a, 1.0);
      if (a < 0.01) discard;
      // (a flame lets what is behind it through at its thin edge: light, not paint)
      gl_FragColor = vec4(col * a, a * mix(0.45, 0.92, max(soot, smoothstep(0.1, 0.5, body))));
      return;
    }
    if (kind < 1.5) {
      // ---- smoke, dust, steam, spray
      vec2 q = vec2(vQ.x, h * 2.0 - 1.0);
      float d = length(q);
      if (d > 1.0) discard;
      float tw = (seed - 0.5) * (1.0 - d) * 2.4 * age;
      vec2 r = mat2(cos(tw), sin(tw), -sin(tw), cos(tw)) * q;
      vec4 big = texture2D(uBump, r * 0.15 + seed * 7.0 + vec2(0.0, t * 0.012));
      vec4 fine = texture2D(uBump, r * 0.42 - seed * 3.0 + vec2(age * 0.05, -t * 0.03));
      float lump = big.b * 0.62 + fine.b * 0.38;
      float dense = 1.0 - d * d - (1.0 - lump) * (0.8 + 0.8 * age);
      a = smoothstep(0.0, 0.55, dense) * smoothstep(0.0, 0.09, age) * (1.0 - smoothstep(0.35, 1.0, age));
      a *= vS.z * smoothstep(-0.05, 0.35 + vS.w * 0.2, vMore.y);
      if (a < 0.01) discard;
      vec2 b = (big.rg - 0.5) * 1.6 + (fine.rg - 0.5) * 1.2;
      vec2 nn = q * 0.75 - b * 1.4;
      nn = vec2(vAx.y, -vAx.x) * nn.x + vAx * nn.y;
      vec3 N = normalize(vec3(nn, 0.75));
      vec3 L = mat3(viewMatrix) * uSunW;
      vec3 U = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
      float lit = clamp(dot(N, L) * 0.65 + 0.4, 0.0, 1.0);
      float thru = pow(clamp(-L.z, 0.0, 1.0), 3.0) * (1.0 - smoothstep(0.1, 0.7, dense));
      vec3 amb = mix(uGndCol * 0.55, uSkyCol, clamp(dot(N, U) * 0.5 + 0.55, 0.0, 1.0));
      col = vCol * (amb * 0.62 + uSunCol * (lit * 1.05 + thru * 0.6)) * (0.68 + 0.62 * lump);
      gl_FragColor = vec4(col * a, a);
      return;
    }
    if (kind < 3.5) {
      // ---- moving air: streaks drawn out along the way it goes, thick in the middle of its length
      float len = kind > 2.5 ? 0.3 : 0.12;
      float x = vQ.x + (ebNoise(vec2(h * 0.2 + seed, seed * 3.0 - t * 0.2)).r - 0.5) * 0.5;
      float n = ebNoise(vec2(x * 0.13 + seed * 5.0, h * len - t * 0.5 + seed)).r;
      float m = ebNoise(vec2(x * 0.42 - seed * 3.0, h * len * 1.7 - t * 0.9)).g;
      float edge = max(0.0, 1.0 - x * x);
      float ends = smoothstep(0.0, 0.4, h) * smoothstep(1.0, 0.72, h);
      float d = n * 0.62 + m * 0.5;
      a = smoothstep(0.36, 0.95, d) * edge * edge * ends * smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.4, 1.0, age));
      a *= vS.z * smoothstep(-0.1, 0.25, vMore.y);
      if (a < 0.008) discard;
      float bright = smoothstep(0.55, 0.95, d);
      col = vCol * (uSkyCol * 0.55 + uSunCol * (0.3 + 0.45 * bright));
      float thread = 1.0 - smoothstep(0.0, 0.13, abs(x + 0.42 - m * 0.34));
      col += vec3(0.36, 0.85, 1.0) * thread * bright;
      gl_FragColor = vec4(col * a, a * 0.85);
      return;
    }
    // ---- a flash's light in the air
    float g = max(0.0, 1.0 - length(vec2(vQ.x, h * 2.0 - 1.0)));
    a = (g * g * 0.75 + pow(g, 6.0)) * (1.0 - age) * (1.0 - age) * vS.z;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol * a * 1.6, a * 0.12);
  }`

export class Plumes {
  private readonly pool: Pool
  private readonly uTime = { value: 0 }
  private clock = 0
  private share = 1
  /** cards let go (the test hook) */
  made = 0

  constructor(scene: THREE.Scene) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime, uNoise: noiseUniform(), uBump: { value: elementNoise() }, ...WATER_LIGHT },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      ...OVER_AND_GLOW,
    })
    mat.customProgramCacheKey = () => 'eb-plume'
    this.pool = new Pool(scene, new THREE.PlaneGeometry(1, 1, 1, 10), PLUMES.most.high, mat, 4, ['iA', 'iB', 'iC', 'iD'])
    // seen by the menu's warm-up (which passes over hidden things); with nothing alive it draws nothing
    this.pool.mesh.visible = true
    setPlumes(this)
  }

  setTier(tier: Tier): void {
    this.pool.cap = PLUMES.most[tier]
    this.share = PLUMES.share[tier]
  }

  /** How many of `n` cards to let go on this device (never none of a burst that has any). */
  count(n: number): number {
    const v = n * this.share
    const w = Math.floor(v)
    return Math.max(n >= 1 ? 1 : 0, w + (Math.random() < v - w ? 1 : 0))
  }

  /** A tongue of flame `size` m wide and `stretch` times as long, thrown at (vx, vy, vz), rising at `lift` m/s². */
  flame(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, stretch = 1.7, lift = 2.2, strength = 1): void {
    this.write(FLAME, x, y, z, vx, vy, vz, life, size, stretch, 0, floor, lift, strength)
  }

  /** A billow `size` m across at its middle age: smoke, dust, steam or spray by its colour (sRGB) and `strength`. */
  smoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, hex = 0x57504a, strength = 0.55, lift = 0.7): void {
    this.write(SMOKE, x, y, z, vx, vy, vz, life, size, 1, hex, floor, lift, strength)
  }

  /** A streaked ribbon of air `size` m wide, along the way it is thrown. */
  wisp(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, stretch = 5, hex = 0xeaf4f6, strength = 0.5): void {
    this.write(WISP, x, y, z, vx, vy, vz, life, size, stretch, hex, floor, 0, strength)
  }

  /** The same ribbon round an upright axis at (x, z): `arc` radians of it, turning at `spin` rad/s, `r` m out. */
  coil(x: number, y: number, z: number, r: number, spin: number, rise: number, life: number, size: number, floor: number, arc = 2.2, hex = 0xeaf4f6, strength = 0.5, spread = 0.1): void {
    this.write(COIL, x, y, z, spin, rise, r, life, size, arc, hex, floor, spread, strength)
  }

  glow(x: number, y: number, z: number, life: number, size: number, hex: number, strength = 1): void {
    this.write(GLOW, x, y, z, 0, 0, 0, life, size, 1, hex, y - 50, 0, strength)
  }

  private write(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, stretch: number, hex: number, floor: number, lift: number, strength: number): void {
    const i = this.pool.slot(this.clock, life)
    const [a, b, c, d] = this.pool.attrs
    a.setXYZW(i / 4, x, y, z, this.clock)
    b.setXYZW(i / 4, vx, vy, vz, life)
    c.setXYZW(i / 4, size, stretch, Math.random(), kind)
    d.setXYZW(i / 4, hex, floor, lift, strength)
    this.made++
  }

  update(dt: number): void {
    this.clock = (this.clock + dt) % 600
    this.uTime.value = this.clock
    this.pool.flush(this.clock)
    this.pool.geo.instanceCount = this.pool.mesh.visible ? this.pool.max : 0
    this.pool.mesh.visible = true
  }

  live(): number {
    return this.pool.live(this.clock)
  }

  clear(): void {
    this.pool.clear()
    this.pool.mesh.visible = true
  }

  // ---- bursts several looks share ------------------------------------------------------------------------------------

  /** A blast of fire: it bursts at (x, y, z), rolls up off the ground, tears apart, and leaves its smoke hanging. */
  fireball(x: number, y: number, z: number, floor: number, size: number, small = false): void {
    const s = Math.sqrt(size)
    this.glow(x, y, z, 0.3, 5.5 * s, 0xffb060, small ? 0.4 : 0.9)
    // (the smoke first: the fire is drawn over it)
    if (!small)
      for (let i = this.count(7 * s); i > 0; i--) {
        const a = Math.random() * TAU, d = Math.random() * 0.7 * s
        this.smoke(x + Math.sin(a) * d, y + 0.5 * s + Math.random() * s, z + Math.cos(a) * d, Math.sin(a) * 1.5, 2.6 + Math.random() * 2.6 * s, Math.cos(a) * 1.5, 1.7 + Math.random() * 1.1, (1.9 + Math.random() * 1.3) * s, floor, 0x7a6c60, 0.4, 1)
      }
    // out along the ground
    for (let i = this.count(10 * s); i > 0; i--) {
      const a = Math.random() * TAU, v = (2.4 + Math.random() * 3.4) * s
      this.flame(x + Math.sin(a) * 0.3, Math.max(floor + 0.25, y - 0.5), z + Math.cos(a) * 0.3, Math.sin(a) * v, 0.5 + Math.random() * 1.2, Math.cos(a) * v, 0.42 + Math.random() * 0.3, (0.95 + Math.random() * 0.8) * s, floor, 1.15, 5)
    }
    // the ball itself, rolling up
    for (let i = this.count(13 * s); i > 0; i--) {
      const a = Math.random() * TAU, u = Math.random()
      const v = (1.9 - u * 1.1) * s
      this.flame(x + Math.sin(a) * 0.35 * s, y + (u - 0.35) * 0.9 * s, z + Math.cos(a) * 0.35 * s, Math.sin(a) * v, (1.2 + 6.2 * u) * s, Math.cos(a) * v, 0.5 + 0.35 * u + Math.random() * 0.2, (1.9 - 0.45 * u + Math.random() * 0.7) * s, floor, 1.25 + u * 0.5, 3)
    }
  }

  /** Flames standing on a line `half` m to each side of (x, z), for a wall of fire: call it each tick with how many are due. */
  burning(x: number, y: number, z: number, vx: number, vz: number, size: number, high: number, floor: number): void {
    this.flame(x, y, z, vx + (Math.random() - 0.5) * 0.5, high * (1.1 + Math.random() * 0.7), vz + (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.35, size * (0.8 + Math.random() * 0.5), floor, (high / size) * (0.75 + Math.random() * 0.4), 1.5)
  }

  /** Water breaking: torn white water flung up and out in jets, spray rolling low, fine mist left over. */
  burst(x: number, y: number, z: number, floor: number, size: number, small = false): void {
    const s = Math.sqrt(size) * (small ? 0.6 : 1)
    // (jets: a few ways it goes, each a string of billows, the fast ones small)
    const jets = small ? 4 : 7
    const per = this.count(5 * s)
    for (let j = 0; j < jets; j++) {
      const a = ((j + Math.random() * 0.8) / jets) * TAU, out = 1.6 + Math.random() * 2.6, up = 4 + Math.random() * 3.5
      for (let i = 0; i < per; i++) {
        const v = (0.35 + (0.75 * (i + Math.random())) / per) * s
        this.smoke(x + Math.sin(a) * 0.3, y, z + Math.cos(a) * 0.3, Math.sin(a) * out * v, up * v, Math.cos(a) * out * v, 0.45 + Math.random() * 0.35, (1.15 - 0.5 * (i / per)) * s, floor, i % 3 ? 0xeef6f8 : 0xa9cfd6, 0.62, -7)
      }
    }
    for (let i = this.count(small ? 5 : 14 * s); i > 0; i--) {
      const a = Math.random() * TAU, v = (2.5 + Math.random() * 3.5) * s
      this.smoke(x + Math.sin(a) * 0.4, floor + 0.25, z + Math.cos(a) * 0.4, Math.sin(a) * v, 0.5 + Math.random() * 0.8, Math.cos(a) * v, 0.8 + Math.random() * 0.6, (0.9 + Math.random() * 0.7) * s, floor, 0xe4f0f3, 0.4, 0.1)
    }
  }

  /** A blast of wind at (x, z): it is thrown out low all round, and winds up into a short whirl over the place. */
  gust(x: number, z: number, floor: number, size: number): void {
    const s = Math.sqrt(size)
    for (let i = this.count(12 * s); i > 0; i--) {
      const a = Math.random() * TAU, v = (7 + Math.random() * 7) * s
      if (i % 3) this.wisp(x + Math.sin(a) * 0.5, floor + 0.3 + Math.random() * 0.9, z + Math.cos(a) * 0.5, Math.sin(a) * v, 0.6 + Math.random(), Math.cos(a) * v, 0.42 + Math.random() * 0.25, (0.6 + Math.random() * 0.4) * s, floor, 4, 0xe4e8e6, 0.55)
      this.smoke(x + Math.sin(a) * 0.6, floor + 0.3, z + Math.cos(a) * 0.6, Math.sin(a) * v * 0.7, 0.8 + Math.random(), Math.cos(a) * v * 0.7, 1.1 + Math.random() * 0.7, (1.3 + Math.random() * 0.8) * s, floor, 0xc9b899, 0.38, 0.4)
    }
    for (let i = this.count(20 * s); i > 0; i--) {
      const h = Math.random()
      this.coil(x, floor + 0.2 + h * 3.6 * s, z, (0.5 + 1.1 * h) * s * (0.8 + Math.random() * 0.4), 8 - 3 * h, 2.4 + Math.random() * 2, 0.5 + Math.random() * 0.45, (0.5 + 0.5 * h) * s, floor, 1.6 + Math.random(), h < 0.35 ? 0xcdbb9c : 0xe8eef0, 0.6, 0.6)
    }
  }
}
