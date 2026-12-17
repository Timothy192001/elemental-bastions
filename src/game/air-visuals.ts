// Air effects in the world (MASTER_PLAN 6.4). Air is mostly invisible: it shows through what it moves.
// This draws the faint white streak behind the blade on the fast cuts, the spiral of leaves round a rising
// cut, keeps the air ripples (bent picture, drawn by the post pass) and the rolling grass waves, and makes
// the nearly invisible shot shapes. The numbers are in air-fx.ts; game.ts says when.
//
// Particles (leaves, dust, grass bits) go to the normal-blend FxBus `bus`.
import { powerCount } from './move-power.ts'
import * as THREE from 'three'
import type { FxBus } from './fx.ts'
import { AIR, AIR_MARKS, clodCount, clodSpot, lowRipple, rippleAt, scourParts, share, shareOf, spiralPoint, streakAlpha, streakOnTier, type AirTier } from './air-fx.ts'
import { constructOn } from './construct-look.ts'
import { surfaceAt } from './terrain.ts'
import { WIND_LINES, coilPoint, gustPoint, lineAlpha, lineTaper, trimTrail } from './wind-lines.ts'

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
  readonly made = { streaks: 0, ripples: 0, waves: 0, leaves: 0, bits: 0, dust: 0, spirals: 0, lowRings: 0, windLines: 0, scours: 0, clods: 0, devils: 0 }
  /**
   * Duel modes: what air leaves on the field, wired by the game to pools that already exist: pale scoured ground
   * in the earth marks pool (its dust-skirt cell), clods that stay as rubble (remains.ts), dust devils (the
   * Tornado's funnel, signature-visuals.ts). No-ops until set; nothing at all with the look off.
   */
  leave: {
    mark(x: number, z: number, size: number, len: number, yaw: number): void
    clod(x: number, z: number, size: number, dx: number, dz: number): void
    devil(x: number, z: number, size: number, dx: number, dz: number): void
  } = { mark() {}, clod() {}, devil() {} }
  // wind lines (wind-lines.ts): every line one camera-facing ribbon in one mesh
  private readonly lines: WindLine[] = []
  private readonly shots: ShotTrack[] = []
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
          float a = vA * smoothstep(0.0, 1.0, vE);
          gl_FragColor = vec4(vec3(1.0) * a, a);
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
        void main() {
          vec3 p = position;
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
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vS;
        void main() {
          // soft across the ribbon: a bright core fading to nothing at both edges
          float c = 1.0 - abs(vS);
          float a = vA * smoothstep(0.0, 0.8, c);
          gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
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

  /**
   * Duel modes: a whirl or blast scoured the ground in a ring of its TRUE hit radius `r` m (air-fx.ts AIR_MARKS):
   * pale flattened ground, and a few clods blown out to the downwind rim (dx, dz: the way the wind went).
   */
  scourRing(x: number, z: number, r: number, dx = 0, dz = 0): void {
    if (!constructOn() || !(r > 0)) return
    for (const p of scourParts(r, Math.random() * Math.PI)) this.leave.mark(x + p.x, z + p.z, p.size, p.size, Math.random() * Math.PI * 2)
    this.made.scours++
    const n = clodCount(r)
    for (let i = 0; i < n; i++) {
      const s = clodSpot(i, n, r, dx, dz, Math.random())
      this.leave.clod(x + s.x, z + s.z, AIR_MARKS.clods.size, dx, dz)
      this.made.clods++
    }
  }

  /** Duel modes: a streak of pale scoured ground `len` m long along `yaw` (three.js rotation.y), where wind passed. */
  scourStreak(x: number, z: number, len: number, yaw: number, wide: number = AIR_MARKS.streak.wide): void {
    if (!constructOn()) return
    this.leave.mark(x, z, wide, len, yaw)
    this.made.scours++
  }

  /** Duel modes: a dust devil where a big air move landed (signature-visuals.ts `devil`). */
  devil(x: number, z: number, size: number, dx = 0, dz = 0): void {
    if (!constructOn()) return
    this.leave.devil(x, z, size, dx, dz)
    this.made.devils++
  }

  clear(): void {
    this.rings.length = 0
    this.moving.length = 0
    this.spirals.length = 0
    this.points.length = 0
    this.streak.visible = false
    this.lines.length = 0
    this.shots.length = 0
    this.wind.visible = false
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
    const l: WindLine = { pts: [x, y, z], age: 0, since: 0, time, life, k, shot: null, phase: 0, gx: 0, gy: 0, gz: 0, gi: 0, gn: 1 }
    this.lines.push(l)
    this.made.windLines++
    return l
  }

  /** A gust's ring of lines sweeping out and curling over from (x, y, z). */
  private gustLines(x: number, y: number, z: number, k: number): void {
    const G = WIND_LINES.gust
    const n = Math.max(3, Math.round(G.lines * Math.min(1, k)))
    const turn = Math.random()
    for (let i = 0; i < n && this.room(); i++) {
      const gi = i + turn
      const [hx, hy, hz] = gustPoint(x, y, z, gi, n, 0, k)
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
        const [hx, hy, hz] = coilPoint(s.x, s.y, s.z, s.dx, s.dy, s.dz, s.r * S.radius, phase, 0)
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
      const l = this.lines[i]
      l.age += dt
      if (lineAlpha(l.age, l.time, l.life) <= 0 && l.age > l.time) {
        this.lines.splice(i, 1)
        continue
      }
      if (l.age > l.time) continue // fading where it stopped
      let h: [number, number, number]
      if (l.shot) {
        const s = l.shot
        h = coilPoint(s.x, s.y, s.z, s.dx, s.dy, s.dz, s.r * WIND_LINES.shot.radius, l.phase, l.age)
      } else {
        h = gustPoint(l.gx, l.gy, l.gz, l.gi, l.gn, l.age, l.phase)
      }
      // the head always sits where it is now; a new point is kept every `step` s
      l.since += dt
      if (l.since >= WIND_LINES.step) {
        l.since = 0
        l.pts.unshift(h[0], h[1], h[2])
        if (l.pts.length > np * 3) l.pts.length = np * 3
      } else {
        l.pts[0] = h[0]; l.pts[1] = h[1]; l.pts[2] = h[2]
      }
      trimTrail(l.pts, l.shot ? WIND_LINES.shot.length : WIND_LINES.gust.length)
    }
    this.drawLines()
  }

  private drawLines(): void {
    const np = WIND_LINES.points
    const pos = this.wPos.array as Float32Array
    const tan = this.wTan.array as Float32Array
    const look = this.wLook.array as Float32Array
    let used = 0
    for (const l of this.lines) {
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
        const w = i < n ? WIND_LINES.width * 0.5 * Math.max(0.15, lineTaper(i / (n - 1))) : 0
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
 * The air shots' shapes, almost invisible: the blast is a faint bubble with a brighter rim (pressure),
 * the wind blade a thin pale crescent. `r` is the shot's hit radius.
 */
const shotMats: THREE.ShaderMaterial[] = []
function shotMaterial(blade: boolean): THREE.ShaderMaterial {
  const i = blade ? 1 : 0
  if (shotMats[i]) return shotMats[i]
  shotMats[i] = new THREE.ShaderMaterial({
    uniforms: { uK: { value: blade ? 0.34 : 0.22 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        // clear in the middle, a faint bright rim where the surface turns away (like a soap bubble)
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
        float a = rim * uK;
        gl_FragColor = vec4(vec3(0.92, 0.97, 1.0) * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  return shotMats[i]
}

export function airShotLook(blade: boolean, r: number): THREE.Object3D {
  const g = new THREE.Group()
  const mat = shotMaterial(blade)
  if (blade) {
    // a crescent: part of a flattened ring, its open side toward the thrower
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.6, r * 0.16, 6, 20, Math.PI * 0.9), mat)
    ring.rotation.set(Math.PI / 2, 0, Math.PI * 0.05)
    ring.scale.set(1, 1, 0.35)
    g.add(ring)
  } else {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat))
  }
  return g
}
