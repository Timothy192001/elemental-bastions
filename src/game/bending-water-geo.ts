// The shapes and shaders behind Trial 2's water and ice (`bending-water-visuals.ts` says where, how big and when).
//
// Six small programs draw everything, each one instanced mesh, so a busy fight stays at a handful of draw calls:
//   strands  running water between two points: the jet, the ribbons that feed a hand or the sphere, thrown gouts
//   sheets   standing water: the wave and the sheet that becomes the ice wall
//   orbs     balls of water: the sphere overhead, the ball in the palm
//   ice      cut crystals: the wall, the running spikes, the ice round a fighter, everything that breaks off
//   patches  on the ground: frost, and the foam a wave leaves
//   specks   drops, clusters of fine spray, mist; each flies its whole arc on the graphics card
// They share two small pictures (made once) and the light of `water-visuals.ts` `WATER_LIGHT`, so water and ice
// here sit in the same sun and sky as the rest of the game's water. Colours are linear light and go through the
// renderer's own tone mapping, whether it draws to the screen or into the game's picture pipeline.

import * as THREE from 'three'
import { mulberry } from './bending-world.ts'
import { clamp01, elementNoise, picture } from './element-noise.ts'
import { GRAB, GRAB_PARS, useGrab } from './water-grab.ts'
import { SEE } from './see-through.ts'
import { WATER_LIGHT } from './water-visuals.ts'

// ---- the two pictures ---------------------------------------------------------------------------------------------

/** Tileable: how far (0 .. 1) each place is from a crack, and the pale planes that stand behind some of them. */
function fractures(size: number, rnd: () => number): [Float32Array, Float32Array] {
  const line = new Float32Array(size * size).fill(1)
  const veil = new Float32Array(size * size)
  const piece = (x: number, y: number, a: number, long: number, thin: number, deep: number): void => {
    const cx = Math.cos(a), sy = Math.sin(a)
    const pad = Math.max(8, deep * 2.4)
    const x1 = x + cx * long, y1 = y + sy * long
    for (let j = Math.floor(Math.min(y, y1) - pad); j <= Math.max(y, y1) + pad; j++) {
      for (let i = Math.floor(Math.min(x, x1) - pad); i <= Math.max(x, x1) + pad; i++) {
        const along = (i - x) * cx + (j - y) * sy, off = (j - y) * cx - (i - x) * sy
        const u = Math.max(0, Math.min(long, along))
        const d = Math.hypot(i - x - cx * u, j - y - sy * u)
        const q = (((j % size) + size) % size) * size + (((i % size) + size) % size)
        line[q] = Math.min(line[q], clamp01((d - thin) / 7))
        // the plane behind it: bright at the crack, fading away to one side and toward its ends
        if (deep > 0 && off >= 0) {
          const e = clamp01(along / long) * clamp01(1 - along / long) * 4
          veil[q] = Math.max(veil[q], Math.exp(-off / deep) * Math.min(1, e * 1.6))
        }
      }
    }
  }
  for (let n = 0; n < 11; n++) {
    let x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI * 2
    const deep = n % 2 ? 7 + rnd() * 12 : 0
    for (let k = 0; k < 4; k++) {
      const long = 9 + rnd() * 22
      piece(x, y, a, long, k ? 0 : 0.5, deep * (1 - k * 0.2))
      x += Math.cos(a) * long
      y += Math.sin(a) * long
      if (rnd() < 0.5) piece(x, y, a + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.6), 6 + rnd() * 12, 0, 0)
      a += (rnd() - 0.5) * 0.9
    }
  }
  return [line, veil]
}

/**
 * A tongue of thrown water: strings of it side by side, spreading as they go up the picture and breaking into drops.
 * Each string leaves the water at its own place and height (out of one point they made a hard white arrowhead). Every
 * bit has its own strength, so a rising threshold tears the tongue to pieces all over at once.
 */
function tongue(size: number, rnd: () => number): Float32Array {
  const out = new Float32Array(size * size)
  // one drop `d` out from the foot along `a` (0 = straight up), its string `off` to the side of the middle, `r` px
  // wide, drawn out `long` times along its way
  const drop = (a: number, off: number, d: number, r: number, long: number, k: number): void => {
    const sn = Math.sin(a), cs = Math.cos(a)
    const cx = (0.5 + off + sn * d) * size, cy = (0.04 + cs * d) * size
    const pad = r * long + 2
    for (let y = Math.max(0, Math.floor(cy - pad)); y <= Math.min(size - 1, cy + pad); y++) {
      for (let x = Math.max(0, Math.floor(cx - pad)); x <= Math.min(size - 1, cx + pad); x++) {
        const u = (x - cx) * cs - (y - cy) * sn, v = ((x - cx) * sn + (y - cy) * cs) / long
        const q = k * clamp01((r + 0.5 - Math.hypot(u, v)) / 1.1)
        out[y * size + x] = Math.max(out[y * size + x], q)
      }
    }
  }
  // clots of water between the strings, low down
  for (let i = 0; i < 22; i++) {
    const u = rnd() - 0.5, d = 0.08 + rnd() * 0.42
    drop(u * 0.85, u * 0.34, d, (4.4 - 5 * d) * (0.35 + rnd() * 0.75), 1 + rnd() * 0.9, 0.25 + rnd() * 0.45)
  }
  const strings = 12
  for (let i = 0; i < strings; i++) {
    const u = (i + rnd()) / strings - 0.5
    const bend = (rnd() - 0.5) * 0.34
    const from = 0.02 + rnd() * 0.15 + 0.3 * u * u
    const long = 0.38 + rnd() * 0.38 - 0.8 * u * u
    for (let j = 0; j < 17; j++) {
      const q = j / 16
      if (rnd() < 0.24 + q * 0.3) continue // gaps where it has broken
      drop(u * 0.84 + bend * q, u * 0.3, from + q * long, (2.7 - 1.5 * q) * Math.min(1, 0.4 + q * 4) * (0.45 + rnd() * 0.85), 1.1 + rnd() * 1.7, (0.35 + rnd() * 0.65) * (1 - 0.35 * q))
    }
  }
  for (let i = 0; i < 70; i++) {
    const u = rnd() - 0.5
    drop(u * 0.96, u * 0.22, 0.16 + rnd() * 0.66, 0.6 + rnd() ** 3 * 2, 1 + rnd() * 0.7, 0.2 + rnd() * 0.5)
  }
  return out
}

/** R and A = two tongues of thrown water; ice (tileable): G = 0 on a crack, B = the pale planes inside it. */
function marksPicture(size = 128): THREE.DataTexture {
  const rnd = mulberry(99)
  const t0 = tongue(size, rnd), t1 = tongue(size, rnd)
  const [line, veil] = fractures(size, mulberry(23)) // (its own numbers: the look of the ice stays when the water changes)
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < t0.length; i++) {
    data[i * 4] = Math.round(t0[i] * 255)
    data[i * 4 + 1] = Math.round(line[i] * 255)
    data[i * 4 + 2] = Math.round(veil[i] * 255)
    data[i * 4 + 3] = Math.round(t1[i] * 255)
  }
  return picture(size, data, true)
}

/** Both pictures and the clock, shared by every shape. */
export function waterShared(): WaterShared {
  return { uTime: { value: 0 }, uNoise: { value: elementNoise() }, uMarks: { value: marksPicture() } }
}

// ---- shared shader parts ----------------------------------------------------------------------------------------

export interface WaterShared {
  uTime: { value: number }
  uNoise: { value: THREE.Texture }
  uMarks: { value: THREE.Texture }
}

export const LIGHT = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uNoise;
  uniform sampler2D uMarks;
  uniform vec3 uSunW;
  uniform vec3 uSunCol;
  uniform vec3 uSkyCol;
  uniform vec3 uGndCol;
  ${GRAB_PARS}
  // a ripple never turns a skin's face away from the eye (it would mirror the dark ground in hard-edged spots)
  vec3 ebFace(vec3 n, vec3 v) {
    float d = dot(n, v);
    return d < 0.07 ? normalize(n + v * (0.07 - d)) : n;
  }
  // what a surface mirrors along r: pale at the horizon, blue overhead, grass below
  vec3 ebSky(vec3 r) {
    vec3 up = mix(vec3(0.6, 0.74, 0.86), uSkyCol * vec3(0.3, 0.52, 0.9), smoothstep(0.02, 0.8, r.y));
    return mix(uGndCol * 0.4, up, smoothstep(-0.2, 0.14, r.y));
  }
  // white water and frost: kept under the brightness that blooms, blue where the sun does not reach
  vec3 ebWhite(float sun) { return mix(vec3(0.2, 0.33, 0.4), vec3(0.86, 0.9, 0.9), sun); }

  // water: \`thick\` 0 a film .. 1 more than the eye sees through; \`foam\` 0..1 white; \`grain\` 0..1 shades the
  // foam; \`mirror\` how much sky it shows; returns colour and cover
  vec4 ebWater(vec3 n, vec3 v, float thick, float foam, float grain, float mirror) {
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
    vec3 r = reflect(-v, n);
    float sun = clamp(dot(n, uSunW) * 0.6 + 0.4, 0.0, 1.0);
    vec3 body = mix(vec3(0.05, 0.3, 0.32), vec3(0.003, 0.05, 0.075), smoothstep(0.0, 1.0, thick));
    body *= 0.45 + 0.85 * sun;
    // light that has come through the water toward you: a thin crest glows green-blue against the sun
    float thru = pow(clamp(dot(-v, uSunW) * 0.5 + 0.5, 0.0, 1.0), 3.0);
    body += vec3(0.04, 0.27, 0.23) * thru * (1.0 - thick * 0.7);
    vec3 col = mix(body, ebSky(r), fres * mirror);
    float s = max(dot(r, uSunW), 0.0);
    float glint = pow(s, 340.0) * 9.0 + pow(s, 60.0) * 0.7 + pow(s, 14.0) * 0.1;
    col += uSunCol * glint;
    // (where the picture behind it is there to be bent, more of it shows)
    float a = mix(0.42, 0.95, thick) * (1.0 - 0.34 * uGrabAt.x) + fres * 0.45 + glint;
    col = mix(col, ebWhite(sun * (0.35 + 0.65 * grain)), foam);
    a = mix(a, 0.98, foam);
    return vec4(col, clamp(a, 0.0, 1.0));
  }
`

export const END = /* glsl */ `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
`

export function material(key: string, shared: WaterShared, vertexShader: string, fragmentShader: string, o: { depthWrite: boolean; side: THREE.Side; decal?: boolean; grab?: boolean }): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...shared, ...WATER_LIGHT, ...GRAB, uSeeA: SEE.a, uSeeB: SEE.b, uSeeOn: SEE.on },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: o.depthWrite,
    side: o.side,
    polygonOffset: !!o.decal,
    polygonOffsetFactor: o.decal ? -3 : 0,
    polygonOffsetUnits: o.decal ? -6 : 0,
  })
  m.customProgramCacheKey = () => key
  if (o.grab) useGrab(m)
  return m
}

interface Range {
  start: number
  count: number
}

/** Send `count` numbers from `start` on to the card (`r` belongs to the caller, so a frame makes no garbage). */
export function send(a: THREE.BufferAttribute, r: Range, start: number, count: number): void {
  r.start = start
  r.count = count
  a.updateRanges.length = 0
  a.updateRanges.push(r)
  a.needsUpdate = true
}

/** An instanced shape whose instances carry their own numbers (each a vec4) instead of a matrix. */
export class Batch {
  readonly mesh: THREE.Mesh
  readonly data: Record<string, Float32Array> = {}
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly attrs: THREE.InstancedBufferAttribute[] = []
  private readonly range: Range = { start: 0, count: 0 }
  count = 0

  constructor(scene: THREE.Scene, base: THREE.BufferGeometry, mat: THREE.Material, readonly max: number, names: readonly string[], order: number) {
    if (base.index) this.geo.setIndex(base.index)
    for (const [k, a] of Object.entries(base.attributes)) this.geo.setAttribute(k, a)
    for (const n of names) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
      a.setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(n, a)
      this.data[n] = a.array as Float32Array
      this.attrs.push(a)
    }
    this.geo.instanceCount = 0
    this.mesh = new THREE.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = order
    scene.add(this.mesh)
  }

  /** The next free instance, or -1 when every one is taken. */
  take(): number {
    return this.count < this.max ? this.count++ : -1
  }

  set(name: string, i: number, x: number, y: number, z: number, w: number): void {
    const d = this.data[name]
    d[i * 4] = x
    d[i * 4 + 1] = y
    d[i * 4 + 2] = z
    d[i * 4 + 3] = w
  }

  /** Send this tick's instances to the card. */
  flush(): void {
    this.geo.instanceCount = this.count
    this.mesh.visible = this.count > 0
    if (!this.count) return
    for (const a of this.attrs) send(a, this.range, 0, this.count * 4)
  }
}

// ---- strands: running water ------------------------------------------------------------------------------------

/**
 * One strand is a tube along a curve through four control points. Instance numbers:
 *   iP0..iP3  the control points (w: seed, radius at the start, radius at the end, metres long)
 *   iF        from, to (shares of the curve that show), foam 0..1, alpha
 *   iS        speed (m/s along it), breaking up 0..1, radius it winds round the curve at, turns
 */
export function strandBatch(scene: THREE.Scene, shared: WaterShared, max: number): Batch {
  const segs = 22, sides = 6
  const pos = new Float32Array((segs + 1) * (sides + 1) * 3)
  const idx: number[] = []
  for (let i = 0; i <= segs; i++) {
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j
      const a = (j / sides) * Math.PI * 2
      pos.set([Math.cos(a), Math.sin(a), i / segs], k * 3)
      if (i < segs && j < sides) idx.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(idx)
  const vert = /* glsl */ `
    uniform float uTime;
    uniform sampler2D uNoise;
    attribute vec4 iP0, iP1, iP2, iP3, iF, iS;
    varying vec3 vW;
    varying vec3 vN;
    varying vec4 vF;
    varying vec4 vS;
    void main() {
      float u = mix(iF.x, iF.y, position.z);
      float q = 1.0 - u;
      vec3 c = q * q * q * iP0.xyz + 3.0 * q * q * u * iP1.xyz + 3.0 * q * u * u * iP2.xyz + u * u * u * iP3.xyz;
      vec3 d = 3.0 * (q * q * (iP1.xyz - iP0.xyz) + 2.0 * q * u * (iP2.xyz - iP1.xyz) + u * u * (iP3.xyz - iP2.xyz));
      d /= max(length(d), 1e-4);
      // across the plane the curve bends in: the tube never turns over where it comes round from upright to leaning
      vec3 far = iP3.xyz - iP0.xyz;
      vec3 bend = cross(iP1.xyz + iP2.xyz - 2.0 * iP0.xyz, far);
      bend -= d * dot(bend, d);
      vec3 side = dot(bend, bend) > 0.002 * dot(far, far) * dot(far, far) ? normalize(bend) : normalize(cross(abs(d.y) > 0.94 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), d));
      vec3 up = cross(d, side);
      float seed = iP0.w;
      float run = u * iP3.w - uTime * iS.x;
      float r0 = mix(iP1.w, iP2.w, u);
      // the stream wanders a little, and winds round its line when it is told to
      float wan = r0 * min(0.8, 0.06 + iS.y * 2.0) * smoothstep(0.0, 0.2, u);
      c += side * sin(run * 2.1 + seed * 9.0) * wan + up * cos(run * 2.9 + seed * 5.0) * wan;
      float a = u * iS.w * 6.2832 - uTime * iS.x * 0.9 + seed * 6.2832;
      c += (side * cos(a) + up * sin(a)) * iS.z * smoothstep(0.0, 0.05, u);
      // swells and necks run along it; where it breaks up the necks close
      vec4 z = texture2D(uNoise, vec2(run * 0.21 + seed, position.x * 0.1 + position.y * 0.07 + seed * 0.7));
      float blob = sin(run * 4.7 + seed * 20.0) * 0.3 + (z.b - 0.5) * 1.8;
      float r = r0 * max(0.0, 1.0 + blob * (0.1 + 1.3 * iS.y) - 0.2 * iS.y);
      // water on its way: a heavy round head and a long thin tail; still pouring from its spring: whole from the start
      float loose = clamp(iF.x * 12.0, 0.0, 1.0);
      r *= mix(sqrt(clamp(position.z * 14.0, 0.0, 1.0)), smoothstep(-0.05, 0.75, position.z) * (1.0 + 0.35 * smoothstep(0.6, 0.92, position.z)), loose);
      r *= sqrt(clamp((1.0 - position.z) * 9.0, 0.0, 1.0));
      float tw = run * 1.7 + seed * 4.0, ct = cos(tw), st = sin(tw);
      vec3 ax = side * ct + up * st, ay = up * ct - side * st;
      float flat_ = clamp(iS.y * 1.6, 0.0, 0.55);
      vN = normalize(ax * position.x / (1.0 + flat_ * 0.7) + ay * position.y / (1.0 - flat_));
      vec3 w = c + (ax * position.x * (1.0 + flat_ * 0.7) + ay * position.y * (1.0 - flat_)) * r;
      vW = w;
      vF = vec4(iF.z, iF.w, seed, r);
      // fast water draws its skin out into streaks
      vS = vec4(run * mix(2.6, 0.7, clamp(iS.x * 0.04, 0.0, 1.0)), u, atan(position.y, position.x), min(1.0, iS.y + loose * 0.5 * (1.0 - smoothstep(0.0, 0.55, position.z))));
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`
  const frag = /* glsl */ `
    ${LIGHT}
    varying vec3 vW;
    varying vec3 vN;
    varying vec4 vF;
    varying vec4 vS;
    void main() {
      vec3 v = normalize(cameraPosition - vW);
      vec3 N = normalize(vN);
      vec4 t = texture2D(uNoise, vec2(vS.x * 0.4 + vF.z, vS.z * 0.15915 + vF.z * 3.0));
      vec4 q = texture2D(uNoise, vec2(vS.x * 0.95 - vF.z, vS.z * 0.3183));
      vec4 z = texture2D(uNoise, vec2(vS.x * 2.3 + vF.z * 2.0, vS.z * 0.6366));
      vec3 n = normalize(N + vec3(t.x - 0.5, q.y - 0.5, q.x - t.y) * 1.3 + vec3(z.x - 0.5, z.y - 0.5, z.y - z.x) * 0.9);
      n = ebFace(n, v);
      float ndv = clamp(dot(N, v), 0.0, 1.0);
      float th = 1.0 - vF.x * 0.95;
      // (fine threads of air drawn along it, not patches)
      float foam = smoothstep(th, th + 0.3, t.a * 0.42 + q.a * 0.34 + z.a * 0.36);
      // the harder and faster it runs the more light its middle throws back
      float hard = (1.0 - vS.w) * vF.x;
      vec4 c = ebWater(n, v, 0.15 + 0.75 * ndv, foam, q.b * 0.6 + z.b * 0.4, 0.85);
      c.rgb = mix(c.rgb, vec3(0.62, 0.84, 0.86), hard * smoothstep(0.55, 0.98, ndv) * 0.2 * (0.2 + z.b * 1.2));
      // light runs along inside it in threads
      c.rgb += uSunCol * vec3(0.14, 0.29, 0.33) * ebCaustic(vec2(vS.x * 1.6, vS.z * 0.6 + vF.z * 5.0), uTime * 2.0) * ndv * (1.0 - foam);
      c = ebSee(c, n, 0.34, vec3(0.26, 0.56, 0.62), 0.0);
      // where it breaks up the skin tears into strings and holes
      float torn = smoothstep(vS.w * 0.95 - 0.28, vS.w * 0.95 - 0.1, t.b * 0.5 + q.a * 0.75);
      c.a = min(1.0, c.a + 0.08) * vF.y * smoothstep(0.0, 0.015, vF.w) * torn;
      if (c.a < 0.02) discard;
      gl_FragColor = c;
      ${END}
    }`
  return new Batch(scene, geo, material('eb-bend-strand', shared, vert, frag, { depthWrite: false, side: THREE.FrontSide, grab: true }), max, ['iP0', 'iP1', 'iP2', 'iP3', 'iF', 'iS'], 2.6)
}

// ---- sheets: the wave and the wall of water -----------------------------------------------------------------------

/**
 * A curve through a cross-section's points, `n` steps: [forward, up, tangent forward, tangent up] each. Every
 * cross-section has the same number of points and the same features at the same ones, so one melts into another.
 */
function profile(pts: readonly (readonly [number, number])[], n: number): Float32Array {
  const last = pts.length - 1
  const at = (u: number, q: 0 | 1): number => {
    const d = clamp01(u) * last
    const i = Math.min(last - 1, Math.floor(d)), t = d - i
    const p0 = pts[Math.max(0, i - 1)][q], p1 = pts[i][q], p2 = pts[i + 1][q], p3 = pts[Math.min(last, i + 2)][q]
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
  }
  const out = new Float32Array((n + 1) * 4)
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = clamp01(u - 0.01), b = clamp01(u + 0.01)
    out.set([at(u, 0), at(u, 1), (at(b, 0) - at(a, 0)) / (b - a), (at(b, 1) - at(a, 1)) / (b - a)], i * 4)
  }
  return out
}

/** From the back foot over the crest (point 5) and the lip's edge (8) to the front foot (15): [metres forward, share of the height]. */
const WAVE: readonly (readonly [number, number])[] = [
  [-1.9, -0.05], [-1.35, 0.2], [-0.82, 0.5], [-0.3, 0.8], [0.1, 0.95], [0.46, 1], [0.84, 0.92], [1.08, 0.77], [1.1, 0.63], [0.9, 0.68], [0.62, 0.71], [0.38, 0.6], [0.28, 0.4], [0.36, 0.19], [0.64, 0.06], [1.05, -0.05],
]
const FLAT: readonly (readonly [number, number])[] = [
  [-1.9, -0.05], [-1.35, 0.26], [-0.82, 0.6], [-0.3, 0.88], [0.1, 0.99], [0.45, 0.98], [0.76, 0.88], [1, 0.73], [1.18, 0.58], [1.32, 0.45], [1.45, 0.34], [1.56, 0.24], [1.68, 0.15], [1.8, 0.08], [1.92, 0.02], [2.05, -0.05],
]
const SHEET: readonly (readonly [number, number])[] = [
  [-0.4, -0.05], [-0.32, 0.22], [-0.26, 0.45], [-0.18, 0.68], [-0.04, 0.88], [0.18, 1], [0.44, 0.97], [0.6, 0.86], [0.56, 0.77], [0.42, 0.79], [0.26, 0.76], [0.14, 0.62], [0.1, 0.42], [0.12, 0.2], [0.2, 0.05], [0.36, -0.05],
]

/**
 * Instance numbers:
 *   iA  x, 0, z, yaw
 *   iB  half width, height now, depth scale, seed
 *   iC  wave share, flat share (the rest is the wall's sheet), foam 0..1 (more: whiter), how much of it is left 0..1
 *   iD  spread (how far out from the middle it is up, 0..1.4), frozen (0..1.1: gone out to there), speed (m/s), rough
 *   iG  the ground under it at four places across
 */
export function sheetBatch(scene: THREE.Scene, shared: WaterShared, max: number): Batch {
  const cols = 44, rows = 30
  const n = (cols + 1) * (rows + 1)
  const pos = new Float32Array(n * 3)
  const names = ['aWave', 'aFlat', 'aSheet'] as const
  const profs = { aWave: profile(WAVE, rows), aFlat: profile(FLAT, rows), aSheet: profile(SHEET, rows) }
  const attr = { aWave: new Float32Array(n * 4), aFlat: new Float32Array(n * 4), aSheet: new Float32Array(n * 4) }
  const idx: number[] = []
  // metres along the skin of a full-grown wave, for its pictures
  const long = [0]
  for (let r = 1; r <= rows; r++) {
    const w = profs.aWave
    long.push(long[r - 1] + Math.hypot(w[r * 4] - w[r * 4 - 4], (w[r * 4 + 1] - w[r * 4 - 3]) * 2.7))
  }
  for (let c = 0; c <= cols; c++) {
    for (let r = 0; r <= rows; r++) {
      const i = c * (rows + 1) + r
      pos.set([(c / cols) * 2 - 1, r / rows, long[r]], i * 3)
      for (const k of names) for (let q = 0; q < 4; q++) attr[k][i * 4 + q] = profs[k][r * 4 + q]
      if (c < cols && r < rows) idx.push(i, i + 1, i + rows + 1, i + 1, i + rows + 2, i + rows + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  for (const k of names) geo.setAttribute(k, new THREE.BufferAttribute(attr[k], 4))
  geo.setIndex(idx)
  const vert = /* glsl */ `
    uniform float uTime;
    uniform sampler2D uNoise;
    attribute vec4 aWave, aFlat, aSheet;
    attribute vec4 iA, iB, iC, iD, iG;
    varying vec3 vW;
    varying vec3 vN;
    varying vec3 vT;
    varying vec3 vB;
    varying vec4 vU;
    varying vec4 vC;
    varying vec3 vD;

    float ground(float u) {
      float x = clamp((u + 1.0) * 1.5, 0.0, 3.0);
      return x < 1.0 ? mix(iG.x, iG.y, x) : x < 2.0 ? mix(iG.y, iG.z, x - 1.0) : mix(iG.z, iG.w, x - 2.0);
    }
    // rounded shoulders: square for the wall's sheet, a wave runs down to both sides
    float shoulder(float au) { return sqrt(max(0.0, 1.0 - pow(au, iC.x + iC.y > 0.5 ? 3.4 : 5.0))); }
    // across, up, along for a place on the shape: p = the cross-section, b = how far along it (0 back .. 1 front)
    vec3 place(float u, vec2 p, float b) {
      float wave = iC.x + iC.y;
      float seed = iB.w;
      float au = abs(u);
      float sh = shoulder(au);
      // the wall's sheet comes up from the middle outward
      float up = mix(clamp((iD.x - au) * 2.6, 0.0, 1.0), 1.0, step(0.5, wave));
      up = up * up * (3.0 - 2.0 * up);
      float m = u * iB.x;
      // the crest is torn: peaks and dips that change as it runs, and fingers thrown further out (from softened
      // copies of the picture: the mesh is too coarse for its finest lace)
      vec4 c = textureLod(uNoise, vec2(m * 0.3 + seed, uTime * 0.4 + seed), 2.6);
      vec4 f = texture2D(uNoise, vec2(m * 0.3 - seed, b * 0.6 + uTime * iD.z * 0.055));
      vec4 d = textureLod(uNoise, vec2(m * 0.62 + seed * 2.0, b * 1.7 + uTime * iD.z * 0.16), 2.6);
      float finger = textureLod(uNoise, vec2(m * 0.9 - seed, uTime * 0.22 + seed), 1.2).a;
      float top = smoothstep(0.35, 1.0, p.y);
      float crest = smoothstep(0.2, 0.33, b) * (1.0 - smoothstep(0.4, 0.52, b));
      float h = iB.y * sh * up * (1.0 + ((c.b - 0.5) * 0.18 - 0.1 * au * au) * top * iD.w + (d.a - 0.3) * 0.22 * crest * iD.w);
      float lip = smoothstep(0.34, 0.5, b) * (1.0 - smoothstep(0.56, 0.68, b));
      // (its back is a round hump, not a cloth with corners)
      float along = p.x * iB.z * mix(1.0, sh, mix(0.85, 0.45, smoothstep(0.08, 0.36, b))) + (c.a - 0.4) * 0.45 * lip * iD.w;
      along -= wave * au * au * 0.7; // the middle leads, the sides hang back
      // lumps all over it, so it never looks cut from a sheet
      float big = smoothstep(0.02, 0.2, p.y) * sh * up * iD.w;
      float lump = ((f.b - 0.5) * 0.38 + (d.b - 0.5) * 0.16) * big;
      // the foot churns: a roller of white water that heaves up and falls back
      float foot = smoothstep(0.8, 0.9, b) * (1.0 - smoothstep(0.965, 1.0, b)) * sh * up;
      float heave = foot * (0.1 + 0.55 * d.a) * min(1.0, iB.y);
      return vec3(m * (1.0 + (1.0 - p.y) * 0.04), p.y * h + lump * 0.55 + heave * 0.8 - lip * (finger - 0.2) * 0.5 * iD.w * up * min(1.0, iB.y) + ground(u), along + lump * (b < 0.34 ? -0.6 : 1.0) + heave * 0.35);
    }
    void main() {
      float wall = 1.0 - iC.x - iC.y;
      vec4 p = aWave * iC.x + aFlat * iC.y + aSheet * wall;
      float b = position.y;
      vec3 o = place(position.x, p.xy, b);
      float e = position.x > 0.0 ? -0.04 : 0.04;
      vec3 du = (place(position.x + e, p.xy, b) - o) / e;
      vec3 db = (place(position.x, p.xy + p.zw * 0.02, b + 0.02) - o) / 0.02;
      vec3 n = cross(db, du);
      float s = sin(iA.w), c = cos(iA.w);
      // own frame: x to the left, z forward
      mat3 m = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
      vW = m * o + iA.xyz;
      vN = m * n;
      vT = m * du;
      vB = m * db;
      // metres across the skin, down the steep sides too
      float sh = shoulder(abs(position.x));
      vU = vec4(position.x, b, p.y, position.x * iB.x + sign(position.x) * (1.0 - sh) * iB.y * p.y);
      vC = vec4(iC.z, iC.w, iB.w, iD.y);
      vD = vec3(iD.z, position.z, mix(clamp((iD.x - abs(position.x)) * 2.6, 0.0, 1.0), 1.0, step(0.5, iC.x + iC.y)));
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`
  const frag = /* glsl */ `
    ${LIGHT}
    varying vec3 vW;
    varying vec3 vN;
    varying vec3 vT;
    varying vec3 vB;
    varying vec4 vU;
    varying vec4 vC;
    varying vec3 vD;
    void main() {
      float au = abs(vU.x);
      float edge = au + (texture2D(uNoise, vec2(vU.w * 0.35, vD.y * 0.4)).b - 0.5) * 0.3;
      if (vC.w > 0.001 && edge < vC.w) discard;
      vec3 v = normalize(cameraPosition - vW);
      vec3 N = normalize(vN + vec3(1e-6));
      vec3 T = normalize(vT + vec3(1e-6));
      vec3 B = normalize(vB + vec3(1e-6));
      // metres across and along the skin; the water runs up the front, over the crest and down the back
      vec2 p = vec2(vU.w, vD.y);
      float run = uTime * vD.x;
      vec4 a = texture2D(uNoise, vec2(p.x * 0.42 + vC.z, p.y * 0.12 + run * 0.09));
      vec2 uv = vec2(p.x * 0.42 - vC.z, p.y * 0.16 + run * 0.105) + (a.xy - 0.5) * 0.12;
      vec4 b = texture2D(uNoise, uv);
      // (down its two ends the skin is stretched long: there the pictures lie flat on the end instead)
      float end = smoothstep(0.62, 0.86, au);
      vec2 ue = vec2(vW.x + vW.z, vW.y * 0.6 + run * 0.09) * 0.85 + vC.z;
      a = mix(a, texture2D(uNoise, ue), end);
      b = mix(b, texture2D(uNoise, ue * 1.7 + (a.xy - 0.5) * 0.16), end);
      // the same foam a step toward the sun: the difference lights its lumps
      float e = texture2D(uNoise, uv + vec2(dot(T, uSunW), dot(B, uSunW)) * 0.016).a;
      float relief = clamp(0.6 + (b.a - e) * 3.4 + (a.b - 0.5) * 1.5, 0.0, 1.0);
      vec2 g = (a.xy - 0.5) * 1.5 + (b.xy - 0.5) * 1.2 + (texture2D(uNoise, uv * 2.6).xy - 0.5) * 0.7;
      vec3 n = normalize(N - T * g.x - B * g.y);
      if (!gl_FrontFacing) n = -n;
      n = ebFace(n, v);
      float h = clamp(vU.z, 0.0, 1.0);
      float q = vU.y;
      // deep at the foot, thin and full of light at the crest
      float thick = mix(1.0, 0.2, smoothstep(0.25, 1.0, h)) * (0.8 + 0.4 * a.b);
      // how much foam each part carries: the crest, the lip's edge and the foot are white, lace hangs between them and
      // trails down the back, the hollow face is clear
      float crest = smoothstep(0.2, 0.32, q) * (1.0 - smoothstep(0.36, 0.5, q));
      float lip = smoothstep(0.42, 0.53, q) * (1.0 - smoothstep(0.57, 0.63, q));
      float foot = smoothstep(0.84, 0.95, q);
      // the water going over is white with air, drawn out into streaks
      float curtain = smoothstep(0.26, 0.38, q) * (1.0 - smoothstep(0.56, 0.6, q)) * (0.05 + 1.0 * a.b) * min(1.0, vD.x * 0.1);
      float back = (1.0 - smoothstep(0.2, 0.36, q)) * 0.26 + (1.0 - smoothstep(0.02, 0.14, q)) * 0.3;
      float cover = max(max(max(crest * 1.0, lip * (0.5 + 0.8 * a.b)), foot * 0.85), max(max(back, 0.17), curtain)) + smoothstep(0.8, 1.0, au) * 0.06;
      // white water hangs over the two open ends of the hollow
      cover = max(cover, smoothstep(0.7, 0.9, au) * smoothstep(0.42, 0.6, q) * 0.4);
      cover *= 1.0 - 0.5 * end;
      float th = 0.82 - cover * 0.98 * vC.x;
      // (a finer lace inside the coarse one: up close the foam is bubbles, not paint)
      vec4 fine = texture2D(uNoise, uv * 3.1 + vC.z);
      float lace = b.a * 0.52 + a.a * 0.28 + fine.a * 0.36;
      float foam = smoothstep(th, th + 0.15, lace) * 0.97;
      vec4 c = ebWater(n, v, thick, foam, clamp(relief * 1.1 - 0.28 + smoothstep(th, th + 0.6, lace) * 0.45, 0.0, 1.0), 0.7);
      // bright threads drawn up the face
      c.rgb += vec3(0.06, 0.12, 0.13) * smoothstep(0.55, 0.85, a.b) * (1.0 - foam);
      // thin near the crest: the light stands in it, green and bright
      c.rgb += vec3(0.02, 0.09, 0.09) * smoothstep(0.35, 0.9, h) * (1.0 - foam) * (0.5 + 0.5 * fine.b);
      // sunlight gathered by the ripples: a moving net of it through the clear water
      c.rgb += uSunCol * vec3(0.12, 0.27, 0.32) * ebCaustic(vec2(vW.x * 0.8 + vW.z * 0.6, vW.y * 1.1 - uTime * 0.5) * 1.5, uTime * 1.6) * (1.0 - foam) * (1.0 - 0.5 * thick);
      // where it is turning to ice: a white line runs outward
      float ice = smoothstep(0.1, 0.0, edge - vC.w) * step(0.001, vC.w);
      c = mix(c, vec4(ebWhite(0.9), 0.98), ice);
      // tons of water: light comes through it, but not the line of the horizon behind it
      c.a = mix(c.a, 1.0, mix(0.62, 0.22, smoothstep(0.3, 0.95, h)) * (1.0 - 0.6 * uGrabAt.x));
      c = ebSee(c, n, 0.5, mix(vec3(0.3, 0.62, 0.66), vec3(0.06, 0.24, 0.32), thick), 0.0);
      c.a *= smoothstep(0.02, 0.12, vD.z);
      // going: it tears into rags, the clear water first, the thick foam last. The same once it has run past you and
      // stands between you and the eye: foam flies by with gaps to see yourself through, never a pane of glass
      // (1 / gl_FragCoord.w: how far ahead of the lens, so all of it goes at once, not its near end first)
      float close = 1.0 - smoothstep(2.4, 5.6, 1.0 / gl_FragCoord.w);
      float gone = max((1.0 - vC.y) * 1.3, close * 0.8);
      c.a *= smoothstep(gone - 0.22, gone, lace * 0.8 + foam * 0.2 + 0.001);
      if (c.a < 0.02) discard;
      gl_FragColor = c;
      ${END}
    }`
  return new Batch(scene, geo, material('eb-bend-sheet', shared, vert, frag, { depthWrite: true, side: THREE.FrontSide, grab: true }), max, ['iA', 'iB', 'iC', 'iD', 'iG'], 2.4)
}

// ---- orbs: balls of water ---------------------------------------------------------------------------------------

/**
 * Instance numbers: iA x, y, z, radius; iB seed, wobble (share of the radius), foam 0..1, alpha; iC how much it is
 * drawn out along a direction (x, y, z; length = share).
 */
export function orbBatch(scene: THREE.Scene, shared: WaterShared, max: number): Batch {
  const geo = new THREE.SphereGeometry(1, 28, 18)
  geo.deleteAttribute('uv')
  geo.deleteAttribute('normal')
  const vert = /* glsl */ `
    uniform float uTime;
    attribute vec4 iA, iB, iC;
    varying vec3 vW;
    varying vec3 vN;
    varying vec3 vQ;
    varying vec4 vB;
    // slow heavy lobes rolling over it, small quick ones on top
    float lobes(vec3 q) {
      float t = uTime + iB.x * 11.0;
      return sin(q.x * 2.6 + t * 4.1) * sin(q.y * 2.3 - t * 3.3) * 0.55 + sin(q.z * 3.4 + q.x * 1.3 + t * 4.9) * 0.3 + sin(q.y * 6.1 + q.z * 5.3 - t * 7.7) * 0.15;
    }
    vec3 surf(vec3 q) {
      vec3 p = q * (1.0 + iB.y * lobes(q));
      // its own weight pulls it down: flatter on top, full below
      p *= 1.0 - 0.09 * q.y;
      p.y *= 0.92;
      return p + iC.xyz * dot(q, iC.xyz);
    }
    void main() {
      vec3 q = normalize(position);
      vec3 a = normalize(cross(abs(q.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), q));
      vec3 b = cross(q, a);
      vec3 o = surf(q);
      vec3 pa = surf(normalize(q + a * 0.06)) - o;
      vec3 pb = surf(normalize(q + b * 0.06)) - o;
      vN = normalize(cross(pa, pb));
      vQ = q;
      vB = iB;
      vW = iA.xyz + o * iA.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`
  const frag = /* glsl */ `
    ${LIGHT}
    varying vec3 vW;
    varying vec3 vN;
    varying vec3 vQ;
    varying vec4 vB;
    void main() {
      vec3 v = normalize(cameraPosition - vW);
      vec3 N = normalize(vN);
      // its skin rolls over and over, and the far side is seen through it, rolling the other way
      float roll = uTime * 1.5 + vB.x * 5.0;
      float cr = cos(roll * 0.5), sr = sin(roll * 0.5);
      vec3 q = normalize(vQ);
      vec3 far = normalize(q - v * 1.7);
      q = vec3(q.x, q.y * cr - q.z * sr, q.y * sr + q.z * cr);
      far = vec3(far.x, far.y * cr - far.z * sr, far.y * sr + far.z * cr);
      vec3 w = q * q; w *= w; w /= w.x + w.y + w.z;
      // (drawn out the way it rolls: veins, not patches)
      vec4 t = texture2D(uNoise, q.zy * vec2(0.28, 0.5) + vec2(roll * 0.1, 0.0)) * w.x
        + texture2D(uNoise, q.xz * vec2(0.62, 0.24) + vec2(0.0, roll * 0.08) + 0.3) * w.y
        + texture2D(uNoise, q.xy * vec2(0.62, 0.24) - vec2(roll * 0.07, roll * 0.05) + 0.6) * w.z;
      vec4 b = texture2D(uNoise, far.xy * 0.42 + far.z * 0.2 + vB.x);
      vec4 f = texture2D(uNoise, q.xy * 1.3 + q.z * 0.7 + roll * 0.12);
      vec3 n = normalize(N + vec3(t.x - 0.5, t.y - 0.5, t.x - t.y) * 1.8 + vec3(f.x - 0.5, f.y - 0.5, f.y - f.x) * 1.1);
      n = ebFace(n, v);
      float ndv = clamp(dot(N, v), 0.0, 1.0);
      float th = 0.95 - vB.z;
      vec4 z = texture2D(uNoise, q.zy * 2.4 + q.x * 1.1 - roll * 0.2);
      float foam = smoothstep(th, th + 0.3, t.a * 0.46 + f.a * 0.3 + z.a * 0.34) * 0.92;
      n = normalize(n + vec3(z.x - 0.5, z.y - 0.5, z.x - z.y) * 0.6);
      // clear in the middle, where the eye looks straight through it; its rim is deep and mirrors the sky
      vec4 c = ebWater(ebFace(n, v), v, 0.5 + 0.35 * (1.0 - ndv), foam, t.b * 0.6 + z.b * 0.4, 0.95);
      // currents inside: lighter and darker water, and the far side's foam as a pale drift
      float inside = (1.0 - foam) * ndv;
      c.rgb += vec3(0.02, 0.1, 0.1) * (b.b - 0.45) * 2.2 * inside;
      c.rgb = mix(c.rgb, vec3(0.24, 0.5, 0.52), smoothstep(0.5, 0.85, b.a) * 0.5 * inside);
      // the sun gathered by the ball: a bright patch low on the side away from it
      float caus = pow(clamp(dot(normalize(N - v * 0.35), -uSunW), 0.0, 1.0), 2.5);
      c.rgb += vec3(0.08, 0.4, 0.36) * caus * (0.4 + 0.9 * t.b) * (1.0 - foam);
      c.rgb += uSunCol * vec3(0.1, 0.27, 0.31) * ebCaustic(far.xz * 2.2 + far.y, uTime * 1.8) * inside;
      // a ball of water is a lens: the world stands in it bent far over toward its rim
      c = ebSee(c, normalize(mix(N, n, 0.45)), 1.1, mix(vec3(0.14, 0.4, 0.5), vec3(0.42, 0.7, 0.76), ndv), 0.03);
      c.a = min(1.0, c.a + 0.12 * (1.0 - ndv)) * vB.w;
      if (c.a < 0.02) discard;
      gl_FragColor = c;
      ${END}
    }`
  return new Batch(scene, geo, material('eb-bend-orb', shared, vert, frag, { depthWrite: true, side: THREE.FrontSide, grab: true }), max, ['iA', 'iB', 'iC'], 2.5)
}

// ---- ice: cut crystals ------------------------------------------------------------------------------------------

/**
 * A six-sided crystal with its edges bevelled (twelve faces round, two more rows of them up to the tip), 1 high from its foot (y 0) to its tip, radius 1 at the foot, and a blunt end below the ground.
 * `aEdge` counts up from 0 at a pale rim: the middle of each narrow face (where two rims met there would be two lines),
 * the edges of the point. The edges round it stay plain, or a row of crystals shows a belt.
 */
function crystalGeometry(): THREE.BufferGeometry {
  const rnd = mulberry(77)
  const sides = 12
  // each corner of the hexagon cut off by a narrow face
  const turn = (i: number): number => ((i >> 1) / 6) * Math.PI * 2 + (i % 2 ? 0.13 : -0.13)
  const wob = Array.from({ length: 6 }, () => [(rnd() - 0.5) * 0.35, rnd() - 0.5, rnd() - 0.5])
  const ring = (y: number, r: number, jit: number): THREE.Vector3[] => Array.from({ length: sides }, (_, i) => {
    const w = wob[i >> 1]
    const a = turn(i) + w[0]
    const k = r * (1 + w[1] * jit)
    return new THREE.Vector3(Math.cos(a) * k, y + w[2] * jit * 0.18, Math.sin(a) * k)
  })
  const foot = ring(-0.02, 1, 0.25)
  const at = Array.from({ length: 6 }, () => [0.86 + rnd() * 0.12, rnd(), rnd()])
  const mid = foot.map((p, i) => new THREE.Vector3(p.x * at[i >> 1][0], 0.5 + at[i >> 1][1] * 0.18, p.z * at[i >> 1][0]))
  // the point is cut in long uneven faces: every other corner lets go of the sides lower down
  const top = foot.map((p, i) => {
    const o = at[i >> 1]
    const k = (i >> 1) % 2 ? 0.5 : 0.4
    return new THREE.Vector3(p.x * k + 0.1, 0.78 + ((i >> 1) % 2) * 0.07 + o[2] * 0.05, p.z * k)
  })
  const tip = new THREE.Vector3(0.14, 1, 0.05)
  const end = new THREE.Vector3(0, -0.16, 0)
  const pos: number[] = []
  const edge: number[] = []
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ea: number[], eb: number[], ec: number[]): void => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    edge.push(...ea, ...eb, ...ec)
  }
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, narrow: boolean): void => {
    const e = narrow ? 0.05 : 1
    tri(a, c, b, [e, 1, 1], [e, 1, 1], [e, 1, 1])
    tri(a, d, c, [e, 1, 1], [e, 1, 1], [e, 1, 1])
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    const narrow = i % 2 === 0
    quad(foot[i], foot[j], mid[j], mid[i], narrow)
    quad(mid[i], mid[j], top[j], top[i], narrow)
    if (narrow) tri(top[i], tip, top[j], [0.05, 1, 1], [0.05, 1, 1], [0.05, 1, 1])
    else tri(top[i], tip, top[j], [1, 1, 1], [1, 1, 1], [1, 1, 1])
    tri(foot[i], foot[j], end, [1, 1, 1], [1, 1, 1], [1, 1, 1])
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 3))
  return geo
}

export interface IceMesh {
  mesh: THREE.InstancedMesh
  /** per crystal: frost 0..1, cracks 0..1, cover 0..1, seed (0..8, plus 8 for each step sharper, 0..4) */
  look: THREE.InstancedBufferAttribute
}

export function iceMesh(scene: THREE.Scene, shared: WaterShared, max: number): IceMesh {
  const vert = /* glsl */ `
    attribute vec3 aEdge;
    attribute vec4 iLook;
    varying vec3 vW;
    varying vec3 vE;
    varying vec4 vL;
    varying float vH;
    void main() {
      vec3 p = position;
      float seed = iLook.w, sharp = floor(seed / 8.0) * 0.25;
      float a = atan(p.z, p.x);
      // no two alike: flattened, chiselled off to one side, its tip drawn aside
      p.xz *= 1.0 + 0.2 * sin(a * 2.0 + seed * 5.0) + 0.1 * sin(a * 3.0 - seed * 9.0);
      p.xz *= 1.0 - sharp * 0.6 * smoothstep(0.0, 0.85, p.y);
      float up = smoothstep(0.55, 0.8, p.y);
      p.y += up * (1.0 - smoothstep(0.93, 0.99, p.y)) * (0.13 * sin(a + seed * 7.0) - 0.06);
      p.xz += up * 0.2 * (1.0 - sharp) * vec2(sin(seed * 11.0), cos(seed * 11.0));
      vec4 w = instanceMatrix * vec4(p, 1.0);
      vW = w.xyz;
      vE = aEdge;
      vL = iLook;
      vH = position.y;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`
  const frag = /* glsl */ `
    ${LIGHT}
    uniform vec3 uSeeA;
    uniform vec3 uSeeB;
    uniform float uSeeOn;
    varying vec3 vW;
    varying vec3 vE;
    varying vec4 vL;
    varying float vH;
    void main() {
      vec3 v = normalize(cameraPosition - vW);
      // every face flat, whatever its crystal was bent into
      vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
      if (dot(n, v) < 0.0) n = -n;
      float ndv = clamp(dot(n, v), 0.0, 1.0);
      // a picture that lies true on every cut face, and the same one seen at two depths inside the ice
      vec3 a = normalize(cross(abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), n));
      vec3 b = cross(n, a);
      vec2 p = vec2(dot(vW, a), dot(vW, b)) + vL.w * 7.0;
      vec2 s = vec2(dot(v, a), dot(v, b)) / max(ndv, 0.4);
      vec4 t0 = texture2D(uNoise, p * 1.1);
      float skin = texture2D(uMarks, p * 0.62 + 0.2).g;
      vec4 d1 = texture2D(uMarks, (p - s * 0.1) * 0.45 + 0.37);
      float d2 = texture2D(uMarks, (p.yx - s.yx * 0.26) * 0.33 + 0.61).b;
      vec4 t2 = texture2D(uNoise, (p - s * 0.34) * 0.27 + 0.71);
      float sun = clamp(dot(n, uSunW), 0.0, 1.0);
      float wrap = 0.5 + 0.5 * dot(n, uSunW);
      // clear blue, deep where the eye goes far in, clouded here and there with trapped air
      vec3 body = mix(vec3(0.004, 0.06, 0.16), vec3(0.035, 0.27, 0.46), clamp(t2.b * 0.8 + vH * 0.4 - 0.15, 0.0, 1.0));
      body = mix(body, vec3(0.2, 0.5, 0.66), smoothstep(0.68, 0.95, t2.b) * 0.25);
      // (each cut face keeps its own light: some stand dark beside bright ones)
      body *= (0.35 + 0.95 * wrap) * (0.72 + 0.56 * fract(dot(floor(n * 5.0 + 0.5), vec3(0.37, 0.71, 0.53))));
      // a cold light held deep inside it, strongest in the thick of the foot
      body += vec3(0.015, 0.13, 0.2) * ndv * ndv * (1.0 - 0.6 * vH) * (0.4 + 0.9 * t2.a);
      // the sun comes through it: whatever stands between you and the light glows from inside
      body += vec3(0.05, 0.36, 0.5) * pow(clamp(dot(-v, uSunW) * 0.5 + 0.5, 0.0, 1.0), 2.0) * (0.35 + 0.65 * vH) * (0.5 + 0.7 * t2.a);
      // inside: pale planes where it has split, at two depths; on the skin white cracks once it has been struck
      float hurt = vL.y;
      float outer = (1.0 - smoothstep(0.0, 0.08 + 0.3 * hurt, skin)) * smoothstep(0.0, 0.2, hurt);
      vec3 white = ebWhite(0.25 + 0.75 * sun);
      body = mix(body, vec3(0.36, 0.62, 0.72) * (0.6 + 0.5 * wrap), d2 * 0.35);
      body = mix(body, white * 0.9, clamp(d1.b * (0.26 + 0.5 * hurt) + (1.0 - smoothstep(0.0, 0.1, d1.g)) * 0.5, 0.0, 1.0));
      // frost: on the rims, on the tips, and all over while it is young
      float e = min(min(vE.x, vE.y), vE.z);
      float rim = 1.0 - smoothstep(0.0, 0.03 + 0.16 * t0.b, e);
      float frost = clamp(rim * (0.55 + 0.45 * vL.x) + smoothstep(0.78, 1.1, vH + (t0.b - 0.5) * 0.35) * 0.4 + smoothstep(0.16, 0.0, vH + (t0.b - 0.5) * 0.12) * 0.5 + vL.x * smoothstep(0.35, 0.8, t0.b) * 0.75, 0.0, 1.0);
      vec3 col = mix(body, white, max(frost * 0.62, outer * 0.95));
      vec3 r = reflect(-v, n);
      float fres = 0.04 + 0.96 * pow(1.0 - ndv, 4.0);
      col = mix(col, ebSky(r), fres * 0.6 * (1.0 - frost * 0.6));
      // a cold bright line where a face turns away from the eye, faintly coloured like the edge of cut glass
      float edge = pow(1.0 - ndv, 3.0);
      col += (vec3(0.18, 0.42, 0.55) + 0.1 * sin(vec3(0.0, 2.1, 4.2) + ndv * 16.0 + vL.w * 5.0)) * edge * (0.35 + 0.65 * sun) * (1.0 - 0.5 * frost);
      // the sun breaks up on the skin into sparks (a face as flat as a mirror would go white all at once)
      float g = max(dot(normalize(r + (a * (t0.x - 0.5) + b * (t0.y - 0.5)) * 0.42), uSunW), 0.0);
      col += uSunCol * (pow(g, 300.0) * 9.0 * smoothstep(0.25, 0.6, t0.a) + pow(g, 30.0) * 0.5);
      // grains of frost and tiny flaws flash one by one as you move past them
      vec4 gr = texture2D(uNoise, p * 5.7 + s * 0.05);
      col += uSunCol * smoothstep(0.8, 0.95, gr.a) * pow(max(dot(normalize(n + a * (gr.x - 0.5) * 2.4 + b * (gr.y - 0.5) * 2.4), normalize(uSunW + v)), 0.0), 60.0) * 2.2;
      // thin at the tip, thick at the foot; the cut edges always stand out
      float cover = clamp(vL.z * mix(1.05, 0.72, vH) + frost * 0.38 + outer * 0.4 + fres * 0.4 + rim * 0.2, 0.0, 1.0);
      // the player behind it shows through clearly (see-through.ts, the same line from the lens to their chest)
      vec3 ab = uSeeB - uSeeA;
      float st = clamp(dot(vW - uSeeA, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
      vec4 c = ebSee(vec4(col, cover * (1.0 - 0.24 * uGrabAt.x * (1.0 - frost))), normalize(n + (a * (t0.x - 0.5) + b * (t0.y - 0.5)) * 0.5), 0.42, vec3(0.1, 0.36, 0.62), 0.14);
      col = c.rgb;
      cover = c.a;
      cover *= 1.0 - 0.75 * uSeeOn * (1.0 - smoothstep(0.7, 1.25, length(vW - uSeeA - ab * st))) * (1.0 - smoothstep(0.78, 0.86, st));
      gl_FragColor = vec4(col, cover);
      ${END}
    }`
  const geo = crystalGeometry()
  const look = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
  look.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('iLook', look)
  const mesh = new THREE.InstancedMesh(geo, material('eb-bend-ice', shared, vert, frag, { depthWrite: true, side: THREE.FrontSide, grab: true }), max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.count = 0
  mesh.visible = false
  mesh.renderOrder = 2.2
  scene.add(mesh)
  return { mesh, look }
}

// ---- specks: drops, spray, mist ---------------------------------------------------------------------------------

/** `vapour`: the cold breath that ice pours out: it sinks, creeps over the ground and curls. */
export const SPECK = { drop: 0, spray: 1, mist: 2, vapour: 3 } as const

/**
 * Loose water in the air. Each speck is written once, when it is thrown; the graphics card works out where it is from
 * then on (a throw slowed by the air, falling, gone where it meets the ground), so hundreds cost the phone's processor
 * nothing. Oldest first when the pool is full.
 */
export class Specks {
  readonly mesh: THREE.Mesh
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly attrs: THREE.InstancedBufferAttribute[] = []
  private readonly a: Float32Array
  private readonly b: Float32Array
  private readonly c: Float32Array
  private readonly range: Range = { start: 0, count: 0 }
  private next = 0
  /** what the card does not have yet: from .. to */
  private lo = 1e9
  private hi = -1
  private until = -1

  constructor(scene: THREE.Scene, shared: WaterShared, private readonly max: number) {
    const quad = new THREE.PlaneGeometry(1, 1)
    this.geo.setIndex(quad.index)
    this.geo.setAttribute('position', quad.attributes.position)
    for (const n of ['iA', 'iB', 'iC']) {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
      at.setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(n, at)
      this.attrs.push(at)
    }
    ;[this.a, this.b, this.c] = this.attrs.map((o) => o.array as Float32Array)
    // (several ticks can pass before the next picture: what they threw goes up together, and is let go of only then)
    this.attrs[2].onUpload(() => {
      this.lo = 1e9
      this.hi = -1
    })
    this.geo.instanceCount = max
    const vert = /* glsl */ `
      uniform float uTime;
      attribute vec4 iA, iB, iC;
      varying vec2 vQ;
      varying vec4 vS;
      varying float vUp;
      void main() {
        float t = uTime - iA.w;
        float k = t / max(iB.w, 1e-3);
        float kind = iC.z;
        bool drop = kind < 0.5;
        bool spray = kind > 0.5 && kind < 1.5;
        bool cold = kind > 2.5;
        // the air slows a drop a little, spray a lot; mist hangs
        float drag = drop ? 0.5 : spray ? 2.6 : cold ? 0.9 : 2.2;
        float fall = drop ? 13.0 : spray ? 7.0 : cold ? 0.9 : 0.25;
        float g = exp(-drag * t);
        float e = (1.0 - g) / drag;
        float sink = fall * (t - e) / drag;
        vec3 p = iA.xyz + iB.xyz * e;
        p.y -= sink;
        if (cold) {
          p.y = max(p.y, iC.y + iC.x * 0.2);
          p.xz += vec2(sin(iC.w * 40.0 + t * 1.3), cos(iC.w * 31.0 + t * 1.1)) * 0.16 * t;
        }
        vec3 vel = iB.xyz * g;
        vel.y -= fall * e;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vec2 go = (viewMatrix * vec4(vel, 0.0)).xy;
        float sp = length(go);
        go = sp > 1e-3 ? go / sp : vec2(0.0, 1.0);
        float turn = iC.w * 6.2832;
        vec2 free = vec2(sin(turn), cos(turn));
        float size = iC.x * (drop ? 1.0 - 0.35 * k : spray ? 0.32 + 0.95 * sqrt(max(k, 0.0)) : 0.55 + 0.9 * k);
        float high = p.y - iC.y;
        vec2 dir = free;
        if (spray) {
          // strung out between its slow foot, near where it was thrown, and its fast front; end-on it is a blot
          vec3 q = iA.xyz + iB.xyz * e * 0.25;
          q.y -= sink;
          vec4 f = viewMatrix * vec4(q, 1.0);
          vec2 ax = mv.xy - f.xy;
          float reach = length(ax);
          dir = normalize(mix(free, ax / max(reach, 1e-3), clamp(reach / size * 2.0, 0.02, 0.98)));
          mv = mix(f, mv, position.y + 0.5);
          mv.xy += dir * position.y * max(0.0, size * 0.8 - reach);
          high = mix(q.y, p.y, position.y + 0.5) - iC.y + dir.y * position.y * max(0.0, size * 0.8 - reach);
        } else {
          // a drop is as long as the way it goes while the eye is open; mist lies in low banks
          dir = drop ? go : vec2(0.0, 1.0);
          float tall = drop ? size + sp * 0.02 : cold ? size * 0.55 : size * 0.8;
          mv.xy += dir * position.y * tall;
          high += dir.y * position.y * tall;
        }
        // (some tongues are slim, some broad)
        float wide = spray ? size * (0.5 + 0.6 * fract(iC.w * 13.7)) : drop ? size : size * 1.7;
        mv.xy += vec2(dir.y, -dir.x) * position.x * wide;
        high -= dir.x * position.x * wide;
        vQ = position.xy * 2.0;
        // faded at the very lens (a flat picture close to it gives itself away) and where a cloud meets the ground
        float near = drop ? smoothstep(0.3, 1.0, -mv.z) : smoothstep(0.7, 2.6, -mv.z);
        vS = vec4(kind, k, iC.w, near);
        vUp = high / max(0.12, size * 0.35);
        gl_Position = projectionMatrix * mv;
        if (t < 0.0 || k >= 1.0 || (drop && p.y < iC.y)) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
      }`
    const frag = /* glsl */ `
      ${LIGHT}
      varying vec2 vQ;
      varying vec4 vS;
      varying float vUp;
      void main() {
        float d = length(vQ);
        vec3 col;
        float a;
        if (vS.x < 0.5) {
          // one drop: white toward the sky, blue-green under it, a hot point of sun
          a = (1.0 - smoothstep(0.35, 1.0, d)) * 0.88;
          col = mix(vec3(0.17, 0.46, 0.54), ebWhite(0.7 + 0.3 * vS.z), smoothstep(-0.75, 0.35, vQ.x * 0.5 + vQ.y * (vS.z - 0.4)));
          col += uSunCol * smoothstep(0.3, 0.05, length(vQ - vec2(-0.2, 0.3))) * 0.35;
        } else if (vS.x < 1.5) {
          // a tongue of spray: it lets go at its foot first, then all over
          vec2 uv = vec2(vQ.x * (fract(vS.z * 7.0) < 0.5 ? 0.5 : -0.5), vQ.y * 0.5) + 0.5;
          vec4 m = texture2D(uMarks, uv, -0.8);
          float s = vS.z < 0.5 ? m.r : m.a;
          float cut = 0.03 + 0.8 * vS.y * vS.y + 0.55 * vS.y * (0.5 - 0.5 * vQ.y);
          a = smoothstep(cut, cut + 0.18, s) * (1.0 - smoothstep(0.6, 1.0, vS.y));
          // the fine mist it is made of
          float m0 = length(vec2(vQ.x, (vQ.y + 0.35 - vS.y * 0.7) * 0.85));
          a = max(a, smoothstep(0.85, 0.0, m0) * 0.3 * (1.0 - vS.y) * (1.0 - vS.y));
          // (its foot is lost in the water it came off, not a point)
          a *= smoothstep(-1.0, -0.45, vQ.y + 0.3 * abs(vQ.x));
          col = ebWhite(clamp(0.15 + 0.8 * s + 0.25 * vQ.x * (vS.z - 0.5), 0.0, 1.0));
        } else {
          // a bank of mist with a torn outline, never a round puff
          vec4 t = texture2D(uNoise, vQ * vec2(0.34, 0.16) + vS.z * 5.0 + vS.y * 0.08);
          a = smoothstep(0.0, 0.9, 1.0 - d - (t.b - 0.3) * 1.1 - (t.a - 0.3) * 0.4) * 0.36 * smoothstep(0.0, 0.12, vS.y) * (1.0 - smoothstep(0.35, 1.0, vS.y));
          col = ebWhite(0.55 + 0.35 * smoothstep(-0.7, 0.7, vQ.y));
          if (vS.x > 2.5) {
            // thinner than mist, bluer, drawn out in wisps that slide over one another
            float wisp = texture2D(uNoise, vQ * vec2(0.5, 0.3) - vec2(vS.y * 0.35, 0.0) + vS.z * 3.0).b;
            a *= 1.9 * smoothstep(0.2, 0.7, wisp);
            col *= vec3(0.9, 1.0, 1.06);
          }
        }
        a *= vS.w * (vS.x < 0.5 ? 1.0 : clamp(vUp, 0.0, 1.0));
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        ${END}
      }`
    const m = material('eb-bend-speck', shared, vert, frag, { depthWrite: false, side: THREE.FrontSide })
    this.mesh = new THREE.Mesh(this.geo, m)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = 3
    scene.add(this.mesh)
  }

  /** Throw one, `size` m across, from `now` on for `life` s; a drop is gone at `floor`. */
  add(kind: number, now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, floor: number): void {
    const n = this.next
    this.next = (n + 1) % this.max
    const i = n * 4
    this.a[i] = x
    this.a[i + 1] = y
    this.a[i + 2] = z
    this.a[i + 3] = now
    this.b[i] = vx
    this.b[i + 1] = vy
    this.b[i + 2] = vz
    this.b[i + 3] = life
    this.c[i] = size
    this.c[i + 1] = floor
    this.c[i + 2] = kind
    this.c[i + 3] = Math.random()
    this.lo = Math.min(this.lo, n)
    this.hi = Math.max(this.hi, n)
    this.until = Math.max(this.until, now + life)
  }

  /** Send what was thrown since the last picture to the card. */
  flush(now: number): void {
    // (the clock wraps round: what was thrown just before it does is let go)
    if (this.until > now + 20) this.until = now + 3
    this.mesh.visible = now < this.until
    if (!this.mesh.visible || this.hi < 0) return
    for (const a of this.attrs) send(a, this.range, this.lo * 4, (this.hi - this.lo + 1) * 4)
  }

  clear(): void {
    this.b.fill(0)
    this.a.fill(0)
    // (the whole pool goes to the card with the next throw, not only what is thrown by then)
    this.lo = 0
    this.hi = this.max - 1
    this.until = -1
    this.mesh.visible = false
  }

  live(now: number): number {
    let n = 0
    for (let i = 0; i < this.max; i++) if (this.a[i * 4 + 3] + this.b[i * 4 + 3] > now) n++
    return n
  }
}

// ---- patches on the ground ----------------------------------------------------------------------------------------

/** Frost, foam and shade lying on the grass. Per patch: alpha, kind (0 frost, 1 foam, 2 shade), seed, how far it has
 *  worn away 0..1. */
export function patchMesh(scene: THREE.Scene, shared: WaterShared, max: number): IceMesh {
  const vert = /* glsl */ `
    attribute vec4 iLook;
    varying vec2 vP;
    varying vec4 vL;
    varying vec3 vW;
    void main() {
      vP = position.xz * 2.0;
      vL = iLook;
      vec4 w = instanceMatrix * vec4(position, 1.0);
      vW = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`
  const frag = /* glsl */ `
    ${LIGHT}
    varying vec2 vP;
    varying vec4 vL;
    varying vec3 vW;
    void main() {
      vec4 t = texture2D(uNoise, vW.xz * 0.75 + vL.z);
      vec4 u = texture2D(uNoise, vW.xz * 2.1 - vL.z);
      float d = length(vP);
      float body = 1.0 - smoothstep(0.25, 1.0, d + (t.b - 0.5) * 0.9);
      // frost: feathered crystals over the blades; foam: lace whose holes grow
      float frost = body * (0.4 + 0.6 * smoothstep(0.2, 0.75, u.b)) * (0.7 + 0.5 * u.a);
      float hole = 0.18 + vL.w * 0.75;
      float foam = smoothstep(hole, hole + 0.22, t.a * 0.7 + u.a * 0.35 + (0.5 - d) * 0.3) * smoothstep(1.0, 0.8, d);
      float a = mix(frost, foam, min(1.0, vL.y)) * vL.x;
      vec3 col = ebWhite(0.8) * mix(vec3(0.88, 0.96, 1.02), vec3(1.0), min(1.0, vL.y));
      if (vL.y > 1.5) {
        // what a body of water in the air keeps the sun off, a little green light left in it
        a = (1.0 - smoothstep(0.3, 1.0, d + (t.b - 0.5) * 0.25)) * vL.x;
        col = vec3(0.012, 0.04, 0.034);
        // and the sun it lets through, gathered into a moving net of light on the ground
        float net = ebCaustic(vW.xz * 1.5, uTime * 2.2) * (1.0 - smoothstep(0.35, 0.95, d));
        col += uSunCol * vec3(0.5, 0.85, 0.75) * net * 0.7;
        a = max(a, net * 0.62 * min(1.0, vL.x * 2.2));
      }
      if (a < 0.01) discard;
      gl_FragColor = vec4(col, min(0.92, a));
      ${END}
    }`
  const geo = new THREE.PlaneGeometry(1, 1)
  geo.rotateX(-Math.PI / 2)
  const look = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
  look.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('iLook', look)
  const mesh = new THREE.InstancedMesh(geo, material('eb-bend-patch', shared, vert, frag, { depthWrite: false, side: THREE.FrontSide, decal: true }), max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.visible = false
  mesh.renderOrder = 2.1
  scene.add(mesh)
  return { mesh, look }
}
