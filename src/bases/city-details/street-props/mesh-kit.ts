// Shapes for the props, written straight into one merged mesh: bevelled timbers, turned vessels, ropes, cloth, blades.
// Every shape has a near and a far form (`far`: fewer sides, no bevels, `fine` work left out), is dressed from the
// atlas with its own random patch of the tile, and carries its colour, glow and what it hangs from per vertex.
import * as THREE from 'three'
import { makeRng, type Rng } from '../../core/index.ts'
import { ATLAS, TILES, type TileId } from './atlas.ts'

export interface Paint {
  tile: TileId
  /** 0xrrggbb */
  color: number
  /** light of its own, 0..1 */
  glow?: number
  /** how much light differs from piece to piece (0.12) */
  vary?: number
}

export type Vec = readonly [number, number, number]
/** A point of an outline or a turned profile. */
export type Vec2 = readonly [number, number]

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

const UP = V(0, 1, 0)

/** A box's faces: outward normal, then the way its texture runs across (u) and up (v); u x v = n. */
const FACES: readonly (readonly [Vec, Vec, Vec])[] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
]

type PatchAt = (s: number, t: number) => Vec2

export class PropMesh {
  readonly far: boolean
  readonly rng: Rng
  /** what a prop decides about itself (goods, colours, sizes): the same near and far, so nothing changes as you walk up */
  private readonly mind: Rng
  private readonly pos: number[] = []
  private readonly nrm: number[] = []
  private readonly uvs: number[] = []
  private readonly col: number[] = []
  private readonly glows: number[] = []
  private readonly hangs: number[] = []
  private readonly index: number[] = []
  private m = new THREE.Matrix4()
  private hung: { x: number; y: number; z: number; k: number } | null = null
  /** cloth held along a line at this height: every point hangs from the spot straight above it */
  private hem: { y: number; k: number } | null = null
  private dim = 1

  constructor(seed: number, far = false) {
    this.rng = makeRng(seed)
    this.mind = makeRng(seed + 90001)
    this.far = far
  }

  // ---------- where, and how ----------

  /** Draw `fn` moved and turned (radians; y first, then x, then z). */
  at(x: number, y: number, z: number, fn: () => void, ry = 0, rx = 0, rz = 0): void {
    const keep = this.m
    const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)
    this.m = keep.clone().multiply(turn)
    fn()
    this.m = keep
  }

  /** Draw `fn` hanging from this point; `k` is how freely it swings. */
  hang(x: number, y: number, z: number, k: number, fn: () => void, ry = 0): void {
    this.at(x, y, z, () => {
      const keep = this.hung
      const p = V(0, 0, 0).applyMatrix4(this.m)
      this.hung = { x: p.x, y: p.y, z: p.z, k }
      fn()
      this.hung = keep
    }, ry)
  }

  /** Draw `fn` as cloth held at the height `y`. */
  flutter(y: number, k: number, fn: () => void): void {
    this.hem = { y, k }
    fn()
    this.hem = null
  }

  /** Work too fine to see from afar. */
  fine(fn: () => void): void {
    if (!this.far) fn()
  }

  /** Draw `fn` in shade (under a roof, inside a chest). */
  shade(k: number, fn: () => void): void {
    const keep = this.dim
    this.dim *= k
    fn()
    this.dim = keep
  }

  /** A number between `a` and `b`. */
  between(a: number, b: number): number {
    return a + (b - a) * this.rng()
  }

  /** Like `between`, for what must be the same near and far. */
  choose(a: number, b: number): number {
    return a + (b - a) * this.mind()
  }

  /** One of a list, the same near and far. */
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.mind() * list.length)]
  }

  private sides(n: number): number {
    return this.far ? Math.max(4, Math.round(n * 0.5)) : n
  }

  // ---------- vertices ----------

  private tone(p: Paint, k = 1): Vec {
    const c = new THREE.Color(p.color)
    const j = k * this.dim * (1 + (this.rng() - 0.5) * (p.vary ?? 0.12))
    return [c.r * j, c.g * j, c.b * j]
  }

  /** A random piece of the tile, `w` across the grain by `h` along it (m). */
  private patch(tile: TileId, w: number, h: number): PatchAt {
    const t = TILES[tile]
    const su = Math.min(1, w / t.mu)
    const sv = Math.min(1, h / t.mv)
    const ou = this.rng() * (1 - su)
    const ov = this.rng() * (1 - sv)
    const size = t.span / 8 - ATLAS.inset * 2
    const x = t.x / 8 + ATLAS.inset
    const y = t.y / 8 + ATLAS.inset
    return (s, v) => [x + (ou + s * su) * size, y + (ov + v * sv) * size]
  }

  private vertex(p: THREE.Vector3, n: THREE.Vector3, uv: Vec2, c: Vec, glow = 0): number {
    let hx = 0
    let hy = 0
    let hz = 0
    let hk = 0
    if (this.hung) {
      hx = this.hung.x
      hy = this.hung.y
      hz = this.hung.z
      hk = this.hung.k
    } else if (this.hem) {
      const top = V(p.x, this.hem.y, p.z).applyMatrix4(this.m)
      hx = top.x
      hy = top.y
      hz = top.z
      hk = this.hem.k
    }
    const q = p.clone().applyMatrix4(this.m)
    const d = n.clone().transformDirection(this.m)
    this.pos.push(q.x, q.y, q.z)
    this.nrm.push(d.x, d.y, d.z)
    this.uvs.push(uv[0], uv[1])
    this.col.push(c[0], c[1], c[2])
    this.glows.push(glow)
    this.hangs.push(hx, hy, hz, hk)
    return this.pos.length / 3 - 1
  }

  /** Four corners, counter-clockwise from the front. */
  private quad(a: number, b: number, c: number, d: number): void {
    this.index.push(a, b, c, a, c, d)
  }

  // ---------- solid shapes ----------

  /** A box round the origin with softened, worn edges. `taper` scales its top. */
  box(w: number, h: number, d: number, paint: Paint, opts: { bevel?: number; taper?: number; taperZ?: number } = {}): void {
    const half = [w / 2, h / 2, d / 2]
    const bevel = this.far ? 0 : Math.min(opts.bevel ?? 0.012, Math.min(w, h, d) * 0.45)
    const tx = opts.taper ?? 1
    const tz = opts.taperZ ?? tx
    const size = [w, h, d]
    const base = this.tone(paint)
    const worn: Vec = [base[0] * 1.22, base[1] * 1.22, base[2] * 1.22]
    const wooden = paint.tile === 'wood' || paint.tile === 'planks'
    const longest = size.indexOf(Math.max(w, h, d))
    // a corner as the face across `axis` has it
    const corner = (s: readonly number[], axis: number): THREE.Vector3 => {
      const c = [0, 1, 2].map((k) => s[k] * (k === axis ? half[k] : half[k] - bevel))
      const k = c[1] / h + 0.5
      return V(c[0] * (1 + (tx - 1) * k), c[1], c[2] * (1 + (tz - 1) * k))
    }
    for (const [n, u, v] of FACES) {
      const axis = n.findIndex((k) => k !== 0)
      const ua = u.findIndex((k) => k !== 0)
      const va = v.findIndex((k) => k !== 0)
      const end = wooden && axis === longest && size[longest] > 1.4 * Math.max(size[ua], size[va])
      const along = TILES[paint.tile].grain && size[ua] > size[va]
      const at = this.patch(end ? 'end' : paint.tile, along ? size[va] : size[ua], along ? size[ua] : size[va])
      const nv = V(n[0], n[1], n[2])
      const id = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
        const s = [0, 1, 2].map((k) => n[k] + u[k] * a + v[k] * b)
        const uv = along ? at((b + 1) / 2, (a + 1) / 2) : at((a + 1) / 2, (b + 1) / 2)
        return this.vertex(corner(s, axis), nv, uv, base, paint.glow)
      })
      this.quad(id[0], id[1], id[2], id[3])
    }
    if (bevel <= 0) return
    // the twelve edges, then the eight corners: shaded from one face to the next, so they read as rounded
    const put = (pts: { s: readonly number[]; axis: number; u: number; v: number }[], at: PatchAt): void => {
      const out = V(0, 0, 0)
      const ps = pts.map((p) => {
        const c = corner(p.s, p.axis)
        out.add(c)
        return c
      })
      const g = ps[1].clone().sub(ps[0]).cross(ps[2].clone().sub(ps[0]))
      const ids = pts.map((p, i) => {
        const n = V(0, 0, 0).setComponent(p.axis, p.s[p.axis])
        return this.vertex(ps[i], n, at(p.u, p.v), worn, paint.glow)
      })
      if (g.dot(out) < 0) ids.reverse()
      if (ids.length === 4) this.quad(ids[0], ids[1], ids[2], ids[3])
      else this.index.push(ids[0], ids[1], ids[2])
    }
    for (let c = 0; c < 3; c++) {
      const a = (c + 1) % 3
      const b = (c + 2) % 3
      for (const sa of [-1, 1]) {
        for (const sb of [-1, 1]) {
          const s = (sc: number): number[] => {
            const r = [0, 0, 0]
            r[a] = sa
            r[b] = sb
            r[c] = sc
            return r
          }
          put([
            { s: s(-1), axis: a, u: 0, v: 0 },
            { s: s(1), axis: a, u: 0, v: 1 },
            { s: s(1), axis: b, u: 1, v: 1 },
            { s: s(-1), axis: b, u: 1, v: 0 },
          ], this.patch(paint.tile, bevel * 1.5, size[c]))
        }
      }
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const s = [sx, sy, sz]
          put([{ s, axis: 0, u: 0, v: 0 }, { s, axis: 1, u: 1, v: 0 }, { s, axis: 2, u: 0, v: 1 }], this.patch(paint.tile, bevel, bevel))
        }
      }
    }
  }

  /** A box standing on y = 0. */
  block(w: number, h: number, d: number, paint: Paint, opts: { bevel?: number; taper?: number; taperZ?: number } = {}): void {
    this.at(0, h / 2, 0, () => this.box(w, h, d, paint, opts))
  }

  /** A timber (`w` wide, `d` deep) from one point to another. */
  beam(a: Vec, b: Vec, w: number, d: number, paint: Paint, bevel?: number): void {
    const from = V(a[0], a[1], a[2])
    const dir = V(b[0], b[1], b[2]).sub(from)
    const len = dir.length()
    if (len < 1e-4) return
    dir.divideScalar(len)
    const side = Math.abs(dir.y) > 0.98 ? V(1, 0, 0) : V(0, 0, 0).crossVectors(dir, UP).normalize()
    const front = V(0, 0, 0).crossVectors(side, dir).normalize()
    side.crossVectors(dir, front)
    const keep = this.m
    const turn = new THREE.Matrix4().makeBasis(side, dir, front).setPosition(from.addScaledVector(dir, len / 2))
    this.m = keep.clone().multiply(turn)
    this.box(w, len, d, paint, { bevel })
    this.m = keep
  }

  /**
   * A shape turned on the y axis. `profile` is [radius, height] going up the outside; let it come back down and the
   * inside is drawn too. `flat`: every side its own plank or facet. `deep` squashes it front to back.
   */
  lathe(profile: readonly Vec2[], sides: number, paint: Paint, opts: { flat?: boolean; deep?: number; turn?: number } = {}): void {
    const n = this.sides(sides)
    const deep = opts.deep ?? 1
    const turn = opts.turn ?? 0
    const segs: { a: Vec2; b: Vec2; nr: number; ny: number; len: number }[] = []
    for (let i = 0; i + 1 < profile.length; i++) {
      const a = profile[i]
      const b = profile[i + 1]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len > 1e-6) segs.push({ a, b, nr: (b[1] - a[1]) / len, ny: -(b[0] - a[0]) / len, len })
    }
    // one length of the tile from foot to lip, so a stave's grain runs through
    const total = segs.reduce((s, q) => s + q.len, 0)
    const wide = Math.PI * 2 * Math.max(...profile.map((q) => q[0]))
    const staves = opts.flat ? Array.from({ length: n }, () => ({ at: this.patch(paint.tile, wide / n, total), c: this.tone(paint) })) : []
    const wrap = this.patch(paint.tile, wide / 2, total)
    let run = 0
    const base = this.tone(paint)
    const dir = (t: number): [number, number] => [Math.sin(t), Math.cos(t)]
    segs.forEach((s, i) => {
      const blend = (o: { nr: number; ny: number } | undefined): Vec2 =>
        o && o.nr * s.nr + o.ny * s.ny > 0.5 ? [s.nr + o.nr, s.ny + o.ny] : [s.nr, s.ny]
      const na = blend(segs[i - 1])
      const nb = blend(segs[i + 1])
      const v0 = run / total
      run += s.len
      const v1 = run / total
      const spot = (r: Vec2, t: number, nn: Vec2, uv: Vec2, tn: number, c: Vec): number => {
        const [x, z] = dir(t)
        const [nx, nz] = dir(tn)
        return this.vertex(V(x * r[0], r[1], z * r[0] * deep), V(nx * nn[0] * deep, nn[1] * deep, nz * nn[0]).normalize(), uv, c, paint.glow)
      }
      if (opts.flat) {
        for (let k = 0; k < n; k++) {
          const t0 = turn + (k / n) * Math.PI * 2
          const t1 = turn + ((k + 1) / n) * Math.PI * 2
          const mid = (t0 + t1) / 2
          const { at, c } = staves[k]
          this.quad(spot(s.a, t0, na, at(0, v0), mid, c), spot(s.a, t1, na, at(1, v0), mid, c), spot(s.b, t1, nb, at(1, v1), mid, c), spot(s.b, t0, nb, at(0, v1), mid, c))
        }
        return
      }
      const rows = [s.a, s.b].map((r, j) => {
        const ids: number[] = []
        for (let k = 0; k <= n; k++) {
          const t = turn + (k / n) * Math.PI * 2
          // there and back round the tile: no seam
          const u = 1 - Math.abs((k / n) * 2 - 1)
          ids.push(spot(r, t, j === 0 ? na : nb, wrap(u, j === 0 ? v0 : v1), t, base))
        }
        return ids
      })
      for (let k = 0; k < n; k++) {
        const [lo, hi] = rows
        if (s.b[0] < 1e-5) this.index.push(lo[k], lo[k + 1], hi[k])
        else if (s.a[0] < 1e-5) this.index.push(lo[k], hi[k + 1], hi[k])
        else this.quad(lo[k], lo[k + 1], hi[k + 1], hi[k])
      }
    })
  }

  /** A flat round lid facing up at height `y`. */
  disc(r: number, y: number, sides: number, paint: Paint, deep = 1): void {
    this.lathe([[r, y], [0, y + 0.0005]], sides, paint, { deep })
  }

  /** A soft lump: fruit, a coal, a pebble. */
  lump(r: number, paint: Paint, tall = 1, sides = 7): void {
    const p: Vec2[] = []
    const n = this.far ? 2 : 4
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI
      p.push([Math.sin(a) * r, -Math.cos(a) * r * tall])
    }
    this.lathe(p, sides, paint)
  }

  /** A rope, bar or handle along a line of points. `r` may change from start to end. */
  tube(line: readonly Vec[], r: number | Vec2, sides: number, paint: Paint, closed = false): void {
    const pts = line.map((p) => V(p[0], p[1], p[2]))
    const count = pts.length
    const n = this.far ? 3 : sides
    const c = this.tone(paint)
    const r0 = typeof r === 'number' ? r : r[0]
    const r1 = typeof r === 'number' ? r : r[1]
    const way = (i: number): THREE.Vector3 => {
      const a = closed ? pts[(i - 1 + count) % count] : pts[Math.max(0, i - 1)]
      const b = closed ? pts[(i + 1) % count] : pts[Math.min(count - 1, i + 1)]
      return b.clone().sub(a).normalize()
    }
    let side = V(0, 0, 0)
    const ring = (i: number): { p: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; r: number } => {
      const t = way(i % count)
      if (i === 0) side = V(0, 0, 0).crossVectors(Math.abs(t.y) > 0.9 ? V(1, 0, 0) : UP, t).normalize()
      else side.addScaledVector(t, -side.dot(t)).normalize()
      return { p: pts[i % count], x: side.clone(), y: V(0, 0, 0).crossVectors(t, side), r: r0 + (r1 - r0) * (i / Math.max(1, count - 1)) }
    }
    const spans = closed ? count : count - 1
    const first = ring(0)
    let from = first
    for (let i = 0; i < spans; i++) {
      const to = closed && i === spans - 1 ? first : ring(i + 1)
      const at = this.patch(paint.tile, Math.PI * r0 * 2, from.p.distanceTo(to.p))
      const row = (o: typeof from, v: number): number[] => {
        const ids: number[] = []
        for (let k = 0; k <= n; k++) {
          const a = (k / n) * Math.PI * 2
          const d = o.x.clone().multiplyScalar(Math.cos(a)).addScaledVector(o.y, Math.sin(a))
          ids.push(this.vertex(o.p.clone().addScaledVector(d, o.r), d, at(k / n, v), c, paint.glow))
        }
        return ids
      }
      const lo = row(from, 0)
      const hi = row(to, 1)
      for (let k = 0; k < n; k++) this.quad(lo[k], lo[k + 1], hi[k + 1], hi[k])
      from = to
    }
  }

  /** A ring lying flat round the y axis. */
  ring(radius: number, r: number, y: number, sides: number, paint: Paint, thick = 4): void {
    const n = this.sides(sides)
    const pts: Vec[] = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      pts.push([Math.sin(a) * radius, y, Math.cos(a) * radius])
    }
    this.tube(pts, r, thick, paint, true)
  }

  // ---------- flat shapes ----------

  /** Cloth over `fn(u, v)`, seen from both sides; its upper side is where du x dv points. */
  sheet(nu: number, nv: number, fn: (u: number, v: number) => Vec, paint: Paint, u0 = 0, u1 = 1, w = 1, h = 1): void {
    const c = this.tone(paint)
    const e = 0.004
    const P = (u: number, v: number): THREE.Vector3 => V(...(fn(u, v) as [number, number, number]))
    // cloth larger than its tile takes a fresh piece of it for every cell
    const tile = TILES[paint.tile]
    const cut = w > tile.mu || h > tile.mv
    const whole = this.patch(paint.tile, w, h)
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const at = cut ? this.patch(paint.tile, w / nu, h / nv) : (s: number, r: number): Vec2 => whole((i + s) / nu, (j + r) / nv)
        const ids = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([a, b]) => {
          const u = u0 + ((u1 - u0) * (i + a)) / nu
          const v = (j + b) / nv
          const p = P(u, v)
          const n = P(Math.min(1, u + e), v).sub(P(Math.max(0, u - e), v)).cross(P(u, Math.min(1, v + e)).sub(P(u, Math.max(0, v - e)))).normalize()
          // faded unevenly by sun and rain
          const k = 0.9 + 0.13 * Math.sin(p.x * 3.1 + p.z * 1.7) * Math.sin(p.z * 2.3 + p.y * 4.1 + 1)
          const uv = at(a, b)
          return [this.vertex(p, n, uv, paint.glow ? c : [c[0] * k, c[1] * k, c[2] * k], paint.glow), this.vertex(p, n.clone().negate(), uv, [c[0] * k * 0.72, c[1] * k * 0.72, c[2] * k * 0.72], paint.glow)]
        })
        this.quad(ids[0][0], ids[1][0], ids[2][0], ids[3][0])
        this.quad(ids[3][1], ids[2][1], ids[1][1], ids[0][1])
      }
    }
  }

  /** A board cut to an outline (counter-clockwise in x and y, star-shaped round `mid`), `depth` thick in z. */
  board(outline: readonly Vec2[], depth: number, paint: Paint, opts: { mid?: Vec2; face?: TileId; bulge?: number } = {}): void {
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (const [x, y] of outline) {
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
    const mid = opts.mid ?? [(x0 + x1) / 2, (y0 + y1) / 2]
    const c = this.tone(paint)
    const w = x1 - x0
    const h = y1 - y0
    const face = opts.face ?? paint.tile
    const along = TILES[face].grain && w > h
    const n = outline.length
    const bulge = opts.bulge ?? 0
    for (const f of [1, -1]) {
      const at = this.patch(face, along ? h : w, along ? w : h)
      const uv = (p: Vec2): Vec2 => {
        const s = f > 0 ? (p[0] - x0) / w : (x1 - p[0]) / w
        const t = (p[1] - y0) / h
        return along ? at(t, s) : at(s, t)
      }
      const z = (depth / 2) * f
      const tip = V(mid[0], mid[1], z + bulge * f)
      for (let i = 0; i < n; i++) {
        const a = outline[i]
        const b = outline[(i + 1) % n]
        const pa = V(a[0], a[1], z)
        const pb = V(b[0], b[1], z)
        const nn = bulge ? pa.clone().sub(tip).cross(pb.clone().sub(tip)).normalize().multiplyScalar(f) : V(0, 0, f)
        const ids = [this.vertex(tip, nn, uv(mid), c, paint.glow), this.vertex(pa, nn, uv(a), c, paint.glow), this.vertex(pb, nn, uv(b), c, paint.glow)]
        if (f > 0) this.index.push(ids[0], ids[1], ids[2])
        else this.index.push(ids[0], ids[2], ids[1])
      }
    }
    if (depth <= 0) return
    const rim: Vec = [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1]
    for (let i = 0; i < n; i++) {
      const a = outline[i]
      const b = outline[(i + 1) % n]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      const nn = V((b[1] - a[1]) / len, -(b[0] - a[0]) / len, 0)
      const at = this.patch(paint.tile, depth, len)
      const z = depth / 2
      this.quad(
        this.vertex(V(a[0], a[1], -z), nn, at(0, 0), rim),
        this.vertex(V(b[0], b[1], -z), nn, at(0, 1), rim),
        this.vertex(V(b[0], b[1], z), nn, at(1, 1), rim),
        this.vertex(V(a[0], a[1], z), nn, at(1, 0), rim),
      )
    }
  }

  /** A forged blade standing on the origin, ridged down the middle; `curve` bends it toward +x. */
  blade(len: number, width: number, thick: number, paint: Paint, curve = 0): void {
    const n = this.far ? 1 : curve ? 6 : 3
    const c = this.tone(paint)
    const edge: Vec = [c[0] * 1.3, c[1] * 1.3, c[2] * 1.3]
    const at = this.patch(paint.tile, width, len)
    const ring = (i: number): THREE.Vector3[] => {
      const t = i / n
      const y = t * len * 0.86
      const x = curve * t * t
      const w = (width / 2) * (1 - t * 0.18)
      return [V(x + w, y, 0), V(x, y, thick / 2), V(x - w, y, 0), V(x, y, -thick / 2)]
    }
    const tip = V(curve * 1.25, len, 0)
    for (let i = 0; i <= n; i++) {
      const lo = ring(i)
      const hi = i < n ? ring(i + 1) : [tip, tip, tip, tip]
      for (let k = 0; k < 4; k++) {
        const b = (k + 1) % 4
        const nn = lo[k].clone().sub(lo[b]).cross(hi[k].clone().sub(lo[b])).normalize()
        const out = lo[k].clone().add(lo[b]).multiplyScalar(0.5)
        if (nn.x * (out.x - (lo[0].x + lo[2].x) / 2) + nn.z * out.z < 0) nn.negate()
        const t0 = i / (n + 1)
        const t1 = (i + 1) / (n + 1)
        const cc = (j: number): Vec => (j % 2 === 0 ? edge : c)
        const p = [this.vertex(lo[k], nn, at(k % 2, t0), cc(k)), this.vertex(lo[b], nn, at(b % 2, t0), cc(b)), this.vertex(hi[b], nn, at(b % 2, t1), cc(b)), this.vertex(hi[k], nn, at(k % 2, t1), cc(k))]
        // round the ring from +x to +z is clockwise from above, so the outside runs the other way
        if (i < n) this.quad(p[1], p[0], p[3], p[2])
        else this.index.push(p[1], p[0], p[2])
      }
    }
  }

  // ---------- done ----------

  get triangles(): number {
    return this.index.length / 3
  }

  /** The finished mesh, a little darker where it meets the ground and on what faces down. */
  geometry(): THREE.BufferGeometry {
    for (let i = 0; i < this.pos.length / 3; i++) {
      const g = this.glows[i]
      if (g > 0) continue
      const low = 0.6 + 0.4 * THREE.MathUtils.smoothstep(this.pos[i * 3 + 1], -0.02, 0.4)
      const down = this.nrm[i * 3 + 1] < -0.5 ? 0.72 : 1
      for (let k = 0; k < 3; k++) this.col[i * 3 + k] *= low * down
    }
    const g = new THREE.BufferGeometry()
    const add = (name: string, data: number[], size: number): void => {
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), size))
    }
    add('position', this.pos, 3)
    add('normal', this.nrm, 3)
    add('uv', this.uvs, 2)
    add('color', this.col, 3)
    add('aGlow', this.glows, 1)
    add('aHang', this.hangs, 4)
    g.setIndex(this.index)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}
