// The skins the signature moves are drawn with (bending-signature-visuals.ts): surfaces made of rings along any line, laid
// out again every tick. A stream of fire that bends round a wall, a whirl, a dome of pressed air, a pool that turns, a
// front of dust: all of them are rows of rings, each with its own middle, facing, radius and strength, so one mesh and
// one program draw the lot (`flowSkins`), and a second one of the water moves' own water does the same (`waterSkins`).
//
// Everything is in world space and measured in metres along the skin, so the pattern never stretches with the shape.

import * as THREE from 'three'
import { END, LIGHT, material, type WaterShared } from './bending-water-geo.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import { WATER_LIGHT } from './water-visuals.ts'

/** What a skin of the flow mesh is made of. */
export const SKIN = { fire: 0, whirl: 1, wind: 2, spark: 3, magma: 4, dust: 5, cloud: 6, shock: 7 } as const
/** ... and of the water mesh: a river, a pool seen from above, a column going up. */
export const WET = { river: 0, pool: 1, column: 2 } as const

/** `k` times as big round (x, y, z), and up by `lift`; `fat`: only thicker (what runs along a way of its own keeps it). */
export interface Zoom {
  k: number
  x: number
  y: number
  z: number
  lift: number
  fat: boolean
}

/** A set of ring-row surfaces in one mesh. */
export class Skins {
  readonly mesh: THREE.Mesh
  private readonly pos: Float32Array
  private readonly nor: Float32Array
  private readonly at: Float32Array
  private readonly how: Float32Array
  private readonly attrs: THREE.BufferAttribute[]
  private readonly geo = new THREE.BufferGeometry()
  private readonly cos: Float32Array
  private readonly sin: Float32Array
  /** how lumpy the rings are (share of their radius), and the clock their lumps run by */
  rough = 0
  time = 0
  /** how often the pattern goes round (whole, and one number for a whole skin, or it would jump between two rings) */
  turns = 1
  /** a charged move is drawn bigger (null: as it is) */
  zoom: Zoom | null = null
  /** skins open this tick, and the ring being written */
  n = 0
  private row = 0
  private kind = 0
  private seed = 0
  private heat = 0
  private along = 0
  private last = new THREE.Vector3()
  private readonly x = new THREE.Vector3()
  private readonly y = new THREE.Vector3()

  constructor(scene: THREE.Scene, mat: THREE.Material, readonly max: number, readonly rows: number, readonly sides: number, order: number) {
    const v = max * rows * (sides + 1)
    this.pos = new Float32Array(v * 3)
    this.nor = new Float32Array(v * 3)
    this.at = new Float32Array(v * 4)
    this.how = new Float32Array(v * 4)
    const attr = (name: string, a: Float32Array, size: number): THREE.BufferAttribute => {
      const b = new THREE.BufferAttribute(a, size).setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(name, b)
      return b
    }
    this.attrs = [attr('position', this.pos, 3), attr('normal', this.nor, 3), attr('aAt', this.at, 4), attr('aHow', this.how, 4)]
    const idx = new Uint32Array(max * (rows - 1) * sides * 6)
    let k = 0
    for (let s = 0; s < max; s++) {
      for (let r = 0; r < rows - 1; r++) {
        for (let i = 0; i < sides; i++) {
          const a = (s * rows + r) * (sides + 1) + i
          const b = a + sides + 1
          idx.set([a, b, a + 1, a + 1, b, b + 1], k)
          k += 6
        }
      }
    }
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1))
    this.geo.setDrawRange(0, 0)
    this.cos = Float32Array.from({ length: sides + 1 }, (_, i) => Math.cos((i / sides) * Math.PI * 2))
    this.sin = Float32Array.from({ length: sides + 1 }, (_, i) => Math.sin((i / sides) * Math.PI * 2))
    this.mesh = new THREE.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = order
    this.mesh.userData.noAO = true
    scene.add(this.mesh)
  }

  begin(): void {
    this.n = 0
  }

  /** A new skin; `heat` means what its kind makes of it. False when every one is taken (`ring` then does nothing). */
  open(kind: number, seed: number, heat = 0): boolean {
    this.row = 0
    if (this.n >= this.max) {
      this.row = this.rows
      return false
    }
    this.kind = kind
    this.seed = seed % 97
    this.heat = heat
    this.along = 0
    this.rough = 0
    this.turns = 1
    this.n++
    return true
  }

  /**
   * The next ring: round (cx, cy, cz), its axis (ax, ay, az) of length 1, `r` wide, how strongly the skin shows here, and
   * how much it opens (its radius against its way: 0 a tube, 1 a cone of 45 degrees; it turns the light).
   * `lift` gives a ring of its own heights (a pool's rows lie on the ground).
   */
  ring(cx: number, cy: number, cz: number, ax: number, ay: number, az: number, r: number, show: number, open = 0, squash = 1, lift?: (x: number, z: number) => number): void {
    if (this.row >= this.rows) return
    const zoom = this.zoom
    if (zoom) {
      if (!zoom.fat) {
        cx = zoom.x + (cx - zoom.x) * zoom.k
        cy = lift ? cy * zoom.k : zoom.y + (cy - zoom.y) * zoom.k + zoom.lift
        cz = zoom.z + (cz - zoom.z) * zoom.k
      }
      r *= zoom.k
    }
    const { x, y } = this
    // across: level wherever it can be, so a stream does not twist as it bends
    if (Math.abs(ay) > 0.96) x.set(1, 0, 0)
    else x.set(az, 0, -ax).normalize()
    y.set(ay * x.z - az * x.y, az * x.x - ax * x.z, ax * x.y - ay * x.x)
    if (Math.abs(ay) > 0.96) y.set(0, 0, Math.sign(ay) || 1)
    if (this.row) this.along += Math.hypot(cx - this.last.x, cy - this.last.y, cz - this.last.z)
    this.last.set(cx, cy, cz)
    const k = 1 / Math.hypot(1, open)
    let v = ((this.n - 1) * this.rows + this.row) * (this.sides + 1)
    for (let i = 0; i <= this.sides; i++, v++) {
      const c = this.cos[i]
      const s = this.sin[i] * squash
      const ox = x.x * c + y.x * s
      const oy = x.y * c + y.y * s
      const oz = x.z * c + y.z * s
      let w = r
      if (this.rough) {
        const h = (i / this.sides) * Math.PI * 2
        const l = this.along
        const t = this.time
        w *= 1 + this.rough * (0.5 * Math.sin(2 * h + l * 1.9 - t * 7 + this.seed) + 0.4 * Math.sin(3 * h - l * 3.1 + t * 11) + 0.35 * Math.sin(5 * h + l * 4.7 - t * 13 + this.seed * 2))
      }
      const px = cx + ox * w
      const pz = cz + oz * w
      this.pos[v * 3] = px
      this.pos[v * 3 + 1] = lift ? lift(px, pz) + cy : cy + oy * w
      this.pos[v * 3 + 2] = pz
      this.nor[v * 3] = (ox - ax * open) * k
      this.nor[v * 3 + 1] = (oy - ay * open) * k
      this.nor[v * 3 + 2] = (oz - az * open) * k
      this.at[v * 4] = i / this.sides
      this.at[v * 4 + 1] = this.along
      this.at[v * 4 + 2] = this.row / (this.rows - 1)
      this.at[v * 4 + 3] = r
      this.how[v * 4] = this.kind + this.turns * 16
      this.how[v * 4 + 1] = this.seed
      this.how[v * 4 + 2] = this.heat
      this.how[v * 4 + 3] = show
    }
    this.row++
  }

  end(): void {
    this.mesh.visible = this.n > 0
    this.geo.setDrawRange(0, this.n * (this.rows - 1) * this.sides * 6)
    if (!this.n) return
    for (const a of this.attrs) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.n * this.rows * (this.sides + 1) * a.itemSize)
      a.needsUpdate = true
    }
  }
}

const VERT = /* glsl */ `
  attribute vec4 aAt; // round 0..1, metres along, share of the way 0..1, radius here (m)
  attribute vec4 aHow; // kind + 16 x how often the pattern goes round, seed, heat, how strongly it shows here
  varying vec4 vAt;
  varying vec4 vHow;
  varying vec3 vW;
  varying vec3 vN;
  void main() {
    vAt = aAt;
    vHow = aHow;
    vW = position;
    vN = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`

const FLOW = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunW;
  uniform vec3 uSunCol;
  uniform vec3 uSkyCol;
  varying vec4 vAt;
  varying vec4 vHow;
  varying vec3 vW;
  varying vec3 vN;
  ${FLOW_GLSL}
  void main() {
    float t = uTime, seed = vHow.y * 0.137, heat = vHow.z, show = vHow.w;
    if (show < 0.004) discard;
    float code = floor(vHow.x + 0.5), turns = floor(code / 16.0), kind = code - turns * 16.0;
    float R = vAt.x, L = vAt.y, r = vAt.w;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
    float face = abs(dot(n, v));
    float a = 0.0, k = 0.0;

    if (kind < 1.5) {
      // fire: a stream (0) runs back along its line, a whirl (1) winds up round its column
      bool whirl = kind > 0.5;
      vec2 c = whirl ? vec2(R * turns - L * 0.16 + t * 0.95, L * 0.1 - t * 0.62 + seed) : vec2(R + seed, L * 0.15 + t * 0.55);
      vec2 warp = ebNoise(vec2(c.x, c.y * 0.6 + 0.3)).rg - 0.5;
      float n1 = ebNoise(c + warp * vec2(0.14, 0.2)).r;
      float n2 = ebNoise(vec2(c.x * 2.0 + warp.y * 0.18, c.y * 2.1 - seed)).g;
      float n3 = ebNoise(vec2(c.x * 3.0, c.y * 4.3 + seed)).a;
      float body = 0.66 + (n1 - 0.5) * 1.7 + (n2 - 0.5) * 0.7 + (n3 - 0.5) * 0.3 - (1.0 - show) * 1.45;
      a = smoothstep(0.0, 0.34, body) * smoothstep(0.02, 0.62, face + (n2 - 0.5) * 0.5);
      k = clamp(0.4 + (n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.65 + heat * 0.36 + face * 0.16 - (1.0 - show) * 0.5, 0.0, 1.0);
      a *= heat < 0.0 ? 0.68 : 0.95;
      if (a < 0.01) discard;
      gl_FragColor = vec4(ebFire(k) * a, a * 0.85);
      return;
    }
    if (kind < 2.5) {
      // wind: long bands and a few hard lines wound round it (heat: which way and how tight), clear between
      float way = heat < 0.0 ? -1.0 : 1.0;
      float q = R * turns * way + L * 0.42 * abs(heat) - t * 1.5;
      float band = smoothstep(0.45, 0.82, ebNoise(vec2(q, L * 0.035 + seed)).r);
      float line = smoothstep(0.6, 1.0, ebNoise(vec2(q * 2.0 + 0.3, L * 0.06 - seed)).b);
      float rim = pow(1.0 - face, 2.0);
      k = clamp(line * 0.7 + band * 0.45 + rim * 0.2, 0.0, 1.0);
      a = (line * 0.3 + band * 0.42 + rim * 0.3) * show * (gl_FrontFacing ? 1.0 : 0.4);
      // what it carries off the ground near its foot
      float dust = smoothstep(1.1, 0.0, L) * step(1.5, abs(heat)) * 0.8;
      if (a < 0.01) discard;
      gl_FragColor = vec4(mix(ebWind(k), vec3(0.5, 0.42, 0.3) * (0.7 + 0.5 * k), dust) * a, a * 0.85);
      return;
    }
    if (kind < 3.5) {
      // charged air: veins of light that jump about on a nearly clear ball, brightest where it turns away
      float beat = floor(t * 19.0) * 0.377;
      vec2 c = vec2(R * 2.0, L * 0.3 / max(r, 0.25));
      float v1 = ebNoise(c + vec2(beat, seed + beat * 0.7)).b;
      float v2 = ebNoise(c.yx * 1.3 + vec2(seed - beat, beat * 1.3)).b;
      float vein = smoothstep(0.74, 0.98, max(v1, v2));
      float rim = pow(1.0 - face, 2.2);
      float core = pow(face, 3.0) * max(0.0, heat);
      a = clamp(vein * 0.9 + rim * 0.75 + core + 0.06, 0.0, 1.0) * show;
      if (a < 0.01) discard;
      gl_FragColor = vec4(ebBolt(clamp(vein + rim * 0.45 + core * 1.2, 0.0, 1.0)) * a, a * 0.5);
      return;
    }
    if (kind < 4.5) {
      // molten ground: plates of crust that drift on it, glowing in every gap; heat 1 all molten .. 0 crusted over
      vec2 p = vW.xz * 0.16 + seed;
      vec2 warp = ebNoise(p * 0.7 + vec2(t * 0.012, -t * 0.009)).rg - 0.5;
      float gap = ebNoise(p * 1.25 + warp * 0.22 + t * 0.006).b;
      float fine = ebNoise(p * 3.1 - warp * 0.2).b;
      float lump = ebNoise(p * 2.2 + warp * 0.3).r;
      float pulse = 0.85 + 0.15 * sin(t * 2.3 + lump * 9.0);
      float open = smoothstep(0.86 - heat * 0.62, 1.0 - heat * 0.34, gap * 0.8 + fine * 0.24 + (lump - 0.5) * 0.3);
      // hotter in the middle, and a bright lip where it eats into the soil
      float edge = 1.0 - vAt.z + (lump - 0.5) * 0.24;
      float lip = smoothstep(0.16, 0.05, edge) * smoothstep(-0.02, 0.05, edge);
      k = clamp((open * (0.42 + 0.4 * heat + 0.2 * (1.0 - vAt.z)) + lip * 0.3 * heat) * pulse, 0.0, 1.0);
      a = smoothstep(0.0, 0.07, edge) * show;
      if (a < 0.01) discard;
      vec3 crust = vec3(0.028, 0.02, 0.018) * (0.6 + 1.3 * lump) * (0.5 + 0.9 * max(0.0, uSunW.y));
      gl_FragColor = vec4((mix(crust, ebFire(k * 0.92), smoothstep(0.04, 0.3, k)) + ebFire(0.3) * 0.1 * heat) * a, a);
      return;
    }
    if (kind < 6.5) {
      // dust (5) and cloud (6): rolling lumps, lit by the sun from one side, soft where they turn away
      bool cold = kind > 5.5;
      vec2 c = vec2(R * turns + (cold ? t * 0.07 : 0.0), L * 0.16 - t * (cold ? 0.05 : 0.5) + seed);
      vec2 warp = ebNoise(c * 0.8 + 0.4 - vec2(0.0, t * 0.1)).rg - 0.5;
      float n1 = ebNoise(c + warp * 0.16).r;
      float n2 = ebNoise(vec2(c.x * 2.0, c.y * 2.0) + warp * 0.2).g;
      float n3 = ebNoise(vec2(c.x * 4.0, c.y * 3.7)).a;
      float body = n1 * 0.6 + n2 * 0.3 + n3 * 0.16;
      a = smoothstep(0.86 - show * 0.62, 1.12 - show * 0.5, body + face * 0.3) * smoothstep(0.05, 0.75, face) * min(1.0, show * 1.4);
      a *= cold ? 0.62 : 0.8;
      if (a < 0.01) discard;
      float lit = clamp(0.5 + 0.5 * dot(n, uSunW) + (n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.5, 0.0, 1.0);
      vec3 dark = cold ? vec3(0.2, 0.27, 0.34) : vec3(0.17, 0.125, 0.08);
      vec3 pale = cold ? vec3(0.72, 0.8, 0.86) : vec3(0.6, 0.49, 0.34);
      // (at night it is dark like everything else)
      float day = clamp(dot(uSunCol, vec3(0.33)) * 0.55 + dot(uSkyCol, vec3(0.33)) * 0.4, 0.18, 1.0);
      gl_FragColor = vec4(mix(dark, pale, lit) * day * a, a);
      return;
    }
    // a front of pressed air: seen by its edge, by the light it bends, and by streaks torn along it
    float streak = smoothstep(0.55, 0.95, ebNoise(vec2(R * turns * 2.0 + seed, L * 0.12 - t * 1.6)).b);
    float puff = smoothstep(0.4, 0.8, ebNoise(vec2(R * turns, L * 0.09 - t * 0.9 - seed)).r);
    float rim = pow(1.0 - face, 1.6);
    k = clamp(rim * 0.8 + streak * 0.6, 0.0, 1.0);
    a = clamp(rim * 0.5 + streak * 0.16 + puff * 0.34, 0.0, 1.0) * show;
    if (a < 0.01) discard;
    gl_FragColor = vec4(ebWind(k) * a, a * 0.7);
  }`

/** Fire, wind, lightning, molten ground, dust and cloud. */
export function flowSkins(scene: THREE.Scene, max: number): { skins: Skins; time: { value: number } } {
  const time = { value: 0 }
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uNoise: noiseUniform(), uSunW: WATER_LIGHT.uSunW, uSunCol: WATER_LIGHT.uSunCol, uSkyCol: WATER_LIGHT.uSkyCol },
    vertexShader: VERT, fragmentShader: FLOW, side: THREE.DoubleSide, ...OVER_AND_GLOW,
  })
  mat.customProgramCacheKey = () => 'eb-sign-flow'
  return { skins: new Skins(scene, mat, max, 24, 28, 3), time }
}

const RIVER = /* glsl */ `
  ${LIGHT}
  varying vec4 vAt;
  varying vec4 vHow;
  varying vec3 vW;
  varying vec3 vN;
  void main() {
    float seed = vHow.y * 0.31, foamy = vHow.z, show = vHow.w;
    if (show < 0.004) discard;
    float code = floor(vHow.x + 0.5), turns = floor(code / 16.0), kind = code - turns * 16.0;
    vec3 v = normalize(cameraPosition - vW);
    vec3 N = normalize(vN);
    if (!gl_FrontFacing) N = -N;
    vec2 p;
    if (kind < 0.5) p = vec2(vAt.x * turns, vAt.y * 0.24 - uTime * 1.5); // a river runs along itself
    else if (kind < 1.5) p = vec2(vAt.x * 2.0 + log(max(vAt.w, 0.12)) * 0.62 + uTime * 0.42 / max(0.5, vAt.w * 0.5), vAt.w * 0.42 + uTime * 0.2); // arms winding into the middle
    else p = vec2(vAt.x * turns, vAt.y * 0.2 - uTime * 2.1); // straight up
    vec4 z = texture2D(uNoise, p + seed);
    vec4 q = texture2D(uNoise, vec2(p.x * 2.0, p.y * 1.7) - seed + (z.xy - 0.5) * 0.12);
    vec4 fine = texture2D(uNoise, vec2(p.x * 5.0, p.y * 4.1) + seed);
    // its skin is never smooth: swells, then ripples on them
    vec3 T = normalize(abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : cross(N, vec3(0.0, 1.0, 0.0)));
    vec3 B = cross(N, T);
    vec2 g = (z.xy - 0.5) * 1.1 + (q.xy - 0.5) * 0.8 + (fine.xy - 0.5) * 0.4;
    vec3 n = ebFace(normalize(N - T * g.x - B * g.y), v);
    float face = abs(dot(N, v));
    float lace = q.a * 0.5 + z.a * 0.28 + fine.a * 0.36;
    // white where it is torn: along its edges as you see it, in streaks down its length, and where it is told to
    float cover = foamy + (1.0 - show) * 0.8 + smoothstep(0.5, 0.05, face) * (kind > 0.5 && kind < 1.5 ? 0.0 : 0.42) + smoothstep(0.45, 0.8, z.b) * 0.42;
    if (kind > 0.5 && kind < 1.5) cover += smoothstep(0.8, 0.96, vAt.z) * 0.6 + smoothstep(0.2, 0.02, vAt.z) * 0.7;
    float th = 0.86 - cover * 0.8;
    float foam = smoothstep(th, th + 0.24, lace) * 0.96;
    float thick = kind > 1.5 ? 0.2 : mix(0.25, 0.9, face);
    vec4 c = ebWater(n, v, thick, foam, max(q.b * 0.6 + z.b * 0.4, kind > 1.5 ? 0.62 : 0.0), 0.85);
    c.rgb += vec3(0.05, 0.12, 0.13) * smoothstep(0.55, 0.85, z.b) * (1.0 - foam);
    c.rgb += uSunCol * vec3(0.1, 0.22, 0.27) * ebCaustic(vW.xz * 1.2 + vW.y, uTime * 1.5) * (1.0 - foam) * 0.6;
    c.a = mix(c.a, 1.0, 0.3 * (1.0 - 0.6 * uGrabAt.x));
    c = ebSee(c, n, 0.5, mix(vec3(0.6, 0.86, 1.0), vec3(0.16, 0.42, 0.66), thick), 0.0);
    // it goes in rags, the clear water first
    c.a *= smoothstep((1.0 - show) * 1.1 - 0.2, (1.0 - show) * 1.1 + 0.02, lace * 0.8 + foam * 0.3);
    // and its outline is torn, never the edge of a pipe
    if (kind < 0.5 || kind > 1.5) c.a *= smoothstep(0.0, 0.3, face + (lace - 0.52) * 1.5);
    if (c.a < 0.02) discard;
    gl_FragColor = c;
    ${END}
  }`

/** Water with the water moves' own light, sky and foam. */
export function waterSkins(scene: THREE.Scene, shared: WaterShared, max: number): Skins {
  return new Skins(scene, material('eb-sign-water', shared, VERT, RIVER, { depthWrite: true, side: THREE.DoubleSide, grab: true }), max, 48, 24, 2.4)
}
