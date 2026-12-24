// What an Earth blow throws into the air: billows of dust and a hail of pebbles and crumbs. Each one is
// written once, when it is thrown; the graphics card works out where it is from then on, so hundreds of them cost the
// processor nothing and each kind is one draw call, made only while some are alive.
//
// Dust is not a round puff: a rolling noise tears its outline, eats it away as it ages and gives it a lit side and a
// dark side in the scene's own sun; it curls as it spreads and drifts off down the wind.
import * as THREE from 'three'
import { elementNoise } from './element-noise.ts'
import { LOAD_SHED, thin } from './frame-budget.ts'
import { POWER } from './move-power.ts'
import { rockGeometry } from './earth-visuals.ts'
import { WATER_LIGHT } from './water-visuals.ts'
import { WIND } from './wind.ts'

export const DEBRIS = {
  dust: { low: 110, medium: 240, high: 420 },
  pebbles: { low: 90, medium: 260, high: 480 },
  /** pebbles: gravity (m/s²), share of its fall a bounce gives back, share of its run it keeps, life (s) */
  gravity: 14,
  bounce: 0.3,
  keep: 0.45,
  life: [1.8, 1.4],
} as const

type Tier = 'low' | 'medium' | 'high'

/** A pool of instances written oldest first and sent to the card only where they changed (plumes.ts has one too). */
export class Pool {
  readonly geo = new THREE.InstancedBufferGeometry()
  readonly attrs: THREE.InstancedBufferAttribute[] = []
  readonly mesh: THREE.Mesh
  cap: number
  private next = 0
  private lo = 1e9
  private hi = -1
  private until = -1

  constructor(scene: THREE.Scene, shape: THREE.BufferGeometry, readonly max: number, mat: THREE.ShaderMaterial, order: number, names: readonly string[]) {
    this.cap = max
    if (shape.index) this.geo.setIndex(shape.index)
    this.geo.setAttribute('position', shape.attributes.position)
    if (shape.attributes.normal) this.geo.setAttribute('normal', shape.attributes.normal)
    for (const n of names) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
      a.setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(n, a)
      this.attrs.push(a)
    }
    this.attrs[0].onUpload(() => {
      this.lo = 1e9
      this.hi = -1
    })
    this.geo.instanceCount = max
    this.mesh = new THREE.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = order
    this.mesh.userData.noAO = true
    scene.add(this.mesh)
  }

  slot(now: number, life: number): number {
    const n = this.next % this.cap
    this.next = (n + 1) % this.cap
    this.lo = Math.min(this.lo, n)
    this.hi = Math.max(this.hi, n)
    this.until = Math.max(this.until, now + life)
    return n * 4
  }

  flush(now: number): void {
    // (the clock wraps round: what was thrown just before it does is let go)
    if (this.until > now + 20) this.until = now + 3
    this.mesh.visible = now < this.until
    if (!this.mesh.visible || this.hi < 0) return
    for (const a of this.attrs) {
      a.clearUpdateRanges()
      a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4)
      a.needsUpdate = true
    }
  }

  clear(): void {
    for (const a of this.attrs) (a.array as Float32Array).fill(0)
    this.lo = 0
    this.hi = this.max - 1
    this.until = -1
    this.mesh.visible = false
  }

  live(now: number): number {
    const a = this.attrs[0].array as Float32Array
    const b = this.attrs[1].array as Float32Array
    let n = 0
    for (let i = 0; i < this.max; i++) if (b[i * 4 + 3] > 0 && a[i * 4 + 3] + b[i * 4 + 3] > now && a[i * 4 + 3] <= now) n++
    return n
  }
}

const f = (v: number): string => v.toFixed(3)

export class EarthDebris {
  private readonly puffs: Pool
  private readonly stones: Pool
  private readonly uTime = { value: 0 }
  private clock = 0
  private readonly c = new THREE.Color()

  constructor(scene: THREE.Scene) {
    const wx = WIND.dirX, wz = WIND.dirZ
    const dust = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime, uNoise: { value: elementNoise() }, ...WATER_LIGHT },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec4 iA, iB, iC, iD; // place + born, throw + life, size (m) floor seed turn, colour
        varying vec2 vQ;
        varying vec4 vS;
        varying vec3 vCol;
        varying float vUp;
        void main() {
          float t = uTime - iA.w;
          float k = t / max(iB.w, 1e-3);
          // thrown out hard, stopped by the air within a second, then only the wind has it
          float e = (1.0 - exp(-2.6 * t)) / 2.6;
          vec3 p = iA.xyz + iB.xyz * vec3(e, (1.0 - exp(-3.0 * t)) / 3.0, e);
          float size = iC.x * (0.55 + 1.9 * sqrt(max(k, 0.0)) + 0.5 * k);
          float a = iC.z * 6.2832 + t * iC.w;
          p.xz += vec2(sin(a), cos(a)) * size * 0.35 * k + vec2(${f(wx)}, ${f(wz)}) * t * t * 0.32;
          p.y = max(p.y - 0.12 * t * t, iC.y + size * 0.22) + size * 0.12 * k;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vec2 q = position.xy * 2.0;
          mv.xy += q * size * vec2(0.62, 0.5);
          vQ = q;
          vUp = (p.y - iC.y + q.y * size * 0.5) / max(0.18, size * 0.45);
          // a big puff at the lens would hide the fight
          float near = smoothstep(1.0 + size * 0.5, 2.6 + size * 1.4, -mv.z);
          float far = 1.0 - smoothstep(60.0, 110.0, -mv.z);
          vS = vec4(k, iC.z, near * far, a);
          vCol = iD.rgb;
          gl_Position = projectionMatrix * mv;
          if (t < 0.0 || k >= 1.0 || iB.w <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise;
        uniform vec3 uSunW;
        uniform vec3 uSunCol;
        uniform vec3 uSkyCol;
        uniform vec3 uGndCol;
        varying vec2 vQ;
        varying vec4 vS;
        varying vec3 vCol;
        varying float vUp;
        void main() {
          float d = length(vQ);
          if (d > 1.0) discard;
          // it curls: the outside turns further than the middle
          float w = vS.w * 0.55 + (vS.y - 0.5) * (1.0 - d) * 3.0 * vS.x;
          vec2 r = mat2(cos(w), sin(w), -sin(w), cos(w)) * vQ;
          vec4 big = texture2D(uNoise, r * 0.17 + vS.y * 7.0);
          vec4 small = texture2D(uNoise, r * 0.46 - vS.y * 3.0 + vS.x * 0.06);
          float lump = big.b * 0.62 + small.b * 0.38;
          // the noise eats further in as it ages
          float dense = 1.0 - d * d - (1.0 - lump) * (0.75 + 0.75 * vS.x);
          float a = smoothstep(0.0, 0.42, dense) * smoothstep(0.0, 0.07, vS.x) * (1.0 - smoothstep(0.3, 1.0, vS.x));
          a *= 0.5 * vS.z * smoothstep(0.0, 1.0, vUp);
          if (a < 0.012) discard;
          // a lump of cloud with billows on it, lit by the sun from where the sun is
          vec2 b = (big.rg - 0.5) * 1.5 + (small.rg - 0.5) * 1.1;
          b = b * mat2(cos(w), sin(w), -sin(w), cos(w));
          vec3 n = normalize(vec3(vQ * 0.75 - b * 1.3, 0.75));
          vec3 l = (viewMatrix * vec4(uSunW, 0.0)).xyz;
          float lit = clamp(dot(n, l) * 0.62 + 0.42, 0.0, 1.0);
          // thin dust glows when the sun is behind it
          float thru = pow(clamp(-l.z, 0.0, 1.0), 3.0) * (1.0 - smoothstep(0.1, 0.6, dense));
          vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          vec3 amb = mix(uGndCol * 0.55, uSkyCol, clamp(dot(n, up) * 0.5 + 0.55, 0.0, 1.0));
          vec3 col = vCol * (amb * 0.42 + uSunCol * (lit * 0.92 + thru * 0.5)) * (0.72 + 0.5 * lump);
          // Low, rolling dust has a sunlit leading edge and a shaded core.
          float fringe = smoothstep(0.0, 0.23, dense) * (1.0 - smoothstep(0.23, 0.52, dense));
          col += vec3(0.49, 0.28, 0.105) * fringe * (lit + thru) * (1.0 - vS.x);
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    })
    dust.customProgramCacheKey = () => 'eb-earth-dust'
    this.puffs = new Pool(scene, new THREE.PlaneGeometry(1, 1), DEBRIS.dust.high, dust, 3, ['iA', 'iB', 'iC', 'iD'])

    const G = f(DEBRIS.gravity)
    const pebble = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime, ...WATER_LIGHT },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec4 iA, iB, iC, iD; // place + born, throw + life, size (m) floor seed stone, colour
        varying vec3 vN;
        varying vec3 vCol;
        varying vec3 vW;
        varying vec2 vK;
        void main() {
          float t = uTime - iA.w;
          float lie = iC.y + iC.x * 0.3;
          // down to the ground, one low hop, a short roll, then still
          float fall = max(iA.y - lie, 0.0);
          float hit = sqrt(iB.y * iB.y + 2.0 * ${G} * fall);
          float t1 = (iB.y + hit) / ${G};
          float up = hit * ${f(DEBRIS.bounce)};
          float t2 = 2.0 * up / ${G};
          float a = min(t, t1);
          float b = clamp(t - t1, 0.0, t2);
          float c = max(t - t1 - t2, 0.0);
          float roll = (1.0 - exp(-5.0 * c)) / 5.0;
          float went = a + ${f(DEBRIS.keep)} * (b + roll * 0.6);
          vec3 p = iA.xyz;
          p.xz += iB.xz * went;
          p.y = t < t1 ? iA.y + iB.y * t - 0.5 * ${G} * t * t : lie + up * b - 0.5 * ${G} * b * b;
          float ang = iC.z * 40.0 + went * (9.0 + 14.0 * fract(iC.z * 17.0));
          vec3 ax = normalize(vec3(fract(iC.z * 5.3) - 0.5, fract(iC.z * 9.1) - 0.5, fract(iC.z * 13.7) - 0.4));
          // its last moments: it settles into the grass
          float gone = smoothstep(iB.w - 0.35, iB.w, t);
          vec3 q = position * vec3(1.0, 0.55 + 0.6 * fract(iC.z * 3.7), 0.7 + 0.5 * fract(iC.z * 7.9)) * iC.x * (1.0 - gone * 0.7);
          vec3 n = normal;
          float cs = cos(ang), sn = sin(ang);
          q = q * cs + cross(ax, q) * sn + ax * dot(ax, q) * (1.0 - cs);
          n = n * cs + cross(ax, n) * sn + ax * dot(ax, n) * (1.0 - cs);
          p.y -= gone * iC.x;
          vN = n;
          vCol = iD.rgb * (0.75 + 0.5 * fract(iC.z * 23.0));
          vW = p + q;
          vK = vec2(iC.w, position.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
          if (t < 0.0 || t >= iB.w || iB.w <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunW;
        uniform vec3 uSunCol;
        uniform vec3 uSkyCol;
        uniform vec3 uGndCol;
        varying vec3 vN;
        varying vec3 vCol;
        varying vec3 vW;
        varying vec2 vK;
        void main() {
          vec3 n = normalize(vN);
          float s = max(dot(n, uSunW), 0.0);
          vec3 v = normalize(cameraPosition - vW);
          vec3 col = vCol * (mix(uGndCol * 0.5, uSkyCol * 0.62, n.y * 0.5 + 0.5) + uSunCol * s * 1.15) * (0.8 + 0.2 * vK.y);
          // a splinter of stone flashes as it turns; soil does not
          col += uSunCol * vK.x * pow(max(dot(n, normalize(uSunW + v)), 0.0), 40.0) * 0.5;
          float rim = pow(1.0 - clamp(dot(v, n), 0.0, 1.0), 3.0);
          col += uSunCol * rim * vK.x * (0.09 + 0.38 * s);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    pebble.customProgramCacheKey = () => 'eb-earth-pebble'
    this.stones = new Pool(scene, rockGeometry(1, 5, 0), DEBRIS.pebbles.high, pebble, 0, ['iA', 'iB', 'iC', 'iD'])
  }

  setTier(tier: Tier): void {
    this.puffs.cap = DEBRIS.dust[tier]
    this.stones.cap = DEBRIS.pebbles[tier]
  }

  /** A billow of dust; `size` in the particles' own units (60 to the metre), `hex` its colour in daylight. */
  dust(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, hex: number, floor: number): void {
    this.write(this.puffs, x, y, z, vx, vy, vz, life, (size / 60) * POWER.earth.size, floor, (Math.random() - 0.5) * 2.4, hex)
  }

  /** A pebble (`stone`) or a crumb of soil `size` m across. */
  pebble(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, hex: number, floor: number, stone: boolean): void {
    this.write(this.stones, x, y, z, vx, vy, vz, DEBRIS.life[0] + Math.random() * DEBRIS.life[1], size, floor, stone ? 1 : 0, hex)
  }

  /** The frame budget's thinning, for billows and stones apart. */
  private owed = [0, 0]

  private write(o: Pool, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, w: number, hex: number): void {
    if (LOAD_SHED.share < 1) {
      const k = o === this.puffs ? 0 : 1
      const t = thin(this.owed[k])
      this.owed[k] = t.owed
      if (!t.make) return
      size *= LOAD_SHED.grow
    }
    const i = o.slot(this.clock, life)
    const [a, b, c, d] = o.attrs.map((t) => t.array as Float32Array)
    a[i] = x
    a[i + 1] = y
    a[i + 2] = z
    a[i + 3] = this.clock
    b[i] = vx
    b[i + 1] = vy
    b[i + 2] = vz
    b[i + 3] = life
    c[i] = size
    c[i + 1] = floor
    c[i + 2] = Math.random()
    c[i + 3] = w
    this.c.setHex(hex)
    d[i] = this.c.r
    d[i + 1] = this.c.g
    d[i + 2] = this.c.b
  }

  update(dt: number): void {
    this.clock = (this.clock + dt) % 600
    this.uTime.value = this.clock
    this.puffs.flush(this.clock)
    this.stones.flush(this.clock)
  }

  live(): { puffs: number; pebbles: number } {
    return { puffs: this.puffs.live(this.clock), pebbles: this.stones.live(this.clock) }
  }

  clear(): void {
    this.puffs.clear()
    this.stones.clear()
  }
}
