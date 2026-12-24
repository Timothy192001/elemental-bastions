// Ribbons of a faction's element behind the hands and feet of a back flip, a side flip or a finisher. One mesh, one draw
// call and one program for everybody together; every place is kept in arrays made once, so nothing is allocated in a fight.
import * as THREE from 'three'
import type { FlipDir } from '../../../game/flip-arc.ts'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { LIMBS, TRAIL, factionIndex, type JuiceTier, type Limb, type TrailMove } from './juiceConfig.ts'
import { NOISE, PAINT_OUT, glowMaterial, touched } from './shaderParts.ts'

const VERT = /* glsl */ `
  attribute vec3 aWay; // the way the limb went, as long as the ribbon is wide
  attribute vec4 aT;   // age 0..1, side -1..1, alpha, faction
  varying vec4 vT; varying vec3 vP;
  void main() {
    vT = aT;
    vec3 eye = cameraPosition - position;
    vec3 side = cross(aWay, eye / max(0.001, length(eye)));
    float across = length(side), wide = length(aWay);
    // (seen end on it has no side of its own: it narrows instead of flipping over)
    vP = position + side * (aT.y * wide / max(across, wide * 0.25 + 1e-6));
    vT.z *= smoothstep(0.5, 1.4, length(eye));
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`

const FRAG = /* glsl */ `
  uniform float uTime; uniform float uLit;
  varying vec4 vT; varying vec3 vP;
  ${NOISE}
  void main() {
    float u = vT.x, q = vT.y, el = vT.w;
    float edge = 1.0 - q * q;
    float mid = 1.0 - smoothstep(0.0, 0.5, abs(q));
    float m = vn(vec2(u * 11.0 - uTime * 4.0, q * 1.7 + dot(vP, vec3(0.7))));
    vec4 c;
    if (el < 0.5) {
      // dust and grit, torn at the edges
      float grit = vn(vP.xy * 34.0 + vP.z * 21.0);
      float a = vT.z * smoothstep(0.1, 0.55, edge * (0.35 + m) - u * 0.25) * (0.7 + 0.3 * grit);
      c = vec4(mix(vec3(0.20, 0.14, 0.08), vec3(0.52, 0.40, 0.25), m * 0.6 + grit * 0.4) * uLit * a, a * 0.9);
    } else if (el < 1.5) {
      // flame: hot along the middle, licking out where it ages
      float a = vT.z * smoothstep(0.0, 0.45, edge - u * (0.35 + 0.75 * m));
      float hot = clamp(mid * (1.15 - u * 1.4) + (m - 0.5) * 0.5, 0.0, 1.0);
      c = vec4(mix(vec3(0.95, 0.14, 0.012), vec3(1.9, 1.15, 0.42), hot) * a, a * 0.3);
    } else if (el < 2.5) {
      // wind: a few fine lines
      float lines = smoothstep(0.35, 0.95, sin(q * 9.0 + m * 2.4) * 0.5 + 0.5);
      float a = vT.z * edge * (0.12 + 0.75 * lines) * (1.0 - 0.4 * u);
      c = vec4(vec3(0.92, 1.0, 1.0) * uLit * a, a * 0.5);
    } else {
      // water: clear body, bright rims, a glint that runs along it
      float rim = smoothstep(0.45, 0.85, abs(q)) * (1.0 - smoothstep(0.9, 1.0, abs(q)));
      float glint = smoothstep(0.68, 0.86, m) * mid;
      float a = vT.z * smoothstep(0.0, 0.2, edge) * (0.55 + 0.45 * max(rim, glint));
      c = vec4(mix(vec3(0.05, 0.34, 0.60), vec3(0.86, 0.98, 1.05), clamp(rim * 0.7 + glint, 0.0, 1.0)) * uLit * a, a * 0.8);
    }
    if (max(c.a, max(c.r, c.b)) < 0.004) discard;
    gl_FragColor = c;
    ${PAINT_OUT}
  }`

/** Which ribbons a flip of the game's own (`MoveState.flipDir`) has: none to the front. */
export function trailMoveOf(dir: FlipDir): TrailMove | null {
  return dir === 'back' ? 'backflip' : dir === 'left' || dir === 'right' ? 'sideflip' : null
}

const RIBBONS = TRAIL.fighters.high * LIMBS.length
/** points of one ribbon, once the pieces in between are there */
const LONG = (TRAIL.samples - 1) * TRAIL.between + 1

/** The places one hand or foot has been, newest first: a ring in one array of x, y, z, time. */
interface Ribbon {
  at: Float64Array
  first: number
  n: number
}

interface Slot {
  by: number
  faction: number
  life: number
  finisher: boolean
  /** still being fed (else its ribbons are only fading) */
  live: boolean
  mine: boolean
  born: number
  fed: number
  limbs: number
  ribbons: Ribbon[]
}

const ramp = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export interface LimbTrailOptions {
  tier?: JuiceTier
}

export class ElementalLimbTrails {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly slots: Slot[] = []
  private readonly attributes: THREE.BufferAttribute[]
  private readonly time = { value: 0 }
  private readonly lit = { value: 1 }
  private tier: JuiceTier
  private clock = 0
  private drawn = 0

  constructor(scene: THREE.Scene, options: LimbTrailOptions = {}) {
    this.tier = options.tier ?? 'high'
    for (let i = 0; i < TRAIL.fighters.high; i++) {
      this.slots.push({
        by: -1, faction: 0, life: 0.3, finisher: false, live: false, mine: false, born: 0, fed: 0, limbs: 0,
        ribbons: LIMBS.map(() => ({ at: new Float64Array(TRAIL.samples * 4), first: 0, n: 0 })),
      })
    }
    const verts = RIBBONS * LONG * 2
    const geo = new THREE.BufferGeometry()
    this.attributes = [['position', 3], ['aWay', 3], ['aT', 4]].map(([name, size]) => {
      const a = new THREE.BufferAttribute(new Float32Array(verts * (size as number)), size as number).setUsage(THREE.DynamicDrawUsage)
      geo.setAttribute(name as string, a)
      return a
    })
    const index: number[] = []
    for (let r = 0; r < RIBBONS; r++) {
      for (let i = 0; i < LONG - 1; i++) {
        const k = (r * LONG + i) * 2
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
      }
    }
    geo.setIndex(index)
    this.mesh = new THREE.Mesh(geo, glowMaterial(VERT, FRAG, { uTime: this.time, uLit: this.lit }))
    this.mesh.name = 'limb-trails'
    this.mesh.frustumCulled = this.mesh.visible = false
    this.mesh.renderOrder = 8
    scene.add(this.mesh)
  }

  setTier(tier: JuiceTier): void {
    this.tier = tier
    this.slots.forEach((s, i) => i >= TRAIL.fighters[tier] && this.empty(s))
  }

  /** How bright the day is (0..1): dust, wind and water are only as bright as that. */
  setLight(lit: number): void {
    this.lit.value = Math.min(1, Math.max(0.28, lit))
  }

  /**
   * Fighter `by` begins a flip or a finisher. A finisher trails the one `limb` that strikes. `mine`: the player's, which
   * takes the oldest place when none is free; anybody else's then goes without. Returns whether it has one.
   */
  start(by: number, faction: FactionId, move: TrailMove, limb: Limb = 'foot_r', mine = false): boolean {
    this.end(by)
    let s: Slot | null = null
    let oldest: Slot | null = null
    for (let i = 0; i < TRAIL.fighters[this.tier]; i++) {
      const q = this.slots[i]
      if (!q.live && !this.showing(q)) {
        s = q
        break
      }
      // (one that only fades goes before one still in its move)
      if (!oldest || (oldest.live && !q.live) || (oldest.live === q.live && q.born < oldest.born)) oldest = q
    }
    if (!s) {
      if (!oldest || (oldest.live && !mine)) return false
      s = oldest
    }
    this.empty(s)
    s.by = by
    s.faction = factionIndex(faction)
    s.life = TRAIL.life[faction]
    s.finisher = move === 'finisher'
    s.live = true
    s.mine = mine
    s.born = s.fed = this.clock
    s.limbs = s.finisher ? 1 << LIMBS.indexOf(limb) : this.tier === 'low' ? 0b0011 : 0b1111
    return true
  }

  /** Whether this hand or foot of the fighter is wanted now (so that nobody works out one that is not). */
  wants(by: number, limb: number): boolean {
    const s = this.of(by)
    return !!s && (s.limbs & (1 << limb)) !== 0
  }

  /** Hand or foot `limb` (its place in `LIMBS`) is here now: every frame of the move, before `update`. */
  feed(by: number, limb: number, x: number, y: number, z: number): void {
    const s = this.of(by)
    if (!s || !(s.limbs & (1 << limb)) || !Number.isFinite(x + y + z)) return
    s.fed = this.clock
    const r = s.ribbons[limb]
    const { at } = r
    const N = TRAIL.samples
    if (r.n > 0) {
      const k = r.first * 4
      if (Math.hypot(x - at[k], y - at[k + 1], z - at[k + 2]) > TRAIL.jump) r.n = 0
      // (the newest place moves with the limb until it is far enough in time from the one before)
      else if (at[k + 3] !== this.clock && (r.n < 2 || at[k + 3] - at[((r.first + 1) % N) * 4 + 3] >= TRAIL.every - 1e-6)) {
        r.first = (r.first + N - 1) % N
        r.n = Math.min(N, r.n + 1)
      }
    }
    if (r.n === 0) r.n = 1
    const k = r.first * 4
    at[k] = x
    at[k + 1] = y
    at[k + 2] = z
    at[k + 3] = this.clock
  }

  /** The move is over: what is there fades. */
  end(by: number): void {
    const s = this.of(by)
    if (s) s.live = false
  }

  /** Once a frame, after the limbs were fed. */
  update(dt: number): void {
    const h = dt > 0 && Number.isFinite(dt) ? dt : 0
    let ribbons = 0
    for (const s of this.slots) {
      if (s.live && this.clock - s.fed > TRAIL.lost) s.live = false
      for (let l = 0; l < LIMBS.length; l++) if (this.build(s, l, ribbons)) ribbons++
    }
    this.drawn = ribbons
    this.mesh.visible = ribbons > 0
    this.mesh.geometry.setDrawRange(0, ribbons * (LONG - 1) * 6)
    if (ribbons > 0) touched(this.attributes, 0, ribbons * LONG * 2)
    this.time.value = this.clock % 512
    this.clock += h
  }

  /** Compiles the program behind a loading screen, so the first flip does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const was = this.mesh.visible
    this.mesh.visible = true
    const done = renderer.compileAsync(scene, camera)
    this.mesh.visible = was
    await done
  }

  clear(): void {
    for (const s of this.slots) this.empty(s)
    this.drawn = 0
    this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }

  info(): { fighters: number; ribbons: number; triangles: number } {
    return { fighters: this.slots.filter((s) => s.live).length, ribbons: this.drawn, triangles: this.drawn * (LONG - 1) * 2 }
  }

  private of(by: number): Slot | null {
    for (const s of this.slots) if (s.live && s.by === by) return s
    return null
  }

  private showing(s: Slot): boolean {
    for (const r of s.ribbons) if (r.n > 0) return true
    return false
  }

  private empty(s: Slot): void {
    s.live = false
    for (const r of s.ribbons) r.n = 0
  }

  /** Writes ribbon `l` of a fighter to the `to`th place of the mesh; false if there is nothing to see. */
  private build(s: Slot, l: number, to: number): boolean {
    const r = s.ribbons[l]
    const { at } = r
    const N = TRAIL.samples
    const now = this.clock
    while (r.n > 0 && now - at[((r.first + r.n - 1) % N) * 4 + 3] > s.life) r.n--
    if (r.n < 3) return false
    const P = this.attributes[0].array
    const W = this.attributes[1].array
    const T = this.attributes[2].array
    const S = TRAIL.between
    const last = (r.n - 1) * S
    const wide = (l < 2 ? TRAIL.width.foot : TRAIL.width.hand) * (s.finisher ? TRAIL.finisher : 1)
    const tip = at[r.first * 4 + 3]
    let v = to * LONG * 2
    for (let i = 0; i < LONG; i++) {
      // (a short ribbon's last place is repeated: those pieces have no area)
      const j = Math.min(i, last)
      const k = Math.min(r.n - 2, Math.floor(j / S))
      const f = j / S - k
      const b = ((r.first + k) % N) * 4
      const c = ((r.first + k + 1) % N) * 4
      const a = k > 0 ? ((r.first + k - 1) % N) * 4 : b
      const d = k + 2 < r.n ? ((r.first + k + 2) % N) * 4 : c
      const gap = at[c + 3] - at[b + 3] // (negative: they go back in time)
      // a smooth curve through the places by the time between them, and the limb's velocity along it
      const f2 = f * f
      const f3 = f2 * f
      let speed = 0
      for (let x = 0; x < 3; x++) {
        const vb = (at[c + x] - at[a + x]) / (at[c + 3] - at[a + 3])
        const vc = (at[d + x] - at[b + x]) / (at[d + 3] - at[b + 3])
        const pb = at[b + x]
        const pc = at[c + x]
        const place = (2 * f3 - 3 * f2 + 1) * pb + (f3 - 2 * f2 + f) * gap * vb + (3 * f2 - 2 * f3) * pc + (f3 - f2) * gap * vc
        const way = ((6 * f2 - 6 * f) * (pb - pc)) / gap + (3 * f2 - 4 * f + 1) * vb + (3 * f2 - 2 * f) * vc
        P[v * 3 + x] = P[v * 3 + 3 + x] = place
        W[v * 3 + x] = way
        speed += way * way
      }
      speed = Math.sqrt(speed)
      const age = now - (at[b + 3] + gap * f)
      const u = Math.min(1, age / s.life)
      const w = (wide * (0.45 + 0.55 * ramp(tip - now + age, 0, 0.05)) * (1 - 0.65 * u)) / (speed || 1)
      for (let x = 0; x < 3; x++) W[v * 3 + 3 + x] = W[v * 3 + x] *= w
      const alpha = TRAIL.alpha * (1 - u) ** 1.3 * ramp(tip - now + age, -0.004, 0.02) * ramp(speed, TRAIL.speed[0], TRAIL.speed[1])
      for (let q = 0; q < 2; q++, v++) {
        T[v * 4] = u
        T[v * 4 + 1] = q * 2 - 1
        T[v * 4 + 2] = alpha
        T[v * 4 + 3] = s.faction
      }
    }
    return true
  }
}

export const TRAIL_LIMITS = { ribbons: RIBBONS, vertices: RIBBONS * LONG * 2, factions: FACTION_IDS.length } as const
