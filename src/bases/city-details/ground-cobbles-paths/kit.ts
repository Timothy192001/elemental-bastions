// What the pieces are built with: surfaces that merge everything of one material into one mesh, and the stones laid by
// the hundred as instances. A whole city goes through one kit, so it costs about as many draw calls as one road.
import * as THREE from 'three'
import { clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { groundLibrary, type GroundLibrary } from './materials.ts'
import { hash2, mix, mixSeed, noise2, smooth } from './noise.ts'
import type { GroundSolid } from './plan.ts'
import { GROUND_DETAIL, groundTheme, type FinialShape, type GroundQuality, type ThemeConfig, type ThemeOverride } from './theme.ts'

export type Vec3 = readonly [number, number, number]
export type Tone = readonly [number, number, number]

export type SurfaceId = 'cobble' | 'field' | 'dressed' | 'mosaic' | 'metal' | 'glow' | 'fluid'
export type StoneId = 'sett' | 'curb' | 'coping' | 'baluster' | 'rock' | 'bell'

export interface PieceOptions {
  /** changes to the faction's theme: another map's skin */
  theme?: ThemeOverride
  quality?: GroundQuality
  shadows?: boolean
}

/** A finished piece of ground, in its own frame: move, turn or copy `group` freely. */
export interface GroundPiece {
  group: THREE.Group
  faction: FactionId
  seed: number
  theme: ThemeConfig
  /** what stops a walker, in the piece's frame */
  solids: readonly GroundSolid[]
  stats: { triangles: number; drawCalls: number; instances: number }
  /** the height to stand on at a spot of the piece's frame; 0 off it */
  heightAt(x: number, z: number): number
  /** water, embers, bells and glow move; call it each frame */
  update(dt: number): void
  dispose(): void
}

export function tone(hex: number, k = 1): Tone {
  const c = new THREE.Color(hex)
  return [c.r * k, c.g * k, c.b * k]
}
export const mixTone = (a: Tone, b: Tone, t: number): Tone => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
const scaleTone = (a: Tone, k: number): Tone => [a[0] * k, a[1] * k, a[2] * k]

class Surface {
  readonly pos: number[] = []
  readonly nrm: number[] = []
  readonly uv: number[] = []
  readonly col: number[] = []
  readonly flow: number[] = []
  readonly index: number[] = []
}

interface Laid {
  matrix: THREE.Matrix4
  color: Tone
}

/** Sizes the laid stones are modelled at; keep their scales near 1 and the chamfers stay true. */
export const STONE = {
  sett: { w: 0.15, h: 0.1, d: 0.27 },
  curb: { w: 0.24, h: 0.3, d: 0.9 },
  coping: { w: 0.5, h: 0.2, d: 0.92 },
  baluster: { h: 0.46, r: 0.085 },
} as const

export interface BlockOptions {
  bevel?: number
  moss?: number
  /** leave out what nobody sees */
  bottom?: boolean
  sides?: boolean
}

export class GroundKit {
  readonly faction: FactionId
  readonly theme: ThemeConfig
  readonly quality: GroundQuality
  readonly rng: Rng
  readonly seed: number
  private readonly surfaces = new Map<SurfaceId, Surface>()
  private readonly stones = new Map<StoneId, Laid[]>()
  private readonly embers: { at: THREE.Vector3; phase: number; pace: number }[] = []
  private frame = new THREE.Matrix4()
  private turn = new THREE.Matrix3()
  private readonly v = new THREE.Vector3()
  private readonly n = new THREE.Vector3()
  private readonly moss: Tone
  private readonly shadows: boolean

  constructor(faction: FactionId, seed: number, o: PieceOptions = {}) {
    if (!Number.isFinite(seed)) throw new Error('The seed must be a number')
    this.faction = faction
    this.seed = seed
    this.theme = groundTheme(faction, o.theme)
    this.quality = o.quality ?? 'medium'
    this.shadows = o.shadows ?? true
    this.rng = makeRng(mixSeed(seed, 5))
    this.moss = tone(this.theme.palette.moss)
  }

  get detail(): (typeof GROUND_DETAIL)[GroundQuality] {
    return GROUND_DETAIL[this.quality]
  }

  /** Builds with everything moved to a place (inside the place it is already at). */
  at(x: number, y: number, z: number, yaw: number, build: () => void): void {
    const before = this.frame
    this.frame = before.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z))
    this.turn = new THREE.Matrix3().setFromMatrix4(this.frame)
    build()
    this.frame = before
    this.turn = new THREE.Matrix3().setFromMatrix4(before)
  }

  jitter(by: number): number {
    return (this.rng() - 0.5) * 2 * by
  }

  /** One of the cut stone's shades. */
  dressed(k = 0.1): Tone {
    return tone(this.theme.palette.dressed, 1 + this.jitter(k))
  }
  trim(k = 0.1): Tone {
    return tone(this.theme.palette.trim, 1 + this.jitter(k))
  }
  /** Mostly the first, now and then one that came from another quarry. */
  odd(share: number): Tone {
    const c = this.dressed(0.13)
    return this.rng() < share ? mixTone(c, this.trim(), 0.55) : c
  }
  metal(): Tone {
    return tone(this.theme.palette.metal, 1 + this.jitter(0.08))
  }

  private surface(id: SurfaceId): Surface {
    let s = this.surfaces.get(id)
    if (!s) this.surfaces.set(id, (s = new Surface()))
    return s
  }

  /** How weathered a spot is: moss on what looks up, a slow change of shade over the whole city. */
  private weather(c: Tone, x: number, y: number, z: number, ny: number, moss: number): Tone {
    const s = this.seed & 1023
    const broad = 0.88 + 0.24 * noise2(x * 0.23, z * 0.23, s + 3)
    let out = scaleTone(c, broad)
    if (moss > 0) {
      const k = this.theme.mossiness * moss * smooth(0.46, 0.74, noise2(x * 0.7, z * 0.7 + y * 0.9, s + 9)) * (ny > 0.4 ? 0.8 : 0.5)
      out = mixTone(out, scaleTone(this.moss, broad), clamp(k, 0, 0.9))
    }
    return out
  }

  /** Adds a corner in the current frame; returns its number. */
  corner(id: SurfaceId, p: Vec3, n: Vec3, uv: readonly [number, number], c: Tone, moss = 0, flow?: readonly [number, number, number, number]): number {
    const s = this.surface(id)
    this.v.set(p[0], p[1], p[2]).applyMatrix4(this.frame)
    this.n.set(n[0], n[1], n[2]).applyMatrix3(this.turn).normalize()
    s.pos.push(this.v.x, this.v.y, this.v.z)
    s.nrm.push(this.n.x, this.n.y, this.n.z)
    s.uv.push(uv[0], uv[1])
    const w = this.weather(c, this.v.x, this.v.y, this.v.z, this.n.y, moss)
    s.col.push(w[0], w[1], w[2])
    if (flow) s.flow.push(flow[0], flow[1], flow[2], flow[3])
    return s.pos.length / 3 - 1
  }

  tri(id: SurfaceId, a: number, b: number, c: number): void {
    this.surface(id).index.push(a, b, c)
  }

  /** A flat convex face that looks toward `out`, whichever way its corners go round. */
  face(id: SurfaceId, pts: readonly Vec3[], out: Vec3, c: Tone, moss = 0, shift = 0): void {
    const [a, b, d] = pts
    let nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1])
    let ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2])
    let nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-9) return
    const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0
    const k = (flip ? -1 : 1) / l
    nx *= k
    ny *= k
    nz *= k
    const tile = 1.6
    const ax = Math.abs(nx)
    const ay = Math.abs(ny)
    const az = Math.abs(nz)
    const ids = pts.map((p) => {
      const uv: [number, number] = ay >= ax && ay >= az ? [p[0], p[2]] : ax >= az ? [p[2], p[1]] : [p[0], p[1]]
      return this.corner(id, p, [nx, ny, nz], [uv[0] / tile + shift, uv[1] / tile + shift * 1.7], c, moss)
    })
    for (let i = 1; i < ids.length - 1; i++) this.tri(id, ids[0], ids[flip ? i + 1 : i], ids[flip ? i : i + 1])
  }

  /** A stone with any convex plan (x, z), its upper edge chamfered. */
  slab(id: SurfaceId, plan: readonly (readonly [number, number])[], y0: number, y1: number, c: Tone, o: BlockOptions = {}): void {
    const bevel = o.bevel ?? 0.015
    const n = plan.length
    let cx = 0
    let cz = 0
    for (const p of plan) {
      cx += p[0] / n
      cz += p[1] / n
    }
    // each edge's outward direction, then the corners moved in along both their edges
    const outs = plan.map((p, i) => {
      const q = plan[(i + 1) % n]
      const ex = q[0] - p[0]
      const ez = q[1] - p[1]
      const l = Math.hypot(ex, ez) || 1
      const s = (ez * (p[0] - cx) - ex * (p[1] - cz)) / l > 0 ? 1 : -1
      return [(ez / l) * s, (-ex / l) * s] as const
    })
    const top = plan.map((p, i) => {
      const a = outs[(i + n - 1) % n]
      const b = outs[i]
      const k = bevel / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1])
      return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k] as const
    })
    const shift = this.rng()
    const moss = o.moss ?? 0.8
    this.face(id, top.map((p) => [p[0], y1, p[1]] as const), [0, 1, 0], c, moss, shift)
    const edge = scaleTone(c, 1.06)
    const low = y1 - bevel
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const out: Vec3 = [outs[i][0], 0, outs[i][1]]
      if (bevel > 0) this.face(id, [[plan[i][0], low, plan[i][1]], [plan[j][0], low, plan[j][1]], [top[j][0], y1, top[j][1]], [top[i][0], y1, top[i][1]]], [out[0], 1, out[2]], edge, moss * 0.6, shift)
      if (o.sides !== false && low - y0 > 0.002) this.face(id, [[plan[i][0], y0, plan[i][1]], [plan[j][0], y0, plan[j][1]], [plan[j][0], low, plan[j][1]], [plan[i][0], low, plan[i][1]]], out, c, moss, shift)
    }
    if (o.bottom) this.face(id, plan.map((p) => [p[0], y0, p[1]] as const), [0, -1, 0], scaleTone(c, 0.7), 0, shift)
  }

  block(id: SurfaceId, x: number, y0: number, z: number, w: number, h: number, d: number, c: Tone, o: BlockOptions = {}): void {
    const a = w / 2
    const b = d / 2
    this.slab(id, [[x - a, z - b], [x + a, z - b], [x + a, z + b], [x - a, z + b]], y0, y0 + h, c, o)
  }

  /** A stone of a ring (yaw a0 to a1), chamfered above on its long sides; `ends` closes it. */
  ringStone(id: SurfaceId, r0: number, r1: number, a0: number, a1: number, y0: number, y1: number, c: Tone, o: BlockOptions & { ends?: boolean; inner?: boolean; outer?: boolean; segs?: number } = {}): void {
    const bevel = Math.min(o.bevel ?? 0.015, (r1 - r0) / 3)
    const moss = o.moss ?? 0.8
    const shift = this.rng()
    const segs = o.segs ?? Math.max(1, Math.ceil(((a1 - a0) * r1) / 0.75))
    const at = (r: number, a: number, y: number): Vec3 => [Math.sin(a) * r, y, Math.cos(a) * r]
    const edge = scaleTone(c, 1.06)
    const low = y1 - bevel
    for (let i = 0; i < segs; i++) {
      const p = mix(a0, a1, i / segs)
      const q = mix(a0, a1, (i + 1) / segs)
      // the chamfer runs round the outer corners too
      const pt = i === 0 && o.ends !== false ? p + bevel / r1 : p
      const qt = i === segs - 1 && o.ends !== false ? q - bevel / r1 : q
      const m = (p + q) / 2
      const out: Vec3 = [Math.sin(m), 0, Math.cos(m)]
      const inn: Vec3 = [-out[0], 0, -out[2]]
      const i0 = r0 + bevel
      const i1 = r1 - bevel
      this.face(id, [at(i0, pt, y1), at(i1, pt, y1), at(i1, qt, y1), at(i0, qt, y1)], [0, 1, 0], c, moss, shift)
      if (o.outer !== false) {
        this.face(id, [at(r1, p, low), at(r1, q, low), at(i1, qt, y1), at(i1, pt, y1)], [out[0], 1, out[2]], edge, moss * 0.6, shift)
        if (low - y0 > 0.002) this.face(id, [at(r1, p, y0), at(r1, q, y0), at(r1, q, low), at(r1, p, low)], out, c, moss, shift)
      }
      if (o.inner !== false) {
        this.face(id, [at(r0, p, low), at(r0, q, low), at(i0, qt, y1), at(i0, pt, y1)], [inn[0], 1, inn[2]], edge, moss * 0.6, shift)
        if (low - y0 > 0.002) this.face(id, [at(r0, p, y0), at(r0, q, y0), at(r0, q, low), at(r0, p, low)], inn, c, moss, shift)
      }
    }
    if (o.ends === false) return
    for (const [a, s] of [[a0, -1], [a1, 1]] as const) {
      const t = a - (s * bevel) / r1
      const out: Vec3 = [Math.cos(a) * s, 0, -Math.sin(a) * s]
      this.face(id, [at(r0, a, low), at(r1, a, low), at(r1 - bevel, t, y1), at(r0 + bevel, t, y1)], [out[0], 1, out[2]], edge, moss * 0.6, shift)
      if (low - y0 > 0.002) this.face(id, [at(r0, a, y0), at(r1, a, y0), at(r1, a, low), at(r0, a, low)], out, c, moss, shift)
    }
  }

  /** A turned shape: rings of [radius, height] from the foot up, smooth round, creased where the outline bends hard. */
  turned(id: SurfaceId, x: number, y: number, z: number, outline: readonly (readonly [number, number])[], sides: number, c: Tone, moss = 0.6): void {
    const flat = sides <= 6
    const slope = outline.slice(1).map(([r1, h1], i) => Math.atan2(outline[i][0] - r1, h1 - outline[i][1]))
    /** the outline's lean at a corner: shared with the next stretch where it bends gently */
    const lean = (i: number, other: number): number => (other >= 0 && other < slope.length && Math.abs(slope[i] - slope[other]) < 0.75 ? (slope[i] + slope[other]) / 2 : slope[i])
    for (let i = 0; i < outline.length - 1; i++) {
      const [r0, h0] = outline[i]
      const [r1, h1] = outline[i + 1]
      const foot = lean(i, i - 1)
      const head = lean(i, i + 1)
      for (let k = 0; k < sides; k++) {
        const a = ((k + 0.5) / sides) * Math.PI * 2
        const b = ((k + 1.5) / sides) * Math.PI * 2
        const m = (a + b) / 2
        const na = flat ? m : a
        const nb = flat ? m : b
        const p = (r: number, q: number, h: number): Vec3 => [x + Math.sin(q) * r, y + h, z + Math.cos(q) * r]
        const nrm = (q: number, t: number): Vec3 => [Math.sin(q) * Math.cos(t), Math.sin(t), Math.cos(q) * Math.cos(t)]
        const u0 = (k / sides) * 0.6
        const u1 = ((k + 1) / sides) * 0.6
        const ids = [
          this.corner(id, p(r0, a, h0), nrm(na, foot), [u0, h0 / 1.6], c, moss),
          this.corner(id, p(r0, b, h0), nrm(nb, foot), [u1, h0 / 1.6], c, moss),
          this.corner(id, p(r1, b, h1), nrm(nb, head), [u1, h1 / 1.6], c, moss),
          this.corner(id, p(r1, a, h1), nrm(na, head), [u0, h1 / 1.6], c, moss),
        ]
        if (r0 > 1e-4) this.tri(id, ids[0], ids[1], ids[2])
        if (r1 > 1e-4) this.tri(id, ids[0], ids[2], ids[3])
      }
    }
  }

  /** A thin raised strip along a line of corners (x, z): a piece per stretch, so no corner is too sharp for it. */
  strip(id: SurfaceId, line: readonly (readonly [number, number])[], width: number, y: number, c: Tone, closed = false): void {
    const w = width / 2
    for (let i = 0; i < line.length - (closed ? 0 : 1); i++) {
      const a = line[i]
      const b = line[(i + 1) % line.length]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (l < 1e-4) continue
      const dx = ((b[0] - a[0]) / l) * w
      const dz = ((b[1] - a[1]) / l) * w
      // a little over each end, to close the corners
      const at = (p: readonly [number, number], k: number, s: number): number => this.corner(id, [p[0] + dx * k - dz * s, y, p[1] + dz * k + dx * s], [0, 1, 0], [0, 0], c)
      const ids = [at(a, -0.4, 1), at(b, 0.4, 1), at(b, 0.4, -1), at(a, -0.4, -1)]
      this.tri(id, ids[0], ids[1], ids[2])
      this.tri(id, ids[0], ids[2], ids[3])
    }
  }

  /** Lays one stone of a kind that is drawn by the hundred. */
  lay(id: StoneId, x: number, y: number, z: number, o: { yaw?: number; pitch?: number; roll?: number; sx?: number; sy?: number; sz?: number; color: Tone; moss?: number }): void {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0, 'YXZ')),
      new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1),
    )
    const matrix = this.frame.clone().multiply(local)
    const e = matrix.elements
    let list = this.stones.get(id)
    if (!list) this.stones.set(id, (list = []))
    list.push({ matrix, color: this.weather(o.color, e[12], e[13], e[14], 1, o.moss ?? 0.7) })
  }

  ember(x: number, y: number, z: number): void {
    this.embers.push({ at: new THREE.Vector3(x, y, z).applyMatrix4(this.frame), phase: this.rng(), pace: 0.14 + this.rng() * 0.2 })
  }

  /** The ornament on a pedestal, standing on (x, y, z). `s` is the pedestal's half width. */
  finial(shape: FinialShape, x: number, y: number, z: number, s: number): void {
    const c = this.trim()
    switch (shape) {
      case 'cairn': {
        // three squared stones, each turned on the last
        let h = y
        for (const [k, yaw, t] of [[0.92, 0.1, 0.09], [0.68, 0.7, 0.08], [0.44, 0.25, 0.09]] as const) {
          this.at(x, h, z, yaw + this.jitter(0.1), () => this.block('dressed', 0, 0, 0, s * 2 * k, t, s * 2 * k, this.dressed(), { bevel: 0.025 }))
          h += t
        }
        return
      }
      case 'orb': {
        const r = s * 0.78
        const line: [number, number][] = [[s * 0.6, 0], [s * 0.42, 0.05]]
        for (let i = 1; i <= 7; i++) line.push([Math.sin((i / 7) * Math.PI * 0.86 + 0.44) * r, 0.05 + r * (0.905 - Math.cos((i / 7) * Math.PI * 0.86 + 0.44))])
        line[line.length - 1] = [0, 0.05 + r * 1.905]
        this.turned('dressed', x, y, z, line, 12, this.dressed(), 0.3)
        return
      }
      case 'brazier':
        this.turned('metal', x, y, z, [[s * 0.55, 0], [s * 0.34, 0.05], [s * 0.4, 0.09], [s * 0.98, 0.2], [s * 1.02, 0.24], [s * 0.86, 0.24], [s * 0.8, 0.19]], 6, this.metal(), 0)
        this.turned('glow', x, y, z, [[s * 0.82, 0.19], [s * 0.45, 0.235], [0, 0.25]], 6, [1, 1, 1], 0)
        for (let i = 0; i < Math.round(2 * this.detail.embers); i++) this.ember(x + this.jitter(s * 0.5), y + 0.2, z + this.jitter(s * 0.5))
        return
      case 'spire':
        this.turned('dressed', x, y, z, [[s * 0.8, 0], [s * 0.5, 0.05], [s * 0.56, 0.12], [s * 0.2, 0.3]], 8, c, 0.3)
        this.turned('metal', x, y, z, [[s * 0.2, 0.3], [s * 0.34, 0.33], [s * 0.14, 0.37], [0, 0.52]], 8, this.metal(), 0)
        return
    }
  }

  // ---------- finishing ----------

  private stoneGeometry(id: StoneId): THREE.BufferGeometry {
    const k = new GroundKit(this.faction, 1, { quality: this.quality })
    const white: Tone = [1, 1, 1]
    if (id === 'sett') {
      // only what stands out of the road: a worn, slightly domed top
      const { w, h, d } = STONE.sett
      const fine = this.quality === 'high'
      const ring = (dx: number, dz: number, y: number, lean: number): number[] =>
        (fine ? [[-1, -0.7], [-0.7, -1], [0.7, -1], [1, -0.7], [1, 0.7], [0.7, 1], [-0.7, 1], [-1, 0.7]] : [[-0.94, -0.94], [0.94, -0.94], [0.94, 0.94], [-0.94, 0.94]]).map(([a, b]) =>
          k.corner('dressed', [(a * dx) / 2, y, (b * dz) / 2], [a * lean, 1, b * lean], [(a * dx) / 1.6, (b * dz) / 1.6], white))
      const low = ring(w, d, -h * 0.45, 2)
      const top = ring(w - 0.045, d - 0.045, 0, 0.35)
      const m = top.length
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m
        k.tri('dressed', low[i], top[i], top[j])
        k.tri('dressed', low[i], top[j], low[j])
        if (i > 0 && i < m - 1) k.tri('dressed', top[0], top[i + 1], top[i])
      }
    } else if (id === 'curb') {
      const { w, h, d } = STONE.curb
      k.block('dressed', 0, -h, 0, w, h, d, white, { bevel: 0.03, moss: 0 })
    } else if (id === 'coping') {
      const { w, h, d } = STONE.coping
      k.block('dressed', 0, -h, 0, w, h, d, white, { bevel: 0.028, moss: 0, bottom: true })
    } else if (id === 'baluster') {
      const { h, r } = STONE.baluster
      const square = this.theme.balusterSides === 4 ? Math.SQRT2 * 0.8 : 1
      k.turned('dressed', 0, 0, 0, this.theme.baluster.map(([a, b]) => [a * r * square, b * h] as const), this.quality === 'low' ? Math.min(6, this.theme.balusterSides) : this.theme.balusterSides, white, 0)
    } else if (id === 'bell') {
      k.turned('metal', 0, 0, 0, [[0.012, 0], [0.012, -0.1], [0.05, -0.12], [0.068, -0.2], [0.1, -0.3], [0.092, -0.3], [0.055, -0.2]].map(([a, b]) => [a, b] as const), 8, white, 0)
    } else {
      return rockShape()
    }
    const s = k.surfaces.values().next().value
    if (!s) throw new Error(`No shape for ${id}`)
    // white under the instance's own colour
    s.col.fill(1)
    return geometryOf(s, false)
  }

  /** Makes the meshes. */
  finish(name: string, solids: readonly GroundSolid[], heightAt: (x: number, z: number) => number): GroundPiece {
    const lib: GroundLibrary = groundLibrary(this.theme, this.quality)
    const group = new THREE.Group()
    group.name = `${name}-${this.faction}-${this.seed}`
    const stats = { triangles: 0, drawCalls: 0, instances: 0 }
    const owned: { dispose(): void }[] = []
    const add = (o: THREE.Mesh | THREE.Points, cast: boolean): void => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = this.shadows && cast
        o.receiveShadow = this.shadows
      }
      o.matrixAutoUpdate = false
      stats.drawCalls++
      group.add(o)
    }
    for (const [id, s] of this.surfaces) {
      const g = geometryOf(s, id === 'fluid')
      const mesh = new THREE.Mesh(g, lib.mats[id])
      mesh.name = `cd-${id}`
      if (id === 'fluid') mesh.renderOrder = 1
      add(mesh, id === 'dressed' || id === 'metal')
      if (id === 'fluid' || id === 'glow') mesh.receiveShadow = false
      stats.triangles += s.index.length / 3
      owned.push(g)
    }
    let bells: { mesh: THREE.InstancedMesh; rest: THREE.Matrix4[] } | null = null
    for (const [id, list] of this.stones) {
      const g = this.stoneGeometry(id)
      const mesh = new THREE.InstancedMesh(g, id === 'bell' ? lib.mats.metal : lib.mats.dressed, list.length)
      const c = new THREE.Color()
      list.forEach((s, i) => {
        mesh.setMatrixAt(i, s.matrix)
        mesh.setColorAt(i, c.setRGB(s.color[0], s.color[1], s.color[2]))
      })
      mesh.name = `cd-${id}`
      mesh.computeBoundingSphere()
      add(mesh, id !== 'sett' && id !== 'curb')
      stats.triangles += ((g.index?.count ?? g.getAttribute('position').count) / 3) * list.length
      stats.instances += list.length
      owned.push(g, mesh)
      if (id === 'bell') {
        bells = { mesh, rest: list.map((s) => s.matrix) }
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.3
      }
    }
    if (this.embers.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.embers.flatMap((e) => e.at.toArray()), 3))
      g.setAttribute('aRise', new THREE.Float32BufferAttribute(this.embers.flatMap((e) => [e.phase, e.pace]), 2))
      g.computeBoundingSphere()
      if (g.boundingSphere) g.boundingSphere.radius += 1.6
      const points = new THREE.Points(g, lib.mats.embers)
      points.name = 'cd-embers'
      points.renderOrder = 2
      add(points, false)
      owned.push(g)
    }
    this.surfaces.clear()
    this.stones.clear()

    let time = lib.time
    let gone = false
    const swing = new THREE.Matrix4()
    const spin = new THREE.Matrix4()
    return {
      group,
      faction: this.faction,
      seed: this.seed,
      theme: this.theme,
      solids,
      stats,
      heightAt,
      update(dt) {
        if (gone || !(dt > 0)) return
        // a long pause is no reason to jump
        time += Math.min(dt, 0.1)
        lib.tick(time)
        if (!bells) return
        const { mesh, rest } = bells
        rest.forEach((m, i) => {
          const gust = 0.5 + 0.5 * Math.sin(time * 0.6 + m.elements[14] * 0.18)
          const a = hash2(i, 1, 7) * 6.28
          swing.makeRotationX(Math.sin(time * 2.6 + a) * 0.26 * gust)
          spin.makeRotationZ(Math.sin(time * 2.1 + a * 2) * 0.16 * gust)
          mesh.setMatrixAt(i, swing.multiply(spin).premultiply(m))
        })
        mesh.instanceMatrix.needsUpdate = true
      },
      dispose() {
        if (gone) return
        gone = true
        group.removeFromParent()
        for (const o of owned) o.dispose()
        group.clear()
        lib.release()
      },
    }
  }
}

function geometryOf(s: Surface, flow: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nrm, 3))
  if (flow) g.setAttribute('aFlow', new THREE.Float32BufferAttribute(s.flow, 4))
  else {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3))
  }
  g.setIndex(s.index)
  g.computeBoundingSphere()
  return g
}

/** A water-worn boulder about a metre across: lumpy, flattened, smooth over its lumps. */
function rockShape(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, 1)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const seen = new Map<string, THREE.Vector3>()
  const keys: string[] = []
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`
    keys.push(k)
    const lump = 0.78 + 0.42 * hash2(Math.round(v.x * 50), Math.round(v.y * 50) * 131 + Math.round(v.z * 50), 3)
    v.multiplyScalar(lump)
    v.y *= 0.68
    p.setXYZ(i, v.x, v.y, v.z)
    seen.set(k, new THREE.Vector3())
  }
  g.computeVertexNormals()
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  keys.forEach((k, i) => seen.get(k)?.add(v.fromBufferAttribute(n, i)))
  keys.forEach((k, i) => {
    const s = v.copy(seen.get(k) ?? v).normalize()
    n.setXYZ(i, s.x, s.y, s.z)
  })
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getY(i) * 0.4) / 1.2, (p.getZ(i) + p.getY(i) * 0.7) / 1.2)
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3))
  return g
}
