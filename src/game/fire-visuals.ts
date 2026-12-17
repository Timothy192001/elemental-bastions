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
  FIRE, carryLevel, craterGlow, discPoint, flashLevel, flicker, grassFlames, perFrame, ringCount, ringFlame, ringRadius, scorchAlphaK, share,
  smoulderLevel, wispRoom, type FireTier,
} from './fire-fx.ts'
import { constructOn, lingerK, pillarHeight, remainsLife, tall } from './construct-look.ts'
import { HAZARDS, inMoat, surfaceAt } from './terrain.ts'
import { GroundDecals } from './ground-decals.ts'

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

/** Duel modes: fire standing where a big fire move landed (a flame band), tall round the hit, then burning low. */
interface Pillar {
  x: number
  z: number
  g: number
  r: number
  h: number
  t: number
  tall: number
  band: THREE.Mesh
}

/** Duel modes: a burn scar that keeps smouldering (a few thin wisps, now and then an ember). */
interface Smoulder {
  x: number
  z: number
  r: number
  t: number
  life: number
  wisp: number
  ember: number
}

/** Standing fire: up in `rise` s, tall for its time, down to `low` m over `sink` s, low for `lowFor` s, out over `out` s. */
const PILLAR = { rise: 0.15, sink: 0.6, low: 0.45, lowFor: 4, out: 0.6, most: { low: 2, medium: 4, high: 6 } as Record<FireTier, number> }
/** flame bands for the rings and the standing fire */
const BANDS = 8
/** the scorch cells' colours: blotch and ring plain dark (every mode, as before), then charred brown (duel modes) */
const SCORCH_TINTS = [[0, 0, 0, 1], [0, 0, 0, 1], [0.055, 0.042, 0.032, 1], [0.055, 0.042, 0.032, 1]] as const
/** a duel scar's embers start this far into the glow's cooling (a warm glow, not a fresh crater's blaze); a ring's
 *  (the Burst's 9.5 m, the pound's) further still: a whole ring at once must not read as a neon hoop on bright grass */
const EMBER_START = { blot: 0.35, ring: 0.55 }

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

// Scorch atlas: a burnt blotch (blasts) and a burnt ring (flame rings), then the same two again (cells 2 and 3:
// duel modes lay these in charred brown, not black, so a scar that stays reads as burnt ground on a bright field).
function scorchAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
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
  g.drawImage(c, 0, 0, 256, 128, 256, 0, 256, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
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
        // finer details (Tim, 13 Dec): the tongues sway and curl, a slow lean that runs up each flame
        float sway = (noise(vec2(vUv.x * 9.0 + uSeed, vUv.y * 1.3 - uTime * 1.1)) - 0.5) * 1.6 * vUv.y;
        p.x += sway;
        float n = noise(p) * 0.6 + noise(p * 2.3 + 7.0) * 0.3 + noise(p * 5.1 + 3.0) * 0.1;
        // tongue height: where the flame ends at this point round the ring
        float top = 0.35 + 0.65 * n;
        float y = vUv.y;
        float body = smoothstep(top, top - 0.35, y) * smoothstep(0.0, 0.08, y);
        // licks that tear off a tongue's tip and rise on their own above it
        vec2 lp = vec2(p.x * 1.7, vUv.y * 3.4 - uTime * 4.6);
        float lick = smoothstep(0.62, 0.8, noise(lp) * 0.7 + noise(lp * 2.7 + 5.0) * 0.3);
        lick *= smoothstep(top - 0.1, top + 0.05, y) * smoothstep(1.0, 0.7, y);
        float a = max(body, lick * 0.75) * uLevel;
        if (a < 0.01) discard;
        // colour by how close to the tongue's tip: hot core low down, dark red at the tips
        float h = clamp(y / max(top, 0.05), 0.0, 1.0);
        h = max(h, lick * 0.75);
        vec3 core = vec3(1.0, 0.92, 0.6);
        vec3 orange = vec3(1.0, 0.45, 0.08);
        vec3 red = vec3(0.55, 0.1, 0.03);
        vec3 col = h < 0.4 ? mix(core, orange, h / 0.4) : mix(orange, red, (h - 0.4) / 0.6);
        // the burning wisps inside a flame: brighter and darker streaks that rise with it
        float grain = noise(vec2(p.x * 3.0, p.y * 4.0 - uTime * 2.0));
        col *= 0.82 + 0.36 * grain;
        // a thin blue-white seat where the fire meets the ground
        col = mix(col, vec3(0.55, 0.7, 1.0), smoothstep(0.05, 0.0, y) * 0.5);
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
  private readonly flashGlow: GroundDecals
  private readonly rings: Ring[] = []
  private readonly bands: THREE.Mesh[] = []
  private readonly grass: GrassFire[] = []
  private readonly pillars: Pillar[] = []
  private readonly smoulders: Smoulder[] = []
  /** birth times of the live smoulder wisps (a ring of FIRE.smoulder.wisps) */
  private readonly wispBorn = new Float32Array(FIRE.smoulder.wisps).fill(-1000)
  private wispNext = 0
  /** the scorch / ember stretch this frame (duel modes, construct-look.ts) */
  private scorchK = 1
  private emberTime: number = FIRE.meteor.craterGlow
  private readonly scorchFade = (age: number): number => scorchAlphaK(age, this.scorchK)
  private readonly glowFade = (age: number): number => craterGlow(age, this.emberTime)
  private readonly lights: THREE.PointLight[] = []
  private readonly jobs: (LightJob | null)[] = []
  private readonly heatList: HeatSource[] = []
  private readonly carried: HeatSource[] = []
  private carriedN = 0
  /** Counts for the test hook. */
  readonly made = { scorch: 0, rings: 0, flashes: 0, grass: 0, pillars: 0, smoulders: 0, wisps: 0, embers: 0 }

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
    this.scorch = new GroundDecals(scene, FIRE.scorch.max, atlas, { strength: 0.55, key: 'eb-scorch', cells: 4, tints: SCORCH_TINTS })
    this.glow = new GroundDecals(scene, FIRE.glowMax, atlas, { glow: true, strength: 1.6, key: 'eb-scorch-glow', cells: 4 })
    // Step 62: on Low (no lights) a flash lays a short warm glow on the ground instead (built on every tier, so
    // nothing compiles when the tier changes)
    this.flashGlow = new GroundDecals(scene, 6, atlas, { glow: true, strength: 0.9, key: 'eb-flash-glow', cells: 4 })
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
    for (let i = 0; i < BANDS; i++) {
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
    this.glow.setTier(tier)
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
    this.rings.length = 0
    for (const b of this.bands) b.visible = false
    this.grass.length = 0
    for (const p of this.pillars) p.band.visible = false
    this.pillars.length = 0
    this.smoulders.length = 0
    this.wispBorn.fill(-1000)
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

  /** A flash of firelight at a point (the strongest idle or fading slot is taken). */
  flash(x: number, y: number, z: number, power: number = FIRE.light.flash, reach: number = FIRE.light.reach): void {
    const n = FIRE.lights[this.tier]
    if (n === 0) {
      const g = surfaceAt(x, z)
      if (y - g < FIRE.lowGlow.near) {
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
    return j.flash > 0 ? flashLevel(j.t, j.flash) : carryLevel(j.t, j.held)
  }

  // ---------------- marks ----------------

  /** A burnt patch `r` m across on the ground (not in water or on lava); grass round it catches. */
  scorchAt(x: number, z: number, r: number, ring = false): void {
    if (!this.open(x, z)) return
    if (this.scorch.add(x, z, r * 2, (ring ? 1 : 0) + this.charred(), this.time) < 0) return
    this.made.scorch++
    this.burnAfter(x, z, r, ring)
  }

  /** A long burnt track `width` m across and `len` m long along `yaw` (three.js rotation.y; a wheel's path, a wall's
   *  foot, a bolt's fork, a dash). One mark instead of a row of blotches. */
  scorchLine(x: number, z: number, width: number, len: number, yaw: number): void {
    if (!this.open(x, z)) return
    if (this.scorch.add(x, z, width, this.charred(), this.time, len, yaw) < 0) return
    this.made.scorch++
    this.burnAfter(x, z, Math.min(width, len) * 0.5, false)
  }

  /** Duel modes lay the charred-brown cells (2, 3); every other mode the plain dark ones, exactly as before. */
  private charred(): number {
    return constructOn() ? 2 : 0
  }

  /** What a fresh scar does next: grass catches; in duel modes a big one glows with embers and smoulders. */
  private burnAfter(x: number, z: number, r: number, ring: boolean): void {
    const flames = grassFlames(ring ? r * 0.6 : r, this.isGrass(x, z), this.tier)
    if (flames > 0) {
      // duel modes: the same flames spread over a longer burn (construct-look.ts lingerK('burn'))
      const time = FIRE.grassBurn.time * lingerK('burn')
      if (this.grass.length >= FIRE.grassBurn.most) this.grass.shift()
      this.grass.push({ x, z, r, t: 0, carry: 0, rate: flames / time * 3 })
      this.made.grass++
    }
    if (!constructOn() || r < FIRE.smoulder.minR) return
    // embers glowing in the scar's middle, cooling over about 11 s (the crater glow's curve)
    this.glow.add(x, z, ring ? r * 2 : Math.min(r * 1.2, 3.2), ring ? 1 : 0, this.time - this.emberTime * (ring ? EMBER_START.ring : EMBER_START.blot))
    const life = remainsLife('smoulder')
    if (!(life > 0)) return
    if (this.smoulders.length >= FIRE.smoulder.scars[this.tier]) this.smoulders.shift()
    this.smoulders.push({ x, z, r, t: 0, life: life * (0.8 + Math.random() * 0.4), wisp: Math.random() * FIRE.smoulder.every, ember: Math.random() * FIRE.smoulder.ember })
    this.made.smoulders++
  }

  /**
   * Duel modes: fire standing where a big fire move landed (Lightning's strike, the Fire Wheel's end, a Meteor or
   * Fireball, the ground pound). A flame band `pillarHeight(size)` m tall (2-3 fighters) inside the blast column,
   * up in 0.15 s; tall only round the hit (it does not burn: construct-look.ts remainsLife('pillar')), then low
   * flames over its scar for 4 s. Nothing in other modes, or when the band pool or the tier's share is busy.
   */
  pillar(x: number, z: number, size: number): void {
    const h = pillarHeight(size)
    if (!(h > 0) || !this.open(x, z)) return
    if (this.pillars.length >= PILLAR.most[this.tier]) return
    const band = this.freeBand()
    if (!band) return
    band.visible = true
    ;(band.material as THREE.ShaderMaterial).uniforms.uSeed.value = Math.random() * 100
    this.pillars.push({ x, z, g: surfaceAt(x, z), r: 0.5 + 0.4 * Math.min(size, 2.2), h, t: 0, tall: remainsLife('pillar'), band })
    this.made.pillars++
  }

  private freeBand(): THREE.Mesh | null {
    return this.bands.find((b) => !b.visible && !this.rings.some((r) => r.band === b) && !this.pillars.some((p) => p.band === b)) ?? null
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
      time: kind === 'ground' && constructOn() ? spec.time * 0.6 : spec.time,
      // duel modes: the band stands twice as tall (construct-look.ts) and a ground ring reaches its edge in 0.33 s, closer
      // to the moment its hit lands (the hit is at the cast)
      height: spec.height * tall('flamering'),
      t: 0,
      acc: 0,
      // the spin's flames reach the grass round you; the ground ring burns where it ends
      scorchAt: kind === 'spin' ? 0.75 : 0.95,
      scorched: false,
      ground,
      onGround: kind === 'ground',
      band: this.freeBand(),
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
    this.updatePillars(dt, time)
    this.updateSmoulders(dt)
    // grass catching: small flames for a moment, then a little smoke (duel modes: a longer, lower burn)
    const burnTime = FIRE.grassBurn.time * lingerK('burn')
    for (let i = this.grass.length - 1; i >= 0; i--) {
      const g = this.grass[i]
      g.t += dt
      const left = 1 - g.t / burnTime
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
    // duel modes: scars stay x6.5 (full 32 s, gone at 52 s), embers glow about 11 s (construct-look.ts)
    this.scorchK = lingerK('scorch')
    this.emberTime = FIRE.meteor.craterGlow * lingerK('ember')
    this.scorch.fade(time, this.scorchFade)
    this.glow.fade(time, this.glowFade)
    this.flashGlow.fade(time, (age) => flashLevel(age, FIRE.lowGlow.time))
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

  private updatePillars(dt: number, time: number): void {
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i]
      p.t += dt
      const P = PILLAR
      const t = p.t
      const end = P.rise + p.tall + P.sink + P.lowFor + P.out
      if (t >= end) {
        p.band.visible = false
        this.pillars.splice(i, 1)
        continue
      }
      // height: up fast, tall round the hit, down to a low burn, then out
      let h: number
      let lv = 1
      if (t < P.rise) h = p.h * (0.25 + 0.75 * (t / P.rise))
      else if (t < P.rise + p.tall) h = p.h
      else if (t < P.rise + p.tall + P.sink) {
        const u = (t - P.rise - p.tall) / P.sink
        h = p.h + (P.low - p.h) * (1 - (1 - u) * (1 - u))
      } else {
        h = P.low
        lv = Math.min(0.6, (end - t) / P.out)
      }
      // a little under full: additive flame on a bright field must not burn out to white
      lv *= 0.82
      const u = p.band.material as THREE.ShaderMaterial
      u.uniforms.uTime.value = time
      u.uniforms.uLevel.value = lv
      p.band.position.set(p.x, p.g - 0.1, p.z)
      const rr = h > 1 ? p.r : p.r * 1.4
      p.band.scale.set(rr, h, rr)
      // a few tongues tearing off the top while it stands tall
      if (h > 1.5 && Math.random() < dt * 14) {
        const a = Math.random() * Math.PI * 2
        this.fx.flame(p.x + Math.cos(a) * p.r * 0.7, p.g + h * 0.8, p.z + Math.sin(a) * p.r * 0.7, Math.cos(a) * 0.4, 2 + Math.random() * 2, Math.sin(a) * 0.4, 0.35, 14 + Math.random() * 8)
      }
    }
  }

  private updateSmoulders(dt: number): void {
    if (this.smoulders.length === 0) return
    const S = FIRE.smoulder
    let own = 0
    for (let i = 0; i < this.wispBorn.length; i++) if (this.time - this.wispBorn[i] < S.life) own++
    for (let i = this.smoulders.length - 1; i >= 0; i--) {
      const m = this.smoulders[i]
      m.t += dt
      const lv = smoulderLevel(m.t, m.life)
      if (lv <= 0) {
        this.smoulders.splice(i, 1)
        continue
      }
      m.wisp -= dt * lv
      if (m.wisp <= 0) {
        m.wisp += S.every * (0.7 + Math.random() * 0.6)
        if (wispRoom(own, this.smoke.live)) {
          const [ox, oz] = discPoint(m.r * 0.7, Math.random(), Math.random())
          const px = m.x + ox
          const pz = m.z + oz
          // thin pale-grey smoke, rising slowly and leaning a little with the breeze
          this.smoke.smoke(px, surfaceAt(px, pz) + 0.15, pz, 0.25 + Math.random() * 0.2, 0.45 + Math.random() * 0.3, 0.1 + Math.random() * 0.2,
            S.life, S.size[0] + Math.random() * (S.size[1] - S.size[0]), 0.62)
          this.wispBorn[this.wispNext] = this.time
          this.wispNext = (this.wispNext + 1) % this.wispBorn.length
          own++
          this.made.wisps++
        }
      }
      if (m.t < S.emberFor) {
        m.ember -= dt
        if (m.ember <= 0) {
          m.ember += S.ember * (0.6 + Math.random() * 0.8)
          const [ox, oz] = discPoint(m.r * 0.6, Math.random(), Math.random())
          const g = surfaceAt(m.x + ox, m.z + oz)
          this.fx.emberFall(m.x + ox, g + 0.1, m.z + oz, (Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6, g)
          this.made.embers++
        }
      }
    }
  }

  /** Live counts (test hook). */
  info(): { rings: number; grass: number; lightsOn: number; pillars: number; smoulders: number; scorch: number; emberMarks: number } {
    return {
      rings: this.rings.length, grass: this.grass.length, lightsOn: this.lights.filter((l) => l.visible && l.intensity > 0).length,
      pillars: this.pillars.length, smoulders: this.smoulders.length, scorch: this.scorch.showing(), emberMarks: this.glow.showing(),
    }
  }
}
