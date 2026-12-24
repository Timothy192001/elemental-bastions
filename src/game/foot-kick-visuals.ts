// Draws what boots kick up (foot-kick.ts): soft puffs of dust and little pieces of ground, one pool, one draw call. Each
// is written once, when it is thrown; the graphics card moves it from there (dust slows, spreads and drifts off down the
// wind; pieces fly, bounce once and lie), so a running fight costs the processor nothing. Lit by the scene's sun and sky,
// in the colour of the ground they came from. Always in the scene (nothing drawn while nothing is up), so its shader is
// made with the rest and the first step of a match never stalls.
import * as THREE from 'three'
import { GIVES, KICK, THROW, kickPlan, type Ground, type KickKind, type KickPlan, type Tier } from './foot-kick.ts'
import { WIND } from './wind.ts'

const VERT = /* glsl */ `
attribute vec4 aFrom; // where it left the ground, when
attribute vec4 aVel; // how fast, how long it lasts
attribute vec4 aLook; // size (m), 0 dust / 1 piece / 2 blade of grass, thickness, a number of its own
attribute vec4 aTint; // colour, height of the ground there
uniform float uTime;
varying vec2 vUv;
varying vec2 vScr; // the same, upright on the screen
varying vec4 vCol;
varying vec3 vKind; // kind, own number, height over the ground
void main() {
  float t = uTime - aFrom.w;
  float u = t / aVel.w;
  vUv = uv * 2.0 - 1.0;
  if (t < 0.0 || u >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 p = aFrom.xyz;
  float seed = aLook.w;
  float size = aLook.x;
  float turn = seed * 6.2832;
  float a = aLook.z;
  vec2 stretch = vec2(1.0);
  if (aLook.y < 0.5) {
    // dust: held up by the air, spreading, then taken by the wind
    float go = (1.0 - exp(-4.2 * t)) / 4.2;
    p += aVel.xyz * go;
    p.xz += vec2(${WIND.dirX.toFixed(2)}, ${WIND.dirZ.toFixed(2)}) * 0.35 * t * t;
    p.y += 0.12 * t;
    size *= 0.35 + 0.65 * sqrt(u);
    turn += (seed - 0.5) * 1.4 * t;
    a *= smoothstep(0.0, 0.08, u) * pow(1.0 - u, 1.4);
    p.y = max(p.y, aTint.w + size * 0.22);
  } else {
    // a piece of ground: up, down, one small hop, and it lies
    float g = aLook.y > 1.5 ? 5.0 : 10.5;
    float h0 = max(0.0, aFrom.y - aTint.w);
    float t1 = (aVel.y + sqrt(aVel.y * aVel.y + 2.0 * g * h0)) / g;
    float v2 = (aLook.y > 1.5 ? 0.0 : 0.32) * (g * t1 - aVel.y);
    float t2 = 2.0 * v2 / g;
    float s = min(t, t1);
    float b = clamp(t - t1, 0.0, t2);
    p.xz += aVel.xz * (s + 0.45 * b);
    p.y = t < t1 ? aFrom.y + aVel.y * t - 0.5 * g * t * t : aTint.w + v2 * b - 0.5 * g * b * b;
    p.y += size * 0.35;
    turn += (seed - 0.5) * 26.0 * (s + 0.5 * b);
    a *= 1.0 - smoothstep(0.75, 1.0, u);
    if (aLook.y > 1.5) stretch = vec2(0.32, 1.9);
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float c = cos(turn);
  float n = sin(turn);
  vec2 q = position.xy * stretch;
  mv.xy += vec2(q.x * c - q.y * n, q.x * n + q.y * c) * size;
  gl_Position = projectionMatrix * mv;
  vCol = vec4(aTint.rgb, a * smoothstep(0.5, 1.6, -mv.z));
  // (the lit side stays toward the sun whatever way the picture turns)
  vScr = vec2(vUv.x * c - vUv.y * n, vUv.x * n + vUv.y * c);
  vKind = vec3(aLook.y, seed, p.y - aTint.w + q.y * size);
}
`
const FRAG = /* glsl */ `
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uSunDir;
varying vec2 vUv;
varying vec2 vScr;
varying vec4 vCol;
varying vec3 vKind;
float ebHash(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
float ebPuff(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ebHash(i), ebHash(i + vec2(1.0, 0.0)), f.x), mix(ebHash(i + vec2(0.0, 1.0)), ebHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vUv);
  vec3 sunV = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
  vec3 n = vec3(vScr, sqrt(max(0.0, 1.0 - r * r)));
  float a;
  float lit;
  if (vKind.x < 0.5) {
    float puff = ebPuff(vUv * 1.7 + vKind.y * 40.0) * 0.65 + ebPuff(vUv * 4.1 + vKind.y * 70.0) * 0.35;
    a = vCol.a * smoothstep(1.0, 0.25, r + (0.5 - puff) * 0.9) * (0.55 + 0.6 * puff);
    a *= smoothstep(-0.05, 0.12, vKind.z);
    lit = 0.5 + 0.5 * dot(n, sunV);
  } else {
    // no two pieces have the same outline
    float at = atan(vUv.y, vUv.x);
    float edge = 0.72 + 0.16 * sin(at * 3.0 + vKind.y * 20.0) + 0.1 * sin(at * 5.0 + vKind.y * 47.0);
    if (vKind.x > 1.5) edge = 0.95;
    a = vCol.a * smoothstep(edge, edge - 0.18, r);
    lit = max(0.0, 0.25 + 0.75 * dot(n, sunV));
  }
  if (a < 0.006) discard;
  gl_FragColor = vec4(vCol.rgb * (uSkyCol + uSunCol * lit), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const GRASS = new THREE.Color(0.085, 0.12, 0.03)
const plan: KickPlan = { dust: 0, bits: 0 }

export class FootKicks {
  readonly mesh: THREE.Mesh
  private readonly attrs: THREE.InstancedBufferAttribute[]
  private readonly max: number
  private cap: number
  private next = 0
  private until = -1
  private now = 0
  private lo = Infinity
  private hi = -1
  private tier: Tier = 'medium'
  private readonly uniforms = {
    uTime: { value: 0 },
    uSunCol: { value: new THREE.Color() },
    uSkyCol: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  }
  readonly made = { kicks: {} as Partial<Record<KickKind, number>>, dust: 0, bits: 0 }

  constructor(scene: THREE.Scene, touch: boolean) {
    this.max = touch ? KICK.cap.medium : KICK.cap.high
    this.cap = this.max
    const geo = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(1, 1)
    geo.setIndex(quad.index)
    geo.setAttribute('position', quad.attributes.position)
    geo.setAttribute('uv', quad.attributes.uv)
    this.attrs = ['aFrom', 'aVel', 'aLook', 'aTint'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4)
      a.setUsage(THREE.DynamicDrawUsage)
      geo.setAttribute(name, a)
      return a
    })
    geo.instanceCount = this.max
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false })
    mat.customProgramCacheKey = () => 'eb-foot-kick'
    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.name = 'foot-kicks'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = 2
    this.mesh.userData.noAO = true
    scene.add(this.mesh)
    this.clear()
  }

  setTier(tier: Tier): void {
    this.tier = tier
    this.cap = Math.min(this.max, KICK.cap[tier])
    if (this.next >= this.cap) this.next = 0
  }

  /** The light it is seen in (irradiance, linear): the sun, the sky, the way to the sun. */
  light(sun: THREE.Color, sunPower: number, sky: THREE.Color, skyPower: number, dir: THREE.Vector3): void {
    this.uniforms.uSunCol.value.copy(sun).multiplyScalar((sunPower * 0.75) / Math.PI)
    this.uniforms.uSkyCol.value.copy(sky).multiplyScalar((skyPower + 0.4) / Math.PI)
    this.uniforms.uSunDir.value.copy(dir)
  }

  /**
   * A boot at (x, ground, z) throws the ground up, along (dx, dz) (a unit vector) and round about. `tint`: the ground's
   * colour (linear).
   */
  kick(kind: KickKind, on: Ground, strength: number, x: number, ground: number, z: number, dx: number, dz: number, tint: THREE.Color): void {
    kickPlan(kind, on, strength, this.tier, plan)
    if (plan.dust + plan.bits === 0) return
    const t = THROW[kind]
    const g = GIVES[on]
    const k = 0.6 + 0.4 * strength
    const ring = kind === 'land' || kind === 'fall'
    const R = Math.random
    for (let i = 0; i < plan.dust + plan.bits; i++) {
      const dust = i < plan.dust
      const blade = !dust && R() < g.blades
      // round a landing they stand evenly in a ring; else they fan out along the way
      const a = ring ? ((i + R() * 0.8) / (dust ? plan.dust : plan.bits)) * Math.PI * 2 : R() * Math.PI * 2
      const out = t.round * (0.5 + 0.7 * R()) * k
      const go = t.along * (0.45 + 0.75 * R()) * k * (dust ? 1 : 1.35)
      const vx = dx * go + Math.sin(a) * out
      const vz = dz * go + Math.cos(a) * out
      const vy = (dust ? t.up * (0.4 + R()) : 1.1 + t.up * (0.8 + 1.9 * R())) * k
      const size = dust ? t.size * (0.7 + 0.6 * R()) * k : blade ? 0.045 * (0.7 + 0.6 * R()) : g.bit * (0.6 + 1.1 * R())
      const life = t.life * (0.75 + 0.5 * R()) * (dust ? 1 : 1.5)
      const from = ring ? 0.16 : 0.06
      this.write(
        x + Math.sin(a) * from * (0.6 + R()), ground + (dust ? 0.05 : 0.02), z + Math.cos(a) * from * (0.6 + R()),
        vx, vy, vz, life, size, dust ? 0 : blade ? 2 : 1, dust ? t.thick * (0.7 + 0.5 * R()) : 1,
        blade ? GRASS : tint, (dust ? g.light : blade ? 1 : 0.7) * (0.85 + 0.3 * R()), ground,
      )
    }
    this.made.dust += plan.dust
    this.made.bits += plan.bits
    this.made.kicks[kind] = (this.made.kicks[kind] ?? 0) + 1
  }

  private write(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, kind: number, thick: number, c: THREE.Color, k: number, floor: number): void {
    const i = this.next
    this.next = (i + 1) % this.cap
    const [from, vel, look, tint] = this.attrs
    from.setXYZW(i, x, y, z, this.now)
    vel.setXYZW(i, vx, vy, vz, life)
    look.setXYZW(i, size, kind, thick, Math.random())
    tint.setXYZW(i, c.r * k, c.g * k, c.b * k, floor)
    this.lo = Math.min(this.lo, i)
    this.hi = Math.max(this.hi, i)
    this.until = Math.max(this.until, this.now + life)
  }

  /** Once a frame, on the match's clock. */
  update(time: number): void {
    // a new match starts the clock again
    if (time < this.now - 0.5) this.clear()
    this.now = time
    this.uniforms.uTime.value = time
    this.mesh.visible = time < this.until
    if (this.hi < 0) return
    for (const a of this.attrs) {
      a.clearUpdateRanges()
      a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4)
      a.needsUpdate = true
    }
    this.lo = Infinity
    this.hi = -1
  }

  clear(): void {
    this.until = -1
    this.now = 0
    this.mesh.visible = false
    const from = this.attrs[0]
    for (let i = 0; i < this.max; i++) from.setW(i, -1e4)
    this.lo = 0
    this.hi = this.max - 1
  }

  info(): { alive: boolean; made: FootKicks['made']; cap: number } {
    return { alive: this.mesh.visible, made: this.made, cap: this.cap }
  }
}
