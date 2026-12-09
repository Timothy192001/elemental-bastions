// Fire effects in the world (MASTER_PLAN 6.1): flame rings, scorch marks that fade after 8 s (and the
// meteor's glowing crater), grass catching small flames, a small pool of real flickering lights, and
// the heat-shimmer sources for the post pass. The numbers are in fire-fx.ts; game.ts says when.
//
// Particles go to two FxBus pools: `glow` (additive: flames, embers, sparks) and `smoke` (normal
// blend, so smoke can be grey and darken what is behind it).
import * as THREE from 'three'
import type { FxBus } from './fx.ts'
import {
  FIRE, craterGlow, discPoint, flashLevel, flicker, grassFlames, perFrame, ringCount, ringFlame, ringRadius, scorchAlpha, share,
  type FireTier,
} from './fire-fx.ts'
import { HAZARDS, LAGOON, surfaceAt } from './terrain.ts'

export interface HeatSource {
  x: number
  y: number
  z: number
  r: number
  // height of the shimmer column (m)
  h: number
}

interface Ring {
  x: number
  z: number
  // world height of the ring's plane
  y: number
  r0: number
  r1: number
  time: number
  height: number
  t: number
  acc: number
  // a scorched ring is laid on the ground when it has spread this far (0 = none)
  scorchAt: number
  scorched: boolean
  ground: number
  onGround: boolean
  // the flame band drawn round the ring (null when the pool was busy)
  band: THREE.Mesh | null
}

interface GrassFire {
  x: number
  z: number
  r: number
  t: number
  carry: number
  rate: number
}

interface LightJob {
  x: number
  y: number
  z: number
  t: number
  // seconds a flash lasts; 0 = a carried light, alive while `held` is renewed each frame
  flash: number
  power: number
  reach: number
  seed: number
  held: number
}

// Scorch atlas: left half a burnt blotch (blasts), right half a burnt ring (flame rings).
function scorchAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.clearRect(0, 0, 256, 128)
  // a fixed little random stream so every run looks the same
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const blot = (x: number, y: number, r: number, a: number) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, `rgba(255,255,255,${a})`)
    grd.addColorStop(0.55, `rgba(255,255,255,${a * 0.8})`)
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  // blotch: a dark middle, ragged edge of smaller burns, a few streaks thrown outward
  blot(64, 64, 46, 0.95)
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2
    const d = 24 + rnd() * 30
    blot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 6 + rnd() * 12, 0.5 + rnd() * 0.4)
  }
  g.strokeStyle = 'rgba(255,255,255,0.55)'
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2
    g.lineWidth = 1 + rnd() * 2.5
    g.beginPath()
    g.moveTo(64 + Math.cos(a) * 20, 64 + Math.sin(a) * 20)
    g.lineTo(64 + Math.cos(a) * (46 + rnd() * 16), 64 + Math.sin(a) * (46 + rnd() * 16))
    g.stroke()
  }
  // ring: blotches round a circle, a clear middle
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + rnd() * 0.08
    const d = 44 + (rnd() - 0.5) * 12
    blot(192 + Math.cos(a) * d, 64 + Math.sin(a) * d, 7 + rnd() * 9, 0.55 + rnd() * 0.35)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// One instanced set of flat quads on the ground; each has a fade (aAlpha) and an atlas cell (aKind).
class GroundDecals {
  readonly mesh: THREE.InstancedMesh
  private readonly alpha: THREE.InstancedBufferAttribute
  private readonly kind: THREE.InstancedBufferAttribute
  readonly birth: Float32Array
  readonly x: Float32Array
  readonly z: Float32Array
  private next = 0
  private live = 0
  private fresh = false
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly qYaw = new THREE.Quaternion()
  private readonly nrm = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(scene: THREE.Scene, readonly max: number, map: THREE.Texture, glow: boolean) {
    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)
    this.alpha.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aAlpha', this.alpha)
    geo.setAttribute('aKind', this.kind)
    this.birth = new Float32Array(max).fill(-1000)
    this.x = new Float32Array(max)
    this.z = new Float32Array(max)
    // Scorch only darkens the ground (like the footprints in ground-marks.ts, so it reads the same in
    // any light); the crater glow adds light.
    const mat = new THREE.MeshBasicMaterial({
      map,
      color: glow ? 0xff5a10 : 0xffffff,
      transparent: true,
      depthWrite: false,
      fog: !glow,
      blending: glow ? THREE.AdditiveBlending : THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    })
    const strength = glow ? '1.6' : '0.55'
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nattribute float aKind;\nvarying float vDecA;\nvarying float vDecK;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDecA = aAlpha;\nvDecK = aKind;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vDecA;\nvarying float vDecK;')
        .replace(
          '#include <map_fragment>',
          glow
            ? `float shape = texture2D(map, vec2(vMapUv.x * 0.5 + vDecK * 0.5, vMapUv.y)).a;
          float hot = shape * shape;
          diffuseColor.rgb *= hot * vDecA * ${strength};
          diffuseColor.rgb += vec3(1.0, 0.75, 0.35) * hot * hot * vDecA;`
            : `float shape = texture2D(map, vec2(vMapUv.x * 0.5 + vDecK * 0.5, vMapUv.y)).a;
          diffuseColor.a *= shape * vDecA * ${strength};`,
        )
    }
    mat.customProgramCacheKey = () => (glow ? 'eb-scorch-glow' : 'eb-scorch')
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.m.makeScale(0, 0, 0)
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = glow ? 2 : 1
    scene.add(this.mesh)
  }

  /** Lay a decal (oldest reused) at (x, z), `size` m across, lying on the drawn ground. */
  add(x: number, z: number, size: number, kind: 0 | 1, time: number): number {
    const i = this.next
    this.next = (this.next + 1) % this.max
    const h = surfaceAt(x, z)
    // tilt to the ground: the slope from the drawn ground either side
    const e = 0.8
    this.nrm.set(surfaceAt(x - e, z) - surfaceAt(x + e, z), 2 * e, surfaceAt(x, z - e) - surfaceAt(x, z + e)).normalize()
    this.q.setFromUnitVectors(this.up, this.nrm)
    this.qYaw.setFromAxisAngle(this.up, Math.random() * Math.PI * 2)
    this.q.multiply(this.qYaw)
    this.p.set(x, h + 0.04, z)
    this.s.set(size, 1, size)
    this.m.compose(this.p, this.q, this.s)
    this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.needsUpdate = true
    this.kind.setX(i, kind)
    this.kind.needsUpdate = true
    this.birth[i] = time
    this.fresh = true
    this.x[i] = x
    this.z[i] = z
    return i
  }

  /** Set each decal's fade from its age. */
  fade(time: number, alphaFor: (age: number) => number): number {
    // nothing showing now or last time: no work, no upload
    if (this.live === 0 && !this.fresh) return 0
    this.fresh = false
    let live = 0
    for (let i = 0; i < this.max; i++) {
      const a = alphaFor(time - this.birth[i])
      if (a > 0) live++
      this.alpha.setX(i, a)
    }
    this.alpha.needsUpdate = true
    this.live = live
    return live
  }

  clear(): void {
    this.birth.fill(-1000)
    this.live = 0
    this.fresh = false
    this.alpha.array.fill(0)
    this.alpha.needsUpdate = true
  }
}

// A wall of flame round a ring: ragged tongues licking up from a hot base, white-yellow at the bottom,
// orange in the body, dark red at the ragged tips (the same ramp as fire-fx.ts flameColor). Additive,
// unlit, both sides (you see the far side of the ring through the near side).
function flameBandMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uSeed: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uSeed;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        // flames scroll upward; x wraps round the ring (64 tongues' worth of detail)
        vec2 p = vec2(vUv.x * 40.0 + uSeed, vUv.y * 2.0 - uTime * 3.2);
        float n = noise(p) * 0.6 + noise(p * 2.3 + 7.0) * 0.3 + noise(p * 5.1 + 3.0) * 0.1;
        // tongue height: where the flame ends at this point round the ring
        float top = 0.35 + 0.65 * n;
        float y = vUv.y;
        float body = smoothstep(top, top - 0.35, y) * smoothstep(0.0, 0.08, y);
        float a = body * uLevel;
        if (a < 0.01) discard;
        // colour by how close to the tongue's tip: hot core low down, dark red at the tips
        float h = clamp(y / max(top, 0.05), 0.0, 1.0);
        vec3 core = vec3(1.0, 0.92, 0.6);
        vec3 orange = vec3(1.0, 0.45, 0.08);
        vec3 red = vec3(0.55, 0.1, 0.03);
        vec3 col = h < 0.4 ? mix(core, orange, h / 0.4) : mix(orange, red, (h - 0.4) / 0.6);
        gl_FragColor = vec4(col * a * 1.25, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
}

export class FireVisuals {
  private tier: FireTier = 'medium'
  private time = 0
  private readonly scorch: GroundDecals
  private readonly glow: GroundDecals
  private readonly rings: Ring[] = []
  private readonly bands: THREE.Mesh[] = []
  private readonly grass: GrassFire[] = []
  private readonly lights: THREE.PointLight[] = []
  private readonly jobs: (LightJob | null)[] = []
  private readonly heatList: HeatSource[] = []
  private readonly carried: HeatSource[] = []
  private carriedN = 0
  /** Counts for the test hook. */
  readonly made = { scorch: 0, rings: 0, flashes: 0, grass: 0 }

  constructor(
    scene: THREE.Scene,
    private readonly fx: FxBus,
    private readonly smoke: FxBus,
    // open lagoon water (no scorch, no grass fire there)
    private readonly wet: (x: number, z: number) => boolean,
    // the ground's sound type, to know where grass is (footsteps.ts surfaceAt)
    private readonly isGrass: (x: number, z: number) => boolean,
  ) {
    const atlas = scorchAtlas()
    this.scorch = new GroundDecals(scene, FIRE.scorch.max, atlas, false)
    this.glow = new GroundDecals(scene, 6, atlas, true)
    // a fixed pool of lights, always in the scene (turning lights on and off would rebuild every lit
    // material's shader); idle ones sit at zero brightness
    const most = Math.max(FIRE.lights.low, FIRE.lights.medium, FIRE.lights.high)
    for (let i = 0; i < most; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, FIRE.light.reach, 2)
      l.castShadow = false
      l.visible = false
      scene.add(l)
      this.lights.push(l)
      this.jobs.push(null)
    }
    for (let i = 0; i < FIRE.heatSlots; i++) this.carried.push({ x: 0, y: 0, z: 0, r: 0, h: 0 })
    // flame bands for the rings: an open cylinder 1 m round and 1 m tall, scaled each frame
    const geo = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true)
    geo.translate(0, 0.5, 0)
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(geo, flameBandMaterial())
      band.visible = false
      band.frustumCulled = false
      band.renderOrder = 5
      scene.add(band)
      this.bands.push(band)
    }
  }

  /** Quality tier: particle share and how many lights are used (only changes on a tier change). */
  setTier(tier: FireTier): void {
    this.tier = tier
    const n = FIRE.lights[tier]
    this.lights.forEach((l, i) => {
      l.visible = i < n
      if (i >= n) this.jobs[i] = null
    })
  }

  get quality(): FireTier {
    return this.tier
  }

  /** How many of a burst to draw on this tier. */
  count(n: number): number {
    return share(n, this.tier)
  }

  clear(): void {
    this.rings.length = 0
    for (const b of this.bands) b.visible = false
    this.grass.length = 0
    this.scorch.clear()
    this.glow.clear()
    for (let i = 0; i < this.jobs.length; i++) this.jobs[i] = null
    for (const l of this.lights) l.intensity = 0
    this.carriedN = 0
  }

  private open(x: number, z: number): boolean {
    if (this.wet(x, z) || Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r * 0.75) return false
    return !HAZARDS.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 0.3)
  }

  // ---------------- lights ----------------

  /** A flash of firelight at a point (the strongest idle or fading slot is taken). */
  flash(x: number, y: number, z: number, power: number = FIRE.light.flash, reach: number = FIRE.light.reach): void {
    const n = FIRE.lights[this.tier]
    if (n === 0) return
    let pick = -1
    let low = Infinity
    for (let i = 0; i < n; i++) {
      const j = this.jobs[i]
      const level = j ? this.level(j) : 0
      if (level < low) {
        low = level
        pick = i
      }
    }
    if (pick < 0) return
    this.jobs[pick] = { x, y, z, t: 0, flash: FIRE.light.flashTime, power, reach, seed: Math.random() * 10, held: 0 }
    this.made.flashes++
  }

  /** A light carried by something burning (a fireball): call every frame with the same `key` object. */
  carry(key: { light?: number }, x: number, y: number, z: number): void {
    const n = FIRE.lights[this.tier]
    if (n === 0) return
    let i = key.light ?? -1
    const j = i >= 0 ? this.jobs[i] : null
    if (!j || j.flash > 0 || j.held < 0) {
      // take a free slot; a carried light never steals a flash
      i = -1
      for (let k = 0; k < n; k++) {
        if (!this.jobs[k]) {
          i = k
          break
        }
      }
      if (i < 0) return
      this.jobs[i] = { x, y, z, t: 0, flash: 0, power: FIRE.light.shot, reach: FIRE.light.shotReach, seed: Math.random() * 10, held: 0.1 }
      key.light = i
    }
    const job = this.jobs[i] as LightJob
    job.x = x
    job.y = y
    job.z = z
    job.held = 0.1
  }

  private level(j: LightJob): number {
    return j.flash > 0 ? flashLevel(j.t, j.flash) : Math.min(1, j.held / 0.1)
  }

  // ---------------- marks ----------------

  /** A burnt patch `r` m across on the ground (not in water or on lava); grass round it catches. */
  scorchAt(x: number, z: number, r: number, ring = false): void {
    if (!this.open(x, z)) return
    this.scorch.add(x, z, r * 2, ring ? 1 : 0, this.time)
    this.made.scorch++
    const flames = grassFlames(ring ? r * 0.6 : r, this.isGrass(x, z), this.tier)
    if (flames > 0) {
      this.grass.push({ x, z, r, t: 0, carry: 0, rate: flames / FIRE.grassBurn.time * 3 })
      this.made.grass++
    }
  }

  /** The meteor's crater: a scorch with a glowing middle that cools. */
  crater(x: number, z: number, r: number): void {
    if (!this.open(x, z)) return
    this.scorchAt(x, z, r * 1.15)
    this.glow.add(x, z, r * 1.3, 0, this.time)
  }

  // ---------------- flame rings ----------------

  /** A ring of flame spreading from (x, z): the combo finisher (waist height) or the ground ring bend. */
  ring(x: number, z: number, ground: number, kind: 'spin' | 'ground', reach: number): void {
    const spec = kind === 'spin' ? FIRE.spinRing : FIRE.groundRing
    const r1 = kind === 'spin' ? FIRE.spinRing.r1 : reach
    this.rings.push({
      x,
      z,
      y: ground + spec.y,
      r0: spec.r0,
      r1,
      time: spec.time,
      height: spec.height,
      t: 0,
      acc: 0,
      // the spin's flames reach the grass round you; the ground ring burns where it ends
      scorchAt: kind === 'spin' ? 0.75 : 0.95,
      scorched: false,
      ground,
      onGround: kind === 'ground',
      band: this.bands.find((b) => !b.visible && !this.rings.some((r) => r.band === b)) ?? null,
    })
    const band = this.rings[this.rings.length - 1].band
    if (band) {
      band.visible = true
      ;(band.material as THREE.ShaderMaterial).uniforms.uSeed.value = Math.random() * 100
    }
    this.made.rings++
  }

  /** Something hot over the ground this frame (a fireball): a heat shimmer column. */
  heat(x: number, y: number, z: number, r: number, h: number): void {
    if (this.carriedN >= this.carried.length) return
    const s = this.carried[this.carriedN++]
    s.x = x
    s.y = y
    s.z = z
    s.r = r
    s.h = h
  }

  /** The heat shimmer sources this frame (fireballs first, then rings and hot craters). */
  heatSources(): HeatSource[] {
    const out = this.heatList
    out.length = 0
    for (let i = 0; i < this.carriedN; i++) out.push(this.carried[i])
    for (const r of this.rings) {
      if (out.length >= FIRE.heatSlots) break
      const rad = ringRadius(r.t, r.r0, r.r1, r.time)
      out.push({ x: r.x, y: r.ground, z: r.z, r: rad + 0.5, h: 2.2 })
    }
    // carried heat (fireballs) is registered again every frame
    this.carriedN = 0
    return out
  }

  // ---------------- every frame ----------------

  update(dt: number, time: number): void {
    this.time = time
    const fx = this.fx
    // rings: flames round the edge every ringStep
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]
      r.t += dt
      r.acc += dt
      const rad = ringRadius(r.t, r.r0, r.r1, r.time)
      const k = ringFlame(r.t, r.time)
      if (!r.scorched && r.scorchAt > 0 && rad >= r.r1 * r.scorchAt) {
        r.scorched = true
        this.scorchAt(r.x, r.z, rad + 0.2, true)
      }
      if (r.acc >= FIRE.ringStep && k > 0) {
        r.acc = 0
        const n = Math.ceil(ringCount(rad, this.tier) * k * FIRE.ringShare)
        const spread = (r.r1 - r.r0) / r.time
        for (let j = 0; j < n; j++) {
          const a = Math.random() * Math.PI * 2
          const cx = Math.cos(a)
          const cz = Math.sin(a)
          const px = r.x + cx * rad
          const pz = r.z + cz * rad
          // the spin's ring stays at waist height; the ground ring rolls over the ground's shape
          const py = r.onGround ? surfaceAt(px, pz) + 0.12 : r.y + (Math.random() - 0.5) * 0.25
          // licks of flame breaking off the band (the band itself is the wall of fire)
          if (Math.random() < 0.35) {
            fx.flame(px, py + r.height * 0.4, pz, cx * spread * 0.2, 1 + Math.random() * 1.6 * r.height, cz * spread * 0.2, 0.25 + Math.random() * 0.2,
              6 + Math.random() * 5, 0.3 + Math.random() * 0.15)
          }
          if (Math.random() < 0.12) this.smoke.smoke(px, py + 0.3, pz, cx * 0.5, 0.8, cz * 0.5, 1.1, 16 + Math.random() * 10, 0.35)
          if (Math.random() < 0.08) fx.emberFall(px, py + 0.3, pz, cx * 2, 1.5 + Math.random() * 2, cz * 2, surfaceAt(px, pz))
        }
      }
      if (r.band) {
        const u = (r.band.material as THREE.ShaderMaterial).uniforms
        u.uTime.value = time
        u.uLevel.value = k
        // the ground ring sits on the ground at the ring's middle; its flames rise a little higher
        r.band.position.set(r.x, r.onGround ? r.ground - 0.15 : r.y - r.height * 0.45, r.z)
        r.band.scale.set(rad, (r.onGround ? r.height + 0.15 : r.height) * (0.35 + 0.65 * k), rad)
      }
      if (r.t > r.time * 1.6) {
        if (r.band) r.band.visible = false
        this.rings.splice(i, 1)
      }
    }
    // grass catching: small flames for a moment, then a little smoke
    for (let i = this.grass.length - 1; i >= 0; i--) {
      const g = this.grass[i]
      g.t += dt
      const left = 1 - g.t / FIRE.grassBurn.time
      if (left <= 0) {
        this.grass.splice(i, 1)
        continue
      }
      const step = perFrame(g.rate * left, dt, g.carry)
      g.carry = step.carry
      for (let j = 0; j < step.n; j++) {
        const [ox, oz] = discPoint(g.r, Math.random(), Math.random())
        const px = g.x + ox
        const pz = g.z + oz
        const gy = surfaceAt(px, pz)
        fx.flame(px, gy + 0.05, pz, 0, 0.6 + Math.random() * 0.8, 0, 0.35 + Math.random() * 0.25, 5 + Math.random() * 5 * left, 0.25)
        if (Math.random() < 0.25) this.smoke.smoke(px, gy + 0.4, pz, 0, 0.5, 0, 1.4, 10 + Math.random() * 8, 0.5)
      }
    }
    // scorch fade and the crater glow
    this.scorch.fade(time, scorchAlpha)
    this.glow.fade(time, (age) => craterGlow(age, FIRE.meteor.craterGlow))
    // lights
    const n = FIRE.lights[this.tier]
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i]
      const j = this.jobs[i]
      if (i >= n || !j) {
        l.intensity = 0
        continue
      }
      j.t += dt
      if (j.flash === 0) j.held -= dt
      const lv = this.level(j)
      if (lv <= 0 || (j.flash > 0 && j.t >= j.flash)) {
        this.jobs[i] = null
        l.intensity = 0
        continue
      }
      l.position.set(j.x, j.y, j.z)
      l.distance = j.reach
      l.intensity = j.power * lv * flicker(time, j.seed)
    }
  }

  /** Live counts (test hook). */
  info(): { rings: number; grass: number; lightsOn: number } {
    return { rings: this.rings.length, grass: this.grass.length, lightsOn: this.lights.filter((l) => l.visible && l.intensity > 0).length }
  }
}
