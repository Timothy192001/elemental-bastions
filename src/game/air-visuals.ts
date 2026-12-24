// Air effects in the world (MASTER_PLAN 6.4). Air is mostly invisible: it shows through what it moves.
// This draws the faint white streak behind the blade on the fast cuts, the spiral of leaves round a rising
// cut, keeps the air ripples (bent picture, drawn by the post pass) and the rolling grass waves, and makes
// the nearly invisible shot shapes. The numbers are in air-fx.ts; game.ts says when.
//
// Particles (leaves, dust, grass bits) go to the normal-blend FxBus `bus`.
import { powerCount } from './move-power.ts'
import * as THREE from 'three'
import { VfxPool } from './vfx-pool.ts'
import type { FxBus } from './fx.ts'
import { AIR, lowRipple, rippleAt, share, shareOf, spiralPoint, streakAlpha, streakOnTier, type AirTier } from './air-fx.ts'
import { surfaceAt } from './terrain.ts'
import { ShockRings } from './shock-rings.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import { WIND_LINES, coilPoint, gustPoint, lineAlpha, lineTaper, trimTrail, wingStrength, wingSwirl } from './wind-lines.ts'

export interface AirRipple {
  x: number
  y: number
  z: number
  /** radius (m) */
  r: number
  /** strength 0..1 */
  k: number
}

interface Ring {
  x: number
  y: number
  z: number
  r0: number
  r1: number
  time: number
  t: number
  k: number
}

interface Spiral {
  x: number
  z: number
  g: number
  t: number
  carry: number
}

interface StreakPoint {
  bx: number
  by: number
  bz: number
  tx: number
  ty: number
  tz: number
  t: number
  k: number
}

/** One wind line: the trail its head left (newest first, x y z per point), how old it is, how it moves. */
interface WindLine {
  pts: number[]
  age: number
  /** seconds since the last kept point */
  since: number
  /** seconds it moves before fading (Infinity while its shot still flies) */
  time: number
  life: number
  k: number
  /** a shot's coil (`shot` set) or a gust's sweep */
  shot: ShotTrack | null
  /** a glider's stream: 0 / 1 off the left / right hand, 2 on: a current under the body; -1 none */
  wing: number
  phase: number
  gx: number
  gy: number
  gz: number
  gi: number
  gn: number
}

/** A shot in flight, followed from frame to frame by where its pocket was. */
interface ShotTrack {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  r: number
  seen: boolean
  lines: WindLine[]
}

const LEAF_COLORS = [0xb8481c, 0xd88a2a, 0xc9a24e, 0x8a3a18, 0x6f7a2a]
const GRASS_COLORS = [0x6f8a3a, 0x86a04a, 0x5a7430]

export class AirVisuals {
  private tier: AirTier = 'medium'
  private time = 0
  /** the rings that run out from a blow (fire and lightning use them too) */
  readonly shocks: ShockRings
  private readonly rings: Ring[] = []
  private readonly moving: AirRipple[] = []
  private readonly spirals: Spiral[] = []
  // the blade streak: a thin strip between a point part way down the blade and the tip
  private readonly streak: THREE.Mesh
  private readonly points: StreakPoint[] = []
  private readonly sPos: THREE.BufferAttribute
  private readonly sAlpha: THREE.BufferAttribute
  private readonly out: AirRipple[] = []
  /** Counts for the test hook. */
  readonly made = { streaks: 0, ripples: 0, waves: 0, leaves: 0, bits: 0, dust: 0, spirals: 0, lowRings: 0, windLines: 0 }
  // wind lines (wind-lines.ts): every line one camera-facing ribbon in one mesh
  private readonly head: [number, number, number] = [0, 0, 0]
  private readonly lines = new VfxPool<WindLine>(WIND_LINES.max.high, () => ({
    pts: new Array<number>(WIND_LINES.points * 3), age: 0, since: 0, time: 0, life: 0, k: 0,
    shot: null, wing: -1, phase: 0, gx: 0, gy: 0, gz: 0, gi: 0, gn: 1,
  }))
  private readonly shots: ShotTrack[] = []
  // the glider's streams, and where they come from now
  private readonly wings: WindLine[] = []
  private readonly wingAt = { on: false, l: new THREE.Vector3(), r: new THREE.Vector3(), at: new THREE.Vector3(), dx: 0, dz: 1, k: 0 }
  private readonly wind: THREE.Mesh
  private readonly wPos: THREE.BufferAttribute
  private readonly wTan: THREE.BufferAttribute
  private readonly wLook: THREE.BufferAttribute

  constructor(
    scene: THREE.Scene,
    private readonly bus: FxBus,
    // grass flattened in a ring rolling out from (x, z)
    private readonly waveGrass: (x: number, z: number, strength: number) => void,
  ) {
    this.shocks = new ShockRings(scene)
    const n = AIR.streak.samples
    const geo = new THREE.BufferGeometry()
    this.sPos = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3)
    this.sAlpha = new THREE.BufferAttribute(new Float32Array(n * 2), 1)
    this.sPos.setUsage(THREE.DynamicDrawUsage)
    this.sAlpha.setUsage(THREE.DynamicDrawUsage)
    const idx: number[] = []
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    const edge = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) edge[i * 2 + 1] = 1
    geo.setAttribute('position', this.sPos)
    geo.setAttribute('aAlpha', this.sAlpha)
    geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1))
    geo.setIndex(idx)
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aEdge;
        varying float vA;
        varying float vE;
        void main() {
          vA = aAlpha;
          vE = aEdge;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vE;
        void main() {
          // brightest along the line the tip drew, soft toward the inner edge
          float edge = smoothstep(0.78, 0.98, vE);
          float echo = 1.0 - smoothstep(0.0, 0.09, abs(vE - 0.51));
          float a = vA * (0.24 * vE + 0.54 * edge + 0.25 * echo);
          gl_FragColor = vec4(mix(vec3(0.22, 0.81, 0.92), vec3(1.0), edge), a);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
    this.streak = new THREE.Mesh(geo, mat)
    this.streak.frustumCulled = false
    this.streak.visible = false
    this.streak.renderOrder = 5
    scene.add(this.streak)

    // wind lines: per line `points` pairs of vertices; the vertex shader turns each pair to face the camera
    const most = WIND_LINES.max.high
    const np = WIND_LINES.points
    const wg = new THREE.BufferGeometry()
    this.wPos = new THREE.BufferAttribute(new Float32Array(most * np * 2 * 3), 3)
    this.wTan = new THREE.BufferAttribute(new Float32Array(most * np * 2 * 3), 3)
    // x: side (-1 / 1) times half width, y: brightness
    this.wLook = new THREE.BufferAttribute(new Float32Array(most * np * 2 * 2), 2)
    for (const a of [this.wPos, this.wTan, this.wLook]) a.setUsage(THREE.DynamicDrawUsage)
    const wi: number[] = []
    for (let l = 0; l < most; l++) {
      for (let i = 0; i < np - 1; i++) {
        const a = (l * np + i) * 2
        wi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    wg.setAttribute('position', this.wPos)
    wg.setAttribute('aTan', this.wTan)
    wg.setAttribute('aLook', this.wLook)
    wg.setIndex(wi)
    wg.setDrawRange(0, 0)
    const wm = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aTan;
        attribute vec2 aLook;
        varying float vA;
        varying float vS;
        varying vec3 vW;
        void main() {
          vec3 p = position;
          vW = position;
          vec3 v = normalize(cameraPosition - p);
          vec3 s = cross(aTan, v);
          float l = length(s);
          s = l > 1e-4 ? s / l : vec3(0.0, 1.0, 0.0);
          // never thinner than about a pixel and a half far off, so a line stays a line
          float w = abs(aLook.x) * max(1.0, distance(cameraPosition, p) * 0.012);
          p += s * sign(aLook.x) * w;
          vA = aLook.y;
          vS = sign(aLook.x);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      uniforms: { uNoise: noiseUniform(), uTime: SHOT_TIME },
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying float vA;
        varying float vS;
        varying vec3 vW;
        ${FLOW_GLSL}
        void main() {
          // a ribbon of moving air: torn into streaks along its length, thin at both edges, never white for its whole width
          // (held in: at a sliver's edge multisampling reads these past their ends, and one such pixel blooms into a square)
          float c = clamp(1.0 - vS * vS, 0.0, 1.0);
          float n = ebNoise(vec2(vS * 0.16 + vW.y * 0.05, (vW.x + vW.z) * 0.045 - uTime * 0.35)).r;
          float m = ebNoise(vec2(vS * 0.4 - vW.y * 0.09, (vW.x - vW.z) * 0.07 + uTime * 0.5)).g;
          float d = smoothstep(0.34, 0.85, n * 0.6 + m * 0.5);
          float strand = 1.0 - smoothstep(0.0, 0.115, abs(vS - 0.48 * (m - n)));
          float a = clamp(vA, 0.0, 1.0) * c * c * (0.08 + 0.42 * d + 0.29 * strand);
          if (a < 0.006) discard;
          gl_FragColor = vec4(ebWind(d) * a, a * 0.8);
        }`,
      side: THREE.DoubleSide,
      ...OVER_AND_GLOW,
    })
    this.wind = new THREE.Mesh(wg, wm)
    this.wind.frustumCulled = false
    this.wind.visible = false
    this.wind.renderOrder = 5
    scene.add(this.wind)
  }

  setTier(tier: AirTier): void {
    this.tier = tier
  }

  /** How many of a burst to draw on this tier (`what`: Low keeps the dust and grass bits, Step 61). Tim, 13 Dec: every
   *  air move draws more (move-power.ts). */
  count(n: number, what?: 'dust' | 'bits' | 'leaves'): number {
    const k = powerCount('air', n)
    return what ? shareOf(k, this.tier, what) : share(k, this.tier)
  }

  clear(): void {
    this.rings.length = 0
    this.moving.length = 0
    this.spirals.length = 0
    this.points.length = 0
    this.streak.visible = false
    this.lines.length = 0
    this.shots.length = 0
    this.wings.length = 0
    this.wingAt.on = false
    this.wind.visible = false
    this.shocks.clear()
  }

  // ---------------- streak ----------------

  /** One more point of the blade's streak (blade base and tip in the world), at strength `k`. */
  streakPoint(base: THREE.Vector3, tip: THREE.Vector3, k: number): void {
    k = streakOnTier(k, this.tier)
    const p = { bx: tip.x + (base.x - tip.x) * 0.35, by: tip.y + (base.y - tip.y) * 0.35, bz: tip.z + (base.z - tip.z) * 0.35, tx: tip.x, ty: tip.y, tz: tip.z, t: this.time, k }
    this.points.unshift(p)
    if (this.points.length > AIR.streak.samples) this.points.length = AIR.streak.samples
    this.made.streaks++
  }

  // ---------------- ripples (bent picture) ----------------

  /** A ripple ring growing out from (x, y, z). */
  ripple(x: number, y: number, z: number, kind: 'blast' | 'slam' | 'gust', k = 1): void {
    const r = AIR.ripple[kind]
    this.rings.push({ x, y, z, r0: r.r0, r1: r.r1, time: r.time, t: 0, k })
    if (this.rings.length > 6) this.rings.shift()
    this.made.ripples++
    this.gustLines(x, y, z, k)
    // Low has no ripple pass: the same push shows as a ring of dust and a stronger grass wave (Step 61)
    const g = surfaceAt(x, z)
    const low = lowRipple(kind, this.tier, y - g)
    if (low) {
      const n = Math.round(low.dust * Math.min(1.5, k))
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.4
        const sp = low.speed * (0.8 + Math.random() * 0.4)
        this.dust(x + Math.sin(a) * r.r0, z + Math.cos(a) * r.r0, Math.sin(a) * sp, Math.cos(a) * sp, 1.2)
      }
      this.wave(x, z, low.wave * Math.min(1, k))
      this.made.lowRings++
    }
  }

  /** A moving pocket of air this frame (a shot in flight): call each frame it lives. */
  pocket(x: number, y: number, z: number, r: number, k: number): void {
    this.moving.push({ x, y, z, r, k })
  }

  /** The strongest ripples this frame for the post pass (at most AIR.ripple.slots). */
  ripples(): readonly AirRipple[] {
    const out = this.out
    out.length = 0
    for (const m of this.moving) out.push(m)
    for (const g of this.rings) {
      const a = rippleAt(g.t, g.r0, g.r1, g.time)
      if (a.k > 0) out.push({ x: g.x, y: g.y, z: g.z, r: a.r, k: a.k * g.k })
    }
    out.sort((a, b) => b.k - a.k)
    if (out.length > AIR.ripple.slots) out.length = AIR.ripple.slots
    return out
  }

  // ---------------- grass, leaves, dust ----------------

  /** Grass flattened in a ring rolling out from (x, z). */
  wave(x: number, z: number, strength = 1): void {
    this.waveGrass(x, z, strength)
    this.made.waves++
  }

  /** A leaf blown along (it flutters down). */
  leaf(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    this.bus.leafFall(x, y, z, vx, vy, vz, surfaceAt(x, z), LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)])
    this.made.leaves++
  }

  /** A bit of cut grass thrown up. */
  bit(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    this.bus.grit(x, y, z, vx, vy, vz, surfaceAt(x, z), GRASS_COLORS[Math.floor(Math.random() * GRASS_COLORS.length)])
    this.made.bits++
  }

  /** Dust swept along the ground. */
  dust(x: number, z: number, vx: number, vz: number, size = 1): void {
    const g = surfaceAt(x, z)
    this.bus.dust(x, g + 0.15 + Math.random() * 0.3, z, vx, 0.3 + Math.random() * 0.6, vz, 0.9 + Math.random() * 0.7, (18 + Math.random() * 14) * size, 0xb8ab94, g)
    this.made.dust++
  }

  /** A ring of dust, leaves and grass bits blown out from (x, z). */
  burst(x: number, z: number, speed: number, dust: number, leaves: number, bits: number): void {
    const g = surfaceAt(x, z)
    for (let i = 0; i < this.count(dust, 'dust'); i++) {
      const a = Math.random() * Math.PI * 2
      const s = speed * (0.7 + Math.random() * 0.6)
      this.dust(x + Math.sin(a) * 0.4, z + Math.cos(a) * 0.4, Math.sin(a) * s, Math.cos(a) * s, 1.1)
    }
    for (let i = 0; i < this.count(leaves, 'leaves'); i++) {
      const a = Math.random() * Math.PI * 2
      const s = speed * (0.5 + Math.random() * 0.6)
      this.leaf(x + Math.sin(a) * 0.5, g + 0.3, z + Math.cos(a) * 0.5, Math.sin(a) * s, 2 + Math.random() * 3, Math.cos(a) * s)
    }
    for (let i = 0; i < this.count(bits, 'bits'); i++) {
      const a = Math.random() * Math.PI * 2
      const s = speed * (0.3 + Math.random() * 0.5)
      this.bit(x + Math.sin(a) * 0.6, g + 0.1, z + Math.cos(a) * 0.6, Math.sin(a) * s, 2 + Math.random() * 3, Math.cos(a) * s)
    }
  }

  /** The rising cut's spiral of leaves round (x, z). */
  spiral(x: number, z: number): void {
    this.spirals.push({ x, z, g: surfaceAt(x, z), t: 0, carry: 0 })
    if (this.spirals.length > 2) this.spirals.shift()
    this.made.spirals++
  }

  // ---------------- every frame ----------------

  update(dt: number, time: number): void {
    this.time = time
    // last frame's pockets steer the shots' wind lines, then are set again each frame by their shots
    this.followShots()
    this.moving.length = 0
    this.updateLines(dt)
    SHOT_TIME.value = (SHOT_TIME.value + dt) % 600
    this.shocks.update(dt)
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].t += dt
      if (this.rings[i].t >= this.rings[i].time) this.rings.splice(i, 1)
    }
    this.updateSpirals(dt)
    this.updateStreak()
  }

  private updateSpirals(dt: number): void {
    const n = AIR.spiral.leaves
    for (let i = this.spirals.length - 1; i >= 0; i--) {
      const s = this.spirals[i]
      s.t += dt
      if (s.t >= AIR.spiral.time) {
        this.spirals.splice(i, 1)
        continue
      }
      // leaves let go along the spiral as it climbs, each moving on round it
      const want = (this.count(n) * dt) / AIR.spiral.time + s.carry
      const k = Math.floor(want)
      s.carry = want - k
      for (let j = 0; j < k; j++) {
        const idx = Math.floor(Math.random() * n)
        const p = spiralPoint(s.t, idx, n)
        const x = s.x + Math.sin(p.angle) * p.r
        const z = s.z + Math.cos(p.angle) * p.r
        const sp = (AIR.spiral.turns * Math.PI * 2 * p.r) / AIR.spiral.time
        this.leaf(x, s.g + 0.2 + p.y, z, Math.cos(p.angle) * sp, 2.5, -Math.sin(p.angle) * sp)
      }
    }
  }

  private updateStreak(): void {
    const list = this.points
    while (list.length > 0 && streakAlpha(this.time - list[list.length - 1].t) <= 0) list.pop()
    if (list.length < 2) {
      this.streak.visible = false
      return
    }
    this.streak.visible = true
    const n = AIR.streak.samples
    for (let i = 0; i < n; i++) {
      const p = list[Math.min(i, list.length - 1)]
      const a = i < list.length ? streakAlpha(this.time - p.t) * p.k : 0
      this.sPos.setXYZ(i * 2, p.bx, p.by, p.bz)
      this.sPos.setXYZ(i * 2 + 1, p.tx, p.ty, p.tz)
      this.sAlpha.setX(i * 2, a * 0.3)
      this.sAlpha.setX(i * 2 + 1, a)
    }
    this.sPos.needsUpdate = true
    this.sAlpha.needsUpdate = true
    this.streak.geometry.computeBoundingSphere()
  }

  // ---------------- wind lines ----------------

  private room(): boolean {
    return this.lines.length < WIND_LINES.max[this.tier]
  }

  private newLine(x: number, y: number, z: number, k: number, time: number, life: number): WindLine {
    const l = this.lines.acquire()
    l.pts.length = 3
    l.pts[0] = x
    l.pts[1] = y
    l.pts[2] = z
    l.age = l.since = l.phase = 0
    l.time = time
    l.life = life
    l.k = k
    l.shot = null
    l.wing = -1
    this.made.windLines++
    return l
  }

  /**
   * Somebody lies on the wind (glide-pose.ts): their hands, the middle of the body, the way they fly (x, z) at `speed` m/s
   * and how much of them is gliding (0..1). Call it each frame; `glideEnd` lets the streams go.
   */
  glide(l: THREE.Vector3, r: THREE.Vector3, at: THREE.Vector3, dx: number, dz: number, speed: number, k: number): void {
    const w = this.wingAt
    w.on = true
    w.l.copy(l)
    w.r.copy(r)
    w.at.copy(at)
    w.dx = dx
    w.dz = dz
    w.k = wingStrength(speed) * k
    const W = WIND_LINES.wing
    for (let i = this.wings.length; i < W.swirls + 2 && this.room(); i++) {
      const [x, y, z] = this.wingHead(i, 0)
      const line = this.newLine(x, y, z, 0, Infinity, W.life)
      line.wing = i
      this.wings.push(line)
    }
  }

  glideEnd(): void {
    if (!this.wingAt.on) return
    this.wingAt.on = false
    // they stop where they are and fade
    for (const l of this.wings) l.time = l.age
    this.wings.length = 0
  }

  private wingHead(i: number, t: number): [number, number, number] {
    const { l, r, at, dx, dz } = this.wingAt
    const h = i === 0 ? l : r
    if (i >= 2) return wingSwirl(at.x, at.y, at.z, dx, dz, i - 2, t, this.head)
    return h.toArray(this.head)
  }

  /** A gust's ring of lines sweeping out and curling over from (x, y, z). */
  private gustLines(x: number, y: number, z: number, k: number): void {
    const G = WIND_LINES.gust
    const n = Math.max(3, Math.round(G.lines * Math.min(1, k)))
    const turn = Math.random()
    for (let i = 0; i < n && this.room(); i++) {
      const gi = i + turn
      const [hx, hy, hz] = gustPoint(x, y, z, gi, n, 0, k, this.head)
      const l = this.newLine(hx, hy, hz, Math.min(1, 0.5 + k * 0.5), G.time, G.life)
      l.gx = x; l.gy = y; l.gz = z; l.gi = gi; l.gn = n
      l.phase = k
    }
  }

  /** Match this frame's pockets to the shots followed last frame; new shots get their coil of lines. */
  private followShots(): void {
    for (const s of this.shots) s.seen = false
    for (const m of this.moving) {
      let best: ShotTrack | null = null
      let bd: number = WIND_LINES.match
      for (const s of this.shots) {
        if (s.seen) continue
        const d = Math.hypot(m.x - s.x, m.y - s.y, m.z - s.z)
        if (d < bd) { bd = d; best = s }
      }
      if (best) {
        const dx = m.x - best.x, dy = m.y - best.y, dz = m.z - best.z
        const d = Math.hypot(dx, dy, dz)
        if (d > 0.02) {
          // ease the heading so a jittery pocket does not flick the coil round
          best.dx += (dx / d - best.dx) * 0.5
          best.dy += (dy / d - best.dy) * 0.5
          best.dz += (dz / d - best.dz) * 0.5
          const n = Math.hypot(best.dx, best.dy, best.dz) || 1
          best.dx /= n; best.dy /= n; best.dz /= n
        }
        best.x = m.x; best.y = m.y; best.z = m.z; best.r = m.r
        best.seen = true
        continue
      }
      // a new shot (a still pocket, like a twister's, coils round the upright)
      const s: ShotTrack = { x: m.x, y: m.y, z: m.z, dx: 0, dy: 1, dz: 0, r: m.r, seen: true, lines: [] }
      const S = WIND_LINES.shot
      for (let i = 0; i < S.lines && this.room(); i++) {
        const phase = i / S.lines + Math.random() * 0.1
        const [hx, hy, hz] = coilPoint(s.x, s.y, s.z, s.dx, s.dy, s.dz, s.r * S.radius, phase, 0, this.head)
        const l = this.newLine(hx, hy, hz, Math.min(1, m.k + 0.4), Infinity, S.life)
        l.shot = s
        l.phase = phase
        s.lines.push(l)
      }
      this.shots.push(s)
    }
    // a shot not seen this frame has landed or gone: its lines stop and fade
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]
      if (s.seen) continue
      for (const l of s.lines) {
        l.time = l.age
        l.shot = null
      }
      this.shots.splice(i, 1)
    }
  }

  private updateLines(dt: number): void {
    const np = WIND_LINES.points
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines.slots[i]
      l.age += dt
      if (lineAlpha(l.age, l.time, l.life) <= 0 && l.age > l.time) {
        this.lines.release(i)
        continue
      }
      if (l.age > l.time) continue // fading where it stopped
      let h: [number, number, number]
      if (l.shot) {
        const s = l.shot
        h = coilPoint(s.x, s.y, s.z, s.dx, s.dy, s.dz, s.r * WIND_LINES.shot.radius, l.phase, l.age, this.head)
      } else if (l.wing >= 0) {
        h = this.wingHead(l.wing, l.age)
        l.k = this.wingAt.k * (l.wing < 2 ? WIND_LINES.wing.tip : WIND_LINES.wing.swirl)
      } else {
        h = gustPoint(l.gx, l.gy, l.gz, l.gi, l.gn, l.age, l.phase, this.head)
      }
      // the head always sits where it is now; a new point is kept every `step` s
      l.since += dt
      if (l.since >= WIND_LINES.step) {
        l.since = 0
        l.pts.length = Math.min(np * 3, l.pts.length + 3)
        l.pts.copyWithin(3, 0, l.pts.length - 3)
      }
      l.pts[0] = h[0]
      l.pts[1] = h[1]
      l.pts[2] = h[2]
      trimTrail(l.pts, l.shot ? WIND_LINES.shot.length : l.wing >= 0 ? WIND_LINES.wing.length : WIND_LINES.gust.length)
    }
    this.drawLines()
  }

  private drawLines(): void {
    const np = WIND_LINES.points
    const pos = this.wPos.array as Float32Array
    const tan = this.wTan.array as Float32Array
    const look = this.wLook.array as Float32Array
    let used = 0
    for (let line = 0; line < this.lines.length; line++) {
      const l = this.lines.slots[line]
      const n = l.pts.length / 3
      if (n < 2) continue
      const a = lineAlpha(l.age, l.time, l.life) * l.k * WIND_LINES.alpha
      if (a <= 0.003) continue
      const base = used * np
      for (let i = 0; i < np; i++) {
        // past the trail's end the last point repeats with nothing drawn
        const j = Math.min(i, n - 1)
        const p = j * 3
        const q = Math.min(j + 1, n - 1) * 3
        const o = Math.max(j - 1, 0) * 3
        const x = l.pts[p], y = l.pts[p + 1], z = l.pts[p + 2]
        let tx = l.pts[o] - l.pts[q], ty = l.pts[o + 1] - l.pts[q + 1], tz = l.pts[o + 2] - l.pts[q + 2]
        const tl = Math.hypot(tx, ty, tz) || 1
        tx /= tl; ty /= tl; tz /= tl
        const w = i < n ? WIND_LINES.width * 0.5 * (l.wing >= 0 ? WIND_LINES.wing.width : 1) * Math.max(0.15, lineTaper(i / (n - 1))) : 0
        const b = i < n ? a * lineTaper(i / (n - 1)) : 0
        for (let e = 0; e < 2; e++) {
          const v = (base + i) * 2 + e
          pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z
          tan[v * 3] = tx; tan[v * 3 + 1] = ty; tan[v * 3 + 2] = tz
          look[v * 2] = e === 0 ? -Math.max(w, 1e-4) : Math.max(w, 1e-4)
          look[v * 2 + 1] = b
        }
      }
      used++
    }
    this.wind.visible = used > 0
    if (!used) return
    this.wind.geometry.setDrawRange(0, used * (np - 1) * 6)
    this.wPos.needsUpdate = true
    this.wTan.needsUpdate = true
    this.wLook.needsUpdate = true
  }

  /** Live counts (test hook). */
  info(): { rings: number; pockets: number; spirals: number; streak: number; windLines: number } {
    return { rings: this.rings.length, pockets: this.moving.length, spirals: this.spirals.length, streak: this.points.length, windLines: this.lines.length }
  }
}

/**
 * The air shots' shapes: the blast a ball of wind with bands and hard white lines wound round it, clear between; the
 * wind blade a crisp white edge dragging a thin sheet of air. `r` is the shot's hit radius. One program, one clock
 * (`AirVisuals.update`).
 */
const SHOT_TIME = { value: 0 }
const shotMats: THREE.ShaderMaterial[] = []
function shotMaterial(blade: boolean): THREE.ShaderMaterial {
  const i = blade ? 1 : 0
  if (shotMats[i]) return shotMats[i]
  shotMats[i] = new THREE.ShaderMaterial({
    uniforms: { uTime: SHOT_TIME, uBlade: { value: i }, uNoise: noiseUniform() },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFace;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBlade;
      varying vec2 vUv;
      varying float vFace;
      ${FLOW_GLSL}
      void main() {
        float k, a;
        if (uBlade > 0.5) {
          // uv.x along the blade, uv.y from its cutting edge (0) back
          float tip = smoothstep(0.0, 0.3, min(vUv.x, 1.0 - vUv.x) * 2.0);
          float reach = mix(0.12, 1.0, tip);
          float y = vUv.y / reach;
          float streak = smoothstep(0.5, 0.92, ebNoise(vec2(vUv.x * 2.0, vUv.y * 0.12 - uTime * 0.8)).b);
          float edge = 1.0 - smoothstep(0.03, 0.16, y);
          edge += 0.46 * (1.0 - smoothstep(0.0, 0.055, abs(y - 0.32 + 0.12 * streak)));
          k = clamp(edge + streak * 0.5, 0.0, 1.0);
          a = (edge + (streak * 0.6 + 0.22) * (1.0 - smoothstep(0.1, 1.0, y))) * smoothstep(0.0, 0.12, tip);
        } else {
          float q = vUv.x + vUv.y * 0.85 - uTime * 1.3;
          float band = smoothstep(0.42, 0.78, ebNoise(vec2(q, vUv.y * 0.12)).r);
          float line = smoothstep(0.68, 0.96, ebNoise(vec2(q * 2.0, vUv.y * 0.16 + 0.4)).b);
          float rim = pow(max(0.0, 1.0 - vFace), 2.2);
          k = clamp(line + band * 0.4 + rim * 0.5, 0.0, 1.0);
          a = (line * 0.55 + band * 0.36 + rim * 0.55) * (gl_FrontFacing ? 1.0 : 0.3);
        }
        a = clamp(a, 0.0, 1.0);
        if (a < 0.01) discard;
        gl_FragColor = vec4(ebWind(k) * a, a * 0.8);
      }`,
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
  })
  return shotMats[i]
}

/** A flat crescent, its cutting edge toward +Z (uv.y 0) and its sheet behind it. */
function bladeGeometry(r: number): THREE.BufferGeometry {
  const n = 28
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const a = (0.04 + u * 0.92) * Math.PI
    for (const v of [0, 1]) {
      // the back edge is a flatter curve, so the sheet is deepest in the middle
      const d = v * r * 1.5 * Math.sin(u * Math.PI)
      pos.push(Math.cos(a) * r * 1.75, 0, Math.sin(a) * r * 1.75 - d)
      nor.push(0, 1, 0)
      uv.push(u, v)
    }
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

export function airShotLook(blade: boolean, r: number): THREE.Object3D {
  const g = new THREE.Group()
  const mat = shotMaterial(blade)
  if (blade) {
    // two sheets, rolled a little apart, so it is a blade from behind and from the side
    for (const roll of [0.28, -0.22]) {
      const sheet = new THREE.Mesh(bladeGeometry(r), mat)
      sheet.rotation.z = roll
      g.add(sheet)
    }
  } else {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), mat))
  }
  return g
}
