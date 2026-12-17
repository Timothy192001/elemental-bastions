// Signature move shapes in the world (MASTER_PLAN 7.1): the Water Whip's tube of water, the Fissure's
// rock spike, and the Tornado's spinning funnel with debris whirling round it. The flamethrower is all
// particles and light, so it has no shape here. Rules and numbers are in signature.ts; game.ts says when
// and makes the particles.
import * as THREE from 'three'
import { SIGNATURE, funnelRadius, spikeRise, tornadoLevel, whipPoint } from './signature.ts'
import { waterMaterial } from './water-visuals.ts'
import { rockGeometry, rockMaterial, spikeGeometry } from './earth-visuals.ts'
import { surfaceAt } from './terrain.ts'
import { devilScale, lingerK, remainsLife, spikeSize } from './construct-look.ts'
import { holdFor } from './remains.ts'

const WHIP_SEGS = 30
const WHIP_SIDES = 8
// Fissure / Earth Pillar spikes standing at once: one instanced mesh (they were 3 separate meshes; a pound, a
// pillar and a dash slab in the same second used to steal each other's spike)
const SPIKES = 16
const TWISTERS = 2
const DEBRIS = 26
// duel modes: dust devils standing where a big air move landed (the Tornado's funnel, smaller and harmless)
const DEVILS = 3
const DEVIL_MOST: Record<'low' | 'medium' | 'high', number> = { low: 1, medium: 2, high: 3 }
/** a dust devil: up in `rise` s, thins out over `fade` s; at most this thick (it is spent wind: pale, thin) and
 *  drifts this fast (m/s), never steering */
const DEVIL_LOOK = { rise: 0.2, fade: 0.6, level: 0.8, drift: 1 }

interface Devil { mesh: THREE.Mesh; x: number; z: number; vx: number; vz: number; h: number; w: number; t: number; life: number }

export interface Twister {
  x: number
  z: number
  heading: number
  age: number
  /** for game.ts: damage tick carry and the foe it chases */
  acc: number
  target: number
  /** duel modes: where its track of scoured ground was last marked */
  markX?: number
  markZ?: number
}

const _v = new THREE.Vector3()
const _n = new THREE.Vector3()
const _b = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _p = new THREE.Vector3()
const _e = new THREE.Euler()

// The tornado funnel: an open, flaring tube whose dusty streaks spin round it and run upward. It sways
// (the top lags the foot) and fades in at the foot and out at the top.
export function funnelMaterial(inner: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 1 }, uSway: { value: new THREE.Vector2() }, uSeed: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uSway;
      uniform float uSeed;
      varying vec2 vUv;
      varying float vRim;
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = uv.y;
        // how side-on the funnel's surface is to the eye: a real funnel reads densest along its edges
        vec4 mv0 = modelViewMatrix * vec4(position, 1.0);
        vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv0.xyz)));
        // the top swings round and lags behind where the foot is going
        p.x += sin(h * 3.0 + uTime * 2.3 + uSeed) * 0.35 * h + uSway.x * h * h;
        p.z += cos(h * 2.6 + uTime * 1.9 + uSeed) * 0.35 * h + uSway.y * h * h;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uSeed;
      varying vec2 vUv;
      varying float vRim;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float h = vUv.y;
        // streaks wrap round (u), slanted, spinning fast and climbing
        float spin = ${inner ? '3.1' : '2.2'};
        vec2 q = vec2(vUv.x * ${inner ? '5.0' : '7.0'} + h * 2.5 - uTime * spin + uSeed, h * 3.0 - uTime * 1.4);
        float s = noise(q * vec2(1.0, 2.5)) * 0.65 + noise(q * vec2(2.3, 6.0) + 3.1) * 0.35;
        s = smoothstep(0.35, 0.85, s);
        float edge = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.72, 1.0, h));
        // a soft body of dust under the streaks, thickest along the silhouette and at the dirty foot
        float body = (0.18 + 0.55 * vRim * vRim) * (1.0 - 0.6 * h);
        float a = max(s, body) * edge * uLevel * ${inner ? '0.42' : '0.55'};
        if (a < 0.01) discard;
        vec3 dust = mix(vec3(0.42, 0.37, 0.31), vec3(0.88, 0.86, 0.82), clamp(h * 0.8 + s * 0.35 - vRim * 0.2, 0.0, 1.0));
        gl_FragColor = vec4(dust, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

function funnelGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  const n = 18
  for (let i = 0; i <= n; i++) {
    const h = i / n
    pts.push(new THREE.Vector2(funnelRadius(h), h * SIGNATURE.tornado.height))
  }
  return new THREE.LatheGeometry(pts, 28)
}

export class SignatureVisuals {
  // ---- the whip: a tube rebuilt each frame along its points ----
  private readonly whip: THREE.Mesh
  private readonly whipPos: THREE.BufferAttribute
  private readonly whipMat: THREE.ShaderMaterial
  private readonly pts: THREE.Vector3[] = Array.from({ length: WHIP_SEGS + 1 }, () => new THREE.Vector3())
  // ---- fissure spikes ----
  private readonly spikes: { t: number; x: number; z: number; g: number; tilt: number; yaw: number; size: number; hold: number }[] = []
  /** A big spike starts to sink (a one-on-one: the game leaves its stump, `EarthVisuals.spikeEnd`). */
  onSpikeEnd: ((x: number, z: number, size: number) => void) | null = null
  private readonly spikeMesh: THREE.InstancedMesh
  // ---- tornadoes ----
  private readonly funnels: { outer: THREE.Mesh; inner: THREE.Mesh; tw: Twister | null; px: number; pz: number }[] = []
  private readonly debris: THREE.InstancedMesh
  /** Live tornadoes (game.ts moves them; this draws them). */
  readonly twisters: Twister[] = []
  private readonly devils: Devil[] = []
  private devilMost = DEVIL_MOST.medium
  readonly made = { devils: 0 }

  constructor(scene: THREE.Scene) {
    // whip tube: (segs + 1) rings of `sides` corners
    const geo = new THREE.BufferGeometry()
    this.whipPos = new THREE.BufferAttribute(new Float32Array((WHIP_SEGS + 1) * WHIP_SIDES * 3), 3)
    this.whipPos.setUsage(THREE.DynamicDrawUsage)
    const uv = new Float32Array((WHIP_SEGS + 1) * WHIP_SIDES * 2)
    const idx: number[] = []
    for (let i = 0; i <= WHIP_SEGS; i++) {
      for (let j = 0; j < WHIP_SIDES; j++) {
        uv[(i * WHIP_SIDES + j) * 2] = j / WHIP_SIDES
        uv[(i * WHIP_SIDES + j) * 2 + 1] = i / WHIP_SEGS
        if (i < WHIP_SEGS) {
          const a = i * WHIP_SIDES + j
          const b = i * WHIP_SIDES + ((j + 1) % WHIP_SIDES)
          idx.push(a, a + WHIP_SIDES, b, b, a + WHIP_SIDES, b + WHIP_SIDES)
        }
      }
    }
    geo.setAttribute('position', this.whipPos)
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setIndex(idx)
    this.whipMat = waterMaterial('water', false, false, 0.62)
    this.whipMat.uniforms.uFoam.value = 0.18
    this.whip = new THREE.Mesh(geo, this.whipMat)
    this.whip.frustumCulled = false
    this.whip.visible = false
    this.whip.renderOrder = 3
    scene.add(this.whip)

    const rock = rockMaterial()
    // the same material as the tornado's debris below (also instanced), so no shader of its own
    this.spikeMesh = new THREE.InstancedMesh(spikeGeometry(), rock, SPIKES)
    this.spikeMesh.castShadow = true
    this.spikeMesh.count = 0
    this.spikeMesh.frustumCulled = false
    this.spikeMesh.userData.construct = 'spike'
    scene.add(this.spikeMesh)
    for (let i = 0; i < SPIKES; i++) this.spikes.push({ t: -1, x: 0, z: 0, g: 0, tilt: 0, yaw: 0, size: 1, hold: SIGNATURE.fissure.hold })

    const fg = funnelGeometry()
    for (let i = 0; i < TWISTERS; i++) {
      const outer = new THREE.Mesh(fg, funnelMaterial(false))
      const inner = new THREE.Mesh(fg, funnelMaterial(true))
      inner.scale.set(0.62, 0.96, 0.62)
      for (const m of [outer, inner]) {
        m.visible = false
        m.frustumCulled = false
        m.renderOrder = 4
        scene.add(m)
      }
      ;(outer.material as THREE.ShaderMaterial).uniforms.uSeed.value = i * 3.7
      ;(inner.material as THREE.ShaderMaterial).uniforms.uSeed.value = i * 3.7 + 1.3
      this.funnels.push({ outer, inner, tw: null, px: 0, pz: 0 })
    }
    for (let i = 0; i < DEVILS; i++) {
      const mesh = new THREE.Mesh(fg, funnelMaterial(false))
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.renderOrder = 4
      mesh.userData.construct = 'dust-devil'
      ;(mesh.material as THREE.ShaderMaterial).uniforms.uSeed.value = 11 + i * 5.3
      scene.add(mesh)
      this.devils.push({ mesh, x: 0, z: 0, vx: 0, vz: 0, h: 0, w: 0, t: -1, life: 0 })
    }
    // debris whirling round the funnels: small rocks, sod and splinters
    this.debris = new THREE.InstancedMesh(rockGeometry(0.12, 7), rock, DEBRIS * TWISTERS)
    this.debris.castShadow = true
    this.debris.count = 0
    this.debris.frustumCulled = false
    scene.add(this.debris)
  }

  /** Quality tier: how many dust devils may stand at once (1 / 2 / 3). */
  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.devilMost = DEVIL_MOST[tier]
  }

  /** Compile the funnel shader now (the menu warm-up), so the first Tornado or dust devil does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const m = this.devils[0].mesh
    const was = m.visible
    m.visible = true
    try {
      await renderer.compileAsync(scene, camera)
    } finally {
      if (this.devils[0].t < 0) m.visible = was
    }
  }

  /**
   * Duel modes: a dust devil where a big air move landed (`size`: the air blast's), drifting off along (dx, dz).
   * The Tornado's funnel at `devilScale(size)` of its size (about 4.5-6.3 m tall), up in 0.2 s, standing
   * `remainsLife('devil')` s and thinning away. Harmless spent wind: pale, thin, no whirling rocks, never steers
   * (construct-look.ts). Nothing in other modes; at most 1 / 2 / 3 at once by tier (the oldest goes).
   */
  devil(x: number, z: number, size: number, dx = 0, dz = 0): void {
    const sc = devilScale(size)
    const life = remainsLife('devil')
    if (!(sc.h > 0) || !(life > 0)) return
    let live = 0
    for (const d of this.devils) if (d.t >= 0) live++
    let d = live < this.devilMost ? this.devils.find((v) => v.t < 0) : undefined
    if (!d) {
      // the oldest standing one gives way
      d = this.devils.filter((v) => v.t >= 0).reduce((a, b) => (a.t > b.t ? a : b), this.devils[0])
    }
    const L = Math.hypot(dx, dz) || 1
    d.x = x
    d.z = z
    d.vx = dx ? (dx / L) * DEVIL_LOOK.drift : 0
    d.vz = dz ? (dz / L) * DEVIL_LOOK.drift : 0
    d.h = sc.h
    d.w = sc.w
    d.t = 0
    d.life = life
    d.mesh.visible = true
    this.made.devils++
  }

  clear(): void {
    for (const d of this.devils) {
      d.t = -1
      d.mesh.visible = false
    }
    this.whip.visible = false
    for (const s of this.spikes) s.t = -1
    this.spikeMesh.count = 0
    this.twisters.length = 0
    for (const f of this.funnels) {
      f.tw = null
      f.outer.visible = f.inner.visible = false
    }
    this.debris.count = 0
  }

  // ---------------- whip ----------------

  /**
   * Draw the whip `t` s into its sweep from a hand at (hx, hy, hz), the caster facing `yaw`. Returns the
   * tip's world position in `tip`. Call with t < 0 to hide it.
   */
  whipAt(hx: number, hy: number, hz: number, yaw: number, t: number, tip: THREE.Vector3): void {
    if (t < 0 || t > SIGNATURE.whip.time + 0.12) {
      this.whip.visible = false
      return
    }
    // fade out over the last moment: the tube thins and pulls back
    const fade = Math.max(0, Math.min(1, (SIGNATURE.whip.time + 0.12 - t) / 0.12))
    for (let i = 0; i <= WHIP_SEGS; i++) {
      const u = i / WHIP_SEGS
      const p = whipPoint(u, Math.min(t, SIGNATURE.whip.time))
      // + angle is to the caster's right: right is (-cos yaw, sin yaw)
      const a = yaw - p.angle
      const wob = Math.sin(u * 9 - t * 30) * 0.12 * u
      this.pts[i].set(hx + Math.sin(a) * p.d, hy + p.y + wob, hz + Math.cos(a) * p.d)
    }
    tip.copy(this.pts[WHIP_SEGS])
    const arr = this.whipPos.array as Float32Array
    for (let i = 0; i <= WHIP_SEGS; i++) {
      const u = i / WHIP_SEGS
      const a = this.pts[Math.max(0, i - 1)]
      const b = this.pts[Math.min(WHIP_SEGS, i + 1)]
      _v.subVectors(b, a).normalize()
      _n.set(0, 1, 0).cross(_v)
      if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0)
      _n.normalize()
      _b.crossVectors(_v, _n)
      // thick at the hand, a thin lashing tip, with a little swelling running along it
      const r = (0.17 * (1 - u) + 0.04) * (1 + 0.25 * Math.sin(u * 14 - t * 40)) * fade
      for (let j = 0; j < WHIP_SIDES; j++) {
        const ang = (j / WHIP_SIDES) * Math.PI * 2
        const c = Math.cos(ang) * r
        const s = Math.sin(ang) * r
        const k = (i * WHIP_SIDES + j) * 3
        arr[k] = this.pts[i].x + _n.x * c + _b.x * s
        arr[k + 1] = this.pts[i].y + _n.y * c + _b.y * s
        arr[k + 2] = this.pts[i].z + _n.z * c + _b.z * s
      }
    }
    this.whipPos.needsUpdate = true
    this.whip.visible = true
  }

  /** A point `u` along the whip as last drawn. */
  whipPointAt(u: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.pts[Math.round(Math.max(0, Math.min(1, u)) * WHIP_SEGS)])
  }

  // ---------------- fissure spike ----------------

  /** A rock spike bursting up at (x, z). */
  /** A rock spike bursting up at (x, z); `size` scales it (the Earth dash's slab is a small one, 8.1). */
  spike(x: number, z: number, size = 1): void {
    let s = this.spikes.find((k) => k.t < 0)
    if (!s) s = this.spikes.reduce((a, b) => (a.t > b.t ? a : b))
    s.t = 0
    // in a one-on-one a spike stands taller and fatter (construct-look.ts), read here, where it is placed
    s.size = spikeSize(size)
    // and stands x2.5 as long, bursting up and sinking as fast as before
    const F = SIGNATURE.fissure
    s.hold = holdFor(F.hold, F.rise, F.sink, lingerK('stand'))
    s.x = x
    s.z = z
    s.g = surfaceAt(x, z)
    s.tilt = (Math.random() - 0.5) * 0.3
    s.yaw = Math.random() * Math.PI * 2
  }

  // ---------------- tornado ----------------

  /** A new tornado at (x, z) heading `heading`; the oldest goes if both are in use. */
  tornado(x: number, z: number, heading: number): Twister {
    if (this.twisters.length >= TWISTERS) this.twisters.shift()
    const tw: Twister = { x, z, heading, age: 0, acc: 0, target: -1 }
    this.twisters.push(tw)
    return tw
  }

  // ---------------- every frame ----------------

  update(dt: number, time: number): void {
    this.whipMat.uniforms.uTime.value = time
    const f = SIGNATURE.fissure
    let shown = 0
    for (const s of this.spikes) {
      if (s.t < 0) continue
      const was = s.t
      s.t += dt
      if (was < f.rise + s.hold && s.t >= f.rise + s.hold) this.onSpikeEnd?.(s.x, s.z, s.size)
      const k = spikeRise(s.t, s.hold)
      if (k < 0) {
        s.t = -1
        continue
      }
      // a fat, tall spike, buried a little so its foot sits in the ground; it shakes as it bursts out
      const shake = s.t < f.rise + 0.1 ? Math.sin(s.t * 90) * 0.05 : 0
      const sz = s.size
      _p.set(s.x + shake * sz, s.g - 0.4 * sz - (1 - k) * f.height * sz, s.z)
      _q.setFromEuler(_e.set(s.tilt, s.yaw, -s.tilt * 0.6))
      _s.set(0.95 * sz, (f.height + 0.4) * sz, 0.95 * sz)
      this.spikeMesh.setMatrixAt(shown++, _m.compose(_p, _q, _s))
    }
    if (shown > 0 || this.spikeMesh.count > 0) this.spikeMesh.instanceMatrix.needsUpdate = true
    this.spikeMesh.count = shown
    // tornadoes: each funnel follows its twister
    let d = 0
    for (let i = 0; i < this.funnels.length; i++) {
      const fn = this.funnels[i]
      const tw = this.twisters[i] ?? null
      if (fn.tw !== tw) {
        fn.tw = tw
        if (tw) {
          fn.px = tw.x
          fn.pz = tw.z
        }
      }
      if (!tw) {
        fn.outer.visible = fn.inner.visible = false
        continue
      }
      const level = tornadoLevel(tw.age)
      const g = surfaceAt(tw.x, tw.z)
      // the top leans back from where the foot is going
      const vx = dt > 0 ? (tw.x - fn.px) / dt : 0
      const vz = dt > 0 ? (tw.z - fn.pz) / dt : 0
      fn.px = tw.x
      fn.pz = tw.z
      for (const m of [fn.outer, fn.inner]) {
        m.visible = level > 0
        m.position.set(tw.x, g - 0.2, tw.z)
        m.rotation.y = -time * (m === fn.inner ? 5 : 3.4)
        const sc = 0.4 + 0.6 * level
        m.scale.y = sc * (m === fn.inner ? 0.96 : 1)
        const mat = m.material as THREE.ShaderMaterial
        mat.uniforms.uTime.value = time
        mat.uniforms.uLevel.value = level
        // sway is in the mesh's turning frame, so turn the lean back into it
        const c = Math.cos(time * (m === fn.inner ? 5 : 3.4))
        const sn = Math.sin(time * (m === fn.inner ? 5 : 3.4))
        const lx = -vx * 0.18
        const lz = -vz * 0.18
        mat.uniforms.uSway.value.set(lx * c - lz * sn, lx * sn + lz * c)
      }
      // debris: each piece on its own orbit, climbing and dropping back
      const H = SIGNATURE.tornado.height
      for (let j = 0; j < DEBRIS; j++) {
        const seed = j * 7.31 + i * 13.7
        const climb = ((tw.age * (0.35 + (j % 5) * 0.06) + j / DEBRIS) % 1)
        const h01 = climb * 0.85
        const r = funnelRadius(h01) * (0.75 + 0.35 * Math.sin(seed)) * level
        const a = seed + time * (4.2 - h01 * 1.6)
        _v.set(tw.x + Math.sin(a) * r, g + 0.2 + h01 * H * 0.9 * level, tw.z + Math.cos(a) * r)
        _q.setFromAxisAngle(_n.set(Math.sin(seed), 1, Math.cos(seed)).normalize(), time * (3 + (j % 4)))
        const size = 0.5 + ((j * 37) % 10) / 10
        _s.setScalar(size * level)
        _m.compose(_v, _q, _s)
        this.debris.setMatrixAt(d++, _m)
      }
    }
    this.debris.count = d
    if (d > 0) this.debris.instanceMatrix.needsUpdate = true
    this.updateDevils(dt, time)
  }

  private updateDevils(dt: number, time: number): void {
    for (const v of this.devils) {
      if (v.t < 0) continue
      v.t += dt
      const L = DEVIL_LOOK
      const end = L.rise + v.life + L.fade
      if (v.t >= end) {
        v.t = -1
        v.mesh.visible = false
        continue
      }
      v.x += v.vx * dt
      v.z += v.vz * dt
      const up = Math.min(1, v.t / L.rise)
      const k = up * Math.min(1, (end - v.t) / L.fade)
      const m = v.mesh
      m.position.set(v.x, surfaceAt(v.x, v.z) - 0.15, v.z)
      // it shoots up out of the ground: the height leads, the width follows
      m.scale.set(v.w * (0.5 + 0.5 * up), v.h * (0.35 + 0.65 * up), v.w * (0.5 + 0.5 * up))
      m.rotation.y = -time * 3.8
      const mat = m.material as THREE.ShaderMaterial
      mat.uniforms.uTime.value = time
      mat.uniforms.uLevel.value = L.level * k
      const c = Math.cos(time * 3.8)
      const sn = Math.sin(time * 3.8)
      const lx = -v.vx * 0.3
      const lz = -v.vz * 0.3
      mat.uniforms.uSway.value.set(lx * c - lz * sn, lx * sn + lz * c)
    }
  }

  /** Dust devils standing now (test hook). */
  devilsUp(): number {
    let n = 0
    for (const d of this.devils) if (d.t >= 0) n++
    return n
  }

  info(): { whip: boolean; spikes: number; tornadoes: number; devils: number; devilsMade: number } {
    return { whip: this.whip.visible, spikes: this.spikes.filter((s) => s.t >= 0).length, tornadoes: this.twisters.length, devils: this.devilsUp(), devilsMade: this.made.devils }
  }
}
