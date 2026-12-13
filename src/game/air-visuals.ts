// Air effects in the world (MASTER_PLAN 6.4). Air is mostly invisible: it shows through what it moves.
// This draws the faint white streak behind the blade on the fast cuts, the spiral of leaves round a rising
// cut, keeps the air ripples (bent picture, drawn by the post pass) and the rolling grass waves, and makes
// the nearly invisible shot shapes. The numbers are in air-fx.ts; game.ts says when.
//
// Particles (leaves, dust, grass bits) go to the normal-blend FxBus `bus`.
import { powerCount } from './move-power.ts'
import * as THREE from 'three'
import type { FxBus } from './fx.ts'
import { AIR, lowRipple, rippleAt, share, shareOf, spiralPoint, streakAlpha, streakOnTier, type AirTier } from './air-fx.ts'
import { surfaceAt } from './terrain.ts'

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
  readonly made = { streaks: 0, ripples: 0, waves: 0, leaves: 0, bits: 0, dust: 0, spirals: 0, lowRings: 0 }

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
    // moving pockets are set again each frame by their shots
    this.moving.length = 0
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

  /** Live counts (test hook). */
  info(): { rings: number; pockets: number; spirals: number; streak: number } {
    return { rings: this.rings.length, pockets: this.moving.length, spirals: this.spirals.length, streak: this.points.length }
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
