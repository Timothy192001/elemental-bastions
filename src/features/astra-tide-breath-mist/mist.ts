// The puffs themselves: a few soft wisps each, in one instanced draw call made up front, in the city's own scene. A wisp
// leaves the lips with the breath's own speed, is taken over by the air it is breathed into (the snow's wind, felt less
// down in a courtyard), spreads and thins out; from the moment it leaves, it belongs to the world, so a hero who turns
// leaves it behind. Each card is lit by the city's sun and sky, fades into the city's haze, is tested against the depth
// of what is in front of it, and is round and torn by noise to nothing well inside its edge: no card is ever seen.
// A frame writes a few hundred numbers into arrays made up front and allocates nothing.
import * as THREE from 'three'
import { makeRng, type Rng } from '../../bases/core/index.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import { CALM, PUFF, STEP, wispRadius } from './rules.ts'

const R0 = PUFF.size[0]
const R1 = PUFF.size[1]

/** Where the lips are now: `out` gets the lips, the way ahead of them (unit) and the eyes, nine numbers. False: unknown. */
export interface MouthSource {
  read(out: Float32Array): boolean
}

const VERTEX = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aVel;
attribute vec4 aLook; // radius, alpha, its own salt, age 0..1 of its life
uniform float uFogK;
varying vec2 vP;
varying float vA;
varying float vSalt;
varying float vAge;
void main() {
  vP = position.xy;
  vSalt = aLook.z;
  vAge = aLook.w;
  vec4 mv = viewMatrix * vec4(aPos, 1.0);
  // a wisp that still goes fast is drawn out along its way, as a breath is just past the lips
  vec2 v = (viewMatrix * vec4(aVel, 0.0)).xy;
  float s = length(v);
  vec2 ax = s > 0.0001 ? v / s : vec2(1.0, 0.0);
  float stretch = 1.0 + min(s * 1.1, 0.8);
  vec2 card = position.xy * aLook.x;
  mv.xy += ax * card.x * stretch + vec2(-ax.y, ax.x) * card.y / sqrt(stretch);
  float d = length(mv.xyz);
  // (the city's haze, and never in the lens)
  vA = aLook.y * exp(-uFogK * uFogK * d * d) * smoothstep(0.3, 0.7, d);
  gl_Position = vA > 0.002 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
}`

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uColor;
uniform float uTime;
varying vec2 vP;
varying float vA;
varying float vSalt;
varying float vAge;
void main() {
  float r2 = dot(vP, vP);
  if (r2 >= 1.0) discard;
  // round and soft, and nothing at all at the rim: no card's edge
  float body = exp(-r2 * 2.6) * (1.0 - r2) * (1.0 - r2);
  vec2 at = vP * (0.16 + 0.12 * vAge) + vec2(vSalt * 7.13, vSalt * 3.71) + vec2(uTime * 0.045, -uTime * 0.03);
  float n = texture2D(uNoise, at).r * 0.62 + texture2D(uNoise, at * 2.3 + 0.37).g * 0.38;
  // young it is a dense little cloud; as it spreads, the noise tears it into wisps
  float torn = mix(1.0, smoothstep(0.18, 0.78, n) * 1.5, 0.3 + 0.6 * vAge);
  float a = min(1.0, body * torn) * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`

/** The colour of fine droplets of breath, before the light: white, a breath of the cold blue in it. */
const TINT = [0.94, 0.97, 1.0] as const
/** How the city's sun and sky light it (as the weather's snowflakes are lit, `own` their glow), and how much more it
 *  shines toward the sun. */
const LIGHT = { sun: 0.22, sky: 0.32, ahead: 0.55, g: 0.5, own: 0.2 } as const

export interface MistOptions {
  /** wisps a puff has at most (rules.ts `wispsFor`) */
  wisps: number
  seed: number
}

/** What a puff is set out with. */
export interface Release {
  /** how much it shows (0..1 and a little more): snowfall, the breath's depth and the settings together */
  strength: number
  /** wisps of it, at most the batch's own */
  wisps: number
  calm: boolean
}

const FREE = 0
const WAITING = 1
const ALIVE = 2

export class BreathMist {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  /** puffs set out so far */
  released = 0
  /** wisps now on their way or waiting to leave the lips */
  live = 0
  private readonly wisps: number
  private readonly most: number
  private readonly rnd: Rng
  private readonly state: Uint8Array
  private readonly wait: Float32Array
  private readonly age: Float32Array
  private readonly life: Float32Array
  private readonly size: Float32Array
  private readonly salt: Float32Array
  /** each wisp's own launch: share of the breath's speed, out to the right, up */
  private readonly launch: Float32Array
  private readonly strength: Float32Array
  private readonly calm: Uint8Array
  private readonly pos: Float32Array
  private readonly vel: Float32Array
  private readonly aPos: THREE.InstancedBufferAttribute
  private readonly aVel: THREE.InstancedBufferAttribute
  private readonly aLook: THREE.InstancedBufferAttribute
  private readonly mouth = new Float32Array(9)
  /** the air the breath is let into (m/s, x and z), set before each `update` */
  readonly air = new Float32Array(2)
  private next = 0
  private time = 0
  private readonly u = {
    uColor: { value: new THREE.Color(1, 1, 1) }, uFogK: { value: 0.006 }, uTime: { value: 0 }, uNoise: noiseUniform(),
  }
  private sun: THREE.Object3D | undefined
  private sky: THREE.Object3D | undefined
  private lit: THREE.Scene | null = null

  constructor(o: MistOptions) {
    this.wisps = Math.max(1, o.wisps)
    const most = (this.most = this.wisps * PUFF.pool)
    this.rnd = makeRng(o.seed)
    this.state = new Uint8Array(most)
    this.wait = new Float32Array(most)
    this.age = new Float32Array(most)
    this.life = new Float32Array(most)
    this.size = new Float32Array(most)
    this.salt = new Float32Array(most)
    this.launch = new Float32Array(most * 3)
    this.strength = new Float32Array(most)
    this.calm = new Uint8Array(most)
    this.pos = new Float32Array(most * 3)
    this.vel = new Float32Array(most * 3)
    const plane = new THREE.PlaneGeometry(2, 2)
    const g = new THREE.InstancedBufferGeometry()
    g.index = plane.index
    g.setAttribute('position', plane.getAttribute('position'))
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.aLook = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aPos', this.aPos)
    g.setAttribute('aVel', this.aVel)
    g.setAttribute('aLook', this.aLook)
    g.instanceCount = 0
    const material = new THREE.ShaderMaterial({
      name: 'tide-breath-mist', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.u,
      transparent: true, depthTest: true, depthWrite: false,
      // (laid over what is behind it as far as it hides it: the colour comes premultiplied)
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    const mesh = (this.mesh = new THREE.Mesh(g, material))
    mesh.name = 'tide-breath-mist'
    mesh.frustumCulled = false
    mesh.visible = false
    // after the hero and the ground veils of the weather (7), before its flakes (9): a flake nearer the camera lies on it
    mesh.renderOrder = 8
    mesh.onBeforeRender = this.light
  }

  /** In a scene (the city's), lit by its sun and sky. In the scene at once and hidden: its shader is made behind the
   *  city's loading screen, with everything else of it. */
  into(scene: THREE.Scene): void {
    if (this.mesh.parent === scene) return
    scene.add(this.mesh)
    this.lit = scene
    this.sun = scene.getObjectByName('city-sun')
    this.sky = scene.getObjectByName('city-sky')
  }

  /** The city's light, during its draw (another feature may put its own on for just that long). */
  private readonly light = (_r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera): void => {
    const { sun, sky, u, lit, mouth } = this
    const c = u.uColor.value
    let r = 0.55, g = 0.58, b = 0.62
    if (sun instanceof THREE.DirectionalLight && sky instanceof THREE.HemisphereLight) {
      // toward the sun, fine droplets shine (a Henyey-Greenstein lobe, over the light's own share)
      const t = sun.target.position
      let sx = sun.position.x - t.x
      let sy = sun.position.y - t.y
      let sz = sun.position.z - t.z
      const sn = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1
      sx /= sn
      sy /= sn
      sz /= sn
      const e = camera.matrixWorld.elements
      let vx = mouth[0] - e[12]
      let vy = mouth[1] - e[13]
      let vz = mouth[2] - e[14]
      const vn = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1
      vx /= vn
      vy /= vn
      vz /= vn
      const cos = -(vx * sx + vy * sy + vz * sz)
      const k = LIGHT.g
      const q = 1 + k * k - 2 * k * cos
      const phase = (1 - k * k) / (q * Math.sqrt(q))
      const a = sun.intensity * LIGHT.sun * (1 + LIGHT.ahead * Math.min(3, phase - 1))
      const s = sky.intensity * LIGHT.sky
      r = sun.color.r * a + sky.color.r * s
      g = sun.color.g * a + sky.color.g * s
      b = sun.color.b * a + sky.color.b * s
    }
    // (fine droplets give back all the light they get: a little of their own, as the weather's snow has)
    c.setRGB(r * (1 - LIGHT.own) + 1.7 * LIGHT.own, g * (1 - LIGHT.own) + 1.7 * LIGHT.own, b * (1 - LIGHT.own) + 1.7 * LIGHT.own)
    c.setRGB(c.r * TINT[0], c.g * TINT[1], c.b * TINT[2])
    const fog = lit?.fog
    if (fog instanceof THREE.FogExp2) u.uFogK.value = fog.density
  }

  /** In the scene it was put in. */
  get placed(): boolean {
    return !!this.lit && this.mesh.parent === this.lit
  }

  /** Sets one puff out: its wisps leave the lips one after another over `PUFF.burst`, each where the lips are then. */
  release(o: Release): void {
    const { rnd, wisps } = this
    const p = this.next
    this.next = (p + 1) % PUFF.pool
    const n = Math.max(1, Math.min(wisps, o.wisps))
    for (let j = 0; j < wisps; j++) {
      const i = p * wisps + j
      if (j >= n) {
        this.state[i] = FREE
        continue
      }
      const k = n > 1 ? j / (n - 1) : 0
      this.state[i] = WAITING
      this.wait[i] = PUFF.burst * k * (0.85 + 0.3 * rnd())
      this.age[i] = 0
      // (each gone before a second is out, from the first wisp to the last)
      this.life[i] = Math.min(PUFF.life[0] + (PUFF.life[1] - PUFF.life[0]) * rnd(), PUFF.burst + PUFF.life[1] - this.wait[i]) * (1 - 0.12 * k)
      this.size[i] = (0.8 + 0.4 * rnd()) * (1 - 0.15 * k)
      this.salt[i] = rnd()
      // the first of the breath goes out fastest; then it tails off, and the last of it hangs at the lips
      this.launch[i * 3] = (1.1 - 0.6 * k) * (0.9 + 0.2 * rnd())
      this.launch[i * 3 + 1] = (rnd() * 2 - 1) * PUFF.fan
      this.launch[i * 3 + 2] = (rnd() * 2 - 1) * PUFF.fan * 0.6
      this.strength[i] = o.strength * (0.9 + 0.1 * (1 - k))
      this.calm[i] = o.calm ? 1 : 0
    }
    this.released++
  }

  /**
   * Once a frame (`dt`: the city's step), with the air the breath is let into in `air` (m/s, x and z). A long frame is cut
   * into steps; whatever its length, it only moves and ends what is in the air. One function, and numbers kept in typed
   * arrays: none of them is boxed on its way (allocates nothing).
   */
  update(dt: number, mouth: MouthSource | null): void {
    if (!(dt > 0)) return
    // where the lips are, once a frame: the wisps leave from there and the light is worked out from there (and a function
    // that runs each frame is one the engine makes fast)
    const known = !!mouth && mouth.read(this.mouth)
    if (this.live === 0 && !this.anyWaiting()) {
      if (this.mesh.visible) this.hide()
      return
    }
    const { state, wait, age, life, pos, vel, salt, calm, air } = this
    let steps = Math.ceil(dt / STEP.each - 1e-6)
    if (steps > STEP.most) steps = STEP.most
    const moved = Math.min(dt, STEP.each * STEP.most)
    const h = moved / steps
    const k = 1 - Math.exp(-h / PUFF.drag)
    for (let s = 0; s < steps; s++) {
      this.time += h
      for (let i = 0; i < this.most; i++) {
        if (state[i] === WAITING) {
          wait[i] -= h
          if (wait[i] > 0) continue
          if (!known) {
            state[i] = FREE
            continue
          }
          // (it is already this far into its way within this step)
          age[i] = -wait[i]
          this.leave(i)
          continue
        }
        if (state[i] !== ALIVE) continue
        const a = (age[i] += h)
        if (a >= life[i]) {
          state[i] = FREE
          continue
        }
        const still = calm[i] === 1
        const w = still ? CALM.wind : 1
        const j = i * 3
        vel[j] += (air[0] * w - vel[j]) * k
        vel[j + 1] += -vel[j + 1] * k + PUFF.lift * h
        vel[j + 2] += (air[1] * w - vel[j + 2]) * k
        pos[j] += vel[j] * h
        pos[j + 1] += vel[j + 1] * h
        pos[j + 2] += vel[j + 2] * h
        if (!still) {
          // a stir of its own, never the same twice
          const t = salt[i] * 40 + a
          const st = PUFF.stir * h * (0.4 + a * 1.5)
          pos[j] += Math.sin(t * 6.3) * st
          pos[j + 1] += Math.sin(t * 4.1 + 1.7) * st * 0.5
          pos[j + 2] += Math.cos(t * 5.7) * st
        }
      }
    }
    // (a frame longer than that: what is in the air has still lived through all of it, where it was)
    if (dt > moved) this.outlive(dt - moved)
    this.write()
  }

  /** Time that passes without moving anything: wisps age, and those that have not left the lips by then never will. */
  private outlive(t: number): void {
    const { state, wait, age, life } = this
    for (let i = 0; i < this.most; i++) {
      if (state[i] === WAITING && (wait[i] -= t) <= 0) state[i] = FREE
      else if (state[i] === ALIVE && (age[i] += t) >= life[i]) state[i] = FREE
    }
  }

  private anyWaiting(): boolean {
    for (let i = 0; i < this.most; i++) if (this.state[i] !== FREE) return true
    return false
  }

  /** Wisp `i` leaves the lips now, `age[i]` seconds into its way already. */
  private leave(i: number): void {
    const m = this.mouth
    const j = i * 3
    const late = this.age[i]
    const still = this.calm[i] === 1
    // the way ahead of the lips, turned down a little: a breath is let out low
    let dx = m[3]
    let dy = m[4] - PUFF.down
    let dz = m[5]
    let n = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
    dx /= n
    dy /= n
    dz /= n
    // out to the side (level), and up
    let rx = -dz
    let rz = dx
    n = Math.sqrt(rx * rx + rz * rz) || 1
    rx /= n
    rz /= n
    const speed = PUFF.speed * this.launch[j] * (still ? CALM.speed : 1)
    const fr = this.launch[j + 1]
    const fu = this.launch[j + 2]
    this.vel[j] = (dx + rx * fr) * speed
    this.vel[j + 1] = (dy + fu) * speed
    this.vel[j + 2] = (dz + rz * fr) * speed
    this.pos[j] = m[0] + this.vel[j] * late
    this.pos[j + 1] = m[1] + this.vel[j + 1] * late
    this.pos[j + 2] = m[2] + this.vel[j + 2] * late
    this.state[i] = ALIVE
  }

  /** What the graphics card is given: only what is alive is drawn. */
  private write(): void {
    const { state, age, life, size, salt, strength, calm, pos, vel } = this
    const P = this.aPos.array as Float32Array
    const V = this.aVel.array as Float32Array
    const L = this.aLook.array as Float32Array
    let top = 0
    let live = 0
    for (let i = 0; i < this.most; i++) {
      const j = i * 3
      const q = i * 4
      if (state[i] !== FREE) live++
      if (state[i] !== ALIVE) {
        L[q + 1] = 0
        continue
      }
      P[j] = pos[j]
      P[j + 1] = pos[j + 1]
      P[j + 2] = pos[j + 2]
      V[j] = vel[j]
      V[j + 1] = vel[j + 1]
      V[j + 2] = vel[j + 2]
      // (rules.ts wispRadius and wispAlpha, written out: a hot loop)
      const a = age[i]
      const n = life[i]
      L[q] = (R0 + (R1 - R0) * (1 - Math.exp(-a / PUFF.grow))) * size[i]
      const thin = PUFF.thin * n
      const f = Math.min(1, Math.max(0, (a - thin) / (n - thin)))
      L[q + 1] = a > 0 && a < n ? PUFF.alpha * strength[i] * (1 - Math.exp(-a / PUFF.rise)) * (1 - f * f * (3 - 2 * f)) * (calm[i] === 1 ? CALM.alpha : 1) : 0
      L[q + 2] = salt[i]
      L[q + 3] = age[i] / life[i]
      top = i + 1
    }
    this.live = live
    this.u.uTime.value = this.time % 1000
    const g = this.mesh.geometry
    g.instanceCount = top
    this.aPos.needsUpdate = true
    this.aVel.needsUpdate = true
    this.aLook.needsUpdate = true
    this.mesh.visible = top > 0
  }

  private hide(): void {
    this.mesh.visible = false
    this.mesh.geometry.instanceCount = 0
  }

  /** Everything in the air goes at once (the Wardrobe opens, the snow stops, the city is left). */
  clear(): void {
    this.state.fill(FREE)
    this.live = 0
    this.hide()
  }

  /** For checks: wisp `i` now (where, how large, how much it shows), or null if it is not in the air. */
  wisp(i: number): { x: number; y: number; z: number; r: number; a: number; age: number } | null {
    if (i < 0 || i >= this.most || this.state[i] !== ALIVE) return null
    const j = i * 3
    return { x: this.pos[j], y: this.pos[j + 1], z: this.pos[j + 2], r: wispRadius(this.age[i], this.size[i]), a: (this.aLook.array as Float32Array)[i * 4 + 1], age: this.age[i] }
  }

  /** All the wisps there can be at once. */
  get capacity(): number {
    return this.most
  }

  dispose(): void {
    this.clear()
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.lit = null
  }
}
