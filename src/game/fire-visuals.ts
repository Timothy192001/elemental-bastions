// Fire effects in the world (MASTER_PLAN 6.1): flame rings, scorch marks that fade after 8 s (and the
// meteor's glowing crater), grass catching small flames, a small pool of real flickering lights, and
// the heat-shimmer sources for the post pass. The numbers are in fire-fx.ts; game.ts says when.
//
// Particles go to two FxBus pools: `glow` (additive: flames, embers, sparks) and `smoke` (normal
// blend, so smoke can be grey and darken what is behind it).
import { powerCount } from './move-power.ts'
import * as THREE from 'three'
import type { FxBus } from './fx.ts'
import {
  FIRE, carryLevel, craterGlow, discPoint, flashLevel, flicker, grassFlames, perFrame, ringCount, ringFlame, ringRadius, scorchAlpha, share,
  type FireTier,
} from './fire-fx.ts'
import { HAZARDS, inMoat, surfaceAt } from './terrain.ts'
import { GroundDecals } from './ground-decals.ts'
import { ArcVisuals } from './arc-visuals.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import { Plumes } from './plume-visuals.ts'

/** What a flash of light looks like unless told otherwise, and a lightning stroke's. */
export const FIRELIGHT = 0xff8a3a
export const BOLTLIGHT = 0x9fdcff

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

const craterFade = (age: number) => craterGlow(age, FIRE.meteor.craterGlow)
const flashFade = (age: number) => flashLevel(age, FIRE.lowGlow.time)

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
  color: number
}

// Scorch atlas: left half a burnt blotch (blasts), right half a burnt ring (flame rings).
function scorchAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.scale(2, 2)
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
  // ash: the burn is eaten into by patches where the ground shows, and flecked with soot thrown past its edge
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 150; i++) {
    const side = i % 2 ? 64 : 192
    const a = rnd() * Math.PI * 2
    const d = 18 + rnd() * 40
    blot(side + Math.cos(a) * d, 64 + Math.sin(a) * d, 1 + rnd() * 4.5, 0.12 + rnd() * 0.3)
  }
  g.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2
    const d = 40 + rnd() * 20
    blot((i % 2 ? 64 : 192) + Math.cos(a) * d, 64 + Math.sin(a) * d, 0.6 + rnd() * 1.6, 0.8)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// What still burns in a fresh scorch: a web of glowing cracks with embers in it (left: a blotch, right: a ring).
function emberAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.lineCap = 'round'
  let seed = 11
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const crack = (x: number, y: number, a: number, len: number, w: number, ring: boolean): void => {
    while (len > 0 && w > 0.4) {
      const step = 5 + rnd() * 9
      a += (rnd() - 0.5) * 1.3
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step
      const d = Math.hypot(nx - (ring ? 384 : 128), ny - 128)
      if (d > 104 || (ring && d < 64)) return
      for (const [lw, al] of [[w * 4.5, 0.12], [w * 2, 0.3], [w, 0.95]]) {
        g.strokeStyle = `rgba(255,255,255,${al})`
        g.lineWidth = lw
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(nx, ny)
        g.stroke()
      }
      if (rnd() < 0.3) crack(nx, ny, a + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.7), len * 0.55, w * 0.7, ring)
      x = nx
      y = ny
      len -= step
      w *= 0.94
    }
  }
  for (let i = 0; i < 11; i++) crack(128 + (rnd() - 0.5) * 24, 128 + (rnd() - 0.5) * 24, (i / 11) * Math.PI * 2 + rnd(), 110, 3.4, false)
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2
    crack(384 + Math.cos(a) * 84, 128 + Math.sin(a) * 84, a + Math.PI / 2, 55, 3, true)
  }
  for (let i = 0; i < 130; i++) {
    const ring = i % 2 === 0
    const a = rnd() * Math.PI * 2
    const d = ring ? 66 + rnd() * 38 : rnd() * 98
    g.fillStyle = `rgba(255,255,255,${0.5 + rnd() * 0.5})`
    g.beginPath()
    g.arc((ring ? 384 : 128) + Math.cos(a) * d, 128 + Math.sin(a) * d, 0.7 + rnd() * 1.9, 0, Math.PI * 2)
    g.fill()
  }
  return new THREE.CanvasTexture(c)
}

// A wall of flame round a ring: ragged tongues licking up from a hot base, white-yellow at the bottom, orange in the body,
// crimson at the torn tips, and licks that come away and rise on their own. Laid over what is behind it and glowing on
// top of that, both sides (you see the far side of the ring through the near side).
function flameBandMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uSeed: { value: 0 }, uNoise: noiseUniform() },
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
      ${FLOW_GLSL}
      void main() {
        // x wraps round the ring in whole tiles, so there is no seam
        float x = vUv.x + uSeed, y = vUv.y;
        vec2 warp = ebNoise(vec2(x * 3.0, y * 0.22 - uTime * 0.55)).rg - 0.5;
        float col = ebNoise(vec2(x * 4.0, uTime * 0.21)).r;
        float n = ebNoise(vec2(x * 6.0 + warp.x * 0.24 * y, y * 0.36 - uTime * 1.15)).r;
        float n2 = ebNoise(vec2(x * 11.0 + warp.y * 0.2, y * 0.7 - uTime * 1.9)).g;
        float top = 0.3 + 0.62 * col;
        float body = top - y + (n - 0.5) * 0.7 * (0.25 + y) + (n2 - 0.5) * 0.2;
        float a = smoothstep(0.0, 0.15, body);
        float lick = smoothstep(0.7, 0.86, n) * smoothstep(-0.42, -0.02, body) * smoothstep(1.0, 0.75, y);
        float k = clamp(body * 1.15 + (n2 - 0.5) * 0.55 + 0.1, 0.0, 1.0);
        k = mix(k, 0.36, lick * (1.0 - a));
        a = max(a * smoothstep(0.0, 0.07, y + n * 0.04), lick * 0.8) * uLevel;
        if (a < 0.01) discard;
        gl_FragColor = vec4(ebFire(k) * a, a * 0.85);
      }`,
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
  })
}

export class FireVisuals {
  private tier: FireTier = 'medium'
  /** Lightning: fire's other face (arc-visuals.ts) */
  readonly arcs: ArcVisuals
  /** the soft cards flames, smoke, wind and spray are made of (every element's: `plumes()`) */
  readonly plumes: Plumes
  private time = 0
  private readonly scorch: GroundDecals
  private readonly glow: GroundDecals
  private readonly flashGlow: GroundDecals
  private readonly rings: Ring[] = []
  private readonly bands: THREE.Mesh[] = []
  private readonly grass: GrassFire[] = []
  private readonly lights: THREE.PointLight[] = []
  private readonly lightSlots: LightJob[] = []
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
    this.plumes = new Plumes(scene)
    this.arcs = new ArcVisuals(scene)
    const atlas = scorchAtlas()
    this.scorch = new GroundDecals(scene, FIRE.scorch.max, atlas, { strength: 0.55, key: 'eb-scorch' })
    this.glow = new GroundDecals(scene, 10, emberAtlas(), { glow: true, strength: 1.15, key: 'eb-scorch-glow' })
    // Step 62: on Low (no lights) a flash lays a short warm glow on the ground instead (built on every tier, so
    // nothing compiles when the tier changes)
    this.flashGlow = new GroundDecals(scene, 6, atlas, { glow: true, strength: 0.9, key: 'eb-flash-glow' })
    // a fixed pool of lights, always in the scene (turning lights on and off would rebuild every lit
    // material's shader); idle ones sit at zero brightness
    const most = Math.max(FIRE.lights.low, FIRE.lights.medium, FIRE.lights.high)
    for (let i = 0; i < most; i++) {
      const l = new THREE.PointLight(FIRELIGHT, 0, FIRE.light.reach, 2)
      l.castShadow = false
      l.visible = false
      scene.add(l)
      this.lights.push(l)
      this.jobs.push(null)
      this.lightSlots.push({ x: 0, y: 0, z: 0, t: 0, flash: 0, power: 0, reach: 0, seed: 0, held: 0, color: 0 })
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
    this.scorch.setTier(tier)
    this.arcs.setTier(tier)
    this.plumes.setTier(tier)
    const n = FIRE.lights[tier]
    this.lights.forEach((l, i) => {
      // a light once shown stays in the scene (dark when unused): hiding it would change the light count and
      // rebuild every lit material, a long freeze on a phone when Auto quality steps down mid-fight
      if (i < n) l.visible = true
      if (i >= n) {
        this.jobs[i] = null
        l.intensity = 0
      }
    })
  }

  get quality(): FireTier {
    return this.tier
  }

  /** How many of a burst to draw on this tier. */
  count(n: number): number {
    // Tim, 13 Dec: every fire move draws more (move-power.ts)
    return share(powerCount('fire', n), this.tier)
  }

  clear(): void {
    this.plumes.clear()
    this.arcs.clear()
    this.rings.length = 0
    for (const b of this.bands) b.visible = false
    this.grass.length = 0
    this.scorch.clear()
    this.glow.clear()
    this.flashGlow.clear()
    for (let i = 0; i < this.jobs.length; i++) this.jobs[i] = null
    for (const l of this.lights) l.intensity = 0
    this.carriedN = 0
  }

  private open(x: number, z: number): boolean {
    if (this.wet(x, z) || inMoat(x, z, 3)) return false
    return !HAZARDS.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 0.3)
  }

  // ---------------- lights ----------------

  private startLight(i: number, x: number, y: number, z: number, flash: number, power: number, reach: number, color: number): void {
    const job = this.lightSlots[i]
    job.x = x
    job.y = y
    job.z = z
    job.t = job.held = 0
    job.flash = flash
    job.power = power
    job.reach = reach
    job.color = color
    job.seed = Math.random() * 10
    this.jobs[i] = job
  }

  /** A flash of light at a point (the strongest idle or fading slot is taken); firelight unless told its `color`. */
  flash(x: number, y: number, z: number, power: number = FIRE.light.flash, reach: number = FIRE.light.reach, color = FIRELIGHT): void {
    const n = FIRE.lights[this.tier]
    if (n === 0) {
      const g = surfaceAt(x, z)
      // (what lies on the ground is warm; a stroke of lightning brings its own, `shock-rings.ts`)
      if (color === FIRELIGHT && y - g < FIRE.lowGlow.near) {
        this.flashGlow.add(x, z, FIRE.lowGlow.size * Math.min(1.6, Math.sqrt(power / FIRE.light.flash)), 0, this.time)
        this.made.flashes++
      }
      return
    }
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
    this.startLight(pick, x, y, z, FIRE.light.flashTime, power, reach, color)
    this.made.flashes++
  }

  /** A light carried by something burning (a fireball): call every frame with the same `key` object. `k`: against the usual. */
  carry(key: { light?: number }, x: number, y: number, z: number, k = 1, color = FIRELIGHT): void {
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
      this.startLight(i, x, y, z, 0, FIRE.light.shot * k, FIRE.light.shotReach * Math.sqrt(k), color)
      key.light = i
    }
    const job = this.jobs[i] as LightJob
    job.x = x
    job.y = y
    job.z = z
    job.held = 0.1
  }

  private level(j: LightJob): number {
    return j.flash > 0 ? flashLevel(j.t, j.flash) : carryLevel(j.t, j.held)
  }

  // ---------------- marks ----------------

  /** A burnt patch `r` m across on the ground (not in water or on lava); grass round it catches. */
  scorchAt(x: number, z: number, r: number, ring = false): void {
    if (!this.open(x, z)) return
    this.scorch.add(x, z, r * 2, ring ? 1 : 0, this.time)
    // a big burn still glows in its cracks for a while
    if (r >= 1) this.glow.add(x, z, r * 1.9, ring ? 1 : 0, this.time)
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
    if (r * 1.15 < 1) this.glow.add(x, z, r * 1.3, 0, this.time)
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
    this.plumes.update(dt)
    this.arcs.update(dt)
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
          if (Math.random() < 0.55)
            this.plumes.flame(px, py + r.height * 0.15, pz, cx * spread * 0.5, 0.8 + Math.random() * 1.6 * r.height, cz * spread * 0.5, 0.34 + Math.random() * 0.24, (0.6 + Math.random() * 0.4) * (0.6 + 0.4 * r.height), surfaceAt(px, pz), 1.7, 3)
          if (Math.random() < 0.15) {
            fx.flame(px, py + r.height * 0.4, pz, cx * spread * 0.2, 1 + Math.random() * 1.6 * r.height, cz * spread * 0.2, 0.25 + Math.random() * 0.2,
              6 + Math.random() * 5, 0.3 + Math.random() * 0.15)
          }
          if (Math.random() < 0.12) this.smoke.smoke(px, py + 0.3, pz, cx * 0.5, 0.8, cz * 0.5, 1.1, 16 + Math.random() * 10, 0.35)
          if (Math.random() < 0.16) fx.swirl('ember', px, py + 0.2, pz, r.x, r.z, 2 + Math.random() * 3, spread * 0.3, 1.2 + Math.random() * 1.6, 0.7 + Math.random() * 0.7, 4.5 + Math.random() * 3.5)
          if (Math.random() < 0.08) fx.emberFall(px, py + 0.3, pz, cx * 2, 1.5 + Math.random() * 2, cz * 2, surfaceAt(px, pz))
        }
      }
      if (r.band) {
        const u = (r.band.material as THREE.ShaderMaterial).uniforms
        u.uTime.value = time
        // (a glow behind the tongues, which are cards: plume-visuals.ts)
        u.uLevel.value = k * 0.55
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
    this.glow.fade(time, craterFade)
    this.flashGlow.fade(time, flashFade)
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
      l.color.setHex(j.color)
      l.intensity = j.power * lv * flicker(time, j.seed)
    }
  }

  /** Live counts (test hook). */
  info(): { rings: number; grass: number; lightsOn: number; arcs: ReturnType<ArcVisuals['info']> } {
    return { arcs: this.arcs.info(), rings: this.rings.length, grass: this.grass.length, lightsOn: this.lights.filter((l) => l.visible && l.intensity > 0).length }
  }
}
